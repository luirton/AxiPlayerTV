import { getSupabaseAdmin } from '@/lib/supabase';
import { buildStreamDirectUrl, resolveProfileContext } from '@/lib/authContext';
import { normalizeText } from '@/lib/normalizer';

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }
    if (ctx.enabledServerIds.length === 0) {
      return Response.json({ ok: true, channels: [], movies: [], series: [] });
    }

    const url = new URL(req.url);
    const rawQ = (url.searchParams.get('q') || '').trim();
    const normQ = normalizeText(rawQ);

    if (normQ.length < 2) {
      return Response.json({ ok: true, channels: [], movies: [], series: [] });
    }

    const db = getSupabaseAdmin();
    const pattern = `%${normQ}%`;

    const [{ data: liveRows }, { data: movieRows }, { data: seriesRows }] = await Promise.all([
      db
        .from('live_channels')
        .select('*')
        .in('server_id', ctx.enabledServerIds)
        .ilike('normalized_name', pattern)
        .limit(40),
      db
        .from('vod_movies')
        .select('*')
        .in('server_id', ctx.enabledServerIds)
        .eq('is_adult', false)
        .ilike('normalized_title', pattern)
        .limit(60),
      db
        .from('series')
        .select('*')
        .in('server_id', ctx.enabledServerIds)
        .eq('is_adult', false)
        .ilike('normalized_title', pattern)
        .limit(40),
    ]);

    const multiServer = ctx.enabledServerIds.length > 1;
    const serverIndexMap = new Map<string, number>();
    ctx.enabledServerIds.forEach((id, idx) => serverIndexMap.set(id, idx));

    const toSafeId = (srvId: string, rawId: string) => {
      const idx = serverIndexMap.get(srvId) || 0;
      const num = Number(rawId);
      if (!isNaN(num) && num > 0 && idx === 0) return num;
      if (!isNaN(num) && num > 0) return idx * 100000000 + num;
      let hash = 0;
      const s = `${idx}:${rawId}`;
      for (let i = 0; i < s.length; i++) {
        hash = (hash << 5) - hash + s.charCodeAt(i);
        hash |= 0;
      }
      return Math.abs(hash) || 1;
    };

    const channels = (liveRows || [])
      .map((r: any) => {
        const acc = ctx.serverToAccountMap.get(r.server_id);
        if (!acc) return null;
        const ext = acc.server.source_type === 'xtream' ? 'm3u8' : r.ext || 'ts';
        return {
          stream_id: toSafeId(r.server_id, r.stream_id),
          name: multiServer ? `${r.name} [${acc.profile_name}]` : r.name,
          stream_icon: r.logo_url || '',
          category_id: String(r.category_id || ''),
          direct_source: buildStreamDirectUrl(acc, 'live', r.stream_id, ext, r.direct_url),
        };
      })
      .filter(Boolean);

    const movieDedupe = new Map<string, any>();
    for (const r of movieRows || []) {
      const acc = ctx.serverToAccountMap.get(r.server_id);
      if (!acc) continue;
      const key = multiServer ? `${r.normalized_title}|${r.release_year || ''}` : `${r.server_id}:${r.stream_id}`;
      if (!movieDedupe.has(key)) {
        movieDedupe.set(key, {
          stream_id: toSafeId(r.server_id, r.stream_id),
          name: r.raw_name,
          title: r.title,
          stream_icon: r.poster_url || '',
          rating: r.rating ? String(r.rating) : '0',
          genres: Array.isArray(r.genres) ? r.genres : [],
          smart_categories: Array.isArray(r.smart_categories) ? r.smart_categories : [],
          release_year: r.release_year || null,
          category_id: String(r.category_id || ''),
          container_extension: r.ext || 'mp4',
          direct_source: buildStreamDirectUrl(acc, 'movie', r.stream_id, r.ext || 'mp4', r.direct_url),
        });
      }
    }

    const seriesDedupe = new Map<string, any>();
    for (const r of seriesRows || []) {
      const acc = ctx.serverToAccountMap.get(r.server_id);
      if (!acc) continue;
      const key = multiServer ? `${r.normalized_title}|${r.release_year || ''}` : `${r.server_id}:${r.external_series_id}`;
      if (!seriesDedupe.has(key)) {
        seriesDedupe.set(key, {
          series_id: toSafeId(r.server_id, r.external_series_id),
          series_uuid: r.id,
          name: r.raw_name,
          title: r.title,
          cover: r.poster_url || '',
          rating: r.rating ? String(r.rating) : '0',
          genres: Array.isArray(r.genres) ? r.genres : [],
          smart_categories: Array.isArray(r.smart_categories) ? r.smart_categories : [],
          release_year: r.release_year || null,
          category_id: String(r.category_id || ''),
        });
      }
    }

    return Response.json({
      ok: true,
      channels,
      movies: Array.from(movieDedupe.values()),
      series: Array.from(seriesDedupe.values()),
    });
  } catch (err: any) {
    console.error('Error in GET /api/v1/catalog/search:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro na busca global' }, { status: 500 });
  }
}
