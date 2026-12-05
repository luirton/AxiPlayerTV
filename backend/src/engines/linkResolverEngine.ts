import { normalizeServerUrl } from '../lib/normalizer';

export interface ResolvedIptvLink {
  isValid: boolean;
  type: 'xtream_extracted' | 'm3u_direct' | 'unknown';
  serverUrl: string;
  username?: string;
  password?: string;
  originalUrl: string;
  resolvedUrl: string;
}

export function parseRawIptvLink(rawInput: string): Omit<ResolvedIptvLink, 'resolvedUrl'> {
  const cleanUrl = (rawInput || '').trim();
  if (!cleanUrl) {
    return { isValid: false, type: 'unknown', serverUrl: '', originalUrl: cleanUrl };
  }

  let urlToParse = cleanUrl;
  if (!/^https?:\/\//i.test(urlToParse)) {
    urlToParse = 'http://' + urlToParse;
  }

  try {
    const parsed = new URL(urlToParse);
    const origin = normalizeServerUrl(`${parsed.protocol}//${parsed.host}`);

    // Caso 1: Query params ?username=...&password=... (get.php, player_api.php, etc.)
    const qUser = parsed.searchParams.get('username');
    const qPass = parsed.searchParams.get('password');
    if (qUser && qPass) {
      return {
        isValid: true,
        type: 'xtream_extracted',
        serverUrl: origin,
        username: decodeURIComponent(qUser).trim(),
        password: decodeURIComponent(qPass).trim(),
        originalUrl: cleanUrl,
      };
    }

    // Caso 2: Path /(live|movie|series)/user/pass/... ou /user/pass/12345.ts
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 3) {
      const firstLower = segments[0].toLowerCase();
      if (['live', 'movie', 'series'].includes(firstLower) && segments.length >= 3) {
        return {
          isValid: true,
          type: 'xtream_extracted',
          serverUrl: origin,
          username: decodeURIComponent(segments[1]).trim(),
          password: decodeURIComponent(segments[2]).trim(),
          originalUrl: cleanUrl,
        };
      }
      if (!firstLower.endsWith('.php') && !firstLower.endsWith('.m3u') && !firstLower.endsWith('.m3u8')) {
        return {
          isValid: true,
          type: 'xtream_extracted',
          serverUrl: origin,
          username: decodeURIComponent(segments[0]).trim(),
          password: decodeURIComponent(segments[1]).trim(),
          originalUrl: cleanUrl,
        };
      }
    }

    // Caso 3: Link M3U direto ou encurtador
    return {
      isValid: true,
      type: 'm3u_direct',
      serverUrl: origin,
      originalUrl: cleanUrl,
    };
  } catch {
    return { isValid: false, type: 'unknown', serverUrl: '', originalUrl: cleanUrl };
  }
}

/**
 * Segue redirecionamentos HTTP 301/302 (links curtos como bit.ly, /p/, tinyurl)
 * cancelando imediatamente o download do corpo assim que obtém a URL final resolvida.
 */
export async function resolveIptvLinkWithRedirects(rawInput: string): Promise<ResolvedIptvLink> {
  const initial = parseRawIptvLink(rawInput);
  if (!initial.isValid) {
    return { ...initial, resolvedUrl: rawInput };
  }

  if (initial.type === 'xtream_extracted') {
    return { ...initial, resolvedUrl: initial.originalUrl };
  }

  let targetUrl = initial.originalUrl.trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = 'http://' + targetUrl;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'IPTVSmartersPro/1.0.0 (Linux; Android; TV)',
        Accept: '*/*',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    const finalUrl = res.url || targetUrl;
    // Aborta leitura do body para não baixar dezenas de MB à toa nesta etapa
    try {
      await res.body?.cancel();
    } catch {}

    if (finalUrl && finalUrl !== targetUrl) {
      const reparsed = parseRawIptvLink(finalUrl);
      if (reparsed.isValid) {
        return { ...reparsed, originalUrl: rawInput, resolvedUrl: finalUrl };
      }
    }
    return { ...initial, resolvedUrl: finalUrl };
  } catch {
    clearTimeout(timer);
    return { ...initial, resolvedUrl: targetUrl };
  }
}
