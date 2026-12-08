import { getSupabaseAdmin } from '../lib/supabase';
import { cleanCategoryName, normalizeText, normalizeServerUrl, parseMediaTitle } from '../lib/normalizer';
import { classifyVodItemInstant } from './catalogClassifierEngine';

export interface IngestCategoryInput {
  external_id: string;
  media_type: 'live' | 'movie' | 'series';
  raw_name: string;
  sort_order: number;
}

export interface IngestLiveInput {
  stream_id: string;
  external_category_id: string;
  ext: string;
  name: string;
  logo_url: string | null;
  epg_channel_id: string | null;
  tv_archive: number;
  direct_url: string | null;
  sort_order: number;
}

export interface IngestMovieInput {
  stream_id: string;
  external_category_id: string;
  ext: string;
  raw_name: string;
  poster_url: string | null;
  genre?: string | null;
  rating: number | null;
  added_at: string | null;
  direct_url: string | null;
  sort_order: number;
}

export interface IngestSeriesInput {
  external_series_id: string;
  external_category_id: string;
  raw_name: string;
  poster_url: string | null;
  backdrop_url: string | null;
  plot: string | null;
  genre: string | null;
  cast_names: string | null;
  director: string | null;
  rating: number | null;
  youtube_trailer: string | null;
  last_modified: string | null;
  episodes_loaded: boolean;
  sort_order: number;
}

export interface IngestEpisodeInput {
  external_series_id: string;
  season_num: number;
  episode_num: number;
  stream_id: string;
  ext: string;
  title: string;
  thumbnail_url: string | null;
  duration_secs: number | null;
  duration_label: string | null;
  plot: string | null;
  rating: number | null;
  direct_url: string | null;
}

async function batchUpsert(table: string, rows: any[], onConflict: string, chunkSize = 800) {
  if (!rows.length) return;
  const db = getSupabaseAdmin();
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await db.from(table).upsert(chunk, { onConflict });
    if (error) {
      throw new Error(`Batch upsert error on ${table}: ${error.message}`);
    }
  }
}

/**
 * Pipeline unificado de persistência em massa no Supabase para Xtream, M3U e Push Híbrido
 */
