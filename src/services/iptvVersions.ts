import { xtreamClient, XtreamClient } from './xtreamClient';
import { backendApi } from './backendApi';
import { VodStream, Category } from '../types/iptv';

export interface AlternativeMovieVersion {
  stream_id: number;
  name: string;
  category_name: string;
  category_id: string;
  container_extension: string;
  stream_icon?: string;
  added?: string;
  direct_source?: string;
  server_name?: string;
  isCurrent?: boolean;
}

/**
 * Normaliza o título para comparação de versões (remove tags como 4K, 2026, Dublado, etc.)
 */
export function normalizeTitle(raw: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/\[.*?\]|\(.*?\)/g, '')
    .replace(/\b(4k|uhd|fhd|hd|sd|dual|dublado|legendado|leg|dub|nacional|pedido|pedidos|lancamento|lancamentos)\b/gi, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Busca versões alternativas de um mesmo filme em todas as categorias E em todos os servidores ativos (Supabase + Vercel)
 */
export async function findAlternativeMovieVersions(
  title: string,
  currentStreamId: number,
  currentCategoryId?: string
): Promise<AlternativeMovieVersion[]> {
  // 1. Consulta instantânea Multi-Servidor no Supabase via App Back
  try {
    const session = await backendApi.getSessionToken();
    if (session) {
      const cloud = await backendApi.getMovieVersionsAndInfo(currentStreamId, title);
      if (cloud.versions && cloud.versions.length > 0) {
        const mapped: AlternativeMovieVersion[] = cloud.versions
          .filter((v: any) => !v.isCurrent && Number(v.stream_id) !== Number(currentStreamId))
          .map((v: any) => {
            const numericId = Number(v.stream_id);
            if (v.direct_source) {
              XtreamClient.registerDirectStream('movie', numericId, v.direct_source);
            }
            return {
              stream_id: numericId,
              name: v.name,
              category_name: v.category_name,
              category_id: String(v.category_id || ''),
              container_extension: v.container_extension || 'mp4',
              stream_icon: v.stream_icon,
              added: v.added,
              direct_source: v.direct_source,
              server_name: v.server_name,
              isCurrent: false,
            };
          });
        if (mapped.length > 0) {
          return mapped;
        }
      }
    }
  } catch (cloudErr) {
    console.warn('[iptvVersions] Fallback local ativado:', cloudErr);
  }

  // 2. Fallback local direto na API Xtream
  const normTitle = normalizeTitle(title);
  if (!normTitle || normTitle.length < 2) return [];

  const results: AlternativeMovieVersion[] = [];

  try {
    const categories: Category[] = await xtreamClient.getVodCategories().catch(() => []);
    if (!categories || categories.length === 0) return [];

    const checkCats = categories
      .filter((c) => c.category_id !== 'favorites' && c.category_id !== currentCategoryId)
      .slice(0, 8);

    for (const cat of checkCats) {
      try {
        const movies: VodStream[] = await xtreamClient.getVodStreams(cat.category_id);
        const match = movies.find(
          (m) => m.stream_id !== currentStreamId && normalizeTitle(m.name) === normTitle
        );
        if (match) {
          results.push({
            stream_id: match.stream_id,
            name: match.name,
            category_name: cat.category_name,
            category_id: match.category_id,
            container_extension: match.container_extension || 'mp4',
            stream_icon: match.stream_icon,
            added: match.added,
            direct_source: match.direct_source,
            isCurrent: false,
          });
        }
      } catch {}
    }
  } catch (err) {
    console.warn('Erro ao buscar versões alternativas:', err);
  }

  return results;
}
