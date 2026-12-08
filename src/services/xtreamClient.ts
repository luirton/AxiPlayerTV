import AsyncStorage from '@react-native-async-storage/async-storage';
import { storage } from './storage';
import { backendApi } from './backendApi';
import {
  XtreamAuthResponse,
  IptvCategory,
  LiveChannel,
  LivePlaylistGroup,
  VodCatalogFacets,
  VodMovie,
  SeriesItem,
  SeriesInfoResponse,
  EpgProgram,
} from '../types/iptv';
import { parseRawEpgItem } from './epgParser';
import { fetchAndParseM3u, ParsedM3uResult } from './m3uParser';

export class XtreamClient {
  private serverUrl: string;
  private username: string;
  private password?: string;

  // Mapa em memória de URLs diretas pré-resolvidas por servidor/conta no modo Multi-Servidor Unificado
  private static directStreamMap = new Map<string, string>();
  private static seriesUuidMap = new Map<string, string>();
  private static m3uMemoryCache = new Map<string, ParsedM3uResult>();

  private static normalizeSearchText(str: string): string {
    return (str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private static toSafeAccountStreamId(accIdx: number, rawId: number | string): number {
    const num = Number(rawId);
    if (!isNaN(num) && num > 0 && accIdx === 0) return num;
    if (!isNaN(num) && num > 0) return accIdx * 100000000 + num;
    let hash = 0;
    const s = `${accIdx}:${String(rawId)}`;
    for (let i = 0; i < s.length; i++) {
      hash = (hash << 5) - hash + s.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash) || 1;
  }

  public static registerDirectStream(
    type: 'live' | 'movie' | 'series',
    id: string | number,
    directUrl?: string | null
  ): void {
    if (directUrl && /^https?:\/\//i.test(directUrl)) {
      XtreamClient.directStreamMap.set(`${type}:${String(id)}`, directUrl);
    }
  }

  constructor(serverUrl: string, username: string, password?: string) {
    this.serverUrl = this.normalizeUrl(serverUrl);
    this.username = username.trim();
    this.password = password?.trim();
  }

  public getServerUrl(): string {
    return this.serverUrl;
  }

  public setCredentials(serverUrl: string, username: string, password?: string): void {
    this.serverUrl = this.normalizeUrl(serverUrl);
    this.username = username.trim();
    this.password = password?.trim();
  }

  public getStreamUrl(streamId: string | number, type: 'live' | 'movie' | 'series', containerExtension: string = 'mp4'): string {
    const id = Number(streamId);
    if (type === 'live') {
      return this.getLiveStreamUrl(id, 'm3u8');
    }
    if (type === 'movie') {
      return this.getMovieStreamUrl(id, containerExtension);
    }
    return this.getEpisodeStreamUrl(streamId, containerExtension);
  }

  private normalizeUrl(url: string): string {
    let clean = (url || '').trim();
    if (!clean) return '';

    if (clean.startsWith('https://') && (clean.includes(':80/') || clean.endsWith(':80'))) {
      clean = clean.replace('https://', 'http://');
    }

    if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
      clean = 'http://' + clean;
    }
    return clean.replace(/\/+$/, '');
  }

  private getBaseApiUrl(): string {
    const encodedUser = encodeURIComponent(this.username);
    const encodedPass = this.password ? encodeURIComponent(this.password) : '';
    return `${this.serverUrl}/player_api.php?username=${encodedUser}&password=${encodedPass}`;
  }

  private static apiCache = new Map<string, { data: any; timestamp: number }>();

  private static getCacheKey(url: string): string {
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
      hash = ((hash << 5) - hash) + url.charCodeAt(i);
      hash |= 0;
    }
    return `@axi_playlist_cache_${Math.abs(hash)}`;
  }

