import { getSupabaseAdmin } from '@/lib/supabase';
import { buildStreamDirectUrl, resolveProfileContext } from '@/lib/authContext';
import { findUnifiedMovieVersions } from '@/engines/versionsEngine';
import { getOrEnrichMetadata } from '@/engines/metadataEngine';

function decodeSafeStreamId(ctxServerIds: string[], encodedStreamId: string): { rawStreamId: string; serverId?: string } {
  const num = Number(encodedStreamId);
  if (!isNaN(num) && num >= 100000000) {
    const srvIdx = Math.floor(num / 100000000);
    const raw = String(num % 100000000);
    return { rawStreamId: raw, serverId: ctxServerIds[srvIdx] };
  }
  return { rawStreamId: encodedStreamId };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ streamId: string }> }
) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const { streamId } = await context.params;
    const url = new URL(req.url);
    const titleHint = url.searchParams.get('title') || '';

    const { rawStreamId, serverId } = decodeSafeStreamId(ctx.enabledServerIds, streamId);

    const db = getSupabaseAdmin();
    let q = db
      .from('vod_movies')
      .select('*')
      .eq('stream_id', rawStreamId)
      .in('server_id', ctx.enabledServerIds);
    if (serverId) {
      q = q.eq('server_id', serverId);
    }

    const { data: movieRow } = await q.limit(1).maybeSingle();
    const effectiveTitle = movieRow?.raw_name || titleHint;

    const [enriched, versions] = await Promise.all([
      effectiveTitle ? getOrEnrichMetadata(effectiveTitle, 'movie').catch(() => null) : Promise.resolve(null),
      findUnifiedMovieVersions(ctx, {
        currentStreamId: rawStreamId,
        currentServerId: movieRow?.server_id || serverId,
        rawTitle: effectiveTitle,
      }),
    ]);

    const acc = movieRow ? ctx.serverToAccountMap.get(movieRow.server_id) : ctx.enabledAccounts[0];
    const resolvedGenres: string[] = Array.from(
      new Set([...(Array.isArray(movieRow?.genres) ? movieRow.genres : []), ...(enriched?.genres || [])])
    );
    const resolvedSmartCats: string[] = Array.isArray(movieRow?.smart_categories) ? movieRow.smart_categories : [];
    const resolvedYear = movieRow?.release_year
      ? String(movieRow.release_year)
      : enriched?.year || '';

    const movieInfo = movieRow && acc
      ? {
          info: {
            movie_image: enriched?.poster || movieRow.poster_url || '',
            backdrop_path: enriched?.backdrop ? [enriched.backdrop] : movieRow.backdrop_url ? [movieRow.backdrop_url] : [],
            plot: enriched?.plot || movieRow.plot || '',
            genre: resolvedGenres.length > 0 ? resolvedGenres.join(', ') : enriched?.genre || movieRow.genre || '',
            genres: resolvedGenres,
            smart_categories: resolvedSmartCats,
            releasedate: resolvedYear,
            release_year: movieRow.release_year || (resolvedYear ? Number(resolvedYear) : null),
            rating: enriched?.rating || (movieRow.rating ? String(movieRow.rating) : ''),
            name: movieRow.raw_name,
          },
          movie_data: {
            stream_id: Number(streamId) || movieRow.stream_id,
            name: movieRow.raw_name,
            stream_icon: enriched?.poster || movieRow.poster_url || '',
            container_extension: movieRow.ext || 'mp4',
            direct_source: buildStreamDirectUrl(acc, 'movie', movieRow.stream_id, movieRow.ext || 'mp4', movieRow.direct_url),
          },
        }
      : null;

    return Response.json({
      ok: true,
      movieInfo,
      versions,
    });
  } catch (err: any) {
    console.error('Error in GET /api/v1/catalog/movies/[streamId]/versions:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar versões' }, { status: 500 });
  }
}
