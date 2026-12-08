import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AxiAuthUser,
  EpgProgram,
  IptvCategory,
  LiveChannel,
  LivePlaylistGroup,
  SavedAccount,
  SeriesInfoResponse,
  SeriesItem,
  VodCatalogFacets,
  VodMovie,
} from '../types/iptv';
import { fetchAndParseM3u } from './m3uParser';

const STORAGE_KEYS = {
  DEVICE_KEY: '@axi_tv_device_key',
  SESSION_TOKEN: '@axi_cloud_session_token',
  UNIFIED_MODE: '@axi_cloud_unified_mode',
  CUSTOM_API_URL: '@axi_cloud_api_url',
};

// URL de produção do App Back na Vercel (São Paulo - gru1)
let DEFAULT_API_BASE_URL =
  process.env.EXPO_PUBLIC_AXI_API_URL || 'https://axi-player-tv-api.vercel.app';

let memorySessionToken: string | null = null;
let memoryDeviceKey: string | null = null;

function generateRandomId(): string {
  const rand = () => Math.random().toString(36).substring(2, 12);
  return `axitv_${Date.now().toString(36)}_${rand()}_${rand()}`;
}

export const backendApi = {
  setDefaultBaseUrl(url: string) {
    DEFAULT_API_BASE_URL = url.replace(/\/+$/, '');
  },

  async getBaseUrl(): Promise<string> {
    try {
      const custom = await AsyncStorage.getItem(STORAGE_KEYS.CUSTOM_API_URL);
      if (custom && custom.startsWith('http')) {
        return custom.replace(/\/+$/, '');
      }
    } catch {}
    return DEFAULT_API_BASE_URL;
  },

  async getDeviceKey(): Promise<string> {
    if (memoryDeviceKey) return memoryDeviceKey;
    try {
      const existing = await AsyncStorage.getItem(STORAGE_KEYS.DEVICE_KEY);
      if (existing) {
        memoryDeviceKey = existing;
        return existing;
      }
      const created = generateRandomId();
      await AsyncStorage.setItem(STORAGE_KEYS.DEVICE_KEY, created);
      memoryDeviceKey = created;
      return created;
    } catch {
      memoryDeviceKey = generateRandomId();
      return memoryDeviceKey;
    }
  },

  async getSessionToken(): Promise<string | null> {
    if (memorySessionToken) return memorySessionToken;
    try {
      const token = await AsyncStorage.getItem(STORAGE_KEYS.SESSION_TOKEN);
      memorySessionToken = token;
      return token;
    } catch {
      return null;
    }
  },

  async setSessionToken(token: string | null): Promise<void> {
    memorySessionToken = token;
    try {
      if (token) {
        await AsyncStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, token);
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
      }
    } catch {}
  },

  async getUnifiedMode(): Promise<boolean> {
    try {
      const val = await AsyncStorage.getItem(STORAGE_KEYS.UNIFIED_MODE);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  },

  async setUnifiedModeLocal(enabled: boolean): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.UNIFIED_MODE, enabled ? 'true' : 'false');
    } catch {}
  },

  async request<T = any>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
      body?: any;
      timeoutMs?: number;
    } = {}
  ): Promise<T> {
    const baseUrl = await this.getBaseUrl();
    const token = await this.getSessionToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || 15000);

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['x-axi-session'] = token;
    }

    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);

      const json = await res.json().catch(() => null);
      if (res.status === 401 && !path.startsWith('/api/v1/auth/')) {
        await this.setSessionToken(null);
      }
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      return json as T;
    } catch (err: any) {
      clearTimeout(timer);
      throw err;
    }
  },

  async connectAccount(params: {
    link?: string;
    serverUrl?: string;
    username?: string;
    password?: string;
    profileName?: string;
    reloadDays?: number;
    clientVerified?: boolean;
    expDate?: string | null;
    status?: string;
    waitSync?: boolean;
    makePrimary?: boolean;
  }): Promise<any> {
    const deviceKey = await this.getDeviceKey();
    const data = await this.request('/api/v1/auth/connect', {
      method: 'POST',
      body: {
        ...params,
        deviceKey,
      },
      timeoutMs: params.waitSync ? 90000 : 25000,
    });

    if (data?.sessionToken) {
      await this.setSessionToken(data.sessionToken);
    }
    if (typeof data?.unifiedMode === 'boolean') {
      await this.setUnifiedModeLocal(data.unifiedMode);
    }

    // Se o painel IPTV bloqueou o IP de nuvem da Vercel, faz o push híbrido residencial em segundo plano!
    if (data?.serverSync?.ipBlocked && data?.serverSync?.serverId) {
      this.pushResidentialCatalogInBackground({
        serverId: data.serverSync.serverId,
        link: params.link,
        serverUrl: data.account?.serverUrl || params.serverUrl || '',
        username: data.account?.username || params.username || '',
        password: params.password || '',
      }).catch((e) => console.warn('[BackendApi] Falha no push híbrido residencial:', e));
    }

    return data;
  },

  async ensureSessionForAccount(account: SavedAccount, reloadDays = 3): Promise<boolean> {
    try {
      const existingToken = await this.getSessionToken();
      if (existingToken) {
        // Valida sessão rápida e garante que ao menos 1 servidor IPTV ainda exista no banco (ex: pós-reset do banco)
        const statusRes = await this.request('/api/v1/sync/status', { timeoutMs: 7000 }).catch(() => null);
        if (statusRes?.ok && Array.isArray(statusRes.servers) && statusRes.servers.length > 0) {
          return true;
        }
      }

      await this.connectAccount({
        link: account.isM3u && account.m3uUrl ? account.m3uUrl : undefined,
        serverUrl: account.serverUrl,
        username: account.username,
        password: account.password || '',
        profileName: account.name,
        reloadDays,
        clientVerified: true,
        expDate: account.expDate,
        status: account.status,
        waitSync: false,
      });
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Modo Híbrido Anti-Bloqueio: baixa pelo IP residencial da TV e envia em lotes para o Supabase via Vercel
   */
  async pushResidentialCatalogInBackground(params: {
    serverId: string;
    link?: string;
    serverUrl: string;
    username: string;
    password: string;
  }): Promise<void> {
    if (params.link && (!params.username || params.username === 'm3u_user')) {
      const m3u = await fetchAndParseM3u(params.link, 30000);
      await this.request('/api/v1/sync/push-batch', {
        method: 'POST',
        timeoutMs: 60000,
        body: {
          serverId: params.serverId,
          categories: m3u.categories.map((c, idx) => ({
            external_id: c.category_id,
            media_type: 'live',
            raw_name: c.category_name,
            sort_order: idx + 1,
          })),
          liveChannels: m3u.channels.slice(0, 2500).map((ch, idx) => ({
            stream_id: String(ch.stream_id),
            external_category_id: String(ch.category_id),
            ext: 'ts',
            name: ch.name,
            logo_url: ch.stream_icon || null,
            epg_channel_id: ch.epg_channel_id || null,
            tv_archive: 0,
            direct_url: ch.direct_source || null,
            sort_order: idx + 1,
          })),
          movies: m3u.movies.slice(0, 2500).map((mv, idx) => ({
            stream_id: String(mv.stream_id),
            external_category_id: String(mv.category_id),
            ext: mv.container_extension || 'mp4',
            raw_name: mv.name,
            poster_url: mv.stream_icon || null,
            rating: null,
            added_at: null,
            direct_url: mv.direct_source || null,
            sort_order: idx + 1,
          })),
          seriesList: [],
          markReady: true,
        },
      });
      return;
    }

    const base = `${params.serverUrl.replace(/\/+$/, '')}/player_api.php?username=${encodeURIComponent(params.username)}&password=${encodeURIComponent(params.password)}`;
    const headers = { 'User-Agent': 'IPTVSmartersPro/1.0.0 (Linux; Android; TV)' };

    const [liveCats, vodCats, seriesCats] = await Promise.all([
      fetch(`${base}&action=get_live_categories`, { headers }).then((r) => r.json()).catch(() => []),
      fetch(`${base}&action=get_vod_categories`, { headers }).then((r) => r.json()).catch(() => []),
      fetch(`${base}&action=get_series_categories`, { headers }).then((r) => r.json()).catch(() => []),
    ]);

    const categories: any[] = [];
    (Array.isArray(liveCats) ? liveCats : []).forEach((c: any, i: number) =>
      categories.push({ external_id: String(c.category_id), media_type: 'live', raw_name: String(c.category_name || 'Canais'), sort_order: i + 1 })
    );
    (Array.isArray(vodCats) ? vodCats : []).forEach((c: any, i: number) =>
      categories.push({ external_id: String(c.category_id), media_type: 'movie', raw_name: String(c.category_name || 'Filmes'), sort_order: i + 1 })
    );
    (Array.isArray(seriesCats) ? seriesCats : []).forEach((c: any, i: number) =>
      categories.push({ external_id: String(c.category_id), media_type: 'series', raw_name: String(c.category_name || 'Séries'), sort_order: i + 1 })
    );

    await this.request('/api/v1/sync/push-batch', {
      method: 'POST',
      timeoutMs: 45000,
      body: { serverId: params.serverId, categories },
    });

    const [liveStreams, vodStreams, seriesStreams] = await Promise.all([
      fetch(`${base}&action=get_live_streams`, { headers }).then((r) => r.json()).catch(() => []),
      fetch(`${base}&action=get_vod_streams`, { headers }).then((r) => r.json()).catch(() => []),
      fetch(`${base}&action=get_series`, { headers }).then((r) => r.json()).catch(() => []),
    ]);

    const chunkSend = async (field: 'liveChannels' | 'movies' | 'seriesList', items: any[], isLast = false) => {
      const batchSize = 1500;
      for (let i = 0; i < items.length; i += batchSize) {
        const slice = items.slice(i, i + batchSize);
        await this.request('/api/v1/sync/push-batch', {
          method: 'POST',
          timeoutMs: 45000,
          body: {
            serverId: params.serverId,
            [field]: slice,
            markReady: isLast && i + batchSize >= items.length,
          },
        });
      }
      if (items.length === 0 && isLast) {
        await this.request('/api/v1/sync/push-batch', {
          method: 'POST',
          body: { serverId: params.serverId, markReady: true },
        });
      }
    };

    await chunkSend(
      'liveChannels',
      (Array.isArray(liveStreams) ? liveStreams : []).map((ch: any, idx: number) => ({
        stream_id: String(ch.stream_id),
        external_category_id: String(ch.category_id || ''),
        ext: 'm3u8',
        name: String(ch.name || ''),
        logo_url: ch.stream_icon || null,
        epg_channel_id: ch.epg_channel_id || null,
        tv_archive: Number(ch.tv_archive || 0),
        direct_url: null,
        sort_order: Number(ch.num || idx + 1),
      }))
    );

    await chunkSend(
      'movies',
      (Array.isArray(vodStreams) ? vodStreams : []).map((mv: any, idx: number) => ({
        stream_id: String(mv.stream_id),
        external_category_id: String(mv.category_id || ''),
        ext: String(mv.container_extension || 'mp4'),
        raw_name: String(mv.name || ''),
        poster_url: mv.stream_icon || null,
        rating: mv.rating ? Number(mv.rating) : null,
        added_at: mv.added ? String(mv.added) : null,
        direct_url: null,
        sort_order: Number(mv.num || idx + 1),
      }))
    );

    await chunkSend(
      'seriesList',
      (Array.isArray(seriesStreams) ? seriesStreams : []).map((sr: any, idx: number) => ({
        external_series_id: String(sr.series_id),
        external_category_id: String(sr.category_id || ''),
        raw_name: String(sr.name || ''),
        poster_url: sr.cover || null,
        backdrop_url: Array.isArray(sr.backdrop_path) ? sr.backdrop_path[0] : null,
        plot: sr.plot || null,
        genre: sr.genre || null,
        cast_names: sr.cast || null,
        director: sr.director || null,
        rating: sr.rating ? Number(sr.rating) : null,
        youtube_trailer: sr.youtube_trailer || null,
        last_modified: sr.last_modified ? String(sr.last_modified) : null,
        episodes_loaded: false,
        sort_order: Number(sr.num || idx + 1),
      })),
      true
    );
  },

  mapCloudRowToSavedAccount(row: any): SavedAccount {
    const isM3u = row.sourceType === 'm3u';
    const cleanServer = String(row.serverUrl || '').replace(/\/+$/, '');
    const accUsername = String(row.username || (isM3u ? 'm3u_user' : 'user'));
    const idKey = isM3u && row.m3uUrl ? `${accUsername}@${row.m3uUrl}` : `${accUsername}@${cleanServer}`;

    return {
      id: idKey,
      cloudAccountId: row.id,
      priority: Number(row.priority || 1),
      isEnabledInUnified: row.isEnabled !== false,
      name: String(row.profileName || 'Minha Lista TV'),
      serverUrl: isM3u && row.m3uUrl ? row.m3uUrl : cleanServer,
      username: accUsername,
      password: row.password || '',
      isM3u,
      m3uUrl: row.m3uUrl || undefined,
      createdAt: Date.now(),
      lastLogin: Date.now(),
      expDate: row.expDate || null,
      status: row.status || 'Active',
    };
  },

  async authenticateUserAccount(params: {
    action: 'login' | 'register';
    username: string;
    password: string;
    displayName?: string;
  }): Promise<{
    user: AxiAuthUser;
    unifiedMode: boolean;
    accounts: SavedAccount[];
  }> {
    const deviceKey = await this.getDeviceKey();
    const res = await this.request<{
      ok: boolean;
      sessionToken: string;
      user: AxiAuthUser;
      unifiedMode: boolean;
      accounts: any[];
    }>('/api/v1/auth/user', {
      method: 'POST',
      body: {
        ...params,
        deviceKey,
      },
      timeoutMs: 20000,
    });

    if (res.sessionToken) {
      await this.setSessionToken(res.sessionToken);
    }
    if (typeof res.unifiedMode === 'boolean') {
      await this.setUnifiedModeLocal(res.unifiedMode);
    }

    const mappedAccounts = (res.accounts || []).map((r) => this.mapCloudRowToSavedAccount(r));
    return {
      user: res.user,
      unifiedMode: res.unifiedMode !== false,
      accounts: mappedAccounts,
    };
  },

  async fetchAuthenticatedAccountSession(): Promise<{
    user: AxiAuthUser | null;
    unifiedMode: boolean;
    accounts: SavedAccount[];
  } | null> {
    const token = await this.getSessionToken();
    if (!token) return null;

    const res = await this.request<{
      ok: boolean;
      user: AxiAuthUser | null;
      unifiedMode: boolean;
      accounts: any[];
    }>('/api/v1/auth/user', {
      method: 'GET',
      timeoutMs: 10000,
    });

    if (typeof res.unifiedMode === 'boolean') {
      await this.setUnifiedModeLocal(res.unifiedMode);
    }

    return {
      user: res.user || null,
      unifiedMode: res.unifiedMode !== false,
      accounts: (res.accounts || []).map((r) => this.mapCloudRowToSavedAccount(r)),
    };
  },

  async setPrimaryCloudAccount(cloudAccountId: string): Promise<void> {
    await this.request('/api/v1/auth/accounts', {
      method: 'PATCH',
      body: { setPrimaryAccountId: cloudAccountId },
      timeoutMs: 10000,
    });
  },

  async logoutCloudSession(): Promise<void> {
    await this.setSessionToken(null);
  },

  async updateMultiServerSettings(params: {
    unifiedMode?: boolean;
    accountId?: string;
    isEnabled?: boolean;
    priority?: number;
  }): Promise<void> {
    if (typeof params.unifiedMode === 'boolean') {
      await this.setUnifiedModeLocal(params.unifiedMode);
    }
    await this.request('/api/v1/auth/accounts', {
      method: 'PATCH',
      body: params,
    });
  },

  async removeCloudAccount(cloudAccountId: string): Promise<void> {
    await this.request(`/api/v1/auth/accounts?accountId=${encodeURIComponent(cloudAccountId)}`, {
      method: 'DELETE',
    });
  },

  async forceSyncReload(wait = true): Promise<any> {
    return this.request('/api/v1/sync/status', {
      method: 'POST',
      body: { wait },
      timeoutMs: wait ? 120000 : 15000,
    });
  },

  async triggerCatalogClassification(wait = false, batchSize = 60): Promise<any> {
    return this.request('/api/v1/catalog/classify', {
      method: 'POST',
      body: { wait, batchSize },
      timeoutMs: wait ? 120000 : 15000,
    });
  },

  async getCategories(type: 'live' | 'movie' | 'series'): Promise<IptvCategory[]> {
    const res = await this.request<{ categories: IptvCategory[] }>(
      `/api/v1/catalog/categories?type=${type}`,
      { timeoutMs: 10000 }
    );
    return res.categories || [];
  },

  async getVodFacets(type: 'movie' | 'series'): Promise<VodCatalogFacets> {
    const res = await this.request<{
      categories?: IptvCategory[];
      smartCategories?: IptvCategory[];
      genres?: { name: string; count: number }[];
      years?: { year: number; count: number }[];
    }>(`/api/v1/catalog/categories?type=${type}`, { timeoutMs: 12000 });

    return {
      categories: res.categories || [],
      smartCategories: res.smartCategories || [],
      genres: res.genres || [],
      years: res.years || [],
    };
  },

  async getLivePlaylistGroups(): Promise<LivePlaylistGroup[]> {
    const res = await this.request<{ playlistGroups?: LivePlaylistGroup[] }>(
      `/api/v1/catalog/categories?type=live&grouped=1`,
      { timeoutMs: 12000 }
    );
    return res.playlistGroups || [];
  },

  async getLiveStreams(categoryId?: string): Promise<LiveChannel[]> {
    const q = categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : '';
    const res = await this.request<{ channels: LiveChannel[] }>(
      `/api/v1/catalog/live${q}`,
      { timeoutMs: 15000 }
    );
    return res.channels || [];
  },

  async searchLiveChannels(query: string, limit = 200): Promise<LiveChannel[]> {
    const res = await this.request<{ channels: LiveChannel[] }>(
      `/api/v1/catalog/live?q=${encodeURIComponent(query)}&limit=${limit}`,
      { timeoutMs: 12000 }
    );
    return res.channels || [];
  },

  async getMovies(
    categoryId?: string,
    sort: 'default' | 'asc' | 'desc' | 'year_desc' = 'default',
    filters?: { genres?: string[]; year?: string }
  ): Promise<VodMovie[]> {
    const params = new URLSearchParams();
    if (categoryId) params.set('categoryId', categoryId);
    if (sort) params.set('sort', sort);
    if (filters?.genres && filters.genres.length > 0) {
      params.set('genres', filters.genres.join(','));
    }
    if (filters?.year && filters.year !== 'all') {
      params.set('year', filters.year);
    }
    const res = await this.request<{ movies: VodMovie[] }>(
      `/api/v1/catalog/movies?${params.toString()}`,
      { timeoutMs: 18000 }
    );
    return res.movies || [];
  },

  async getMovieVersionsAndInfo(streamId: number | string, title?: string): Promise<{ movieInfo: any; versions: any[] }> {
    const q = title ? `?title=${encodeURIComponent(title)}` : '';
    const res = await this.request<{ movieInfo: any; versions: any[] }>(
      `/api/v1/catalog/movies/${encodeURIComponent(String(streamId))}/versions${q}`,
      { timeoutMs: 12000 }
    );
    return {
      movieInfo: res.movieInfo || null,
      versions: res.versions || [],
    };
  },

  async getSeries(
    categoryId?: string,
    sort: 'default' | 'asc' | 'desc' | 'year_desc' = 'default',
    filters?: { genres?: string[]; year?: string }
  ): Promise<SeriesItem[]> {
    const params = new URLSearchParams();
    if (categoryId) params.set('categoryId', categoryId);
    if (sort) params.set('sort', sort);
    if (filters?.genres && filters.genres.length > 0) {
      params.set('genres', filters.genres.join(','));
    }
    if (filters?.year && filters.year !== 'all') {
      params.set('year', filters.year);
    }
    const res = await this.request<{ series: SeriesItem[] }>(
      `/api/v1/catalog/series?${params.toString()}`,
      { timeoutMs: 18000 }
    );
    return res.series || [];
  },

  async getSeriesInfo(seriesId: number | string, uuid?: string): Promise<SeriesInfoResponse> {
    const q = uuid ? `?uuid=${encodeURIComponent(uuid)}` : '';
    const res = await this.request<{ data: SeriesInfoResponse }>(
      `/api/v1/catalog/series/${encodeURIComponent(String(seriesId))}${q}`,
      { timeoutMs: 20000 }
    );
    return res.data;
  },

  async searchCatalog(query: string): Promise<{ channels: any[]; movies: any[]; series: any[] }> {
    const res = await this.request<{ channels: any[]; movies: any[]; series: any[] }>(
      `/api/v1/catalog/search?q=${encodeURIComponent(query)}`,
      { timeoutMs: 12000 }
    );
    return {
      channels: res.channels || [],
      movies: res.movies || [],
      series: res.series || [],
    };
  },

  async getShortEpg(streamId: number | string): Promise<EpgProgram[]> {
    const res = await this.request<{ programs: EpgProgram[] }>(
      `/api/v1/epg/${encodeURIComponent(String(streamId))}`,
      { timeoutMs: 8000 }
    );
    return res.programs || [];
  },

  async enrichMetadata(title: string, type: 'movie' | 'series' = 'movie'): Promise<any | null> {
    const res = await this.request<{ metadata: any }>(
      `/api/v1/metadata/enrich?title=${encodeURIComponent(title)}&type=${type}`,
      { timeoutMs: 9000 }
    );
    return res.metadata || null;
  },

  async syncUserState(payload: any): Promise<void> {
    const token = await this.getSessionToken();
    if (!token) return;
    await this.request('/api/v1/user/state', {
      method: 'POST',
      body: payload,
      timeoutMs: 8000,
    });
  },

  async fetchUserState(): Promise<{ favorites: any[]; watchProgress: any[]; collections: any[] } | null> {
    const token = await this.getSessionToken();
    if (!token) return null;
    const res = await this.request('/api/v1/user/state', { timeoutMs: 10000 });
    return {
      favorites: res.favorites || [],
      watchProgress: res.watchProgress || [],
      collections: res.collections || [],
    };
  },
};
