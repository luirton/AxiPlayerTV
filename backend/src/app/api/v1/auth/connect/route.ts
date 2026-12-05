import { waitUntil, metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase';
import { encryptSecret, sha256Hex, signSessionToken, verifySessionToken } from '@/lib/crypto';
import { normalizeServerUrl } from '@/lib/normalizer';
import { resolveIptvLinkWithRedirects } from '@/engines/linkResolverEngine';
import { authenticateXtreamAccount, syncServerCatalog } from '@/engines/xtreamSyncEngine';
import { ActiveAccountContext } from '@/lib/authContext';

export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const deviceKey = String(body.deviceKey || 'default_tv_device').trim();
    const profileName = String(body.profileName || '').trim();
    const reloadDays = Math.max(1, Number(body.reloadDays || 3));
    const clientVerified = Boolean(body.clientVerified);
    const makePrimary = body.makePrimary !== false;

    const rawToken =
      req.headers.get('x-axi-session') ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const activeSession = verifySessionToken(rawToken);

    let mode: 'xtream' | 'm3u' = 'xtream';
    let serverUrl = '';
    let username = '';
    let password = '';
    let m3uUrl: string | null = null;

    if (body.link) {
      const resolved = await resolveIptvLinkWithRedirects(String(body.link));
      if (!resolved.isValid) {
        return Response.json({ ok: false, error: 'Link IPTV inválido ou mal formatado.' }, { status: 400 });
      }
      if (resolved.type === 'xtream_extracted' && resolved.username && resolved.password) {
        mode = 'xtream';
        serverUrl = normalizeServerUrl(resolved.serverUrl);
        username = resolved.username;
        password = resolved.password;
      } else {
        mode = 'm3u';
        serverUrl = normalizeServerUrl(resolved.serverUrl);
        m3uUrl = resolved.resolvedUrl;
        username = 'm3u_user';
        password = 'm3u_direct';
      }
    } else {
      serverUrl = normalizeServerUrl(String(body.serverUrl || ''));
      username = String(body.username || '').trim();
      password = String(body.password || '').trim();
      if (!serverUrl || !username) {
        return Response.json({ ok: false, error: 'Informe Servidor e Usuário IPTV.' }, { status: 400 });
      }
    }

    // Valida conta Xtream se aplicável
    let expDate: string | null = body.expDate || null;
    let accountStatus = body.status || 'Active';
    let ipBlocked = false;

    if (mode === 'xtream' && !clientVerified) {
      const auth = await authenticateXtreamAccount(serverUrl, username, password);
      if (!auth.ok) {
        // Tentativa automática com porta :80 em HTTP se aplicável
        if (serverUrl.startsWith('https://')) {
          const httpAlt = serverUrl.replace('https://', 'http://');
          const retryAuth = await authenticateXtreamAccount(httpAlt, username, password);
          if (retryAuth.ok) {
            serverUrl = httpAlt;
            expDate = retryAuth.expDate;
            accountStatus = retryAuth.status;
            ipBlocked = Boolean(retryAuth.ipBlocked);
          } else {
            return Response.json({ ok: false, error: auth.error || 'Falha ao autenticar no servidor IPTV.' }, { status: 401 });
          }
        } else {
          return Response.json({ ok: false, error: auth.error || 'Falha ao autenticar no servidor IPTV.' }, { status: 401 });
        }
      } else {
        expDate = auth.expDate;
        accountStatus = auth.status;
        ipBlocked = Boolean(auth.ipBlocked);
      }
    }

    const db = getSupabaseAdmin();

    // 1. Garante tv_profile: prioriza o perfil autenticado (Login & Senha) se houver sessão ativa!
    let tvProfile: any = null;
    if (activeSession?.profileId) {
      const { data: existingAuthProf } = await db
        .from('tv_profiles')
        .select('*')
        .eq('id', activeSession.profileId)
        .maybeSingle();
      if (existingAuthProf) {
        tvProfile = existingAuthProf;
      }
    }

    if (!tvProfile) {
      const { data: upsertedProf, error: profErr } = await db
        .from('tv_profiles')
        .upsert(
          {
            device_key: deviceKey,
            name: 'Axi Player TV',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'device_key' }
        )
        .select('*')
        .single();

      if (profErr || !upsertedProf) {
        throw new Error(`Erro ao registrar perfil da TV: ${profErr?.message}`);
      }
      tvProfile = upsertedProf;
    }

    // 2. Garante servidor em iptv_servers (deduplicado por URL ou URL da lista M3U)
    const serverUniqueUrl = mode === 'm3u' && m3uUrl ? `${serverUrl}#${sha256Hex(m3uUrl).slice(0, 12)}` : serverUrl;

    let { data: serverRow } = await db
      .from('iptv_servers')
      .select('*')
      .eq('base_url', serverUniqueUrl)
      .maybeSingle();

    if (!serverRow) {
      const { data: insertedSrv, error: srvErr } = await db
        .from('iptv_servers')
        .insert({
          base_url: serverUniqueUrl,
          source_type: mode,
          sync_status: ipBlocked ? 'ip_blocked' : 'idle',
        })
        .select('*')
        .single();
      if (srvErr || !insertedSrv) {
        throw new Error(`Erro ao registrar servidor IPTV: ${srvErr?.message}`);
      }
      serverRow = insertedSrv;
    }

    // Conta quantas listas este perfil já tem para definir priority
    const { count: existingCount } = await db
      .from('user_iptv_accounts')
      .select('*', { count: 'exact', head: true })
      .eq('profile_id', tvProfile.id);

    const accountKey = sha256Hex(`${serverUniqueUrl}|${username}`);
    const displayProfileName =
      profileName || (mode === 'm3u' ? 'Lista M3U' : `${username} (${new URL(serverUrl).hostname})`);

    if (makePrimary && (existingCount || 0) > 0) {
      const { data: prevAccounts } = await db
        .from('user_iptv_accounts')
        .select('id, priority')
        .eq('profile_id', tvProfile.id)
        .order('priority', { ascending: true });

      if (prevAccounts && prevAccounts.length > 0) {
        for (let i = 0; i < prevAccounts.length; i++) {
          await db
            .from('user_iptv_accounts')
            .update({ priority: i + 2 })
            .eq('id', prevAccounts[i].id);
        }
      }
    }

    const targetPriority = makePrimary ? 1 : (existingCount || 0) + 1;

    const { data: accountRow, error: accErr } = await db
      .from('user_iptv_accounts')
      .upsert(
        {
          profile_id: tvProfile.id,
          server_id: serverRow.id,
          account_key: accountKey,
          profile_name: displayProfileName,
          iptv_username: username,
          iptv_password_enc: encryptSecret(password || 'none'),
          m3u_url_enc: m3uUrl ? encryptSecret(m3uUrl) : null,
          is_enabled: true,
          priority: targetPriority,
          exp_date: expDate,
          status: accountStatus,
          last_login_at: new Date().toISOString(),
        },
        { onConflict: 'profile_id,account_key' }
      )
      .select('*')
      .single();

    if (accErr || !accountRow) {
      throw new Error(`Erro ao salvar conta IPTV: ${accErr?.message}`);
    }

    // Verifica se o catálogo deste servidor precisa sincronizar
    const staleMs = reloadDays * 24 * 60 * 60 * 1000;
    const lastSyncMs = serverRow.last_synced_at ? new Date(serverRow.last_synced_at).getTime() : 0;
    const needsSync =
      !ipBlocked &&
      serverRow.sync_status !== 'syncing' &&
      (serverRow.sync_status !== 'ready' || Date.now() - lastSyncMs > staleMs || Boolean(body.forceSync));

    if (needsSync) {
      const cleanBaseUrl = serverUrl;
      const syncCtx: ActiveAccountContext = {
        id: accountRow.id,
        profile_id: tvProfile.id,
        server_id: serverRow.id,
        profile_name: displayProfileName,
        iptv_username: username,
        iptv_password: password,
        m3u_url: m3uUrl,
        is_enabled: true,
        priority: accountRow.priority,
        exp_date: expDate,
        status: accountStatus,
        server: {
          id: serverRow.id,
          base_url: cleanBaseUrl,
          source_type: mode,
          sync_status: 'syncing',
          sync_message: 'Sincronizando...',
          item_counts: serverRow.item_counts || { live: 0, movies: 0, series: 0 },
          last_synced_at: serverRow.last_synced_at,
        },
      };

      // Se body.waitSync === true, aguarda sincronização inicial; caso contrário dispara via waitUntil
      if (body.waitSync) {
        const syncRes = await syncServerCatalog(syncCtx);
        serverRow.sync_status = syncRes.status;
        if (syncRes.counts) serverRow.item_counts = syncRes.counts;
      } else {
        serverRow.sync_status = 'syncing';
        waitUntil(syncServerCatalog(syncCtx));
      }
    }

    const sessionToken = signSessionToken({
      profileId: tvProfile.id,
      deviceKey: tvProfile.device_key,
      userId: activeSession?.userId,
      username: activeSession?.username,
    });

    metric('iptv.connect', 1, { mode, outcome: 'success' });

    // Lista todas as contas deste perfil para suporte multi-servidor na UI
    const { data: allAccounts } = await db
      .from('user_iptv_accounts')
      .select('id, profile_name, iptv_username, is_enabled, priority, exp_date, status, server:iptv_servers(id, base_url, source_type, sync_status, item_counts, last_synced_at)')
      .eq('profile_id', tvProfile.id)
      .order('priority', { ascending: true });

    return Response.json({
      ok: true,
      sessionToken,
      unifiedMode: tvProfile.unified_mode,
      account: {
        id: accountRow.id,
        name: displayProfileName,
        serverUrl,
        username,
        expDate,
        status: accountStatus,
        sourceType: mode,
      },
      serverSync: {
        serverId: serverRow.id,
        status: serverRow.sync_status,
        counts: serverRow.item_counts,
        lastSyncedAt: serverRow.last_synced_at,
        ipBlocked,
      },
      accounts: allAccounts || [],
    });
  } catch (err: any) {
    console.error('Error in POST /api/v1/auth/connect:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno ao conectar conta.' }, { status: 500 });
  }
}