export async function persistCatalogToSupabase(
  serverId: string,
  payload: {
    categories: IngestCategoryInput[];
    liveChannels: IngestLiveInput[];
    movies: IngestMovieInput[];
    seriesList: IngestSeriesInput[];
    episodes?: IngestEpisodeInput[];
  }
): Promise<{ live: number; movies: number; series: number }> {
  const db = getSupabaseAdmin();

  // 1. Upsert categorias deduplicadas + cria fallback automático caso algum item referencie category_id omitido pelo painel IPTV
  const catDedupe = new Map<string, any>();
  for (const c of payload.categories) {
    const { cleanName, normalizedName } = cleanCategoryName(c.raw_name, c.media_type);
    const key = `${c.media_type}:${c.external_id}`;
    if (!catDedupe.has(key)) {
      catDedupe.set(key, {
        server_id: serverId,
        external_id: String(c.external_id),
        media_type: c.media_type,
        raw_name: c.raw_name || cleanName,
        clean_name: cleanName,
        normalized_name: normalizedName,
        sort_order: c.sort_order,
      });
    }
  }

  // Busca mapa existente paginado em blocos de 1000 (contorna limite padrão de 1000 linhas do PostgREST)
  const fetchAllServerCategories = async () => {
    const all: any[] = [];
    let offset = 0;
    const pageSize = 1000;
    while (true) {
      const { data: page } = await db
        .from('categories')
        .select('id, media_type, external_id, raw_name')
        .eq('server_id', serverId)
        .range(offset, offset + pageSize - 1);
      if (!page || page.length === 0) break;
      all.push(...page);
      if (page.length < pageSize) break;
      offset += pageSize;
    }
    return all;
  };

  let existingCats = catDedupe.size === 0 ? await fetchAllServerCategories() : [];
  const knownKeys = new Set<string>([
    ...Array.from(catDedupe.keys()),
    ...existingCats.map((r: any) => `${r.media_type}:${r.external_id}`),
  ]);

  const ensureFallbackCat = (mediaType: 'live' | 'movie' | 'series', extId: string) => {
    const cleanExt = String(extId || '').trim();
    if (!cleanExt) return;
    const key = `${mediaType}:${cleanExt}`;
    if (!knownKeys.has(key)) {
      knownKeys.add(key);
      catDedupe.set(key, {
        server_id: serverId,
        external_id: cleanExt,
        media_type: mediaType,
        raw_name: 'Outras Categorias',
        clean_name: 'Outras Categorias',
        normalized_name: 'outras categorias',
        sort_order: 9999,
      });
    }
  };

  for (const ch of payload.liveChannels) ensureFallbackCat('live', ch.external_category_id);
  for (const mv of payload.movies) ensureFallbackCat('movie', mv.external_category_id);
  for (const sr of payload.seriesList) ensureFallbackCat('series', sr.external_category_id);

  await batchUpsert('categories', Array.from(catDedupe.values()), 'server_id,media_type,external_id', 500);

  const dbCategories = catDedupe.size > 0 ? await fetchAllServerCategories() : existingCats;

  const catUuidMap = new Map<string, string>();
  const catRawNameMap = new Map<string, string>();
  for (const row of dbCategories || []) {
    const mapKey = `${row.media_type}:${row.external_id}`;
    catUuidMap.set(mapKey, row.id);
    catRawNameMap.set(mapKey, row.raw_name || '');
  }

  // 2. Upsert Canais Ao Vivo
  const liveDedupe = new Map<string, any>();
  for (const ch of payload.liveChannels) {
    const parsed = parseMediaTitle(ch.name);
    liveDedupe.set(String(ch.stream_id), {
      server_id: serverId,
      category_id: catUuidMap.get(`live:${ch.external_category_id}`) || null,
      external_category_id: String(ch.external_category_id || ''),
      stream_id: String(ch.stream_id),
      ext: ch.ext || 'ts',
      name: ch.name,
      normalized_name: normalizeText(ch.name),
      logo_url: ch.logo_url || null,
      epg_channel_id: ch.epg_channel_id || null,
      is_24h: parsed.is24h,
      tv_archive: ch.tv_archive || 0,
      direct_url: ch.direct_url || null,
      sort_order: ch.sort_order,
    });
  }
  await batchUpsert('live_channels', Array.from(liveDedupe.values()), 'server_id,stream_id', 800);

  // 3. Upsert Filmes VOD (já com Camada 1 do Motor Inteligente em memória)
  const movieDedupe = new Map<string, any>();
  for (const mv of payload.movies) {
    const parsed = parseMediaTitle(mv.raw_name);
    const catKey = `movie:${mv.external_category_id}`;
    const instantClass = classifyVodItemInstant({
      categoryRawName: catRawNameMap.get(catKey) || '',
      rawTitle: mv.raw_name,
      rawGenre: mv.genre || null,
      qualityTag: parsed.qualityTag,
      audioTag: parsed.audioTag,
      parsedYear: parsed.releaseYear,
    });

    movieDedupe.set(String(mv.stream_id), {
      server_id: serverId,
      category_id: catUuidMap.get(catKey) || null,
      external_category_id: String(mv.external_category_id || ''),
      stream_id: String(mv.stream_id),
      ext: mv.ext || 'mp4',
      raw_name: mv.raw_name,
      title: parsed.cleanTitle,
      normalized_title: parsed.normalizedTitle,
      release_year: instantClass.releaseYear,
      quality_tag: parsed.qualityTag,
      audio_tag: parsed.audioTag,
      poster_url: mv.poster_url || null,
      genre: instantClass.genres.length > 0 ? instantClass.genres.join(', ') : null,
      genres: instantClass.genres,
      smart_categories: instantClass.smartCategories,
      is_adult: instantClass.isAdult,
      classification_status: instantClass.classificationStatus,
      rating: mv.rating !== null && !isNaN(Number(mv.rating)) ? Math.min(99.9, Math.max(0, Number(mv.rating))) : null,
      added_at: mv.added_at || null,
      direct_url: mv.direct_url || null,
      sort_order: mv.sort_order,
    });
  }
  await batchUpsert('vod_movies', Array.from(movieDedupe.values()), 'server_id,stream_id', 800);

  // 4. Upsert Séries (já com Camada 1 do Motor Inteligente em memória)
  const seriesDedupe = new Map<string, any>();
  for (const sr of payload.seriesList) {
    const parsed = parseMediaTitle(sr.raw_name);
    const catKey = `series:${sr.external_category_id}`;
    const instantClass = classifyVodItemInstant({
      categoryRawName: catRawNameMap.get(catKey) || '',
      rawTitle: sr.raw_name,
      rawGenre: sr.genre,
      qualityTag: parsed.qualityTag,
      audioTag: parsed.audioTag,
      parsedYear: parsed.releaseYear,
    });

    seriesDedupe.set(String(sr.external_series_id), {
      server_id: serverId,
      category_id: catUuidMap.get(catKey) || null,
      external_category_id: String(sr.external_category_id || ''),
      external_series_id: String(sr.external_series_id),
      raw_name: sr.raw_name,
      title: parsed.cleanTitle,
      normalized_title: parsed.normalizedTitle,
      release_year: instantClass.releaseYear,
      poster_url: sr.poster_url || null,
      backdrop_url: sr.backdrop_url || null,
      plot: sr.plot || null,
      genre: sr.genre || (instantClass.genres.length > 0 ? instantClass.genres.join(', ') : null),
      genres: instantClass.genres,
      smart_categories: instantClass.smartCategories,
      is_adult: instantClass.isAdult,
      classification_status: instantClass.classificationStatus,
      cast_names: sr.cast_names || null,
      director: sr.director || null,
      rating: sr.rating !== null && !isNaN(Number(sr.rating)) ? Math.min(99.9, Math.max(0, Number(sr.rating))) : null,
      youtube_trailer: sr.youtube_trailer || null,
      last_modified: sr.last_modified || null,
      episodes_loaded: sr.episodes_loaded,
      sort_order: sr.sort_order,
    });
  }
  await batchUpsert('series', Array.from(seriesDedupe.values()), 'server_id,external_series_id', 800);

  // 5. Upsert Episódios (quando já vêm da M3U ou em lote)
  if (payload.episodes && payload.episodes.length > 0) {
    const seriesUuidMap = new Map<string, string>();
    let offset = 0;
    const pageSize = 5000;
    while (true) {
      const { data: dbSeries } = await db
        .from('series')
        .select('id, external_series_id')
        .eq('server_id', serverId)
        .range(offset, offset + pageSize - 1);
      if (!dbSeries || dbSeries.length === 0) break;
      for (const s of dbSeries) {
        seriesUuidMap.set(String(s.external_series_id), s.id);
      }
      if (dbSeries.length < pageSize) break;
      offset += pageSize;
    }

    const epDedupe = new Map<string, any>();
    for (const ep of payload.episodes) {
      const seriesUuid = seriesUuidMap.get(String(ep.external_series_id));
      if (!seriesUuid) continue;
      const key = `${seriesUuid}:${ep.season_num}:${ep.episode_num}:${ep.stream_id}`;
      epDedupe.set(key, {
        series_id: seriesUuid,
        server_id: serverId,
        season_num: ep.season_num,
        episode_num: ep.episode_num,
        stream_id: String(ep.stream_id),
        ext: ep.ext || 'mp4',
        title: ep.title,
        thumbnail_url: ep.thumbnail_url || null,
        duration_secs: ep.duration_secs,
        duration_label: ep.duration_label,
        plot: ep.plot,
        rating: ep.rating,
        direct_url: ep.direct_url,
      });
    }
    await batchUpsert(
      'series_episodes',
      Array.from(epDedupe.values()),
      'series_id,season_num,episode_num,stream_id',
      800
    );
  }

  return {
    live: liveDedupe.size,
    movies: movieDedupe.size,
    series: seriesDedupe.size,
  };
}

