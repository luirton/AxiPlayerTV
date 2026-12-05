import { getSupabaseAdmin } from './supabase';
import { decryptSecret, verifySessionToken } from './crypto';

export interface ActiveAccountContext {
  id: string;
  profile_id: string;
  server_id: string;
  profile_name: string;
  iptv_username: string;
  iptv_password: string;
  m3u_url: string | null;
  is_enabled: boolean;
  priority: number;
  exp_date: string | null;
  status: string;
  server: {
    id: string;
    base_url: string;
    source_type: 'xtream' | 'm3u';
    sync_status: string;
    sync_message: string | null;
    item_counts: { live: number; movies: number; series: number };
    last_synced_at: string | null;
  };
}

export interface RequestProfileContext {
  profileId: string;
  deviceKey: string;
  unifiedMode: boolean;
  allAccounts: ActiveAccountContext[];
  enabledAccounts: ActiveAccountContext[];
  enabledServerIds: string[];
  serverToAccountMap: Map<string, ActiveAccountContext>;
}

export async function resolveProfileContext(req: Request): Promise<RequestProfileContext | null> {
  const token =
    req.headers.get('x-axi-session') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  const session = verifySessionToken(token);
  if (!session) return null;

  const db = getSupabaseAdmin();

  const [{ data: profile, error: profErr }, { data: accounts, error: accErr }] = await Promise.all([
    db.from('tv_profiles').select('*').eq('id', session.profileId).maybeSingle(),
    db
      .from('user_iptv_accounts')
      .select('*, server:iptv_servers(*)')
      .eq('profile_id', session.profileId)
      .order('priority', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (profErr || !profile || accErr) return null;

  const parsedAccounts: ActiveAccountContext[] = (accounts || [])
    .filter((row: any) => row.server)
    .map((row: any) => {
      let password = '';
      let m3uUrl: string | null = null;
      try {
        password = decryptSecret(row.iptv_password_enc);
      } catch {
        password = '';
      }
      if (row.m3u_url_enc) {
        try {
          m3uUrl = decryptSecret(row.m3u_url_enc);
        } catch {
          m3uUrl = null;
        }
      }

      return {
        id: row.id,
        profile_id: row.profile_id,
        server_id: row.server_id,
        profile_name: row.profile_name,
        iptv_username: row.iptv_username,
        iptv_password: password,
        m3u_url: m3uUrl,
        is_enabled: Boolean(row.is_enabled),
        priority: Number(row.priority || 1),
        exp_date: row.exp_date,
        status: row.status,
        server: {
          id: row.server.id,
          base_url: row.server.base_url,
          source_type: row.server.source_type,
          sync_status: row.server.sync_status,
          sync_message: row.server.sync_message,
          item_counts: row.server.item_counts || { live: 0, movies: 0, series: 0 },
          last_synced_at: row.server.last_synced_at,
        },
      };
    });

  // Se unified_mode estiver desligado, usa apenas a conta habilitada de maior prioridade (ou a 1ª)
  const unifiedMode = profile.unified_mode !== false;
  let enabledAccounts = parsedAccounts.filter((a) => a.is_enabled);
  if (enabledAccounts.length === 0 && parsedAccounts.length > 0) {
    enabledAccounts = [parsedAccounts[0]];
  }
  if (!unifiedMode && enabledAccounts.length > 1) {
    enabledAccounts = [enabledAccounts[0]];
  }

  const serverToAccountMap = new Map<string, ActiveAccountContext>();
  for (const acc of enabledAccounts) {
    if (!serverToAccountMap.has(acc.server_id)) {
      serverToAccountMap.set(acc.server_id, acc);
    }
  }

  return {
    profileId: profile.id,
    deviceKey: profile.device_key,
    unifiedMode,
    allAccounts: parsedAccounts,
    enabledAccounts,
    enabledServerIds: Array.from(serverToAccountMap.keys()),
    serverToAccountMap,
  };
}

/**
 * Codifica um stream_id composto opcionalmente quando há múltiplos servidores,
 * ou mantém numérico compatível com o Axi Player TV + metadados de roteamento.
 */
export function buildStreamDirectUrl(
  account: ActiveAccountContext,
  mediaType: 'live' | 'movie' | 'series',
  streamId: string,
  ext: string,
  customDirectUrl?: string | null
): string {
  if (customDirectUrl && /^https?:\/\//i.test(customDirectUrl)) {
    return customDirectUrl;
  }
  const base = account.server.base_url.split('#')[0];
  const u = encodeURIComponent(account.iptv_username);
  const p = encodeURIComponent(account.iptv_password);
  const cleanExt = (ext || (mediaType === 'live' ? 'm3u8' : 'mp4')).replace(/^\./, '');
  if (mediaType === 'live') {
    return `${base}/${u}/${p}/${streamId}.${cleanExt}`;
  }
  if (mediaType === 'movie') {
    return `${base}/movie/${u}/${p}/${streamId}.${cleanExt}`;
  }
  return `${base}/series/${u}/${p}/${streamId}.${cleanExt}`;
}
