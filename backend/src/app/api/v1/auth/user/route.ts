import crypto from 'crypto';
import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  decryptSecret,
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '@/lib/crypto';
import { resolveProfileContext } from '@/lib/authContext';

function formatCloudAccountRow(row: any) {
  let password = '';
  let m3uUrl: string | null = null;
  try {
    password = decryptSecret(row.iptv_password_enc);
    if (password === 'none' || password === 'm3u_direct') password = '';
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

  const srv = row.server || {};
  const cleanServerUrl = String(srv.base_url || '').split('#')[0];

  return {
    id: row.id,
    profileName: row.profile_name,
    username: row.iptv_username,
    password,
    serverUrl: cleanServerUrl,
    sourceType: srv.source_type || (m3uUrl ? 'm3u' : 'xtream'),
    m3uUrl,
    isEnabled: Boolean(row.is_enabled),
    priority: Number(row.priority || 1),
    expDate: row.exp_date || null,
    status: row.status || 'Active',
    syncStatus: srv.sync_status || 'idle',
    itemCounts: srv.item_counts || { live: 0, movies: 0, series: 0 },
    lastSyncedAt: srv.last_synced_at || null,
  };
}

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Sessão inválida ou expirada.' }, { status: 401 });
    }

    const db = getSupabaseAdmin();
    const { data: appUser } = await db
      .from('app_users')
      .select('id, username, display_name, last_login_at, created_at')
      .eq('profile_id', ctx.profileId)
      .maybeSingle();

    return Response.json({
      ok: true,
      user: appUser
        ? {
            id: appUser.id,
            username: appUser.username,
            displayName: appUser.display_name || appUser.username,
          }
        : null,
      unifiedMode: ctx.unifiedMode,
      accounts: ctx.allAccounts.map((a) => ({
        id: a.id,
        profileName: a.profile_name,
        username: a.iptv_username,
        password: a.iptv_password === 'none' || a.iptv_password === 'm3u_direct' ? '' : a.iptv_password,
        serverUrl: a.server.base_url.split('#')[0],
        sourceType: a.server.source_type,
        m3uUrl: a.m3u_url,
        isEnabled: a.is_enabled,
        priority: a.priority,
        expDate: a.exp_date,
        status: a.status,
        syncStatus: a.server.sync_status,
        itemCounts: a.server.item_counts,
        lastSyncedAt: a.server.last_synced_at,
      })),
    });
  } catch (err: any) {
    console.error('Error in GET /api/v1/auth/user:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const startedAt = performance.now();
  let actionTag = 'unknown';

  try {
    const body = await req.json();
    const action = String(body.action || 'login').trim().toLowerCase();
    actionTag = action === 'register' ? 'register' : 'login';

    const rawUsername = String(body.username || '').trim();
    const normalizedUsername = rawUsername.toLowerCase();
    const password = String(body.password || '');
    const displayName = String(body.displayName || '').trim() || rawUsername;
    const deviceKey = String(body.deviceKey || '').trim();

    if (normalizedUsername.length < 3) {
      return Response.json(
        { ok: false, error: 'O login deve ter pelo menos 3 caracteres.' },
        { status: 400 }
      );
    }
    if (!/^[a-z0-9._@-]+$/.test(normalizedUsername)) {
      return Response.json(
        { ok: false, error: 'Use apenas letras, números, ponto, @ ou traço no login (sem espaços).' },
        { status: 400 }
      );
    }
    if (password.length < 4) {
      return Response.json(
        { ok: false, error: 'A senha deve ter pelo menos 4 caracteres.' },
        { status: 400 }
      );
    }

    const db = getSupabaseAdmin();

    if (action === 'register') {
      const { data: existingUser } = await db
        .from('app_users')
        .select('id')
        .eq('username_normalized', normalizedUsername)
        .maybeSingle();

      if (existingUser) {
        metric('auth.user', 1, { action: 'register', outcome: 'conflict' });
        return Response.json(
          { ok: false, error: 'Este login já está cadastrado. Faça login com sua senha ou escolha outro nome.' },
          { status: 409 }
        );
      }

      // Verifica se este aparelho já possui um tv_profile sem dono para herdar listas já salvas
      let targetProfile: any = null;
      if (deviceKey) {
        const { data: deviceProfile } = await db
          .from('tv_profiles')
          .select('*')
          .eq('device_key', deviceKey)
          .maybeSingle();

        if (deviceProfile) {
          const { data: ownerCheck } = await db
            .from('app_users')
            .select('id')
            .eq('profile_id', deviceProfile.id)
            .maybeSingle();

          if (!ownerCheck) {
            const { data: updatedProf } = await db
              .from('tv_profiles')
              .update({
                name: displayName,
                updated_at: new Date().toISOString(),
              })
              .eq('id', deviceProfile.id)
              .select('*')
              .single();
            targetProfile = updatedProf || deviceProfile;
          }
        }
      }

      if (!targetProfile) {
        const accountDeviceKey = `acct_${normalizedUsername}_${crypto.randomUUID().slice(0, 8)}`;
        const { data: createdProf, error: profErr } = await db
          .from('tv_profiles')
          .insert({
            device_key: accountDeviceKey,
            name: displayName,
            unified_mode: true,
          })
          .select('*')
          .single();

        if (profErr || !createdProf) {
          throw new Error(`Falha ao criar perfil na nuvem: ${profErr?.message}`);
        }
        targetProfile = createdProf;
      }

      const passwordHash = hashPassword(password);
      const { data: createdUser, error: userErr } = await db
        .from('app_users')
        .insert({
          username: rawUsername,
          username_normalized: normalizedUsername,
          display_name: displayName,
          password_hash: passwordHash,
          profile_id: targetProfile.id,
        })
        .select('*')
        .single();

      if (userErr || !createdUser) {
        throw new Error(`Falha ao registrar usuário: ${userErr?.message}`);
      }

      const { data: accountRows } = await db
        .from('user_iptv_accounts')
        .select('*, server:iptv_servers(*)')
        .eq('profile_id', targetProfile.id)
        .order('priority', { ascending: true })
        .order('created_at', { ascending: true });

      const sessionToken = signSessionToken({
        profileId: targetProfile.id,
        deviceKey: targetProfile.device_key,
        userId: createdUser.id,
        username: createdUser.username,
      });

      metric('auth.user', 1, { action: 'register', outcome: 'success' });

      return Response.json({
        ok: true,
        sessionToken,
        user: {
          id: createdUser.id,
          username: createdUser.username,
          displayName: createdUser.display_name || createdUser.username,
        },
        unifiedMode: targetProfile.unified_mode !== false,
        accounts: (accountRows || []).map(formatCloudAccountRow),
      });
    }

    // Login existente
    const { data: appUser } = await db
      .from('app_users')
      .select('*, profile:tv_profiles(*)')
      .eq('username_normalized', normalizedUsername)
      .maybeSingle();

    if (!appUser || !verifyPassword(password, appUser.password_hash)) {
      metric('auth.user', 1, { action: 'login', outcome: 'invalid_credentials' });
      return Response.json(
        { ok: false, error: 'Login ou senha incorretos. Verifique seus dados ou crie uma conta.' },
        { status: 401 }
      );
    }

    await db
      .from('app_users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', appUser.id);

    const tvProfile = appUser.profile;
    const { data: accountRows } = await db
      .from('user_iptv_accounts')
      .select('*, server:iptv_servers(*)')
      .eq('profile_id', appUser.profile_id)
      .order('priority', { ascending: true })
      .order('created_at', { ascending: true });

    const sessionToken = signSessionToken({
      profileId: appUser.profile_id,
      deviceKey: tvProfile?.device_key || `acct_${normalizedUsername}`,
      userId: appUser.id,
      username: appUser.username,
    });

    metric('auth.user', 1, { action: 'login', outcome: 'success' });

    return Response.json({
      ok: true,
      sessionToken,
      user: {
        id: appUser.id,
        username: appUser.username,
        displayName: appUser.display_name || appUser.username,
      },
      unifiedMode: tvProfile?.unified_mode !== false,
      accounts: (accountRows || []).map(formatCloudAccountRow),
    });
  } catch (err: any) {
    metric('auth.user', 1, { action: actionTag, outcome: 'error' });
    console.error('Error in POST /api/v1/auth/user:', err);
    return Response.json(
      { ok: false, error: err?.message || 'Erro interno ao autenticar conta.' },
      { status: 500 }
    );
  } finally {
    metric('auth.user.duration_ms', performance.now() - startedAt, { action: actionTag });
  }
}
