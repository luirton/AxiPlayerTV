import { getSupabaseAdmin } from '@/lib/supabase';
import { resolveProfileContext } from '@/lib/authContext';

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }
    if (ctx.enabledServerIds.length === 0) {
      return Response.json({ ok: true, categories: [] });
    }

    const url = new URL(req.url);
    const mediaType = (url.searchParams.get('type') || 'movie') as 'live' | 'movie' | 'series';

    const db = getSupabaseAdmin();
    const { data: rows, error } = await db
      .from('categories')
      .select('id, server_id, external_id, clean_name, raw_name, normalized_name, sort_order')
      .in('server_id', ctx.enabledServerIds)
      .eq('media_type', mediaType)
      .order('sort_order', { ascending: true })
      .limit(5000);

    if (error) {
      throw new Error(error.message);
    }

    // Mescla categorias equivalentes entre múltiplos servidores usando normalized_name
    const mergedMap = new Map<string, { category_id: string; category_name: string; parent_id: number; _order: number }>();

    for (const r of rows || []) {
      const acc = ctx.serverToAccountMap.get(r.server_id);
      const priorityWeight = (acc?.priority || 1) * 10000 + Number(r.sort_order || 0);
      const key = r.normalized_name || r.clean_name.toLowerCase();

      if (!mergedMap.has(key)) {
        mergedMap.set(key, {
          category_id: `norm:${key}`,
          category_name: mediaType === 'live' ? r.clean_name : r.clean_name,
          parent_id: 0,
          _order: priorityWeight,
        });
      }
    }

    const categories = Array.from(mergedMap.values())
      .sort((a, b) => a._order - b._order)
      .map(({ _order, ...item }) => item);

    return Response.json({ ok: true, categories });
  } catch (err: any) {
    console.error('Error in GET /api/v1/catalog/categories:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao buscar categorias' }, { status: 500 });
  }
}
