import { waitUntil, metric } from '@vercel/functions';
import { resolveProfileContext } from '@/lib/authContext';
import { runServerClassificationEngine } from '@/engines/catalogClassifierEngine';

export const maxDuration = 300;

export async function POST(req: Request) {
  const startedAt = performance.now();
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const wait = Boolean(body.wait);
    const batchSize = Math.min(120, Math.max(10, Number(body.batchSize || 60)));

    const serverIds = ctx.enabledServerIds;
    if (serverIds.length === 0) {
      return Response.json({ ok: true, status: 'empty' });
    }

    if (wait) {
      const results = [];
      for (const srvId of serverIds) {
        const res = await runServerClassificationEngine(srvId, { enrichExternalBatchSize: batchSize });
        results.push({ serverId: srvId, ...res });
      }
      metric('vod.classify_endpoint.requests', 1, { mode: 'sync', outcome: 'success' });
      return Response.json({ ok: true, status: 'completed', results });
    }

    waitUntil(
      (async () => {
        for (const srvId of serverIds) {
          await runServerClassificationEngine(srvId, { enrichExternalBatchSize: batchSize }).catch(() => {});
        }
      })()
    );

    metric('vod.classify_endpoint.requests', 1, { mode: 'async', outcome: 'success' });
    return Response.json({ ok: true, status: 'running', serversCount: serverIds.length });
  } catch (err: any) {
    metric('vod.classify_endpoint.requests', 1, { mode: 'unknown', outcome: 'error' });
    console.error('Error in POST /api/v1/catalog/classify:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao executar motor inteligente' }, { status: 500 });
  } finally {
    metric('vod.classify_endpoint.duration_ms', performance.now() - startedAt);
  }
}
