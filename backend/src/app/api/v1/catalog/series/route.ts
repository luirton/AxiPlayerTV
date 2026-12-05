import { getSupabaseAdmin } from '@/lib/supabase';
import { resolveProfileContext } from '@/lib/authContext';

function toSafeSeriesNumericId(serverIdx: number, rawSeriesId: string): number {
  const num = Number(rawSeriesId);
  if (!isNaN(num) && num > 0 && serverIdx === 0) return num;
  if (!isNaN(num) && num > 0) return serverIdx * 100000000 + num;
  let hash = 0;
  const s = `${serverIdx}:${rawSeriesId}`;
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
      return Response.json({ ok: true, series: [] });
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
          .eq('media_type', 'series')
          .eq('normalized_name', normName);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      } else {
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds)
          .eq('media_type', 'series')
          .or(`id.eq.${categoryParam},external_id.eq.${categoryParam}`);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      }

      if (categoryUuids.length === 0) {
        return Response.json({ ok: true, series: [] });
      }
    }

    let query = db
      .from('series')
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

    const dedupedMap = new Map<string, any>();

    for (const r of rows || []) {
      const acc = ctx.serverToAccountMap.get(r.server_id);
      if (!acc) continue;

      const srvIdx = serverIndexMap.get(r.server_id) || 0;
      const safeId = toSafeSeriesNumericId(srvIdx, r.external_series_id);
      const dedupeKey = multiServer
        ? `${r.normalized_title}|${r.release_year || ''}`
        : `${r.server_id}:${r.external_series_id}`;

      const candidateRank = 100 - acc.priority;
      const existing = dedupedMap.get(dedupeKey);

      if (!existing || candidateRank > existing._rank) {
        const cover = r.poster_url || r.meta?.poster_url || '';
        const backdrop = r.backdrop_url || r.meta?.backdrop_url || '';
        const rating = r.rating ? String(r.rating) : r.meta?.rating || '0';

        dedupedMap.set(dedupeKey, {
          num: dedupedMap.size + 1,
          name: r.raw_name,
          series_id: safeId,
          series_uuid: r.id,
          raw_series_id: r.external_series_id,
          server_id: r.server_id,
          account_id: acc.id,
          cover,
          plot: r.plot || r.meta?.plot || '',
          cast: r.cast_names || '',
          director: r.director || '',
          genre: r.genre || '',
          releaseDate: r.release_year ? String(r.release_year) : '',
          last_modified: r.last_modified || '',
          rating,
          rating_5based: Number(rating) ? Number((Number(rating) / 2).toFixed(1)) : 0,
          backdrop_path: backdrop ? [backdrop] : [],
          youtube_trailer: r.youtube_trailer || '',
          category_id: categoryParam || String(r.category_id || ''),
          _rank: candidateRank,
        });
      }
    }

    const series = Array.from(dedupedMap.values()).map(({ _rank, ...item }) => item);
    return Response.json({ ok: true, series });
  } catch (err: any) {
    console.error('Error in GET /api/v1/catalog/series:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar séries' }, { status: 500 });
  }
}
