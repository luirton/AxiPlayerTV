import { getSupabaseAdmin } from '@/lib/supabase';
import { buildStreamDirectUrl, resolveProfileContext } from '@/lib/authContext';

const QUALITY_RANK: Record<string, number> = { '4K': 4, FHD: 3, HD: 2, SD: 1 };

function toSafeMovieNumericId(serverIdx: number, rawStreamId: string): number {
  const num = Number(rawStreamId);
  if (!isNaN(num) && num > 0 && serverIdx === 0) return num;
  if (!isNaN(num) && num > 0) return serverIdx * 100000000 + num;
  let hash = 0;
  const s = `${serverIdx}:${rawStreamId}`;
  for (let i = 0; i < s.length; i++) {
    hash = (hash << 5) - hash + s.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) || 1;
}

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }
    if (ctx.enabledServerIds.length === 0) {
      return Response.json({ ok: true, movies: [] });
    }

    const url = new URL(req.url);
    const categoryParam = url.searchParams.get('categoryId') || '';
    const sort = url.searchParams.get('sort') || 'default';
    const limit = Math.min(4000, Math.max(1, Number(url.searchParams.get('limit') || 1500)));

    const db = getSupabaseAdmin();
    let categoryUuids: string[] | null = null;

    if (categoryParam && categoryParam !== 'all' && categoryParam !== 'favorites') {
      if (categoryParam.startsWith('norm:')) {
        const normName = categoryParam.slice(5);
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds)
          .eq('media_type', 'movie')
          .eq('normalized_name', normName);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      } else {
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds)
          .eq('media_type', 'movie')
          .or(`id.eq.${categoryParam},external_id.eq.${categoryParam}`);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      }

      if (categoryUuids.length === 0) {
        return Response.json({ ok: true, movies: [] });
      }
    }

    let query = db
      .from('vod_movies')
      .select('*, meta:media_metadata_cache(poster_url, rating, plot, backdrop_url)')
      .in('server_id', ctx.enabledServerIds);

    if (categoryUuids) {
      query = query.in('category_id', categoryUuids);
    }

    if (sort === 'asc') {
      query = query.order('title', { ascending: true });
    } else if (sort === 'desc') {
      query = query.order('title', { ascending: false });
    } else {
      query = query.order('sort_order', { ascending: true });
    }

    const { data: rows, error } = await query.limit(limit);
    if (error) throw new Error(error.message);

    const serverIndexMap = new Map<string, number>();
    ctx.enabledServerIds.forEach((id, idx) => serverIndexMap.set(id, idx));
    const multiServer = ctx.enabledServerIds.length > 1;

    // Deduplica títulos idênticos entre servidores diferentes no modo Multi-Servidor Unificado
    const dedupedMap = new Map<string, any>();

    for (const r of rows || []) {
      const acc = ctx.serverToAccountMap.get(r.server_id);
      if (!acc) continue;

      const srvIdx = serverIndexMap.get(r.server_id) || 0;
      const safeId = toSafeMovieNumericId(srvIdx, r.stream_id);
      const dedupeKey = multiServer
        ? `${r.normalized_title}|${r.release_year || ''}`
        : `${r.server_id}:${r.stream_id}`;

      const candidateRank = (100 - acc.priority) * 10 + (QUALITY_RANK[r.quality_tag || ''] || 0);
      const existing = dedupedMap.get(dedupeKey);

      if (!existing || candidateRank > existing._rank) {
        const enrichedPoster = r.poster_url || r.meta?.poster_url || '';
        const enrichedRating = r.rating ? String(r.rating) : r.meta?.rating || '0';

        dedupedMap.set(dedupeKey, {
          num: dedupedMap.size + 1,
          name: r.raw_name,
          stream_type: 'movie',
          stream_id: safeId,
          raw_stream_id: r.stream_id,
          server_id: r.server_id,
          account_id: acc.id,
          server_name: acc.profile_name,
          stream_icon: enrichedPoster,
          rating: enrichedRating,
          rating_5based: Number(enrichedRating) ? Number((Number(enrichedRating) / 2).toFixed(1)) : 0,
          added: r.added_at || '',
          category_id: categoryParam || String(r.category_id || ''),
          container_extension: r.ext || 'mp4',
          direct_source: buildStreamDirectUrl(acc, 'movie', r.stream_id, r.ext || 'mp4', r.direct_url),
          _rank: candidateRank,
        });
      }
    }

    const movies = Array.from(dedupedMap.values()).map(({ _rank, ...item }) => item);
    return Response.json({ ok: true, movies });
  } catch (err: any) {
    console.error('Error in GET /api/v1/catalog/movies:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar filmes' }, { status: 500 });
  }
}
