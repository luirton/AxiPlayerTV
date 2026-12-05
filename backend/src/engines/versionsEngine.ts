import { getSupabaseAdmin } from '../lib/supabase';
import { buildStreamDirectUrl, RequestProfileContext } from '../lib/authContext';
import { normalizeVersionKey } from '../lib/normalizer';

export interface UnifiedMovieVersion {
  stream_id: number | string;
  name: string;
  category_name: string;
  category_id: string;
  container_extension: string;
  stream_icon?: string;
  added?: string;
  quality_tag?: string | null;
  audio_tag?: string | null;
  server_id: string;
  server_name: string;
  account_id: string;
  direct_source: string;
  isCurrent: boolean;
}

const QUALITY_RANK: Record<string, number> = {
  '4K': 4,
  FHD: 3,
  HD: 2,
  SD: 1,
};

export async function findUnifiedMovieVersions(
  ctx: RequestProfileContext,
  params: {
    currentStreamId?: string;
    currentServerId?: string;
    rawTitle?: string;
  }
): Promise<UnifiedMovieVersion[]> {
  if (ctx.enabledServerIds.length === 0) return [];
  const db = getSupabaseAdmin();

  let targetNormTitle = params.rawTitle ? normalizeVersionKey(params.rawTitle) : '';
  let currentRow: any = null;

  if (params.currentStreamId) {
    let q = db
      .from('vod_movies')
      .select('*, category:categories(id, external_id, clean_name)')
      .eq('stream_id', String(params.currentStreamId))
      .in('server_id', ctx.enabledServerIds);

    if (params.currentServerId) {
      q = q.eq('server_id', params.currentServerId);
    }
    const { data } = await q.limit(1).maybeSingle();
    if (data) {
      currentRow = data;
      if (!targetNormTitle) {
        targetNormTitle = data.normalized_title;
      }
    }
  }

  if (!targetNormTitle || targetNormTitle.length < 2) return [];

  const { data: rows } = await db
    .from('vod_movies')
    .select('*, category:categories(id, external_id, clean_name)')
    .in('server_id', ctx.enabledServerIds)
    .eq('normalized_title', targetNormTitle)
    .limit(30);

  if (!rows || rows.length === 0) return [];

  const multiServer = ctx.enabledServerIds.length > 1;

  const versions: UnifiedMovieVersion[] = rows
    .map((r: any) => {
      const acc = ctx.serverToAccountMap.get(r.server_id);
      if (!acc) return null;

      const isCurrent =
        String(r.stream_id) === String(params.currentStreamId || '') &&
        (!params.currentServerId || r.server_id === params.currentServerId);

      const catName = r.category?.clean_name || 'Filmes';
      const displayCategory = multiServer ? `${acc.profile_name} • ${catName}` : catName;

      return {
        stream_id: /^\d+$/.test(String(r.stream_id)) ? Number(r.stream_id) : r.stream_id,
        name: multiServer ? `[${acc.profile_name}] ${r.raw_name}` : r.raw_name,
        category_name: displayCategory,
        category_id: r.category?.id || String(r.external_category_id || ''),
        container_extension: r.ext || 'mp4',
        stream_icon: r.poster_url || undefined,
        added: r.added_at || undefined,
        quality_tag: r.quality_tag,
        audio_tag: r.audio_tag,
        server_id: r.server_id,
        server_name: acc.profile_name,
        account_id: acc.id,
        direct_source: buildStreamDirectUrl(acc, 'movie', String(r.stream_id), r.ext || 'mp4', r.direct_url),
        isCurrent,
        _priority: acc.priority,
        _qRank: QUALITY_RANK[r.quality_tag || ''] || 0,
      };
    })
    .filter(Boolean) as any[];

  versions.sort((a: any, b: any) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    if (a._priority !== b._priority) return a._priority - b._priority;
    return b._qRank - a._qRank;
  });

  return versions.map(({ _priority, _qRank, ...clean }: any) => clean);
}
