import { waitUntil } from '@vercel/functions';
import { resolveProfileContext } from '@/lib/authContext';
import { syncServerCatalog } from '@/engines/xtreamSyncEngine';

export const maxDuration = 300;

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const servers = ctx.enabledAccounts.map((acc) => ({
      accountId: acc.id,
      profileName: acc.profile_name,
      serverId: acc.server_id,
      serverUrl: acc.server.base_url.split('#')[0],
      status: acc.server.sync_status,
      message: acc.server.sync_message,
      counts: acc.server.item_counts,
      lastSyncedAt: acc.server.last_synced_at,
    }));

    const anySyncing = servers.some((s) => s.status === 'syncing');
    const allReady = servers.length > 0 && servers.every((s) => s.status === 'ready');
    const anyIpBlocked = servers.some((s) => s.status === 'ip_blocked');

    return Response.json({
      ok: true,
      overallStatus: anySyncing ? 'syncing' : allReady ? 'ready' : anyIpBlocked ? 'ip_blocked' : 'partial',
      servers,
    });
  } catch (err: any) {
    console.error('Error in GET /api/v1/sync/status:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const wait = Boolean(body.wait);

    const targets = ctx.enabledAccounts.map((acc) => ({
      ...acc,
      server: {
        ...acc.server,
        base_url: acc.server.base_url.split('#')[0],
      },
    }));

    if (wait) {
      const results = await Promise.all(targets.map((acc) => syncServerCatalog(acc)));
      return Response.json({ ok: true, results });
    }

    waitUntil(Promise.all(targets.map((acc) => syncServerCatalog(acc))));
    return Response.json({ ok: true, status: 'syncing', count: targets.length });
  } catch (err: any) {
    console.error('Error in POST /api/v1/sync/status:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno' }, { status: 500 });
  }
}
