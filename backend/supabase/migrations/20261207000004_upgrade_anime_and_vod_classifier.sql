-- Axi Player TV • Upgrade Smart VOD & Anime Classification Engine (v2 - Sub-second Fast-Path + Anime Engine)

create or replace function public.axi_is_anime(
  p_cat_norm text,
  p_title_norm text,
  p_genre_norm text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    case
      when p_cat_norm ~ ' (xxx|adulto|adultos|\+18|18\+|erotico|porn|porno|hentai|sexo) '
        or p_title_norm ~ ' (xxx|\+18|hentai) '
        then false
      when p_cat_norm ~ ' (anime|animes|crunchyroll|funimation|donghua) '
        or p_genre_norm ~ ' (anime|animes|crunchyroll|funimation|donghua|isekai|shounen|shonen|seinen|shojo) '
        then true
      when string_to_array(trim(p_title_norm), ' ') && array[
        'isekai','shippuden','shounen','shonen','mahou','maou','yuusha','tensei',
        'shinigami','hokage','saiyajin','sharingan','akatsuki','ghibli','naruto',
        'boruto','kimetsu','yaiba','shingeki','kyojin','bleach','pokemon','digimon',
        'beyblade','bakugan','medabots','evangelion','chihiro','totoro','mononoke',
        'ponyo','suzume','akira','haikyuu','kuroko','baki','konosuba','tensura',
        'danmachi','frieren','dandadan','mashle','overlord','gundam','macross',
        'hellsing','berserk','claymore','dororo','inuyasha','yashahime','ranma',
        'precure','bocchi','beastars','parasyte','kiseijuu','mieruko','nagatoro',
        'gotoubun','jigokuraku','noblesse','trigun','megalobox','bakuman','shokugeki',
        'gintama','doraemon','mazinger','devilman','kusuriya','oregairu','monogatari',
        'bakemonogatari','kizumonogatari','durarara','uzumaki','horimiya','toradora',
        'clannad','anohana','noragami','steins'
      ]::text[]
        then true
      when p_title_norm ~ ' (dragon ball|one piece|demon slayer|jujutsu kaisen|attack on titan|boku no hero|my hero academia|chainsaw man|solo leveling|spy x family|cavaleiros do zodiaco|saint seiya|hunter x hunter|black clover|yu gi oh|yu yu hakusho|yuyu hakusho|castelo animado|tumulo dos vagalumes|kimi no na wa|tenki no ko|koe no katachi|death note|fullmetal alchemist|tokyo revengers|tokyo ghoul|blue lock|slam dunk|captain tsubasa|super campeoes|hajime no ippo|kengan ashura|fairy tail|edens zero|nanatsu no taizai|seven deadly sins|sword art online|mushoku tensei|slime datta ken|tate no yuusha|shield hero|goblin slayer|no game no life|log horizon|shangri la frontier|kaiju no 8|sakamoto days|wind breaker|blue exorcist|ao no exorcist|fire force|soul eater|akame ga kill|mirai nikki|bungou stray dogs|psycho pass|code geass|gurren lagann|kill la kill|cyberpunk edgerunners|vinland saga|samurai x|rurouni kenshin|sailor moon|cardcaptor sakura|sakura card captors|madoka magica|fate stay|fate zero|fate grand|fate apocrypha|one punch man|mob psycho|dr stone|assassination classroom|promised neverland|made in abyss|violet evergarden|oshi no ko|kaguya sama|elfen lied|komi san|uzaki chan|takagi san|sono bisque|undead unluck|record of ragnarok|tower of god|god of high school|cowboy bebop|samurai champloo|ghost in the shell|perfect blue|black lagoon|banana fish|yuri on ice|initial d|mf ghost|food wars|detective conan|lupin iii|shin chan|astro boy|apothecary diaries|dungeon meshi|delicious in dungeon|eminence in shadow|angel beats|guilty crown|darling in the franxx|ousama ranking) '
        then true
      when (p_cat_norm ~ ' (animacao|animation) ' or p_genre_norm ~ ' (animacao|animation) ')
        and string_to_array(trim(p_title_norm), ' ') && array[
          'wo','ga','datta','shita','kun','chan','sama','senpai','sensei',
          'ojousama','reijou','akuyaku','lv2','kusoge','kusogee','motoyuusha','joshikousei','doukichan'
        ]::text[]
        then true
      else false
    end;
$$;

create or replace function public.axi_extract_genres(p_source text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text := ' ' || public.axi_normalize_ascii(p_source) || ' ';
  res text[] := '{}';
begin
  if s = '  ' then
    return res;
  end if;

  if s ~ ' (acao|action) ' then res := array_append(res, 'Ação'); end if;
  if s ~ ' (animacao|animation|anime|animes|cartoon|crunchyroll|funimation|donghua) ' then res := array_append(res, 'Animação'); end if;
  if s ~ ' (anime|animes|crunchyroll|funimation|donghua|isekai|shounen|shonen|seinen|shojo) ' then res := array_append(res, 'Animes'); end if;
  if s ~ ' (aventura|adventure) ' then res := array_append(res, 'Aventura'); end if;
  if s ~ ' (comedia|comedy|stand up|humor) ' then res := array_append(res, 'Comédia'); end if;
  if s ~ ' (documentario|documentarios|docu|documentary|biografia|biography|discovery plus) ' then res := array_append(res, 'Documentário'); end if;
  if s ~ ' (drama|dramas|novela|novelas|soap|dorama|doramas) ' then res := array_append(res, 'Drama'); end if;
  if s ~ ' (familia|family|infantil|infantis|kids) ' then res := array_append(res, 'Família'); end if;
  if s ~ ' (fantasia|fantasy) ' then res := array_append(res, 'Fantasia'); end if;
  if s ~ ' (faroeste|western) ' then res := array_append(res, 'Faroeste'); end if;
  if s ~ ' (ficcao|ficao|sci fi|science fiction|scifi) ' then res := array_append(res, 'Ficção Científica'); end if;
  if s ~ ' (guerra|war) ' then res := array_append(res, 'Guerra'); end if;
  if s ~ ' (historia|history|historico|epico) ' then res := array_append(res, 'História'); end if;
  if s ~ ' (misterio|mystery) ' then res := array_append(res, 'Mistério'); end if;
  if s ~ ' (musica|musical|music|show|shows) ' then res := array_append(res, 'Musical'); end if;
  if s ~ ' (crime|crimes|policial|mafia|investigacao) ' then res := array_append(res, 'Policial'); end if;
  if s ~ ' (reality|talk|news) ' then res := array_append(res, 'Reality & Talk'); end if;
  if s ~ ' (romance|romantico|romantica) ' then res := array_append(res, 'Romance'); end if;
  if s ~ ' (suspense|thriller) ' then res := array_append(res, 'Suspense'); end if;
  if s ~ ' (terror|horror|slasher) ' then res := array_append(res, 'Terror'); end if;

  return res;
end;
$$;

-- Reconciliação Ultra-Rápida (< 1s): aproveita a classificação V8 da ingestão e faz apenas cruzamento por índice B-Tree com media_metadata_cache + multi-servidores!
create or replace function public.reconcile_vod_intelligence(p_server_id uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_movies_updated integer := 0;
  v_series_updated integer := 0;
  v_current_yr integer := extract(year from now())::integer;
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not (select app_internal.is_trusted_backend()) then
    raise exception 'Unauthorized';
  end if;

  update public.media_metadata_cache mc
  set
    year_int = coalesce(
      mc.year_int,
      case when mc.release_year ~ '^(19\d{2}|20[0-3]\d)$' then mc.release_year::integer else null end
    ),
    genres = case
      when (array_length(mc.genres, 1) is null or (mc.genre ~* '\manimes?\M' and not ('Animes' = any(mc.genres))))
           and mc.genre is not null and mc.genre <> ''
        then public.axi_extract_genres(mc.genre)
      else mc.genres
    end
  where (mc.year_int is null and mc.release_year ~ '^(19\d{2}|20[0-3]\d)$')
     or (mc.genre is not null and mc.genre <> '' and (array_length(mc.genres, 1) is null or (mc.genre ~* '\manimes?\M' and not ('Animes' = any(mc.genres)))));

  -- 1. Caso haja alguma linha legada com classification_status = 'pending', classifica via SQL
  update public.vod_movies m
  set
    smart_categories = public.axi_extract_smart_categories(coalesce(c.raw_name, ''), m.raw_name, coalesce(m.genre, ''), m.quality_tag, m.audio_tag, m.release_year),
    genres = public.axi_extract_genres(coalesce(c.raw_name, '') || ' ' || coalesce(m.genre, '')),
    classification_status = 'instant'
  from public.categories c
  where m.classification_status = 'pending'
    and c.id = m.category_id
    and (p_server_id is null or m.server_id = p_server_id);

  update public.series sr
  set
    smart_categories = public.axi_extract_smart_categories(coalesce(c.raw_name, ''), sr.raw_name, coalesce(sr.genre, ''), null, null, sr.release_year),
    genres = public.axi_extract_genres(coalesce(c.raw_name, '') || ' ' || coalesce(sr.genre, '')),
    classification_status = 'instant'
  from public.categories c
  where sr.classification_status = 'pending'
    and c.id = sr.category_id
    and (p_server_id is null or sr.server_id = p_server_id);

  -- 2. Reconciliação por Índices B-Tree (Cache Global + Cruzamento Multi-Servidor) para FILMES (< 0.5s)
  with cache_dedup as (
    select distinct on (normalized_title)
      id as meta_id,
      normalized_title,
      year_int,
      poster_url,
      backdrop_url,
      plot,
      genre,
      genres as meta_genres
    from public.media_metadata_cache
    where media_type = 'movie'
    order by normalized_title, updated_at desc
  ),
  multi_titles as (
    select
      vm.normalized_title,
      case when count(distinct vm.release_year) = 1 then max(vm.release_year) else null end as single_year
    from public.vod_movies vm
    where vm.is_adult = false
      and length(vm.normalized_title) >= 4
    group by vm.normalized_title
    having count(*) > 1
       and (p_server_id is null or bool_or(vm.server_id = p_server_id))
  ),
  shared_genres as (
    select vm.normalized_title, array_agg(distinct g order by g) as merged_genres
    from public.vod_movies vm
    inner join multi_titles mt on mt.normalized_title = vm.normalized_title
    cross join lateral unnest(vm.genres) as g
    where vm.is_adult = false and g <> ''
    group by vm.normalized_title
  ),
  shared_cats as (
    select vm.normalized_title, array_agg(distinct sc order by sc) as shared_brand_cats
    from public.vod_movies vm
    inner join multi_titles mt on mt.normalized_title = vm.normalized_title
    cross join lateral unnest(vm.smart_categories) as sc
    where vm.is_adult = false
      and sc not in ('Catálogo Geral', 'Cinema 4K UHD', 'Legendados', 'Clássicos', 'Lançamentos')
    group by vm.normalized_title
  ),
  enriched_candidates as (
    select
      m.id,
      coalesce(m.release_year, cd.year_int, mt.single_year) as next_year,
      coalesce(m.metadata_id, cd.meta_id) as next_meta_id,
      coalesce(nullif(m.poster_url, ''), cd.poster_url) as next_poster,
      coalesce(nullif(m.backdrop_url, ''), cd.backdrop_url) as next_backdrop,
      coalesce(nullif(m.plot, ''), cd.plot) as next_plot,
      coalesce(nullif(m.genre, ''), cd.genre) as next_genre_str,
      (
        select coalesce(array_agg(distinct g order by g), '{}')
        from unnest(m.genres || coalesce(cd.meta_genres, '{}') || coalesce(sg.merged_genres, '{}')) as g
        where g is not null and g <> ''
      ) as next_genres,
      (
        select coalesce(array_agg(distinct x order by x), array['Catálogo Geral'])
        from unnest(
          array_remove(m.smart_categories, 'Catálogo Geral')
          || coalesce(sc.shared_brand_cats, '{}')
          || (case when 'Animes' = any(coalesce(cd.meta_genres, '{}')) then array['Animes'] else '{}'::text[] end)
          || (case
                when coalesce(m.release_year, cd.year_int, mt.single_year) >= v_current_yr then array['Lançamentos']
                when coalesce(m.release_year, cd.year_int, mt.single_year) > 1920 and coalesce(m.release_year, cd.year_int, mt.single_year) <= 2005 then array['Clássicos']
                else '{}'::text[]
              end)
        ) as x
        where x is not null and x <> ''
      ) as next_smart_cats
    from public.vod_movies m
    left join cache_dedup cd on cd.normalized_title = m.normalized_title
    left join multi_titles mt on mt.normalized_title = m.normalized_title
    left join shared_genres sg on sg.normalized_title = m.normalized_title
    left join shared_cats sc on sc.normalized_title = m.normalized_title
    where m.is_adult = false
      and (p_server_id is null or m.server_id = p_server_id)
      and (cd.meta_id is not null or mt.normalized_title is not null)
  )
  update public.vod_movies m
  set
    release_year = ec.next_year,
    metadata_id = ec.next_meta_id,
    poster_url = ec.next_poster,
    backdrop_url = ec.next_backdrop,
    plot = ec.next_plot,
    genre = ec.next_genre_str,
    genres = ec.next_genres,
    smart_categories = ec.next_smart_cats,
    classification_status = case when ec.next_meta_id is not null then 'enriched' else m.classification_status end
  from enriched_candidates ec
  where m.id = ec.id
    and (
      m.release_year is distinct from ec.next_year
      or m.metadata_id is distinct from ec.next_meta_id
      or m.genres is distinct from ec.next_genres
      or m.smart_categories is distinct from ec.next_smart_cats
    );

  get diagnostics v_movies_updated = row_count;

  -- 3. Reconciliação por Índices B-Tree para SÉRIES (< 0.5s)
  with cache_dedup_s as (
    select distinct on (normalized_title)
      id as meta_id,
      normalized_title,
      year_int,
      poster_url,
      backdrop_url,
      plot,
      genre,
      genres as meta_genres
    from public.media_metadata_cache
    where media_type = 'series'
    order by normalized_title, updated_at desc
  ),
  multi_series as (
    select
      s.normalized_title,
      case when count(distinct s.release_year) = 1 then max(s.release_year) else null end as single_year
    from public.series s
    where s.is_adult = false
      and length(s.normalized_title) >= 4
    group by s.normalized_title
    having count(*) > 1
       and (p_server_id is null or bool_or(s.server_id = p_server_id))
  ),
  shared_s_genres as (
    select s.normalized_title, array_agg(distinct g order by g) as merged_genres
    from public.series s
    inner join multi_series ms on ms.normalized_title = s.normalized_title
    cross join lateral unnest(s.genres) as g
    where s.is_adult = false and g <> ''
    group by s.normalized_title
  ),
  shared_s_cats as (
    select s.normalized_title, array_agg(distinct sc order by sc) as shared_brand_cats
    from public.series s
    inner join multi_series ms on ms.normalized_title = s.normalized_title
    cross join lateral unnest(s.smart_categories) as sc
    where s.is_adult = false
      and sc not in ('Catálogo Geral', 'Cinema 4K UHD', 'Legendados', 'Clássicos', 'Lançamentos')
    group by s.normalized_title
  ),
  enriched_s_candidates as (
    select
      sr.id,
      coalesce(sr.release_year, cds.year_int, ms.single_year) as next_year,
      coalesce(sr.metadata_id, cds.meta_id) as next_meta_id,
      coalesce(nullif(sr.poster_url, ''), cds.poster_url) as next_poster,
      coalesce(nullif(sr.backdrop_url, ''), cds.backdrop_url) as next_backdrop,
      coalesce(nullif(sr.plot, ''), cds.plot) as next_plot,
      coalesce(nullif(sr.genre, ''), cds.genre) as next_genre_str,
      (
        select coalesce(array_agg(distinct g order by g), '{}')
        from unnest(sr.genres || coalesce(cds.meta_genres, '{}') || coalesce(sg.merged_genres, '{}')) as g
        where g is not null and g <> ''
      ) as next_genres,
      (
        select coalesce(array_agg(distinct x order by x), array['Catálogo Geral'])
        from unnest(
          array_remove(sr.smart_categories, 'Catálogo Geral')
          || coalesce(sc.shared_brand_cats, '{}')
          || (case when 'Animes' = any(coalesce(cds.meta_genres, '{}')) then array['Animes'] else '{}'::text[] end)
          || (case
                when coalesce(sr.release_year, cds.year_int, ms.single_year) >= v_current_yr then array['Lançamentos']
                when coalesce(sr.release_year, cds.year_int, ms.single_year) > 1920 and coalesce(sr.release_year, cds.year_int, ms.single_year) <= 2005 then array['Clássicos']
                else '{}'::text[]
              end)
        ) as x
        where x is not null and x <> ''
      ) as next_smart_cats
    from public.series sr
    left join cache_dedup_s cds on cds.normalized_title = sr.normalized_title
    left join multi_series ms on ms.normalized_title = sr.normalized_title
    left join shared_s_genres sg on sg.normalized_title = sr.normalized_title
    left join shared_s_cats sc on sc.normalized_title = sr.normalized_title
    where sr.is_adult = false
      and (p_server_id is null or sr.server_id = p_server_id)
      and (cds.meta_id is not null or ms.normalized_title is not null)
  )
  update public.series sr
  set
    release_year = esc.next_year,
    metadata_id = esc.next_meta_id,
    poster_url = esc.next_poster,
    backdrop_url = esc.next_backdrop,
    plot = esc.next_plot,
    genre = esc.next_genre_str,
    genres = esc.next_genres,
    smart_categories = esc.next_smart_cats,
    classification_status = case when esc.next_meta_id is not null then 'enriched' else sr.classification_status end
  from enriched_s_candidates esc
  where sr.id = esc.id
    and (
      sr.release_year is distinct from esc.next_year
      or sr.metadata_id is distinct from esc.next_meta_id
      or sr.genres is distinct from esc.next_genres
      or sr.smart_categories is distinct from esc.next_smart_cats
    );

  get diagnostics v_series_updated = row_count;

  return jsonb_build_object(
    'movies_classified', v_movies_updated,
    'series_classified', v_series_updated
  );
end;
$$;
