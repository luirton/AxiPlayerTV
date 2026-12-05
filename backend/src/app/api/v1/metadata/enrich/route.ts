import { getOrEnrichMetadata } from '@/engines/metadataEngine';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const title = (url.searchParams.get('title') || '').trim();
    const type = (url.searchParams.get('type') === 'series' ? 'series' : 'movie') as 'movie' | 'series';

    if (!title || title.length < 2) {
      return Response.json({ ok: true, metadata: null });
    }

    const metadata = await getOrEnrichMetadata(title, type);
    return Response.json({ ok: true, metadata });
  } catch (err: any) {
    console.error('Error in GET /api/v1/metadata/enrich:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao enriquecer metadados' }, { status: 500 });
  }
}