  public static async clearPersistentCache(): Promise<void> {
    XtreamClient.apiCache.clear();
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const playlistKeys = allKeys.filter((k) => k.startsWith('@axi_playlist_cache_'));
      if (playlistKeys.length > 0) {
        await AsyncStorage.multiRemove(playlistKeys);
      }
    } catch (e) {
      console.warn('Erro ao limpar cache persistente da lista IPTV:', e);
    }
  }

  public static clearCache(): void {
    XtreamClient.apiCache.clear();
    XtreamClient.m3uMemoryCache.clear();
    XtreamClient.clearPersistentCache().catch(() => {});
  }

  private async fetchJson<T>(url: string, timeoutMs: number = 20000): Promise<T> {
    const isPlaylistAction =
      url.includes('action=get_live_categories') ||
      url.includes('action=get_vod_categories') ||
      url.includes('action=get_series_categories') ||
      url.includes('action=get_live_streams') ||
      url.includes('action=get_vod_streams') ||
      url.includes('action=get_series');

    const cacheKey = XtreamClient.getCacheKey(url);

    const memCached = XtreamClient.apiCache.get(url);
    if (memCached) {
      if (isPlaylistAction) {
        const isDue = await storage.isPlaylistReloadDue().catch(() => false);
        if (!isDue) {
          return memCached.data as T;
        }
      } else if (Date.now() - memCached.timestamp < 10 * 60 * 1000) {
        return memCached.data as T;
      }
    }

    let persistentData: T | null = null;
    if (isPlaylistAction) {
      try {
        const rawJson = await AsyncStorage.getItem(cacheKey);
        if (rawJson) {
          const parsed = JSON.parse(rawJson);
          if (parsed && parsed.data) {
            persistentData = parsed.data as T;
            XtreamClient.apiCache.set(url, { data: persistentData, timestamp: parsed.timestamp || Date.now() });
            const isDue = await storage.isPlaylistReloadDue().catch(() => false);
            if (!isDue) {
              return persistentData;
            }
          }
        }
      } catch (err) {
        console.warn('Falha ao ler cache persistente da lista IPTV:', err);
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers: Record<string, string> = {
      'User-Agent': 'IPTVSmartersPro/1.0.0 (Linux; Android; Mobile; Exoplayer)',
      Accept: '*/*',
      'Cache-Control': 'no-cache',
    };

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        if (persistentData) {
          return persistentData;
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error('Acesso negado pelo servidor (403/401). Verifique usuário, senha ou validade da lista.');
        }
        if (response.status === 404) {
          throw new Error('Ponto de API não encontrado (404). Verifique o DNS/URL do servidor.');
        }
        throw new Error(`Servidor retornou erro HTTP ${response.status} (${response.statusText || 'Erro no servidor'})`);
      }

      const text = await response.text();
      if (!text || text.trim() === '') {
        return (persistentData || ([] as unknown as T)) as T;
      }

      try {
        const parsed = JSON.parse(text) as T;
        XtreamClient.apiCache.set(url, { data: parsed, timestamp: Date.now() });

        if (isPlaylistAction && parsed) {
          AsyncStorage.setItem(
            cacheKey,
            JSON.stringify({ data: parsed, timestamp: Date.now() })
          ).catch(() => {});
        }

        return parsed;
      } catch {
        if (persistentData) return persistentData;
        if (text.includes('<html') || text.includes('<!DOCTYPE') || text.includes('<head')) {
          throw new Error('O servidor respondeu com uma página web (HTML) em vez de dados JSON. Verifique a URL e porta do provedor.');
        }
        throw new Error(`Dados inválidos recebidos do provedor IPTV: ${text.slice(0, 100)}...`);
      }
    } catch (err: any) {
      clearTimeout(timer);

      if (persistentData) {
        return persistentData;
      }

      const isSslError =
        err?.message?.includes('SSL') ||
        err?.message?.includes('TLS') ||
        err?.message?.includes('packet header') ||
        err?.message?.includes('handshake');

      if (isSslError && url.startsWith('https://')) {
        const httpUrl = url.replace('https://', 'http://');
        this.serverUrl = this.serverUrl.replace('https://', 'http://');
        return this.fetchJson<T>(httpUrl, timeoutMs);
      }

      if (err.name === 'AbortError') {
        throw new Error('Tempo limite de conexão esgotado (Timeout). O servidor IPTV demorou muito para responder.');
      }
      throw err;
    }
  }

  public async authenticate(): Promise<XtreamAuthResponse> {
    const url = this.getBaseApiUrl();
    const data = await this.fetchJson<any>(url, 15000);

    if (!data || typeof data !== 'object') {
      throw new Error('Resposta de autenticação vazia ou inválida.');
    }

    if (!data.user_info || data.user_info.auth === 0 || data.user_info.status !== 'Active') {
      const msg = data.user_info?.message || 'Usuário ou senha inválidos ou conta inativa/expirada.';
      throw new Error(msg);
    }
    return data as XtreamAuthResponse;
  }

  public async fetchDirectLiveCategories(): Promise<IptvCategory[]> {
    const url = `${this.getBaseApiUrl()}&action=get_live_categories`;
    const res = await this.fetchJson<any>(url, 12000);
    return Array.isArray(res) ? res : [];
  }

  public async fetchDirectLiveStreams(rawCategoryId?: string): Promise<LiveChannel[]> {
    let url = `${this.getBaseApiUrl()}&action=get_live_streams`;
    const isAll = !rawCategoryId || rawCategoryId === 'all';
    if (!isAll) {
      url += `&category_id=${encodeURIComponent(rawCategoryId)}`;
    }
    const timeout = isAll ? 45000 : 12000;
    try {
      const res = await this.fetchJson<any>(url, timeout);
      return Array.isArray(res) ? res : [];
    } catch (e) {
      if (isAll) return [];
      throw e;
    }
  }

  private static async getResolvedEnabledAccounts() {
    const [savedList, activeAcc] = await Promise.all([
      storage.getAccounts().catch(() => []),
      storage.getActiveAccount().catch(() => null),
    ]);

    const enabled = (savedList || []).filter((a) => a.isEnabledInUnified !== false);
    if (enabled.length === 0 && activeAcc) {
      return [activeAcc];
    }
    if (activeAcc && !enabled.some((a) => a.id === activeAcc.id)) {
      return [activeAcc, ...enabled];
    }
    // Mantém a conta ativa na primeira posição se existir
    if (activeAcc) {
      const idx = enabled.findIndex((a) => a.id === activeAcc.id);
      if (idx > 0) {
        const copy = [...enabled];
        const [picked] = copy.splice(idx, 1);
        copy.unshift(picked);
        return copy;
      }
    }
    return enabled;
  }

  private static async getCachedM3u(url: string): Promise<ParsedM3uResult> {
    const cached = XtreamClient.m3uMemoryCache.get(url);
    if (cached) return cached;
    const parsed = await fetchAndParseM3u(url, 25000);
    XtreamClient.m3uMemoryCache.set(url, parsed);
    return parsed;
  }

  /**
   * Retorna as categorias de TV Ao Vivo agrupadas por Lista IPTV (Clica e Expande -> Categorias -> Canais)
   */
  public async getLivePlaylistGroups(): Promise<LivePlaylistGroup[]> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudGroups = await backendApi.getLivePlaylistGroups();
        if (cloudGroups && cloudGroups.length > 0) {
          return cloudGroups;
        }
      }
    } catch {}

    // Fallback / Modo Direto Multi-Lista usando todas as contas IPTV salvas localmente
    const accounts = await XtreamClient.getResolvedEnabledAccounts();
    if (accounts.length === 0 && this.serverUrl && this.username) {
      const directCats = await this.fetchDirectLiveCategories().catch(() => []);
      return [
        {
          playlistId: 'default_active',
          playlistName: 'Minha Lista IPTV',
          categories: directCats.map((c) => ({
            category_id: `local:0::default_active::${c.category_id}`,
            raw_category_id: String(c.category_id),
            category_name: c.category_name,
            playlist_id: 'default_active',
            playlist_name: 'Minha Lista IPTV',
          })),
        },
      ];
    }

    const groupResults = await Promise.all(
      accounts.map(async (acc, accIdx): Promise<LivePlaylistGroup | null> => {
        const playlistName = acc.name || acc.username || `Lista IPTV ${accIdx + 1}`;
        try {
          if (acc.isM3u && acc.m3uUrl) {
            const m3u = await XtreamClient.getCachedM3u(acc.m3uUrl);
            for (const ch of m3u.channels) {
              const safeId = XtreamClient.toSafeAccountStreamId(accIdx, ch.stream_id);
              if (ch.direct_source) {
                XtreamClient.registerDirectStream('live', safeId, ch.direct_source);
              }
            }
            if (m3u.categories.length === 0) return null;
            return {
              playlistId: acc.id,
              playlistName,
              categories: m3u.categories.map((c) => ({
                category_id: `local:${accIdx}::${acc.id}::${c.category_id}`,
                raw_category_id: String(c.category_id),
                category_name: c.category_name,
                playlist_id: acc.id,
                playlist_name: playlistName,
              })),
            };
          }

          const client = new XtreamClient(acc.serverUrl, acc.username, acc.password || '');
          const cats = await client.fetchDirectLiveCategories();
          if (!cats || cats.length === 0) return null;

          return {
            playlistId: acc.id,
            playlistName,
            categories: cats.map((c) => ({
              category_id: `local:${accIdx}::${acc.id}::${c.category_id}`,
              raw_category_id: String(c.category_id),
              category_name: c.category_name,
              playlist_id: acc.id,
              playlist_name: playlistName,
            })),
          };
        } catch {
          return null;
        }
      })
    );

    return groupResults.filter((g): g is LivePlaylistGroup => Boolean(g && g.categories.length > 0));
  }

  /**
   * Busca rápida de canais ao vivo em todas as listas IPTV habilitadas
   */
  public async searchLiveChannelsAcrossPlaylists(query: string): Promise<LiveChannel[]> {
    const trimmed = (query || '').trim();
    if (trimmed.length < 2) return [];

    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudChannels = await backendApi.searchLiveChannels(trimmed, 200);
        if (cloudChannels && cloudChannels.length > 0) {
          for (const ch of cloudChannels) {
            if (ch.direct_source) {
              XtreamClient.registerDirectStream('live', ch.stream_id, ch.direct_source);
            }
          }
          return cloudChannels;
        }
      }
    } catch {}

    const normQuery = XtreamClient.normalizeSearchText(trimmed);
    const accounts = await XtreamClient.getResolvedEnabledAccounts();
    const multiAccount = accounts.length > 1;

    const perAccountMatches = await Promise.all(
      accounts.map(async (acc, accIdx): Promise<LiveChannel[]> => {
        const playlistName = acc.name || acc.username || `Lista ${accIdx + 1}`;
        try {
          if (acc.isM3u && acc.m3uUrl) {
            const m3u = await XtreamClient.getCachedM3u(acc.m3uUrl);
            return m3u.channels
              .filter((ch) => XtreamClient.normalizeSearchText(ch.name).includes(normQuery))
              .slice(0, 100)
              .map((ch) => {
                const safeId = XtreamClient.toSafeAccountStreamId(accIdx, ch.stream_id);
                if (ch.direct_source) {
                  XtreamClient.registerDirectStream('live', safeId, ch.direct_source);
                }
                return {
                  ...ch,
                  stream_id: safeId,
                  raw_stream_id: ch.stream_id,
                  name: multiAccount ? `${ch.name} [${playlistName}]` : ch.name,
                  playlist_id: acc.id,
                  playlist_name: playlistName,
                  category_id: `local:${accIdx}::${acc.id}::${ch.category_id}`,
                };
              });
          }

          const client = new XtreamClient(acc.serverUrl, acc.username, acc.password || '');
          const streams = await client.fetchDirectLiveStreams('all');
          return streams
            .filter((ch) => XtreamClient.normalizeSearchText(ch.name).includes(normQuery))
            .slice(0, 100)
            .map((ch) => {
              const safeId = XtreamClient.toSafeAccountStreamId(accIdx, ch.stream_id);
              const directUrl = `${client.getServerUrl()}/live/${encodeURIComponent(acc.username)}/${encodeURIComponent(acc.password || '')}/${ch.stream_id}.m3u8`;
              XtreamClient.registerDirectStream('live', safeId, directUrl);
              return {
                ...ch,
                stream_id: safeId,
                raw_stream_id: ch.stream_id,
                name: multiAccount ? `${ch.name} [${playlistName}]` : ch.name,
                playlist_id: acc.id,
                playlist_name: playlistName,
                category_id: `local:${accIdx}::${acc.id}::${ch.category_id}`,
                direct_source: directUrl,
              };
            });
        } catch {
          return [];
        }
      })
    );

    return perAccountMatches.flat().slice(0, 200);
  }

  public async getLiveCategories(): Promise<IptvCategory[]> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudCats = await backendApi.getCategories('live');
        if (cloudCats.length > 0) return cloudCats;
      }
    } catch {}

    return this.fetchDirectLiveCategories();
  }

  public async getLiveStreams(categoryId?: string): Promise<LiveChannel[]> {
    if (categoryId && categoryId.startsWith('local:')) {
      const payload = categoryId.slice(6);
      const [accIdxStr, accId, ...rest] = payload.split('::');
      const rawCatId = rest.join('::');
      const accIdx = Math.max(0, Number(accIdxStr) || 0);
      const accounts = await XtreamClient.getResolvedEnabledAccounts();
      const targetAcc = accounts.find((a) => a.id === accId) || accounts[accIdx];

      if (targetAcc) {
        const playlistName = targetAcc.name || targetAcc.username || 'Lista IPTV';
        if (targetAcc.isM3u && targetAcc.m3uUrl) {
          const m3u = await XtreamClient.getCachedM3u(targetAcc.m3uUrl);
          return m3u.channels
            .filter((ch) => !rawCatId || rawCatId === 'all' || String(ch.category_id) === String(rawCatId))
            .map((ch) => {
              const safeId = XtreamClient.toSafeAccountStreamId(accIdx, ch.stream_id);
              if (ch.direct_source) {
                XtreamClient.registerDirectStream('live', safeId, ch.direct_source);
              }
              return {
                ...ch,
                stream_id: safeId,
                raw_stream_id: ch.stream_id,
                playlist_id: targetAcc.id,
                playlist_name: playlistName,
                category_id: categoryId,
              };
            });
        }

        const client = new XtreamClient(targetAcc.serverUrl, targetAcc.username, targetAcc.password || '');
        const list = await client.fetchDirectLiveStreams(rawCatId);
        return list.map((ch) => {
          const safeId = XtreamClient.toSafeAccountStreamId(accIdx, ch.stream_id);
          const directUrl = `${client.getServerUrl()}/live/${encodeURIComponent(targetAcc.username)}/${encodeURIComponent(targetAcc.password || '')}/${ch.stream_id}.m3u8`;
          XtreamClient.registerDirectStream('live', safeId, directUrl);
          return {
            ...ch,
            stream_id: safeId,
            raw_stream_id: ch.stream_id,
            playlist_id: targetAcc.id,
            playlist_name: playlistName,
            category_id: categoryId,
            direct_source: directUrl,
          };
        });
      }
    }

    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudChannels = await backendApi.getLiveStreams(categoryId);
        if (cloudChannels.length > 0) {
          for (const ch of cloudChannels) {
            if (ch.direct_source) {
              XtreamClient.registerDirectStream('live', ch.stream_id, ch.direct_source);
            }
          }
          return cloudChannels;
        }
      }
    } catch {}

    let url = `${this.getBaseApiUrl()}&action=get_live_streams`;
    const isAll = !categoryId || categoryId === 'all' || categoryId.startsWith('norm:') || categoryId.startsWith('acc:');
    if (!isAll) {
      url += `&category_id=${encodeURIComponent(categoryId)}`;
    }
    const timeout = isAll ? 45000 : 12000;
    try {
      const res = await this.fetchJson<any>(url, timeout);
      return Array.isArray(res) ? res : [];
    } catch (e) {
      if (isAll) return [];
      throw e;
    }
  }

  public async getVodFacets(type: 'movie' | 'series'): Promise<VodCatalogFacets> {
    try {
      let session = await backendApi.getSessionToken();
      if (!session) {
        const active = await storage.getActiveAccount().catch(() => null);
        if (active) {
          await backendApi.ensureSessionForAccount(active).catch(() => false);
          session = await backendApi.getSessionToken();
        }
      }
      if (session) {
        return await backendApi.getVodFacets(type);
      }
    } catch (err) {
      console.warn(`[XtreamClient] Erro ao consultar facetas de ${type} no servidor:`, err);
    }

    const rawCats = type === 'movie' ? await this.getVodCategories() : await this.getSeriesCategories();
    return {
      categories: rawCats,
      smartCategories: [],
      genres: [],
      years: [],
    };
  }

  public async getVodStreamsFiltered(params: {
    categoryId?: string;
    genres?: string[];
    year?: string;
    sort?: 'default' | 'asc' | 'desc' | 'year_desc';
  }): Promise<VodMovie[]> {
    const { categoryId, genres = [], year = '', sort = 'default' } = params;

    let session = await backendApi.getSessionToken();
    if (!session) {
      const active = await storage.getActiveAccount().catch(() => null);
      if (active) {
        await backendApi.ensureSessionForAccount(active).catch(() => false);
        session = await backendApi.getSessionToken();
      }
    }

    if (session) {
      const cloudMovies = await backendApi.getMovies(categoryId, sort, { genres, year });
      for (const mv of cloudMovies) {
        if (mv.direct_source) {
          XtreamClient.registerDirectStream('movie', mv.stream_id, mv.direct_source);
        }
      }
      return cloudMovies;
    }

    return this.getVodStreams(categoryId);
  }

  public async getSeriesFiltered(params: {
    categoryId?: string;
    genres?: string[];
    year?: string;
    sort?: 'default' | 'asc' | 'desc' | 'year_desc';
  }): Promise<SeriesItem[]> {
    const { categoryId, genres = [], year = '', sort = 'default' } = params;

    let session = await backendApi.getSessionToken();
    if (!session) {
      const active = await storage.getActiveAccount().catch(() => null);
      if (active) {
        await backendApi.ensureSessionForAccount(active).catch(() => false);
        session = await backendApi.getSessionToken();
      }
    }

    if (session) {
      const cloudSeries = await backendApi.getSeries(categoryId, sort, { genres, year });
      for (const sr of cloudSeries as any[]) {
        if (sr.series_uuid) {
          XtreamClient.seriesUuidMap.set(String(sr.series_id), sr.series_uuid);
        }
      }
      return cloudSeries;
    }

    return this.getSeries(categoryId);
  }

  public async getVodCategories(): Promise<IptvCategory[]> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudCats = await backendApi.getCategories('movie');
        if (cloudCats.length > 0) return cloudCats;
      }
    } catch {}

    const url = `${this.getBaseApiUrl()}&action=get_vod_categories`;
    const res = await this.fetchJson<any>(url, 12000);
    return Array.isArray(res) ? res : [];
  }

  public async getVodStreams(categoryId?: string): Promise<VodMovie[]> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudMovies = await backendApi.getMovies(categoryId);
        if (cloudMovies.length > 0) {
          for (const mv of cloudMovies) {
            if (mv.direct_source) {
              XtreamClient.registerDirectStream('movie', mv.stream_id, mv.direct_source);
            }
          }
          return cloudMovies;
        }
      }
    } catch {}

    let url = `${this.getBaseApiUrl()}&action=get_vod_streams`;
    const isAll = !categoryId || categoryId === 'all' || categoryId.startsWith('norm:');
    if (!isAll) {
      url += `&category_id=${encodeURIComponent(categoryId)}`;
      const res = await this.fetchJson<any>(url, 15000);
      return Array.isArray(res) ? res : [];
    }

    try {
      const res = await this.fetchJson<any>(url, 30000);
      if (Array.isArray(res) && res.length > 0) {
        return res;
      }
    } catch {}

    try {
      const cats = await this.getVodCategories();
      if (cats && cats.length > 0) {
        const topCats = cats.filter((c) => !c.category_id.startsWith('norm:')).slice(0, 5);
        const promises = topCats.map((cat) =>
          this.fetchJson<any>(`${this.getBaseApiUrl()}&action=get_vod_streams&category_id=${encodeURIComponent(cat.category_id)}`, 12000)
            .catch(() => [])
        );
        const results = await Promise.all(promises);
        const merged: VodMovie[] = [];
        const seenIds = new Set<number>();
        for (const list of results) {
          if (Array.isArray(list)) {
            for (const item of list) {
              if (item && item.stream_id && !seenIds.has(item.stream_id)) {
                seenIds.add(item.stream_id);
                merged.push(item);
              }
            }
          }
        }
        if (merged.length > 0) return merged;
      }
    } catch {}

    return [];
  }

  public async getVodInfo(vodId: number): Promise<any> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloud = await backendApi.getMovieVersionsAndInfo(vodId);
        if (cloud.movieInfo) {
          if (cloud.movieInfo.movie_data?.direct_source) {
            XtreamClient.registerDirectStream('movie', vodId, cloud.movieInfo.movie_data.direct_source);
          }
          return cloud.movieInfo;
        }
      }
    } catch {}

    const url = `${this.getBaseApiUrl()}&action=get_vod_info&vod_id=${vodId}`;
    return this.fetchJson<any>(url, 12000);
  }

  public async getSeriesCategories(): Promise<IptvCategory[]> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudCats = await backendApi.getCategories('series');
        if (cloudCats.length > 0) return cloudCats;
      }
    } catch {}

    const url = `${this.getBaseApiUrl()}&action=get_series_categories`;
    const res = await this.fetchJson<any>(url, 12000);
    return Array.isArray(res) ? res : [];
  }

  public async getSeries(categoryId?: string): Promise<SeriesItem[]> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudSeries = await backendApi.getSeries(categoryId);
        if (cloudSeries.length > 0) {
          for (const sr of cloudSeries as any[]) {
            if (sr.series_uuid) {
              XtreamClient.seriesUuidMap.set(String(sr.series_id), sr.series_uuid);
            }
          }
          return cloudSeries;
        }
      }
    } catch {}

    let url = `${this.getBaseApiUrl()}&action=get_series`;
    const isAll = !categoryId || categoryId === 'all' || categoryId.startsWith('norm:');
    if (!isAll) {
      url += `&category_id=${encodeURIComponent(categoryId)}`;
      const res = await this.fetchJson<any>(url, 15000);
      return Array.isArray(res) ? res : [];
    }

    try {
      const res = await this.fetchJson<any>(url, 30000);
      if (Array.isArray(res) && res.length > 0) return res;
    } catch {}

    try {
      const cats = await this.getSeriesCategories();
      if (cats && cats.length > 0) {
        const topCats = cats.filter((c) => !c.category_id.startsWith('norm:')).slice(0, 5);
        const promises = topCats.map((cat) =>
          this.fetchJson<any>(`${this.getBaseApiUrl()}&action=get_series&category_id=${encodeURIComponent(cat.category_id)}`, 12000)
            .catch(() => [])
        );
        const results = await Promise.all(promises);
        const merged: SeriesItem[] = [];
        const seenIds = new Set<number>();
        for (const list of results) {
          if (Array.isArray(list)) {
            for (const item of list) {
              if (item && item.series_id && !seenIds.has(item.series_id)) {
                seenIds.add(item.series_id);
                merged.push(item);
              }
            }
          }
        }
        if (merged.length > 0) return merged;
      }
    } catch {}

    return [];
  }

  public async getSeriesInfo(seriesId: number): Promise<SeriesInfoResponse> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const uuid = XtreamClient.seriesUuidMap.get(String(seriesId));
        const info = await backendApi.getSeriesInfo(seriesId, uuid);
        if (info && info.episodes) {
          for (const seasonList of Object.values(info.episodes)) {
            for (const ep of (seasonList as any[]) || []) {
              if (ep.direct_source) {
                XtreamClient.registerDirectStream('series', ep.id, ep.direct_source);
              }
            }
          }
          return info;
        }
      }
    } catch {}

    const url = `${this.getBaseApiUrl()}&action=get_series_info&series_id=${seriesId}`;
    return this.fetchJson<SeriesInfoResponse>(url, 12000);
  }

  public async getShortEpg(streamId: number): Promise<EpgProgram[]> {
    try {
      const session = await backendApi.getSessionToken();
      if (session) {
        const cloudEpg = await backendApi.getShortEpg(streamId);
        if (cloudEpg.length > 0) return cloudEpg;
      }
    } catch {}

    try {
      const url = `${this.getBaseApiUrl()}&action=get_short_epg&stream_id=${streamId}&limit=10`;
      const data = await this.fetchJson<any>(url, 8000);
      const listings = data?.epg_listings || [];
      return listings.map((item: any) => parseRawEpgItem(item));
    } catch {
      return [];
    }
  }

  // Stream URL Generators (com roteamento Multi-Servidor automático!)
  public getLiveStreamUrl(streamId: number, extension: 'ts' | 'm3u8' = 'm3u8'): string {
    const mapped = XtreamClient.directStreamMap.get(`live:${String(streamId)}`);
    if (mapped) {
      if (extension === 'ts' && mapped.endsWith('.m3u8')) {
        return mapped.replace(/\.m3u8$/i, '.ts');
      }
      if (extension === 'm3u8' && mapped.endsWith('.ts')) {
        return mapped.replace(/\.ts$/i, '.m3u8');
      }
      return mapped;
    }
    return `${this.serverUrl}/live/${encodeURIComponent(this.username)}/${encodeURIComponent(this.password || '')}/${streamId}.${extension}`;
  }

  public getMovieStreamUrl(streamId: number, containerExtension: string = 'mp4'): string {
    const mapped = XtreamClient.directStreamMap.get(`movie:${String(streamId)}`);
    if (mapped) return mapped;
    const ext = containerExtension.replace(/^\./, '');
    return `${this.serverUrl}/movie/${encodeURIComponent(this.username)}/${encodeURIComponent(this.password || '')}/${streamId}.${ext}`;
  }

  public getEpisodeStreamUrl(episodeId: string | number, containerExtension: string = 'mp4'): string {
    const mapped = XtreamClient.directStreamMap.get(`series:${String(episodeId)}`);
    if (mapped) return mapped;
    const ext = containerExtension.replace(/^\./, '');
    return `${this.serverUrl}/series/${encodeURIComponent(this.username)}/${encodeURIComponent(this.password || '')}/${episodeId}.${ext}`;
  }
}

export const xtreamClient = new XtreamClient('', '', '');