/**
 * Motor M3U Streaming: lê e classifica Canais Ao Vivo, Filmes VOD e Séries + Episódios (ex: S01E03)
 */
export async function syncM3uPlaylistToSupabase(
  serverId: string,
  serverBaseUrl: string,
  m3uUrl: string,
  timeoutMs = 180000
): Promise<{ live: number; movies: number; series: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(m3uUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'IPTVSmartersPro/1.0.0 (Linux; Android; TV)',
        Accept: '*/*',
      },
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    throw new Error(`Falha de conexão ao baixar M3U: ${err?.message || 'Erro desconhecido'}`);
  }

  if (res.status === 403 || res.status === 451) {
    clearTimeout(timer);
    const blockedErr: any = new Error(`Servidor IPTV bloqueou IP de nuvem (HTTP ${res.status})`);
    blockedErr.code = 'IP_BLOCKED';
    throw blockedErr;
  }

  if (!res.ok || !res.body) {
    clearTimeout(timer);
    throw new Error(`Falha ao baixar lista M3U (HTTP ${res.status})`);
  }

  const normalizedServerOrigin = normalizeServerUrl(serverBaseUrl);
  const categoriesMap = new Map<string, IngestCategoryInput>();
  const liveChannels: IngestLiveInput[] = [];
  const movies: IngestMovieInput[] = [];
  const seriesMap = new Map<string, IngestSeriesInput>();
  const episodes: IngestEpisodeInput[] = [];

  let currentGroup = 'Geral';
  let currentName = '';
  let currentLogo = '';
  let currentEpgId = '';
  let autoIdCounter = 100000;
  let orderCounter = 1;

  const ensureCategory = (mediaType: 'live' | 'movie' | 'series', rawGroup: string): string => {
    const groupKey = `${mediaType}:${rawGroup.toLowerCase().trim() || 'geral'}`;
    let existing = categoriesMap.get(groupKey);
    if (!existing) {
      const extId = `m3u_${mediaType}_${categoriesMap.size + 1}`;
      existing = {
        external_id: extId,
        media_type: mediaType,
        raw_name: rawGroup || 'Geral',
        sort_order: categoriesMap.size + 1,
      };
      categoriesMap.set(groupKey, existing);
    }
    return existing.external_id;
  };

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;

    if (line.startsWith('#EXTINF:')) {
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      currentGroup = groupMatch && groupMatch[1].trim() ? groupMatch[1].trim() : 'Geral';

      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      currentLogo = logoMatch ? logoMatch[1].trim() : '';

      const epgMatch = line.match(/tvg-id="([^"]*)"/i);
      currentEpgId = epgMatch ? epgMatch[1].trim() : '';

      const nameAttrMatch = line.match(/tvg-name="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(',');
      const trailingName = commaIdx !== -1 ? line.substring(commaIdx + 1).trim() : '';
      currentName = trailingName || (nameAttrMatch ? nameAttrMatch[1].trim() : `Item ${autoIdCounter}`);
      return;
    }

    if (line.startsWith('http://') || line.startsWith('https://')) {
      const itemOrder = orderCounter++;
      const xtreamMatch = line.match(
        /^(https?:\/\/[^\/]+)(?:\/(live|movie|series))?\/([^\/]+)\/([^\/]+)\/([^\/\?.]+)(?:\.([a-zA-Z0-9]+))?/i
      );

      let urlOrigin = '';
      let urlKind: 'live' | 'movie' | 'series' | null = null;
      let streamId = String(autoIdCounter++);
      let ext = '';
      let isStandardServerPattern = false;

      if (xtreamMatch) {
        urlOrigin = normalizeServerUrl(xtreamMatch[1]);
        const rawKind = (xtreamMatch[2] || '').toLowerCase();
        urlKind = rawKind === 'movie' ? 'movie' : rawKind === 'series' ? 'series' : 'live';
        streamId = xtreamMatch[5];
        ext = (xtreamMatch[6] || '').toLowerCase();
        isStandardServerPattern = urlOrigin === normalizedServerOrigin;
      } else {
        const extMatch = line.match(/\.([a-zA-Z0-9]{2,4})(?:\?|$)/);
        ext = extMatch ? extMatch[1].toLowerCase() : '';
      }

      const parsedTitle = parseMediaTitle(currentName);
      const directUrl = isStandardServerPattern ? null : line;

      // Regra 1: Série (URL /series/ OU título com S01E03 + arquivo de vídeo)
      if (urlKind === 'series' || (parsedTitle.seasonEpisode && /\.(mp4|mkv|avi|m3u8)$/i.test(line))) {
        const se = parsedTitle.seasonEpisode || {
          season: 1,
          episode: 1,
          seriesBaseTitle: parsedTitle.cleanTitle,
        };
        const seriesNormKey = normalizeText(se.seriesBaseTitle) || `serie_${streamId}`;
        const externalSeriesId = `m3u_ser_${seriesNormKey.replace(/\s+/g, '_')}`;
        const extCatId = ensureCategory('series', currentGroup);

        if (!seriesMap.has(externalSeriesId)) {
          // Se o logo tiver w227_and_h127 (miniatura horizontal de episódio TMDB), deixamos poster_url null para o MetadataEngine buscar o pôster vertical oficial!
          const isHorizontalStill = /w227_and_h127|w300_and_h169|w500_and_h282/i.test(currentLogo);
          seriesMap.set(externalSeriesId, {
            external_series_id: externalSeriesId,
            external_category_id: extCatId,
            raw_name: se.seriesBaseTitle,
            poster_url: isHorizontalStill ? null : currentLogo || null,
            backdrop_url: isHorizontalStill ? currentLogo : null,
            plot: null,
            genre: currentGroup,
            cast_names: null,
            director: null,
            rating: null,
            youtube_trailer: null,
            last_modified: null,
            episodes_loaded: true,
            sort_order: itemOrder,
          });
        }

        episodes.push({
          external_series_id: externalSeriesId,
          season_num: se.season,
          episode_num: se.episode,
          stream_id: streamId,
          ext: ext || 'mp4',
          title: currentName,
          thumbnail_url: currentLogo || null,
          duration_secs: null,
          duration_label: null,
          plot: null,
          rating: null,
          direct_url: directUrl,
        });
      }
      // Regra 2: Filme VOD (URL /movie/ OU extensão mp4/mkv/avi sem SxxExx)
      else if (urlKind === 'movie' || (!urlKind && /\.(mp4|mkv|avi)$/i.test(line))) {
        const extCatId = ensureCategory('movie', currentGroup);
        movies.push({
          stream_id: streamId,
          external_category_id: extCatId,
          ext: ext || 'mp4',
          raw_name: currentName,
          poster_url: currentLogo || null,
          rating: null,
          added_at: null,
          direct_url: directUrl,
          sort_order: itemOrder,
        });
      }
      // Regra 3: Canal Ao Vivo (ex: /{user}/{pass}/313891.ts ou .m3u8)
      else {
        const extCatId = ensureCategory('live', currentGroup);
        liveChannels.push({
          stream_id: streamId,
          external_category_id: extCatId,
          ext: ext || 'ts',
          name: currentName,
          logo_url: currentLogo || null,
          epg_channel_id: currentEpgId || null,
          tv_archive: 0,
          direct_url: directUrl,
          sort_order: itemOrder,
        });
      }

      currentName = '';
      currentLogo = '';
      currentEpgId = '';
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const l of lines) {
        processLine(l);
      }
    }
    if (buffer.trim()) {
      processLine(buffer);
    }
  } finally {
    clearTimeout(timer);
  }

  return persistCatalogToSupabase(serverId, {
    categories: Array.from(categoriesMap.values()),
    liveChannels,
    movies,
    seriesList: Array.from(seriesMap.values()),
    episodes,
  });
}
