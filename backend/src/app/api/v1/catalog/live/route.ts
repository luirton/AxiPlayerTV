import { getSupabaseAdmin } from '@/lib/supabase';
import { buildStreamDirectUrl, resolveProfileContext } from '@/lib/authContext';

/**
 * Gera um stream_id numérico estável único quando há múltiplos servidores para evitar colisão de chaves na UI da TV
 */
function toSafeNumericId(serverIdx: number, rawStreamId: string): number {
  const num = Number(rawStreamId);
  if (!isNaN(num) && num > 0 && serverIdx === 0) {
    return num;
  }
  if (!isNaN(num) && num > 0) {
    return serverIdx * 100000000 + num;
  }
  let hash = 0;
  const s = `${serverIdx}:${rawStreamId}`;
  for (let i = 0; i < s.length; i++) {
    hash = (hash << 5) - hash + s.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) || 1;
}

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }
    if (ctx.enabledServerIds.length === 0) {
      return Response.json({ ok: true, channels: [] });
    }

    const url = new URL(req.url);
    const categoryParam = url.searchParams.get('categoryId') || '';
    const limit = Math.min(5000, Math.max(1, Number(url.searchParams.get('limit') || 2500)));

    const db = getSupabaseAdmin();
    let categoryUuids: string[] | null = null;

    if (categoryParam && categoryParam !== 'all' && categoryParam !== 'favorites') {
      if (categoryParam.startsWith('norm:')) {
        const normName = categoryParam.slice(5);
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds)
          .eq('media_type', 'live')
          .eq('normalized_name', normName);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      } else {
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds)
          .eq('media_type', 'live')
          .or(`id.eq.${categoryParam},external_id.eq.${categoryParam}`);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      }

      if (categoryUuids.length === 0) {
        return Response.json({ ok: true, channels: [] });
      }
    }

    let query = db
      .from('live_channels')
      .select('*')
      .in('server_id', ctx.enabledServerIds)
      .order('sort_order', { ascending: true })
      .limit(limit);

    if (categoryUuids) {
      query = query.in('category_id', categoryUuids);
    }

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);

    const multiServer = ctx.enabledServerIds.length > 1;
    const serverIndexMap = new Map<string, number>();
    ctx.enabledServerIds.forEach((id, idx) => serverIndexMap.set(id, idx));

    const channels = (rows || [])
      .map((r: any, idx: number) => {
        const acc = ctx.serverToAccountMap.get(r.server_id);
        if (!acc) return null;
        const srvIdx = serverIndexMap.get(r.server_id) || 0;
        const safeId = toSafeNumericId(srvIdx, r.stream_id);
        const preferredExt = acc.server.source_type === 'xtream' ? 'm3u8' : r.ext || 'ts';

        return {
          num: idx + 1,
          name: multiServer ? `${r.name} [${acc.profile_name}]` : r.name,
          stream_type: 'live',
          stream_id: safeId,
          raw_stream_id: r.stream_id,
          server_id: r.server_id,
          account_id: acc.id,
          stream_icon: r.logo_url || '',
          epg_channel_id: r.epg_channel_id || '',
          category_id: categoryParam || String(r.category_id || ''),
          tv_archive: r.tv_archive || 0,
          direct_source: buildStreamDirectUrl(acc, 'live', r.stream_id, preferredExt, r.direct_url),
        };
      })
      .filter(Boolean);

    return Response.json({ ok: true, channels });
  } catch (err: any) {
    console.error('Error in GET /api/v1/catalog/live:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar canais ao vivo' }, { status: 500 });
  }
}
