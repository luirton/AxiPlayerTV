import { getSupabaseAdmin } from '@/lib/supabase';
import { resolveProfileContext } from '@/lib/authContext';

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    return Response.json({
      ok: true,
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
    console.error('Error in GET /api/v1/auth/accounts:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const db = getSupabaseAdmin();

    if (typeof body.unifiedMode === 'boolean') {
      await db
        .from('tv_profiles')
        .update({ unified_mode: body.unifiedMode, updated_at: new Date().toISOString() })
        .eq('id', ctx.profileId);
    }

    // Permite tornar uma lista a principal (priority = 1) sem desconectar
    if (body.setPrimaryAccountId) {
      const targetId = String(body.setPrimaryAccountId);
      const others = ctx.allAccounts.filter((a) => a.id !== targetId);
      await db
        .from('user_iptv_accounts')
        .update({ priority: 1, is_enabled: true, last_login_at: new Date().toISOString() })
        .eq('id', targetId)
        .eq('profile_id', ctx.profileId);

      for (let i = 0; i < others.length; i++) {
        await db
          .from('user_iptv_accounts')
          .update({ priority: i + 2 })
          .eq('id', others[i].id)
          .eq('profile_id', ctx.profileId);
      }
    }

    if (body.accountId) {
      const updates: Record<string, any> = {};
      if (typeof body.isEnabled === 'boolean') updates.is_enabled = body.isEnabled;
      if (typeof body.priority === 'number') updates.priority = body.priority;
      if (typeof body.profileName === 'string' && body.profileName.trim()) {
        updates.profile_name = body.profileName.trim();
      }
      if (Object.keys(updates).length > 0) {
        await db
          .from('user_iptv_accounts')
          .update(updates)
          .eq('id', body.accountId)
          .eq('profile_id', ctx.profileId);
      }
    }

    return Response.json({ ok: true });
  } catch (err: any) {
    console.error('Error in PATCH /api/v1/auth/accounts:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const url = new URL(req.url);
    const accountId = url.searchParams.get('accountId');
    if (!accountId) {
      return Response.json({ ok: false, error: 'accountId obrigatório' }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    await db
      .from('user_iptv_accounts')
      .delete()
      .eq('id', accountId)
      .eq('profile_id', ctx.profileId);

    return Response.json({ ok: true });
  } catch (err: any) {
    console.error('Error in DELETE /api/v1/auth/accounts:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno' }, { status: 500 });
  }
}
