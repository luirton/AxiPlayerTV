import { getSupabaseAdmin } from '@/lib/supabase';
import { buildStreamDirectUrl, resolveProfileContext } from '@/lib/authContext';
import { ensureXtreamSeriesEpisodes } from '@/engines/xtreamSyncEngine';
import { getOrEnrichMetadata } from '@/engines/metadataEngine';

export async function GET(
  req: Request,
  context: { params: Promise<{ seriesId: string }> }
) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const { seriesId } = await context.params;
    const url = new URL(req.url);
    const seriesUuidParam = url.searchParams.get('uuid') || '';

    const db = getSupabaseAdmin();
    let seriesRow: any = null;

    if (seriesUuidParam) {
      const { data } = await db
        .from('series')
        .select('*')
        .eq('id', seriesUuidParam)
        .in('server_id', ctx.enabledServerIds)
        .maybeSingle();
      seriesRow = data;
    }

    if (!seriesRow) {
      const num = Number(seriesId);
      let rawExtId = seriesId;
      let targetServerId: string | undefined;

      if (!isNaN(num) && num >= 100000000) {
        const srvIdx = Math.floor(num / 100000000);
        rawExtId = String(num % 100000000);
        targetServerId = ctx.enabledServerIds[srvIdx];
      }

      let q = db
        .from('series')
        .select('*')
        .eq('external_series_id', rawExtId)
        .in('server_id', ctx.enabledServerIds);
      if (targetServerId) {
        q = q.eq('server_id', targetServerId);
      }
      const { data } = await q.limit(1).maybeSingle();
      seriesRow = data;

      // Caso seja M3U hash ID numérico, busca em todas as séries habilitadas cujo hash bata
      if (!seriesRow && !isNaN(num)) {
        const { data: candidates } = await db
          .from('series')
          .select('*')
          .in('server_id', ctx.enabledServerIds)
          .ilike('external_series_id', 'm3u_ser_%')
          .limit(3000);

        for (const cand of candidates || []) {
          const srvIdx = Math.max(0, ctx.enabledServerIds.indexOf(cand.server_id));
          let hash = 0;
          const s = `${srvIdx}:${cand.external_series_id}`;
          for (let i = 0; i < s.length; i++) {
            hash = (hash << 5) - hash + s.charCodeAt(i);
            hash |= 0;
          }
          if (Math.abs(hash) === num) {
            seriesRow = cand;
            break;
          }
        }
      }
    }

    if (!seriesRow) {
      return Response.json({ ok: false, error: 'Série não encontrada' }, { status: 404 });
    }

    const acc = ctx.serverToAccountMap.get(seriesRow.server_id) || ctx.enabledAccounts[0];
    if (!acc) {
      return Response.json({ ok: false, error: 'Nenhuma conta ativa para esta série' }, { status: 400 });
    }

    const cleanAcc = {
      ...acc,
      server: {
        ...acc.server,
        base_url: acc.server.base_url.split('#')[0],
      },
    };

    const [episodesRows, enriched] = await Promise.all([
      ensureXtreamSeriesEpisodes(cleanAcc, seriesRow),
      !seriesRow.poster_url || !seriesRow.plot
        ? getOrEnrichMetadata(seriesRow.raw_name, 'series').catch(() => null)
        : Promise.resolve(null),
    ]);

    const episodesMap: Record<string, any[]> = {};
    const seasonSet = new Map<number, number>();

    for (const ep of episodesRows) {
      const sNum = Number(ep.season_num || 1);
      const sKey = String(sNum);
      if (!episodesMap[sKey]) {
        episodesMap[sKey] = [];
      }
      seasonSet.set(sNum, (seasonSet.get(sNum) || 0) + 1);

      episodesMap[sKey].push({
        id: String(ep.stream_id),
        episode_num: Number(ep.episode_num || 1),
        title: ep.title,
        container_extension: ep.ext || 'mp4',
        season: sNum,
        direct_source: buildStreamDirectUrl(cleanAcc, 'series', String(ep.stream_id), ep.ext || 'mp4', ep.direct_url),
        info: {
          movie_image: ep.thumbnail_url || enriched?.backdrop || seriesRow.backdrop_url || seriesRow.poster_url || '',
          plot: ep.plot || '',
          duration_secs: ep.duration_secs || undefined,
          duration: ep.duration_label || undefined,
          rating: ep.rating ? Number(ep.rating) : undefined,
        },
      });
    }

    const seasons = Array.from(seasonSet.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([seasonNum, count]) => ({
        id: seasonNum,
        season_number: seasonNum,
        name: `Temporada ${seasonNum}`,
        episode_count: count,
        cover: enriched?.poster || seriesRow.poster_url || '',
      }));

    const cover = seriesRow.poster_url || enriched?.poster || '';
    const backdrop = seriesRow.backdrop_url || enriched?.backdrop || '';
    const resolvedGenres: string[] = Array.from(
      new Set([...(Array.isArray(seriesRow.genres) ? seriesRow.genres : []), ...(enriched?.genres || [])])
    );
    const resolvedSmartCats: string[] = Array.isArray(seriesRow.smart_categories) ? seriesRow.smart_categories : [];
    const resolvedYear = seriesRow.release_year ? String(seriesRow.release_year) : enriched?.year || '';

    return Response.json({
      ok: true,
      data: {
        seasons,
        info: {
          name: seriesRow.raw_name,
          cover,
          plot: seriesRow.plot || enriched?.plot || '',
          cast: seriesRow.cast_names || '',
          director: seriesRow.director || '',
          genre: resolvedGenres.length > 0 ? resolvedGenres.join(', ') : seriesRow.genre || enriched?.genre || '',
          genres: resolvedGenres,
          smart_categories: resolvedSmartCats,
          releaseDate: resolvedYear,
          release_year: seriesRow.release_year || (resolvedYear ? Number(resolvedYear) : null),
          rating: seriesRow.rating ? String(seriesRow.rating) : enriched?.rating || '',
          backdrop_path: backdrop ? [backdrop] : [],
          youtube_trailer: seriesRow.youtube_trailer || '',
        },
        episodes: episodesMap,
      },
    });
  } catch (err: any) {
    console.error('Error in GET /api/v1/catalog/series/[seriesId]:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar detalhes da série' }, { status: 500 });
  }
}
