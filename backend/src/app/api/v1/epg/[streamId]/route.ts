import { resolveProfileContext } from '@/lib/authContext';
import { getOrSyncChannelEpg } from '@/engines/epgEngine';

export async function GET(
  req: Request,
  context: { params: Promise<{ streamId: string }> }
) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx || ctx.enabledAccounts.length === 0) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const { streamId } = await context.params;
    const url = new URL(req.url);
    const limit = Math.min(20, Math.max(1, Number(url.searchParams.get('limit') || 6)));

    const num = Number(streamId);
    let rawId = streamId;
    let acc = ctx.enabledAccounts[0];

    if (!isNaN(num) && num >= 100000000) {
      const srvIdx = Math.floor(num / 100000000);
      rawId = String(num % 100000000);
      const srvId = ctx.enabledServerIds[srvIdx];
      if (srvId && ctx.serverToAccountMap.has(srvId)) {
        acc = ctx.serverToAccountMap.get(srvId)!;
      }
    }

    const cleanAcc = {
      ...acc,
      server: {
        ...acc.server,
        base_url: acc.server.base_url.split('#')[0],
      },
    };

    const rawPrograms = await getOrSyncChannelEpg(cleanAcc, rawId, limit);
    const programs = rawPrograms.map((p) => ({
      ...p,
      start_timestamp: Number(p.start_timestamp),
      stop_timestamp: Number(p.stop_timestamp),
    }));

    return Response.json({ ok: true, programs });
  } catch (err: any) {
    console.error('Error in GET /api/v1/epg/[streamId]:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar EPG' }, { status: 500 });
  }
}
