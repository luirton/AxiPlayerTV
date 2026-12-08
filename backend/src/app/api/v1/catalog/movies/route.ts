import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase';
import { buildStreamDirectUrl, resolveProfileContext } from '@/lib/authContext';
import { extractCanonicalGenres } from '@/engines/catalogClassifierEngine';

const QUALITY_RANK: Record<string, number> = { '4K': 4, FHD: 3, HD: 2, SD: 1 };
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function applyYearFilter(query: any, yearParam: string) {
  if (!yearParam || yearParam === 'all') return query;
  if (yearParam === 'classic') {
    return query.lte('release_year', 2009);
  }
  const rangeMatch = yearParam.match(/^(\d{4})-(\d{4})$/);
  if (rangeMatch) {
    const minY = Number(rangeMatch[1]);
    const maxY = Number(rangeMatch[2]);
    return query.gte('release_year', Math.min(minY, maxY)).lte('release_year', Math.max(minY, maxY));
  }
  const singleYear = Number(yearParam);
  if (!isNaN(singleYear) && singleYear >= 1900 && singleYear <= 2100) {
    return query.eq('release_year', singleYear);
  }
  return query;
}

export async function GET(req: Request) {
  const startedAt = performance.now();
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
    const genresParam = (url.searchParams.get('genres') || '').trim();
    const yearParam = (url.searchParams.get('year') || '').trim();
    const sort = url.searchParams.get('sort') || 'default';
    const limit = Math.min(5000, Math.max(1, Number(url.searchParams.get('limit') || 2500)));

    const rawGenresList = genresParam
      ? genresParam
          .split(',')
          .map((g) => g.normalize('NFC').trim())
          .filter(Boolean)
      : [];

    // Normaliza no servidor qualquer variação de acentuação/idioma para o gênero canônico exato gravado no banco
    const selectedGenres = Array.from(
      new Set(
        rawGenresList.flatMap((g) => {
          const canonical = extractCanonicalGenres(g);
          return canonical.length > 0 ? canonical : [g.normalize('NFC')];
        })
      )
    );

    const db = getSupabaseAdmin();
    let categoryUuids: string[] | null = null;
    let smartCategoryNames: string[] = [];
    let allowAdult = false;

    if (categoryParam.startsWith('smart:')) {
      smartCategoryNames = categoryParam
        .slice(6)
        .split('|')
        .map((s) => s.normalize('NFC').trim())
        .filter(Boolean)
        .map((s) => (s === 'Animes & Crunchyroll' ? 'Animes' : s));

      if (smartCategoryNames.includes('Adulto (+18)')) {
        allowAdult = true;
      }
    } else if (categoryParam && categoryParam !== 'all' && categoryParam !== 'favorites') {
      if (categoryParam.startsWith('norm:')) {
        const normName = categoryParam.slice(5);
        if (/\b(xxx|adulto|adultos|erotico|porn)\b/i.test(normName)) {
          allowAdult = true;
        }
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds)
          .eq('media_type', 'movie')
          .eq('normalized_name', normName);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      } else {
        const isUuid = UUID_REGEX.test(categoryParam);
        const { data: catRows } = await db
          .from('categories')
          .select('id, normalized_name')
          .in('server_id', ctx.enabledServerIds)
          .eq('media_type', 'movie')
          .or(isUuid ? `id.eq.${categoryParam},external_id.eq.${categoryParam}` : `external_id.eq.${categoryParam}`);
        categoryUuids = (catRows || []).map((c: any) => c.id);
        if ((catRows || []).some((c: any) => /\b(xxx|adulto|adultos|erotico|porn)\b/i.test(c.normalized_name || ''))) {
          allowAdult = true;
        }
      }

      if (!categoryUuids || categoryUuids.length === 0) {
        return Response.json({ ok: true, movies: [] });
      }
    }

    const buildMoviesQuery = () => {
      let q = db
        .from('vod_movies')
        .select('*, meta:media_metadata_cache(poster_url, rating, plot, backdrop_url, genres, year_int)')
        .in('server_id', ctx.enabledServerIds);

      if (!allowAdult) {
        q = q.eq('is_adult', false);
      } else if (smartCategoryNames.includes('Adulto (+18)')) {
        q = q.eq('is_adult', true);
      }

      const nonAdultSmartNames = smartCategoryNames.filter((s) => s !== 'Adulto (+18)');
      if (nonAdultSmartNames.length > 0) {
        q = q.contains('smart_categories', nonAdultSmartNames);
      } else if (categoryUuids) {
        q = q.in('category_id', categoryUuids);
      }

      if (selectedGenres.length > 0) {
        q = q.contains('genres', selectedGenres);
      }

      q = applyYearFilter(q, yearParam);

      if (sort === 'asc') {
        q = q.order('title', { ascending: true });
      } else if (sort === 'desc') {
        q = q.order('title', { ascending: false });
      } else if (sort === 'year_desc') {
        q = q.order('release_year', { ascending: false, nullsFirst: false });
      } else {
        q = q.order('sort_order', { ascending: true });
      }
      return q;
    };

    const rows: any[] = [];
    const pageSize = 1000;
    for (let offset = 0; offset < limit; offset += pageSize) {
      const end = Math.min(offset + pageSize - 1, limit - 1);
      const { data: page, error } = await buildMoviesQuery().range(offset, end);
      if (error) throw new Error(error.message);
      if (!page || page.length === 0) break;
      rows.push(...page);
      if (page.length < end - offset + 1) break;
    }

    const serverIndexMap = new Map<string, number>();
    ctx.enabledServerIds.forEach((id, idx) => serverIndexMap.set(id, idx));
    const multiServer = ctx.enabledServerIds.length > 1;

    const dedupedMap = new Map<string, any>();

    for (const r of rows || []) {
      const acc = ctx.serverToAccountMap.get(r.server_id);
      if (!acc) continue;

      const srvIdx = serverIndexMap.get(r.server_id) || 0;
      const safeId = toSafeMovieNumericId(srvIdx, r.stream_id);
      const resolvedYear = r.release_year || r.meta?.year_int || null;
      const dedupeKey =
        multiServer || smartCategoryNames.length > 0 || selectedGenres.length > 0 || yearParam
          ? `${r.normalized_title}|${resolvedYear || ''}`
          : `${r.server_id}:${r.stream_id}`;

      const candidateRank = (100 - acc.priority) * 10 + (QUALITY_RANK[r.quality_tag || ''] || 0);
      const existing = dedupedMap.get(dedupeKey);

      const rowGenres: string[] = Array.isArray(r.genres) ? r.genres : [];
      const rowSmartCats: string[] = Array.isArray(r.smart_categories) ? r.smart_categories : [];

      if (!existing || candidateRank > existing._rank) {
        const enrichedPoster = r.poster_url || r.meta?.poster_url || '';
        const enrichedRating = r.rating ? String(r.rating) : r.meta?.rating || '0';
        const mergedGenres = existing
          ? Array.from(new Set([...(existing.genres || []), ...rowGenres]))
          : rowGenres;

        dedupedMap.set(dedupeKey, {
          num: existing ? existing.num : dedupedMap.size + 1,
          name: r.raw_name,
          title: r.title,
          stream_type: 'movie',
          stream_id: safeId,
          raw_stream_id: r.stream_id,
          server_id: r.server_id,
          account_id: acc.id,
          server_name: acc.profile_name,
          stream_icon: enrichedPoster,
          backdrop_url: r.backdrop_url || r.meta?.backdrop_url || '',
          plot: r.plot || r.meta?.plot || '',
          genre: mergedGenres.join(', '),
          genres: mergedGenres,
          smart_categories: rowSmartCats,
          release_year: resolvedYear,
          rating: enrichedRating,
          rating_5based: Number(enrichedRating) ? Number((Number(enrichedRating) / 2).toFixed(1)) : 0,
          added: r.added_at || '',
          category_id: categoryParam || String(r.category_id || ''),
          container_extension: r.ext || 'mp4',
          direct_source: buildStreamDirectUrl(acc, 'movie', r.stream_id, r.ext || 'mp4', r.direct_url),
          _rank: candidateRank,
        });
      } else if (existing && rowGenres.length > 0) {
        existing.genres = Array.from(new Set([...(existing.genres || []), ...rowGenres]));
        existing.genre = existing.genres.join(', ');
      }
    }

    const movies = Array.from(dedupedMap.values()).map(({ _rank, ...item }) => item);
    metric('catalog.movies.requests', 1, {
      filtered_genre: String(selectedGenres.length > 0),
      filtered_year: String(Boolean(yearParam)),
      smart_view: String(smartCategoryNames.length > 0),
      outcome: 'success',
    });

    return Response.json({ ok: true, movies });
  } catch (err: any) {
    metric('catalog.movies.requests', 1, {
      filtered_genre: 'false',
      filtered_year: 'false',
      smart_view: 'false',
      outcome: 'error',
    });
    console.error('Error in GET /api/v1/catalog/movies:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar filmes' }, { status: 500 });
  } finally {
    metric('catalog.movies.duration_ms', performance.now() - startedAt);
  }
}
