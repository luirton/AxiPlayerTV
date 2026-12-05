import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const { count, error } = await db
      .from('iptv_servers')
      .select('*', { count: 'exact', head: true });

    if (error) {
      console.error('Healthcheck DB error:', error);
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }

    return Response.json({
      ok: true,
      service: 'axi-player-tv-api',
      region: process.env.VERCEL_REGION || 'local',
      serversCount: count ?? 0,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Healthcheck fatal error:', err);
    return Response.json({ ok: false, error: err?.message || 'Internal error' }, { status: 500 });
  }
}
