/**
 * Normalizadores centralizados de Categorias, Títulos, Versões e Séries IPTV
 */

export function normalizeText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanCategoryName(
  rawName: string,
  type: 'live' | 'movie' | 'series' = 'movie'
): { cleanName: string; normalizedName: string } {
  if (!rawName) {
    return { cleanName: 'Geral', normalizedName: 'geral' };
  }

  // Remove emojis/símbolos decorativos no começo (ex: "〽️ RUNTIME", "〽️Drama", "⭐ ")
  let clean = rawName
    .replace(/^[^\p{L}\p{N}\[\(]+/gu, '')
    .trim();

  // Remove prefixos redundantes ("Filmes |", "Séries -", "Canais :", "TV |")
  clean = clean.replace(/^(filmes?|movies?|séries?|series?|vod|canais?|tv|live)\s*(\||-|_|:|>|•|–|—)\s*/i, '');
  clean = clean.replace(/^\[(filmes?|séries?|series?|vod|tv|live)\]\s*/i, '');
  clean = clean.replace(/^\((filmes?|séries?|series?|vod|tv|live)\)\s*/i, '');
  clean = clean.replace(/^(filmes?|movies?|séries?|series?|vod)\s+/i, '');

  // Limpa símbolos soltos nas bordas
  clean = clean.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\)\]]+$/gu, '').trim();

  if (!clean) {
    clean = type === 'live' ? 'Canais' : 'Geral';
  }

  if (clean === clean.toUpperCase() && clean.length > 3 && !/^(24H|UHD|FHD|NBA|UFC|ESPN|HBO|MAX|TNT|SBT|MTV)$/i.test(clean)) {
    clean = clean
      .toLowerCase()
      .replace(/(?:^|\s)\S/g, (ch) => ch.toUpperCase());
  } else {
    clean = clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  const normalizedName = normalizeText(clean) || 'geral';
  return { cleanName: clean, normalizedName };
}

export interface ParsedMediaTitle {
  cleanTitle: string;
  normalizedTitle: string;
  releaseYear: number | null;
  qualityTag: string | null;
  audioTag: string | null;
  seasonEpisode: { season: number; episode: number; seriesBaseTitle: string } | null;
  is24h: boolean;
}

export function parseMediaTitle(rawTitle: string): ParsedMediaTitle {
  if (!rawTitle) {
    return {
      cleanTitle: 'Sem Título',
      normalizedTitle: 'sem titulo',
      releaseYear: null,
      qualityTag: null,
      audioTag: null,
      seasonEpisode: null,
      is24h: false,
    };
  }

  const raw = rawTitle.trim();
  const is24h = /\b24h\b/i.test(raw);

  // Detecta qualidade
  let qualityTag: string | null = null;
  if (/\b(4k|uhd|2160p)\b/i.test(raw)) qualityTag = '4K';
  else if (/\b(fhd|1080p)\b/i.test(raw)) qualityTag = 'FHD';
  else if (/\b(hd|720p)\b/i.test(raw)) qualityTag = 'HD';
  else if (/\b(sd|480p)\b/i.test(raw)) qualityTag = 'SD';

  // Detecta idioma/áudio
  let audioTag: string | null = null;
  if (/\b(dual|multi)\b/i.test(raw)) audioTag = 'DUAL';
  else if (/\b(leg|legendado|sub)\b/i.test(raw) || /\[L\]/i.test(raw)) audioTag = 'LEG';
  else if (/\b(dub|dublado|nacional)\b/i.test(raw)) audioTag = 'DUB';

  // Detecta padrão de episódio S01E03 / S01 E03 / T01E03 / 1x03
  let seasonEpisode: { season: number; episode: number; seriesBaseTitle: string } | null = null;
  const seMatch = raw.match(/^(.*?)\s*(?:[sStT](\d{1,2})\s*[eEpP](\d{1,3})|(\d{1,2})x(\d{1,3}))\b/);
  if (seMatch) {
    const season = Number(seMatch[2] || seMatch[4] || 1);
    const episode = Number(seMatch[3] || seMatch[5] || 1);
    const rawBase = (seMatch[1] || '').replace(/[-–—:|•]+$/, '').trim();
    if (rawBase.length >= 2) {
      seasonEpisode = {
        season,
        episode,
        seriesBaseTitle: cleanBaseTitleOnly(rawBase),
      };
    }
  }

  // Extrai ano (1900..2035)
  let releaseYear: number | null = null;
  const yearMatch = raw.match(/(?:\(|\b)(19\d{2}|20[0-3]\d)(?:\)|\b)/);
  if (yearMatch) {
    releaseYear = Number(yearMatch[1]);
  }

  const cleanTitle = cleanBaseTitleOnly(raw);
  const normalizedTitle = normalizeVersionKey(cleanTitle || raw);

  return {
    cleanTitle: cleanTitle || raw,
    normalizedTitle: normalizedTitle || normalizeText(raw),
    releaseYear,
    qualityTag,
    audioTag,
    seasonEpisode,
    is24h,
  };
}

function cleanBaseTitleOnly(input: string): string {
  let t = input.trim();
  // Remove prefixos tipo "|BR|", "4K -", "FILMES |" somente quando curtos (<=12 chars)
  t = t.replace(/^(?:\[[^\]]{1,12}\]|\([^\)]{1,12}\)|[A-Z0-9\s_|#]{1,10}[:|])\s*/i, '');
  // Remove ano entre parênteses e colchetes de tags
  t = t
    .replace(/\(\s*(19\d{2}|20[0-3]\d)\s*\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\b(4k|uhd|fhd|hd|sd|hevc|h265|x265|1080p|720p|480p|dublado|legendado|dub|leg|dual\s*audio|multi)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—:|•]+|[\s\-–—:|•]+$/g, '')
    .trim();
  return t || input.trim();
}

export function normalizeVersionKey(raw: string): string {
  if (!raw) return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\[.*?\]|\(.*?\)/g, ' ')
    .replace(/\b(4k|uhd|fhd|hd|sd|dual|dublado|legendado|leg|dub|nacional|pedido|pedidos|lancamento|lancamentos|hevc|h265)\b/gi, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeServerUrl(url: string): string {
  let clean = (url || '').trim();
  if (clean.startsWith('https://') && (clean.includes(':80/') || clean.endsWith(':80'))) {
    clean = clean.replace('https://', 'http://');
  }
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = 'http://' + clean;
  }
  return clean.replace(/\/+$/, '');
}
