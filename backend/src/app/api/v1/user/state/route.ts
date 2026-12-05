import { getSupabaseAdmin } from '@/lib/supabase';
import { resolveProfileContext } from '@/lib/authContext';

export async function GET(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const db = getSupabaseAdmin();
    const [{ data: favorites }, { data: progress }, { data: collections }] = await Promise.all([
      db.from('user_favorites').select('*').eq('profile_id', ctx.profileId).order('created_at', { ascending: false }),
      db.from('user_watch_progress').select('*').eq('profile_id', ctx.profileId).order('updated_at', { ascending: false }).limit(60),
      db.from('user_collections').select('*').eq('profile_id', ctx.profileId).order('added_at', { ascending: false }),
    ]);

    return Response.json({
      ok: true,
      favorites: favorites || [],
      watchProgress: progress || [],
      collections: collections || [],
    });
  } catch (err: any) {
    console.error('Error in GET /api/v1/user/state:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao carregar estado do usuário' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveProfileContext(req);
    if (!ctx) {
      return Response.json({ ok: false, error: 'Não autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const db = getSupabaseAdmin();
    const kind = body.kind as 'favorite' | 'progress' | 'collection';

    if (kind === 'favorite') {
      const { mediaType, streamId, snapshot, remove } = body;
      if (remove) {
        await db
          .from('user_favorites')
          .delete()
          .eq('profile_id', ctx.profileId)
          .eq('media_type', mediaType)
          .eq('stream_id', String(streamId));
      } else {
        await db.from('user_favorites').upsert(
          {
            profile_id: ctx.profileId,
            media_type: mediaType,
            stream_id: String(streamId),
            snapshot: snapshot || {},
          },
          { onConflict: 'profile_id,media_type,stream_id' }
        );
      }
      return Response.json({ ok: true });
    }

    if (kind === 'progress') {
      const { itemKey, mediaType, streamId, seriesId, seasonNum, episodeNum, positionSec, durationSec, snapshot, remove } = body;
      const key = String(itemKey || `${mediaType}:${streamId}`);
      if (remove) {
        await db
          .from('user_watch_progress')
          .delete()
          .eq('profile_id', ctx.profileId)
          .eq('item_key', key);
      } else {
        await db.from('user_watch_progress').upsert(
          {
            profile_id: ctx.profileId,
            item_key: key,
            media_type: mediaType || 'movie',
            stream_id: String(streamId),
            series_id: seriesId ? String(seriesId) : null,
            season_num: seasonNum ?? null,
            episode_num: episodeNum ?? null,
            position_sec: Number(positionSec || 0),
            duration_sec: Number(durationSec || 0),
            snapshot: snapshot || {},
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'profile_id,item_key' }
        );
      }
      return Response.json({ ok: true });
    }

    if (kind === 'collection') {
      const { listType, mediaType, streamId, snapshot, remove } = body;
      if (remove) {
        await db
          .from('user_collections')
          .delete()
          .eq('profile_id', ctx.profileId)
          .eq('list_type', listType)
          .eq('media_type', mediaType)
          .eq('stream_id', String(streamId));
      } else {
        await db.from('user_collections').upsert(
          {
            profile_id: ctx.profileId,
            list_type: listType,
            media_type: mediaType,
            stream_id: String(streamId),
            snapshot: snapshot || {},
            added_at: new Date().toISOString(),
          },
          { onConflict: 'profile_id,list_type,media_type,stream_id' }
        );
      }
      return Response.json({ ok: true });
    }

    return Response.json({ ok: false, error: 'Tipo de operação inválido' }, { status: 400 });
  } catch (err: any) {
    console.error('Error in POST /api/v1/user/state:', err);
    return Response.json({ ok: false, error: err?.message || 'Erro ao salvar estado do usuário' }, { status: 500 });
  }
}
