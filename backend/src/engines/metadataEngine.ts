import { getSupabaseAdmin } from '../lib/supabase';
import { normalizeText, parseMediaTitle } from '../lib/normalizer';

export interface EnrichedMetadataResult {
  imdbId: string | null;
  poster: string | null;
  backdrop: string | null;
  plot: string | null;
  year: string | null;
  genre: string | null;
  rating: string | null;
}

function isTitleMatch(query: string, candidate: string): boolean {
  const q = normalizeText(query);
  const c = normalizeText(candidate);
  if (!q || !c) return false;
  if (q === c || c.includes(q) || q.includes(c)) return true;

  const stopWords = new Set([
    'o', 'a', 'os', 'as', 'um', 'uma', 'de', 'da', 'do', 'das', 'dos',
    'em', 'no', 'na', 'nos', 'nas', 'por', 'para', 'com', 'sem', 'e',
    'the', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'and',
  ]);

  const qWords = q.split(' ').filter((w) => w.length > 1 && !stopWords.has(w));
  const cWords = new Set(c.split(' ').filter((w) => w.length > 1 && !stopWords.has(w)));
  if (qWords.length === 0) return false;

  let matches = 0;
  for (const w of qWords) {
    if (cWords.has(w)) matches++;
  }
  return matches / qWords.length >= 0.5;
}

export async function getOrEnrichMetadata(
  rawTitle: string,
  mediaType: 'movie' | 'series' = 'movie'
): Promise<EnrichedMetadataResult | null> {
  const parsed = parseMediaTitle(rawTitle);
  const normTitle = parsed.normalizedTitle;
  const yearStr = parsed.releaseYear ? String(parsed.releaseYear) : '';
  if (!normTitle || normTitle.length < 2) return null;

  const db = getSupabaseAdmin();

  // 1. Consulta Cache Global no Supabase
  const { data: cached } = await db
    .from('media_metadata_cache')
    .select('*')
    .eq('media_type', mediaType)
    .eq('normalized_title', normTitle)
    .eq('release_year', yearStr)
    .maybeSingle();

  if (cached) {
    return {
      imdbId: cached.imdb_id,
      poster: cached.poster_url,
      backdrop: cached.backdrop_url,
      plot: cached.plot,
      year: cached.release_year || null,
      genre: cached.genre,
      rating: cached.rating,
    };
  }

  // 2. Busca externa em IMDb Suggestion + Cinemeta + iTunes BR
  const cleanTitle = parsed.cleanTitle;
  let imdbId: string | null = null;
  let poster: string | null = null;
  let backdrop: string | null = null;
  let plot: string | null = null;
  let year: string | null = yearStr || null;
  let genre: string | null = null;
  let rating: string | null = null;

  try {
    const firstChar = normalizeText(cleanTitle).charAt(0) || 'a';
    const searchQuery = encodeURIComponent(cleanTitle.toLowerCase());
    const imdbUrl = `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${searchQuery}.json`;

    const imdbRes = await fetch(imdbUrl, { headers: { Accept: 'application/json' } });
    if (imdbRes.ok) {
      const imdbData = await imdbRes.json();
      const list = Array.isArray(imdbData?.d) ? imdbData.d : [];
      const match = list.find((item: any) => {
        if (!item?.id?.startsWith('tt')) return false;
        if (!isTitleMatch(cleanTitle, item.l || '')) return false;
        if (parsed.releaseYear && item.y && Math.abs(Number(item.y) - parsed.releaseYear) > 2) return false;
        return true;
      });

      if (match) {
        imdbId = match.id;
        year = match.y ? String(match.y) : year;
        if (match.i?.imageUrl) {
          poster = String(match.i.imageUrl).replace(/\._V1_.*\.jpg$/i, '._V1_SX500.jpg');
        }
      }
    }
  } catch {}

  if (imdbId) {
    try {
      const cmType = mediaType === 'series' ? 'series' : 'movie';
      const cmRes = await fetch(`https://v3-cinemeta.strem.io/meta/${cmType}/${imdbId}.json`);
      if (cmRes.ok) {
        const cmData = await cmRes.json();
        const meta = cmData?.meta;
        if (meta) {
          poster = meta.poster || poster;
          backdrop = meta.background || backdrop;
          plot = meta.description || plot;
          rating = meta.imdbRating ? String(meta.imdbRating) : rating;
          genre = Array.isArray(meta.genres) ? meta.genres.slice(0, 3).join(', ') : genre;
          year = meta.releaseInfo ? String(meta.releaseInfo).slice(0, 4) : year;
        }
      }
    } catch {}
  }

  // Fallback iTunes Brasil (sinopse em PT-BR e pôster em alta resolução)
  if (!poster || !plot) {
    try {
      const entity = mediaType === 'series' ? 'tvSeason' : 'movie';
      const itunesRes = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&country=BR&media=${mediaType === 'series' ? 'tvShow' : 'movie'}&entity=${entity}&limit=5`
      );
      if (itunesRes.ok) {
        const itunesData = await itunesRes.json();
        const results = Array.isArray(itunesData?.results) ? itunesData.results : [];
        const match = results.find((r: any) =>
          isTitleMatch(cleanTitle, r.trackName || r.collectionName || '')
        );
        if (match) {
          if (!poster && match.artworkUrl100) {
            poster = String(match.artworkUrl100).replace('100x100bb', '600x900bb');
          }
          if (!plot && match.longDescription) {
            plot = String(match.longDescription);
          }
          if (!genre && match.primaryGenreName) {
            genre = String(match.primaryGenreName);
          }
        }
      }
    } catch {}
  }

  if (!poster && !plot && !backdrop && !imdbId) {
    return null;
  }

  await db.from('media_metadata_cache').upsert(
    {
      media_type: mediaType,
      normalized_title: normTitle,
      release_year: yearStr,
      imdb_id: imdbId,
      poster_url: poster,
      backdrop_url: backdrop,
      plot,
      genre,
      rating,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'media_type,normalized_title,release_year' }
  );

  return { imdbId, poster, backdrop, plot, year, genre, rating };
}
