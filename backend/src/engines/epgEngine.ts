import { getSupabaseAdmin } from '../lib/supabase';
import { ActiveAccountContext } from '../lib/authContext';

export interface ParsedEpgProgram {
  id: string;
  epg_id: string;
  title: string;
  lang: string;
  start: string;
  end: string;
  description: string;
  channel_id: string;
  start_timestamp: string;
  stop_timestamp: string;
}

function decodeBase64Utf8(input: string): string {
  if (!input) return '';
  try {
    const clean = input.trim();
    if (/^[A-Za-z0-9+/]+={0,2}$/.test(clean) && clean.length % 4 === 0 && clean.length >= 8) {
      const decoded = Buffer.from(clean, 'base64').toString('utf8');
      if (!decoded.includes('\uFFFD')) {
        return decoded;
      }
    }
    return input;
  } catch {
    return input;
  }
}

export async function getOrSyncChannelEpg(
  account: ActiveAccountContext,
  streamId: string,
  limit = 6
): Promise<ParsedEpgProgram[]> {
  const db = getSupabaseAdmin();
  const nowIso = new Date().toISOString();

  // 1. Verifica programas vigentes/futuros em cache no Supabase
  const { data: cached } = await db
    .from('epg_programs')
    .select('*')
    .eq('server_id', account.server_id)
    .eq('stream_id', String(streamId))
    .gte('end_time', nowIso)
    .order('start_time', { ascending: true })
    .limit(limit);

  if (cached && cached.length > 0) {
    return cached.map((row: any) => ({
      id: row.id,
      epg_id: row.epg_channel_id || '',
      title: row.title,
      lang: 'pt',
      start: row.start_time,
      end: row.end_time,
      description: row.description || '',
      channel_id: row.epg_channel_id || '',
      start_timestamp: String(Math.floor(new Date(row.start_time).getTime() / 1000)),
      stop_timestamp: String(Math.floor(new Date(row.end_time).getTime() / 1000)),
    }));
  }

  if (account.server.source_type === 'm3u') {
    return [];
  }

  // 2. Busca no servidor Xtream e salva no cache
  try {
    const url = `${account.server.base_url}/player_api.php?username=${encodeURIComponent(account.iptv_username)}&password=${encodeURIComponent(account.iptv_password)}&action=get_short_epg&stream_id=${encodeURIComponent(streamId)}&limit=${limit}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'IPTVSmartersPro/1.0.0 (Linux; Android; TV)' },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return [];
    const data = await res.json();
    const rawList = Array.isArray(data?.epg_listings) ? data.epg_listings : [];
    if (rawList.length === 0) return [];

    const toSave: any[] = [];
    const output: ParsedEpgProgram[] = [];

    for (const item of rawList) {
      const startSec = Number(item.start_timestamp || 0);
      const stopSec = Number(item.stop_timestamp || 0);
      if (!startSec || !stopSec) continue;

      const title = decodeBase64Utf8(String(item.title || 'Programação'));
      const description = decodeBase64Utf8(String(item.description || ''));
      const startIso = new Date(startSec * 1000).toISOString();
      const endIso = new Date(stopSec * 1000).toISOString();

      toSave.push({
        server_id: account.server_id,
        stream_id: String(streamId),
        epg_channel_id: item.channel_id ? String(item.channel_id) : null,
        title,
        description,
        start_time: startIso,
        end_time: endIso,
      });

      output.push({
        id: String(item.id || `${streamId}_${startSec}`),
        epg_id: String(item.epg_id || ''),
        title,
        lang: String(item.lang || 'pt'),
        start: startIso,
        end: endIso,
        description,
        channel_id: String(item.channel_id || ''),
        start_timestamp: String(startSec),
        stop_timestamp: String(stopSec),
      });
    }

    if (toSave.length > 0) {
      await db.from('epg_programs').upsert(toSave, {
        onConflict: 'server_id,stream_id,start_time,title',
      });
    }

    return output;
  } catch {
    return [];
  }
}
