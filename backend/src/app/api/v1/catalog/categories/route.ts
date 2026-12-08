import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase';
import { resolveProfileContext } from '@/lib/authContext';
import { SMART_CATEGORIES_DISPLAY_ORDER } from '@/engines/catalogClassifierEngine';

export async function GET(req: Request) {
  const startedAt = performance.now();
  let mediaType: 'live' | 'movie' | 'series' = 'movie';
  let grouped = false;

  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const url = new URL(req.url);
    mediaType = (url.searchParams.get('type') || 'movie') as 'live' | 'movie' | 'series';
    grouped = url.searchParams.get('grouped') === '1' || url.searchParams.get('grouped') === 'true';

    const activeAccounts = grouped
      ? (ctx.allAccounts.filter((a) => a.is_enabled).length > 0
          ? ctx.allAccounts.filter((a) => a.is_enabled)
          : ctx.allAccounts)
      : ctx.enabledAccounts;

    const targetServerIds = Array.from(new Set(activeAccounts.map((a) => a.server_id)));
    if (targetServerIds.length === 0) {
      metric('catalog.categories.requests', 1, {
        type: mediaType,
        grouped: String(grouped),
        outcome: 'empty',
      });
      return Response.json({
        ok: true,
        categories: [],
        smartCategories: [],
        genres: [],
        years: [],
        playlistGroups: [],
      });
    }

    const db = getSupabaseAdmin();
    const rows: any[] = [];
    const pageSize = 1000;
    for (let offset = 0; offset < 8000; offset += pageSize) {
      const { data: page, error } = await db
        .from('categories')
        .select('id, server_id, external_id, clean_name, raw_name, normalized_name, sort_order')
        .in('server_id', targetServerIds)
        .eq('media_type', mediaType)
        .order('sort_order', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(error.message);
      }
      if (!page || page.length === 0) break;
      rows.push(...page);
      if (page.length < pageSize) break;
    }

    // Pastas originais mescladas entre múltiplos servidores usando normalized_name
    const mergedMap = new Map<string, { category_id: string; category_name: string; parent_id: number; _order: number }>();

    for (const r of rows || []) {
      const acc = ctx.serverToAccountMap.get(r.server_id) || activeAccounts.find((a) => a.server_id === r.server_id);
      const priorityWeight = (acc?.priority || 1) * 10000 + Number(r.sort_order || 0);
      const key = r.normalized_name || r.clean_name.toLowerCase();

      if (!mergedMap.has(key)) {
        mergedMap.set(key, {
          category_id: `norm:${key}`,
          category_name: r.clean_name,
          parent_id: 0,
          _order: priorityWeight,
        });
      }
    }

    const categories = Array.from(mergedMap.values())
      .sort((a, b) => a._order - b._order)
      .map(({ _order, ...item }) => item);

    // Quando grouped=1, retorna também a árvore separada por Lista IPTV (TV Ao Vivo)
    let playlistGroups: any[] | undefined = undefined;
    if (grouped) {
      const rowsByServer = new Map<string, any[]>();
      for (const r of rows || []) {
        const list = rowsByServer.get(r.server_id) || [];
        list.push(r);
        rowsByServer.set(r.server_id, list);
      }

      playlistGroups = activeAccounts
        .map((acc) => {
          const srvCats = rowsByServer.get(acc.server_id) || [];
          return {
            playlistId: acc.id,
            playlistName: acc.profile_name || 'Lista IPTV',
            serverId: acc.server_id,
            categories: srvCats.map((r: any) => ({
              category_id: `acc:${acc.id}:${r.id}`,
              raw_category_id: String(r.external_id || ''),
              category_name: r.clean_name || r.raw_name || 'Canais',
              parent_id: 0,
              playlist_id: acc.id,
              playlist_name: acc.profile_name || 'Lista IPTV',
              server_id: acc.server_id,
            })),
          };
        })
        .filter((g) => g.categories.length > 0);
    }

    // Para Filmes e Séries, consulta as Facetas do Motor Inteligente (Categorias Certas, Múltiplos Gêneros e Anos)
    let smartCategories: { category_id: string; category_name: string; count: number }[] = [];
    let genres: { name: string; count: number }[] = [];
    let years: { year: number; count: number }[] = [];

    if (mediaType === 'movie' || mediaType === 'series') {
      const { data: facets } = await db.rpc('get_vod_smart_facets', {
        p_media_type: mediaType,
        p_server_ids: targetServerIds,
      });

      if (facets) {
        const rawSmart: { name: string; count: number }[] = Array.isArray(facets.smartCategories)
          ? facets.smartCategories
          : [];
        const orderIndex = new Map<string, number>(
          SMART_CATEGORIES_DISPLAY_ORDER.map((name, idx) => [name, idx])
        );

        smartCategories = rawSmart
          .filter((sc) => sc.name && Number(sc.count) > 0)
          .sort((a, b) => {
            const ia = orderIndex.has(a.name) ? orderIndex.get(a.name)! : 999;
            const ib = orderIndex.has(b.name) ? orderIndex.get(b.name)! : 999;
            if (ia !== ib) return ia - ib;
            return b.count - a.count;
          })
          .map((sc) => ({
            category_id: `smart:${sc.name}`,
            category_name: sc.name,
            count: Number(sc.count),
          }));

        if (Number(facets.adultCount || 0) > 0) {
          smartCategories.push({
            category_id: 'smart:Adulto (+18)',
            category_name: 'Adulto (+18)',
            count: Number(facets.adultCount),
          });
        }

        genres = (Array.isArray(facets.genres) ? facets.genres : []).filter(
          (g: any) => g?.name && Number(g.count) > 0
        );

        const maxValidYear = new Date().getFullYear() + 1;
        years = (Array.isArray(facets.years) ? facets.years : []).filter(
          (y: any) => Number(y?.year) >= 1950 && Number(y?.year) <= maxValidYear && Number(y?.count) > 0
        );
      }
    }

    metric('catalog.categories.requests', 1, {
      type: mediaType,
      grouped: String(grouped),
      outcome: 'success',
    });

    return Response.json({
      ok: true,
      categories,
      smartCategories,
      genres,
      years,
      ...(playlistGroups !== undefined ? { playlistGroups } : {}),
    });
  } catch (err: any) {
    metric('catalog.categories.requests', 1, {
      type: mediaType,
      grouped: String(grouped),
      outcome: 'error',
    });
    console.error('Error in GET /api/v1/catalog/categories:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar categorias' }, { status: 500 });
  } finally {
    metric('catalog.categories.duration_ms', performance.now() - startedAt, {
      type: mediaType,
      grouped: String(grouped),
    });
  }
}
