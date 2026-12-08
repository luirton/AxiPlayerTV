import { getSupabaseAdmin } from '../lib/supabase';
import { ActiveAccountContext } from '../lib/authContext';
import {
  IngestCategoryInput,
  IngestEpisodeInput,
  IngestLiveInput,
  IngestMovieInput,
  IngestSeriesInput,
  persistCatalogToSupabase,
  syncM3uPlaylistToSupabase,
} from './m3uStreamEngine';
import { runServerClassificationEngine } from './catalogClassifierEngine';

const IPTV_HEADERS = {
  'User-Agent': 'IPTVSmartersPro/1.0.0 (Linux; Android; TV)',
  Accept: 'application/json, text/plain, */*',
};

async function fetchXtreamAction(baseUrl: string, username: string, password: string, action: string, timeoutMs = 45000): Promise<any> {
  const url = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=${action}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { headers: IPTV_HEADERS, signal: controller.signal });
    clearTimeout(timer);

    if (res.status === 403 || res.status === 451) {
      const err: any = new Error(`Painel IPTV bloqueou IP de data center (HTTP ${res.status})`);
      err.code = 'IP_BLOCKED';
      throw err;
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} on ${action}`);
    }
    const text = await res.text();
    if (text.trim().startsWith('<!DOCTYPE') || text.includes('cf-browser-verification')) {
      const err: any = new Error('Painel IPTV exigiu desafio Cloudflare para IP de nuvem');
      err.code = 'IP_BLOCKED';
      throw err;
    }
    return JSON.parse(text);
  } catch (err: any) {
    clearTimeout(timer);
    throw err;
  }
}

export async function authenticateXtreamAccount(
  baseUrl: string,
  username: string,
  password: string
): Promise<{ ok: boolean; expDate: string | null; status: string; ipBlocked?: boolean; error?: string }> {
  const url = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(url, { headers: IPTV_HEADERS, signal: controller.signal });
    clearTimeout(timer);

    if (res.status === 403 || res.status === 451) {
      return { ok: true, expDate: null, status: 'Active', ipBlocked: true };
    }
    if (!res.ok) {
      return { ok: false, expDate: null, status: 'Error', error: `Servidor retornou HTTP ${res.status}` };
    }

    const text = await res.text();
    if (text.trim().startsWith('<!DOCTYPE') || text.includes('cf-browser-verification')) {
      return { ok: true, expDate: null, status: 'Active', ipBlocked: true };
    }

    const data = JSON.parse(text);
    if (!data?.user_info || Number(data.user_info.auth) === 0) {
      return { ok: false, expDate: null, status: 'Invalid', error: 'Usuário ou senha IPTV inválidos.' };
    }
    if (data.user_info.status && String(data.user_info.status).toLowerCase() !== 'active') {
      return { ok: false, expDate: data.user_info.exp_date || null, status: data.user_info.status, error: `Conta IPTV com status: ${data.user_info.status}` };
    }

    return {
      ok: true,
      expDate: data.user_info.exp_date || null,
      status: data.user_info.status || 'Active',
    };
  } catch (err: any) {
    clearTimeout(timer);
    // Se der timeout a partir da nuvem, permite modo híbrido se a TV já validou ou tentar fallback
    return {
      ok: false,
      expDate: null,
      status: 'Unreachable',
      error: err?.name === 'AbortError' ? 'Servidor IPTV demorou para responder' : err?.message || 'Erro de conexão',
    };
  }
}

/**
 * Sincroniza um servidor completo (Xtream API ou M3U) no Supabase
 */
export async function syncServerCatalog(account: ActiveAccountContext): Promise<{
  status: 'ready' | 'ip_blocked' | 'error';
  counts?: { live: number; movies: number; series: number };
  message?: string;
}> {
  const db = getSupabaseAdmin();
  const serverId = account.server_id;
  const baseUrl = account.server.base_url;

  await db
    .from('iptv_servers')
    .update({ sync_status: 'syncing', sync_message: 'Sincronizando catálogo na nuvem...', updated_at: new Date().toISOString() })
    .eq('id', serverId);

  try {
    let counts: { live: number; movies: number; series: number };

    if (account.server.source_type === 'm3u' && account.m3u_url) {
      counts = await syncM3uPlaylistToSupabase(serverId, baseUrl, account.m3u_url);
    } else {
      // Sincroniza via Xtream Codes API em paralelo controlado
      const [liveCats, vodCats, seriesCats] = await Promise.all([
        fetchXtreamAction(baseUrl, account.iptv_username, account.iptv_password, 'get_live_categories', 20000).catch((e) => {
          if (e.code === 'IP_BLOCKED') throw e;
          return [];
        }),
        fetchXtreamAction(baseUrl, account.iptv_username, account.iptv_password, 'get_vod_categories', 20000).catch((e) => {
          if (e.code === 'IP_BLOCKED') throw e;
          return [];
        }),
        fetchXtreamAction(baseUrl, account.iptv_username, account.iptv_password, 'get_series_categories', 20000).catch((e) => {
          if (e.code === 'IP_BLOCKED') throw e;
          return [];
        }),
      ]);

      const [liveStreams, vodStreams, seriesStreams] = await Promise.all([
        fetchXtreamAction(baseUrl, account.iptv_username, account.iptv_password, 'get_live_streams', 60000).catch(() => []),
        fetchXtreamAction(baseUrl, account.iptv_username, account.iptv_password, 'get_vod_streams', 90000).catch(() => []),
        fetchXtreamAction(baseUrl, account.iptv_username, account.iptv_password, 'get_series', 60000).catch(() => []),
      ]);

      const categories: IngestCategoryInput[] = [];
      (Array.isArray(liveCats) ? liveCats : []).forEach((c: any, idx: number) => {
        categories.push({
          external_id: String(c.category_id),
          media_type: 'live',
          raw_name: String(c.category_name || 'Canais'),
          sort_order: idx + 1,
        });
      });
      (Array.isArray(vodCats) ? vodCats : []).forEach((c: any, idx: number) => {
        categories.push({
          external_id: String(c.category_id),
          media_type: 'movie',
          raw_name: String(c.category_name || 'Filmes'),
          sort_order: idx + 1,
        });
      });
      (Array.isArray(seriesCats) ? seriesCats : []).forEach((c: any, idx: number) => {
        categories.push({
          external_id: String(c.category_id),
          media_type: 'series',
          raw_name: String(c.category_name || 'Séries'),
          sort_order: idx + 1,
        });
      });

      const liveChannels: IngestLiveInput[] = (Array.isArray(liveStreams) ? liveStreams : []).map((ch: any, idx: number) => ({
        stream_id: String(ch.stream_id),
        external_category_id: String(ch.category_id || ''),
        ext: 'm3u8',
        name: String(ch.name || `Canal ${ch.stream_id}`),
        logo_url: ch.stream_icon || null,
        epg_channel_id: ch.epg_channel_id || null,
        tv_archive: Number(ch.tv_archive || 0),
        direct_url: null,
        sort_order: Number(ch.num || idx + 1),
      }));

      const movies: IngestMovieInput[] = (Array.isArray(vodStreams) ? vodStreams : []).map((mv: any, idx: number) => ({
        stream_id: String(mv.stream_id),
        external_category_id: String(mv.category_id || ''),
        ext: String(mv.container_extension || 'mp4'),
        raw_name: String(mv.name || `Filme ${mv.stream_id}`),
        poster_url: mv.stream_icon || null,
        genre: mv.genre ? String(mv.genre) : null,
        rating: mv.rating ? Number(mv.rating) : null,
        added_at: mv.added ? String(mv.added) : null,
        direct_url: null,
        sort_order: Number(mv.num || idx + 1),
      }));

      const seriesList: IngestSeriesInput[] = (Array.isArray(seriesStreams) ? seriesStreams : []).map((sr: any, idx: number) => ({
        external_series_id: String(sr.series_id),
        external_category_id: String(sr.category_id || ''),
        raw_name: String(sr.name || `Série ${sr.series_id}`),
        poster_url: sr.cover || null,
        backdrop_url: Array.isArray(sr.backdrop_path) && sr.backdrop_path.length > 0 ? sr.backdrop_path[0] : null,
        plot: sr.plot || null,
        genre: sr.genre || null,
        cast_names: sr.cast || null,
        director: sr.director || null,
        rating: sr.rating ? Number(sr.rating) : null,
        youtube_trailer: sr.youtube_trailer || null,
        last_modified: sr.last_modified ? String(sr.last_modified) : null,
        episodes_loaded: false,
        sort_order: Number(sr.num || idx + 1),
      }));

      // Se a API Xtream não retornou itens, tenta fallback automático via get.php M3U_PLUS!
      if (liveChannels.length === 0 && movies.length === 0 && seriesList.length === 0) {
        const fallbackM3u = `${baseUrl}/get.php?username=${encodeURIComponent(account.iptv_username)}&password=${encodeURIComponent(account.iptv_password)}&type=m3u_plus&output=ts`;
        counts = await syncM3uPlaylistToSupabase(serverId, baseUrl, fallbackM3u);
      } else {
        counts = await persistCatalogToSupabase(serverId, {
          categories,
          liveChannels,
          movies,
          seriesList,
        });
      }
    }

    // Executa automaticamente o Motor Inteligente (Reconciliação Cruzada + Enriquecimento de Gêneros e Ano)
    try {
      await runServerClassificationEngine(serverId, { enrichExternalBatchSize: 50 });
    } catch (classErr) {
      console.warn('[XtreamSync] Aviso no motor inteligente pós-sync:', classErr);
    }

    await db
      .from('iptv_servers')
      .update({
        sync_status: 'ready',
        sync_message: 'Catálogo sincronizado e classificado com sucesso',
        item_counts: counts,
        last_synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', serverId);

    return { status: 'ready', counts };
  } catch (err: any) {
    const isBlocked = err?.code === 'IP_BLOCKED';
    const nextStatus = isBlocked ? 'ip_blocked' : 'error';
    const message = err?.message || 'Erro ao sincronizar catálogo';

    await db
      .from('iptv_servers')
      .update({
        sync_status: nextStatus,
        sync_message: message,
        updated_at: new Date().toISOString(),
      })
      .eq('id', serverId);

    return { status: nextStatus, message };
  }
}

/**
 * Carrega e faz cache dos episódios de uma Série Xtream sob demanda (quando ainda não estão em series_episodes)
 */
export async function ensureXtreamSeriesEpisodes(
  account: ActiveAccountContext,
  seriesDbRow: any
): Promise<any[]> {
  const db = getSupabaseAdmin();

  const { data: existingEps } = await db
    .from('series_episodes')
    .select('*')
    .eq('series_id', seriesDbRow.id)
    .order('season_num', { ascending: true })
    .order('episode_num', { ascending: true });

  if (existingEps && existingEps.length > 0) {
    return existingEps;
  }

  if (account.server.source_type === 'm3u') {
    return [];
  }

  try {
    const url = `${account.server.base_url}/player_api.php?username=${encodeURIComponent(account.iptv_username)}&password=${encodeURIComponent(account.iptv_password)}&action=get_series_info&series_id=${encodeURIComponent(seriesDbRow.external_series_id)}`;
    const res = await fetch(url, { headers: IPTV_HEADERS });
    if (!res.ok) return [];
    const data = await res.json();

    const episodesObj = data?.episodes || {};
    const toInsert: any[] = [];

    for (const seasonKey of Object.keys(episodesObj)) {
      const seasonList = Array.isArray(episodesObj[seasonKey]) ? episodesObj[seasonKey] : [];
      for (const ep of seasonList) {
        const seasonNum = Number(ep.season || seasonKey || 1);
        const epNum = Number(ep.episode_num || 1);
        toInsert.push({
          series_id: seriesDbRow.id,
          server_id: account.server_id,
          season_num: seasonNum,
          episode_num: epNum,
          stream_id: String(ep.id),
          ext: String(ep.container_extension || 'mp4'),
          title: String(ep.title || `Episódio ${epNum}`),
          thumbnail_url: ep.info?.movie_image || null,
          duration_secs: ep.info?.duration_secs ? Number(ep.info.duration_secs) : null,
          duration_label: ep.info?.duration || null,
          plot: ep.info?.plot || null,
          rating: ep.info?.rating && !isNaN(Number(ep.info.rating)) ? Math.min(99.9, Number(ep.info.rating)) : null,
          direct_url: null,
        });
      }
    }

    if (toInsert.length > 0) {
      await db.from('series_episodes').upsert(toInsert, {
        onConflict: 'series_id,season_num,episode_num,stream_id',
      });
    }

    // Aproveita info extra (plot, cover, cast, backdrop) retornada em get_series_info
    const info = data?.info || {};
    await db
      .from('series')
      .update({
        episodes_loaded: true,
        plot: seriesDbRow.plot || info.plot || null,
        poster_url: seriesDbRow.poster_url || info.cover || null,
        backdrop_url:
          seriesDbRow.backdrop_url ||
          (Array.isArray(info.backdrop_path) && info.backdrop_path.length > 0 ? info.backdrop_path[0] : null),
        cast_names: seriesDbRow.cast_names || info.cast || null,
        director: seriesDbRow.director || info.director || null,
        genre: seriesDbRow.genre || info.genre || null,
        youtube_trailer: seriesDbRow.youtube_trailer || info.youtube_trailer || null,
      })
      .eq('id', seriesDbRow.id);

    const { data: savedEps } = await db
      .from('series_episodes')
      .select('*')
      .eq('series_id', seriesDbRow.id)
      .order('season_num', { ascending: true })
      .order('episode_num', { ascending: true });

    return savedEps || toInsert;
  } catch {
    return [];
  }
}
