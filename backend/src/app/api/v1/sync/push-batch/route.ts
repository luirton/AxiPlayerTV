import { waitUntil, metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase';
import { resolveProfileContext } from '@/lib/authContext';
import { persistCatalogToSupabase } from '@/engines/m3uStreamEngine';
import { runServerClassificationEngine } from '@/engines/catalogClassifierEngine';

export const maxDuration = 300;

/**
 * Modo Híbrido Anti-Bloqueio de IP:
 * Se um servidor IPTV bloquear o IP de nuvem da Vercel, o Axi Player TV pode enviar lotes
 * baixados pelo IP residencial do usuário diretamente para o banco no Supabase.
 */
export async function POST(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const targetServerId = body.serverId || ctx.enabledAccounts[0]?.server_id;
    if (!targetServerId || !ctx.serverToAccountMap.has(targetServerId)) {
      return Response.json({ ok: false, error: 'Servidor inválido para esta sessão' }, { status: 400 });
    }

    const counts = await persistCatalogToSupabase(targetServerId, {
      categories: Array.isArray(body.categories) ? body.categories : [],
      liveChannels: Array.isArray(body.liveChannels) ? body.liveChannels : [],
      movies: Array.isArray(body.movies) ? body.movies : [],
      seriesList: Array.isArray(body.seriesList) ? body.seriesList : [],
      episodes: Array.isArray(body.episodes) ? body.episodes : [],
    });

    if (body.markReady) {
      const db = getSupabaseAdmin();
      const [{ count: liveCount }, { count: movieCount }, { count: seriesCount }] = await Promise.all([
        db.from('live_channels').select('*', { count: 'exact', head: true }).eq('server_id', targetServerId),
        db.from('vod_movies').select('*', { count: 'exact', head: true }).eq('server_id', targetServerId),
        db.from('series').select('*', { count: 'exact', head: true }).eq('server_id', targetServerId),
      ]);

      await db
        .from('iptv_servers')
        .update({
          sync_status: 'ready',
          sync_message: 'Catálogo sincronizado via modo híbrido residencial',
          item_counts: {
            live: liveCount || 0,
            movies: movieCount || 0,
            series: seriesCount || 0,
          },
          last_synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetServerId);

      // Dispara automaticamente o Motor Inteligente para classificar filmes/séries da nova lista em background!
      waitUntil(
        runServerClassificationEngine(targetServerId, { enrichExternalBatchSize: 60 }).catch((e) =>
          console.warn('[PushBatch] Erro no motor inteligente:', e)
        )
      );
      metric('iptv.push_batch.completed', 1, { outcome: 'success' });
    }

    return Response.json({ ok: true, batchCounts: counts });
  } catch (err: any) {
    console.error('Error in POST /api/v1/sync/push-batch:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro interno no push-batch' }, { status: 500 });
  }
}
