import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase';
import { buildStreamDirectUrl, resolveProfileContext } from '@/lib/authContext';
import { normalizeText } from '@/lib/normalizer';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const startedAt = performance.now();
  let mode: 'category' | 'search' = 'category';

  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const activeAccounts =
      ctx.allAccounts.filter((a) => a.is_enabled).length > 0
        ? ctx.allAccounts.filter((a) => a.is_enabled)
        : ctx.allAccounts;

    const allServerIds = Array.from(new Set(activeAccounts.map((a) => a.server_id)));
    if (allServerIds.length === 0) {
      return Response.json({ ok: true, channels: [] });
    }

    const url = new URL(req.url);
    const categoryParam = url.searchParams.get('categoryId') || '';
    const searchQuery = (url.searchParams.get('q') || '').trim();
    const limit = Math.min(5000, Math.max(1, Number(url.searchParams.get('limit') || (searchQuery ? 250 : 2500))));

    if (searchQuery) {
      mode = 'search';
    }

    const db = getSupabaseAdmin();
    let targetServerIds = allServerIds;
    let categoryUuids: string[] | null = null;
    let explicitAccount = null as (typeof activeAccounts)[number] | null;

    // Suporte direto a categoria vinculada a uma lista específica: acc:<accountId>:<categoryUuid>
    if (categoryParam.startsWith('acc:')) {
      const parts = categoryParam.split(':');
      const accId = parts[1] || '';
      const catUuid = parts.slice(2).join(':');
      const foundAcc = ctx.allAccounts.find((a) => a.id === accId);
      if (!foundAcc || !UUID_REGEX.test(catUuid)) {
        return Response.json({ ok: true, channels: [] });
      }
      explicitAccount = foundAcc;
      targetServerIds = [foundAcc.server_id];
      categoryUuids = [catUuid];
    } else if (!searchQuery && categoryParam && categoryParam !== 'all' && categoryParam !== 'favorites') {
      if (categoryParam.startsWith('norm:')) {
        const normName = categoryParam.slice(5);
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds.length > 0 ? ctx.enabledServerIds : allServerIds)
          .eq('media_type', 'live')
          .eq('normalized_name', normName);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      } else {
        const filterExpr = UUID_REGEX.test(categoryParam)
          ? `id.eq.${categoryParam},external_id.eq.${categoryParam}`
          : `external_id.eq.${categoryParam}`;
        const { data: catRows } = await db
          .from('categories')
          .select('id')
          .in('server_id', ctx.enabledServerIds.length > 0 ? ctx.enabledServerIds : allServerIds)
          .eq('media_type', 'live')
          .or(filterExpr);
        categoryUuids = (catRows || []).map((c: any) => c.id);
      }

      if (!categoryUuids || categoryUuids.length === 0) {
        return Response.json({ ok: true, channels: [] });
      }
    }

    const buildLiveQuery = () => {
      let q = db
        .from('live_channels')
        .select('*')
        .in('server_id', targetServerIds)
        .order('sort_order', { ascending: true });

      if (categoryUuids) {
        q = q.in('category_id', categoryUuids);
      }

      if (searchQuery) {
        const normQ = normalizeText(searchQuery);
        if (normQ.length > 0) {
          q = q.ilike('normalized_name', `%${normQ}%`);
        } else {
          q = q.ilike('name', `%${searchQuery}%`);
        }
      }
      return q;
    };

    const rows: any[] = [];
    const pageSize = 1000;
    for (let offset = 0; offset < limit; offset += pageSize) {
      const end = Math.min(offset + pageSize - 1, limit - 1);
      const { data: page, error } = await buildLiveQuery().range(offset, end);
      if (error) throw new Error(error.message);
      if (!page || page.length === 0) break;
      rows.push(...page);
      if (page.length < end - offset + 1) break;
    }

    const serverIndexMap = new Map<string, number>();
    allServerIds.forEach((id, idx) => serverIndexMap.set(id, idx));
    const accountByServer = new Map<string, (typeof activeAccounts)[number]>();
    for (const acc of activeAccounts) {
      if (!accountByServer.has(acc.server_id)) {
        accountByServer.set(acc.server_id, acc);
      }
    }

    const showListBadgeInName = searchQuery.length > 0 && activeAccounts.length > 1;

    const channels = (rows || [])
      .map((r: any, idx: number) => {
        const acc = explicitAccount || ctx.serverToAccountMap.get(r.server_id) || accountByServer.get(r.server_id);
        if (!acc) return null;
        const srvIdx = serverIndexMap.get(r.server_id) || 0;
        const safeId = toSafeNumericId(srvIdx, r.stream_id);
        const preferredExt = acc.server.source_type === 'xtream' ? 'm3u8' : r.ext || 'ts';
        const resolvedCatId =
          explicitAccount && r.category_id
            ? `acc:${acc.id}:${r.category_id}`
            : r.category_id
            ? `acc:${acc.id}:${r.category_id}`
            : categoryParam || String(r.category_id || '');

        return {
          num: idx + 1,
          name: showListBadgeInName ? `${r.name} [${acc.profile_name}]` : r.name,
          stream_type: 'live',
          stream_id: safeId,
          raw_stream_id: r.stream_id,
          server_id: r.server_id,
          account_id: acc.id,
          playlist_id: acc.id,
          playlist_name: acc.profile_name,
          stream_icon: r.logo_url || '',
          epg_channel_id: r.epg_channel_id || '',
          category_id: resolvedCatId,
          tv_archive: r.tv_archive || 0,
          direct_source: buildStreamDirectUrl(acc, 'live', r.stream_id, preferredExt, r.direct_url),
        };
      })
      .filter(Boolean);

    metric('catalog.live.requests', 1, { mode, outcome: 'success' });
    return Response.json({ ok: true, channels });
  } catch (err: any) {
    metric('catalog.live.requests', 1, { mode, outcome: 'error' });
    console.error('Error in GET /api/v1/catalog/live:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar canais ao vivo' }, { status: 500 });
  } finally {
    metric('catalog.live.duration_ms', performance.now() - startedAt, { mode });
  }
}
