-- Axi Player TV • Smart VOD Classification Engine (Smart Categories, Multi-Genre PT-BR & Release Year)

-- 1. Novas colunas aditivas em media_metadata_cache, vod_movies e series
alter table public.media_metadata_cache
  add column if not exists genres text[] not null default '{}',
  add column if not exists year_int integer;

alter table public.vod_movies
  add column if not exists smart_categories text[] not null default '{}',
  add column if not exists genres text[] not null default '{}',
  add column if not exists is_adult boolean not null default false,
  add column if not exists classification_status text not null default 'pending'
    check (classification_status in ('pending', 'instant', 'enriched'));

alter table public.series
  add column if not exists smart_categories text[] not null default '{}',
  add column if not exists genres text[] not null default '{}',
  add column if not exists is_adult boolean not null default false,
  add column if not exists classification_status text not null default 'pending'
    check (classification_status in ('pending', 'instant', 'enriched'));

-- 2. Índices GIN (arrays multi-valor) e B-Tree compostos para filtragem < 10ms
create index if not exists idx_metadata_cache_type_norm
  on public.media_metadata_cache (media_type, normalized_title);

create index if not exists idx_vod_movies_genres_gin
  on public.vod_movies using gin (genres);

create index if not exists idx_vod_movies_smart_cats_gin
  on public.vod_movies using gin (smart_categories);

create index if not exists idx_vod_movies_server_year
  on public.vod_movies (server_id, release_year desc nulls last)
  where is_adult = false;

create index if not exists idx_vod_movies_norm_title_global
  on public.vod_movies (normalized_title)
  where is_adult = false;

create index if not exists idx_series_genres_gin
  on public.series using gin (genres);

create index if not exists idx_series_smart_cats_gin
  on public.series using gin (smart_categories);

create index if not exists idx_series_server_year
  on public.series (server_id, release_year desc nulls last)
  where is_adult = false;

create index if not exists idx_series_norm_title_global
  on public.series (normalized_title)
  where is_adult = false;

-- 3. Funções determinísticas imutáveis para normalização de Gêneros (PT-BR) e Categorias Inteligentes
create or replace function public.axi_normalize_ascii(p_input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(regexp_replace(
    translate(
      lower(coalesce(p_input, '')),
      'áàâãäéèêëíìîïóòôõöúùûüçñ',
      'aaaaaeeeeiiiiooooouuuucn'
    ),
    '[^a-z0-9\+]+', ' ', 'g'
  ));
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
  if s ~ ' (aventura|adventure) ' then res := array_append(res, 'Aventura'); end if;
  if s ~ ' (comedia|comedy|stand up|humor) ' then res := array_append(res, 'Comédia'); end if;
  if s ~ ' (drama|dramas|novela|novelas|soap|dorama|doramas) ' then res := array_append(res, 'Drama'); end if;
  if s ~ ' (terror|horror|slasher) ' then res := array_append(res, 'Terror'); end if;
  if s ~ ' (suspense|thriller) ' then res := array_append(res, 'Suspense'); end if;
  if s ~ ' (ficcao|ficao|sci fi|science fiction|scifi) ' then res := array_append(res, 'Ficção Científica'); end if;
  if s ~ ' (fantasia|fantasy) ' then res := array_append(res, 'Fantasia'); end if;
  if s ~ ' (romance|romantico|romantica) ' then res := array_append(res, 'Romance'); end if;
  if s ~ ' (animacao|animation|anime|animes|cartoon) ' then res := array_append(res, 'Animação'); end if;
  if s ~ ' (crime|crimes|policial|mafia|investigacao) ' then res := array_append(res, 'Policial'); end if;
  if s ~ ' (misterio|mystery) ' then res := array_append(res, 'Mistério'); end if;
  if s ~ ' (familia|family|infantil|infantis|kids) ' then res := array_append(res, 'Família'); end if;
  if s ~ ' (documentario|documentarios|docu|documentary|biografia|biography) ' then res := array_append(res, 'Documentário'); end if;
  if s ~ ' (guerra|war) ' then res := array_append(res, 'Guerra'); end if;
  if s ~ ' (faroeste|western) ' then res := array_append(res, 'Faroeste'); end if;
  if s ~ ' (historia|history|historico|epico) ' then res := array_append(res, 'História'); end if;
  if s ~ ' (musica|musical|music|show|shows) ' then res := array_append(res, 'Musical'); end if;
  if s ~ ' (reality|talk|news) ' then res := array_append(res, 'Reality & Talk'); end if;

  return res;
end;
$$;

create or replace function public.axi_extract_smart_categories(
  p_cat_name text,
  p_raw_title text,
  p_genre text,
  p_quality text,
  p_audio text,
  p_year integer
)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  c text := ' ' || public.axi_normalize_ascii(p_cat_name) || ' ';
  t text := ' ' || public.axi_normalize_ascii(p_raw_title) || ' ';
  g text := ' ' || public.axi_normalize_ascii(p_genre) || ' ';
  res text[] := '{}';
  current_yr integer := extract(year from now())::integer;
begin
  -- Proteção Adulto (+18) isolada
  if c ~ ' (xxx|adulto|adultos|\+18|18\+|erotico|porn|porno|hentai|sexo) '
     or t ~ ' (xxx|\+18) ' then
    return array['Adulto (+18)'];
  end if;

  if (p_year is not null and p_year >= current_yr)
     or c ~ ' (lancamento|lancamentos|cinema|estreia|estreias) '
     or p_raw_title ~* '\[lan[cç]amento\]' then
    res := array_append(res, 'Lançamentos');
  end if;

  -- Streamings & Estúdios Principais
  if c ~ ' netflix ' then res := array_append(res, 'Netflix'); end if;
  if c ~ ' (prime video|amazon prime|amazon) ' then res := array_append(res, 'Prime Video'); end if;
  if c ~ ' (disney|disney plus|disney\+|star plus|star\+) ' then res := array_append(res, 'Disney+'); end if;
  if c ~ ' (hbo|hbomax|max) ' then res := array_append(res, 'Max (HBO)'); end if;
  if c ~ ' globoplay ' then res := array_append(res, 'Globoplay'); end if;
  if c ~ ' (apple tv|apple tv\+|apple tv plus) ' then res := array_append(res, 'Apple TV+'); end if;
  if c ~ ' (paramount|paramount\+|paramount plus) ' then res := array_append(res, 'Paramount+'); end if;

  -- Universo Marvel & DC
  if c ~ ' (marvel|dc comics|herois) '
     or t ~ ' (marvel|vingadores|avengers|homem aranha|spider man|iron man|homem de ferro|thor|capitao america|deadpool|wolverine|x men|guardioes da galaxia|batman|superman|mulher maravilha|liga da justica|aquaman|coringa|joker) ' then
    res := array_append(res, 'Marvel & DC');
  end if;

  -- Doramas, Novelas, Animes & Dramas Curtos
  if c ~ ' (dorama|doramas|coreano|coreanos|coreana|k drama|asiatico|indianas) ' then
    res := array_append(res, 'Doramas & Asiáticos');
  end if;

  if c ~ ' (novela|novelas|turca|turcas|mexicana|mexicanas|sbt) ' or g ~ ' soap ' then
    res := array_append(res, 'Novelas & Turcas');
  end if;

  if c ~ ' (anime|animes|crunchyroll|funimation) ' then
    res := array_append(res, 'Animes & Crunchyroll');
  end if;

  if c ~ ' (dramas curtos|dramas shorts|reels shorts|curtas) ' then
    res := array_append(res, 'Dramas Curtos & Reels');
  end if;

  -- Qualidade, Idioma & Curadoria Especial
  if coalesce(p_quality, '') = '4K' or c ~ ' (4k|uhd) ' or p_raw_title ~* '\b(4k|uhd|2160p)\b|\[dv\]|\[hdr\]' then
    res := array_append(res, 'Cinema 4K UHD');
  end if;

  if c ~ ' (infantil|infantis|kids|familia|disney) ' then
    res := array_append(res, 'Infantil & Família');
  end if;

  if c ~ ' (nacional|nacionais|brasileir|portugues|portuguesas|brasil paralelo) ' then
    res := array_append(res, 'Nacionais');
  end if;

  if c ~ ' (oscar|premiado|premiados) ' then
    res := array_append(res, 'Premiados & Oscar');
  end if;

  if c ~ ' (classico|classicos) ' or (p_year is not null and p_year > 1920 and p_year <= 2005) then
    res := array_append(res, 'Clássicos');
  end if;

  if coalesce(p_audio, '') = 'LEG' or c ~ ' (legendado|legendados|legendada|legendadas) ' or p_raw_title ~* '\[l\]|\blegendad[oa]\b' then
    res := array_append(res, 'Legendados');
  end if;

  if c ~ ' (looke|lionsgate|amc plus|discovery plus|plutotv|claro video|directv) ' then
    res := array_append(res, 'Outros Streamings');
  end if;

  if c ~ ' (show|shows|religioso|religiosos|gospel|natalino) ' then
    res := array_append(res, 'Shows & Especiais');
  end if;

  if array_length(res, 1) is null then
    res := array['Catálogo Geral'];
  end if;

  return res;
end;
$$;

-- 4. Função RPC de Reconciliação e Cruzamento Inteligente (SECURITY INVOKER respeitando RLS)
create or replace function public.reconcile_vod_intelligence(p_server_id uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_movies_updated integer := 0;
  v_series_updated integer := 0;
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not (select app_internal.is_trusted_backend()) then
    raise exception 'Unauthorized';
  end if;

  -- Normaliza year_int e genres[] na media_metadata_cache quando houver novos registros
  update public.media_metadata_cache mc
  set
    year_int = coalesce(
      mc.year_int,
      case when mc.release_year ~ '^(19\d{2}|20[0-3]\d)$' then mc.release_year::integer else null end
    ),
    genres = case
      when array_length(mc.genres, 1) is null and mc.genre is not null and mc.genre <> ''
        then public.axi_extract_genres(mc.genre)
      else mc.genres
    end
  where (mc.year_int is null and mc.release_year ~ '^(19\d{2}|20[0-3]\d)$')
     or (array_length(mc.genres, 1) is null and mc.genre is not null and mc.genre <> '');

  -- =========================================================================
  -- PASSO 1: Classificação Direta + Vínculo com Cache Global para FILMES
  -- =========================================================================
  with cat_map as (
    select id, raw_name, clean_name,
      case
        when raw_name ~ '(19\d{2}|20[0-3]\d)' and raw_name ~* '(lancamento|oscar|filmes\s+20)'
          then (regexp_match(raw_name, '(19\d{2}|20[0-3]\d)'))[1]::integer
        else null
      end as folder_year
    from public.categories
    where media_type = 'movie'
      and (p_server_id is null or server_id = p_server_id)
  ),
  cache_dedup as (
    select distinct on (normalized_title)
      id as meta_id,
      normalized_title,
      year_int,
      poster_url,
      backdrop_url,
      plot,
      genre,
      genres as meta_genres,
      rating
    from public.media_metadata_cache
    where media_type = 'movie'
    order by normalized_title, updated_at desc
  ),
  computed_movies as (
    select
      src.id,
      (
        coalesce(cm.raw_name, '') ~* '\m(xxx|adultos?|eroticos?|porno?|hentai)\M|\+18|18\+'
        or src.raw_name ~* '\m(xxx)\M|\+18'
      ) as calc_adult,
      coalesce(
        src.release_year,
        case when src.raw_name ~ '(19\d{2}|20[0-3]\d)' then (regexp_match(src.raw_name, '(19\d{2}|20[0-3]\d)'))[1]::integer else null end,
        cd.year_int,
        cm.folder_year
      ) as calc_year,
      coalesce(src.metadata_id, cd.meta_id) as calc_meta_id,
      coalesce(nullif(src.poster_url, ''), cd.poster_url) as calc_poster,
      coalesce(nullif(src.backdrop_url, ''), cd.backdrop_url) as calc_backdrop,
      coalesce(nullif(src.plot, ''), cd.plot) as calc_plot,
      coalesce(nullif(src.genre, ''), cd.genre) as calc_genre_str,
      cm.raw_name as cat_raw_name,
      src.raw_name as item_raw_name,
      src.quality_tag,
      src.audio_tag,
      coalesce(cd.meta_genres, '{}') as meta_genres
    from public.vod_movies src
    left join cat_map cm on cm.id = src.category_id
    left join cache_dedup cd on cd.normalized_title = src.normalized_title
    where (p_server_id is null or src.server_id = p_server_id)
  )
  update public.vod_movies m
  set
    is_adult = c.calc_adult,
    release_year = c.calc_year,
    metadata_id = c.calc_meta_id,
    poster_url = c.calc_poster,
    backdrop_url = c.calc_backdrop,
    plot = c.calc_plot,
    genre = c.calc_genre_str,
    genres = case
      when c.calc_adult then '{}'::text[]
      else (
        select coalesce(array_agg(distinct g order by g), '{}')
        from unnest(
          public.axi_extract_genres(coalesce(c.cat_raw_name, '') || ' ' || coalesce(c.calc_genre_str, ''))
          || c.meta_genres
        ) as g
        where g is not null and g <> ''
      )
    end,
    smart_categories = public.axi_extract_smart_categories(
      coalesce(c.cat_raw_name, ''),
      c.item_raw_name,
      coalesce(c.calc_genre_str, ''),
      c.quality_tag,
      c.audio_tag,
      c.calc_year
    ),
    classification_status = case
      when c.calc_meta_id is not null then 'enriched'
      else 'instant'
    end
  from computed_movies c
  where m.id = c.id;

  get diagnostics v_movies_updated = row_count;

  -- =========================================================================
  -- PASSO 2: Cruzamento Entre Versões/Servidores para FILMES (mesmo título)
  -- =========================================================================
  with target_titles as (
    select distinct normalized_title
    from public.vod_movies
    where (p_server_id is null or server_id = p_server_id)
      and is_adult = false
      and length(normalized_title) >= 3
  ),
  shared_knowledge as (
    select
      vm.normalized_title,
      case when count(distinct vm.release_year) = 1 then max(vm.release_year) else null end as single_year,
      coalesce(
        array_agg(distinct g order by g) filter (where g is not null and g <> ''),
        '{}'
      ) as merged_genres,
      coalesce(
        array_agg(distinct sc order by sc) filter (where sc is not null and sc <> '' and sc <> 'Catálogo Geral' and sc <> 'Cinema 4K UHD' and sc <> 'Legendados'),
        '{}'
      ) as shared_brand_cats
    from public.vod_movies vm
    inner join target_titles tt on tt.normalized_title = vm.normalized_title
    left join lateral unnest(vm.genres) as g on true
    left join lateral unnest(vm.smart_categories) as sc on true
    where vm.is_adult = false
    group by vm.normalized_title
  )
  update public.vod_movies m
  set
    release_year = coalesce(m.release_year, sk.single_year),
    genres = case
      when coalesce(array_length(sk.merged_genres, 1), 0) > 0 then sk.merged_genres
      else m.genres
    end,
    smart_categories = (
      select coalesce(array_agg(distinct x order by x), array['Catálogo Geral'])
      from unnest(
        array_remove(m.smart_categories, 'Catálogo Geral')
        || sk.shared_brand_cats
        || case
             when coalesce(m.release_year, sk.single_year) >= extract(year from now())::integer
               then array['Lançamentos']
             when coalesce(m.release_year, sk.single_year) <= 2005
               then array['Clássicos']
             else '{}'::text[]
           end
      ) as x
      where x is not null and x <> ''
    )
  from shared_knowledge sk
  where m.normalized_title = sk.normalized_title
    and m.is_adult = false
    and (p_server_id is null or m.server_id = p_server_id);

  -- =========================================================================
  -- PASSO 3: Classificação Direta + Vínculo com Cache Global para SÉRIES
  -- =========================================================================
  with cat_map_s as (
    select id, raw_name, clean_name,
      case
        when raw_name ~ '(19\d{2}|20[0-3]\d)' and raw_name ~* '(lancamento|series\s+20)'
          then (regexp_match(raw_name, '(19\d{2}|20[0-3]\d)'))[1]::integer
        else null
      end as folder_year
    from public.categories
    where media_type = 'series'
      and (p_server_id is null or server_id = p_server_id)
  ),
  cache_dedup_s as (
    select distinct on (normalized_title)
      id as meta_id,
      normalized_title,
      year_int,
      poster_url,
      backdrop_url,
      plot,
      genre,
      genres as meta_genres,
      rating
    from public.media_metadata_cache
    where media_type = 'series'
    order by normalized_title, updated_at desc
  ),
  computed_series as (
    select
      src.id,
      (
        coalesce(cms.raw_name, '') ~* '\m(xxx|adultos?|eroticos?|porno?|hentai)\M|\+18|18\+'
        or src.raw_name ~* '\m(xxx)\M|\+18'
      ) as calc_adult,
      coalesce(
        src.release_year,
        case when src.raw_name ~ '(19\d{2}|20[0-3]\d)' then (regexp_match(src.raw_name, '(19\d{2}|20[0-3]\d)'))[1]::integer else null end,
        cds.year_int,
        cms.folder_year
      ) as calc_year,
      coalesce(src.metadata_id, cds.meta_id) as calc_meta_id,
      coalesce(nullif(src.poster_url, ''), cds.poster_url) as calc_poster,
      coalesce(nullif(src.backdrop_url, ''), cds.backdrop_url) as calc_backdrop,
      coalesce(nullif(src.plot, ''), cds.plot) as calc_plot,
      coalesce(nullif(src.genre, ''), cds.genre) as calc_genre_str,
      cms.raw_name as cat_raw_name,
      src.raw_name as item_raw_name,
      coalesce(cds.meta_genres, '{}') as meta_genres
    from public.series src
    left join cat_map_s cms on cms.id = src.category_id
    left join cache_dedup_s cds on cds.normalized_title = src.normalized_title
    where (p_server_id is null or src.server_id = p_server_id)
  )
  update public.series sr
  set
    is_adult = cs.calc_adult,
    release_year = cs.calc_year,
    metadata_id = cs.calc_meta_id,
    poster_url = cs.calc_poster,
    backdrop_url = cs.calc_backdrop,
    plot = cs.calc_plot,
    genre = cs.calc_genre_str,
    genres = case
      when cs.calc_adult then '{}'::text[]
      else (
        select coalesce(array_agg(distinct g order by g), '{}')
        from unnest(
          public.axi_extract_genres(coalesce(cs.cat_raw_name, '') || ' ' || coalesce(cs.calc_genre_str, ''))
          || cs.meta_genres
        ) as g
        where g is not null and g <> ''
      )
    end,
    smart_categories = public.axi_extract_smart_categories(
      coalesce(cs.cat_raw_name, ''),
      cs.item_raw_name,
      coalesce(cs.calc_genre_str, ''),
      null,
      null,
      cs.calc_year
    ),
    classification_status = case
      when cs.calc_meta_id is not null then 'enriched'
      else 'instant'
    end
  from computed_series cs
  where sr.id = cs.id;

  get diagnostics v_series_updated = row_count;

  -- =========================================================================
  -- PASSO 4: Cruzamento Entre Versões/Servidores para SÉRIES
  -- =========================================================================
  with target_series as (
    select distinct normalized_title
    from public.series
    where (p_server_id is null or server_id = p_server_id)
      and is_adult = false
      and length(normalized_title) >= 3
  ),
  shared_series_knowledge as (
    select
      s.normalized_title,
      case when count(distinct s.release_year) = 1 then max(s.release_year) else null end as single_year,
      coalesce(
        array_agg(distinct g order by g) filter (where g is not null and g <> ''),
        '{}'
      ) as merged_genres,
      coalesce(
        array_agg(distinct sc order by sc) filter (where sc is not null and sc <> '' and sc <> 'Catálogo Geral' and sc <> 'Cinema 4K UHD' and sc <> 'Legendados'),
        '{}'
      ) as shared_brand_cats
    from public.series s
    inner join target_series ts on ts.normalized_title = s.normalized_title
    left join lateral unnest(s.genres) as g on true
    left join lateral unnest(s.smart_categories) as sc on true
    where s.is_adult = false
    group by s.normalized_title
  )
  update public.series sr
  set
    release_year = coalesce(sr.release_year, ssk.single_year),
    genres = case
      when coalesce(array_length(ssk.merged_genres, 1), 0) > 0 then ssk.merged_genres
      else sr.genres
    end,
    smart_categories = (
      select coalesce(array_agg(distinct x order by x), array['Catálogo Geral'])
      from unnest(
        array_remove(sr.smart_categories, 'Catálogo Geral')
        || ssk.shared_brand_cats
        || case
             when coalesce(sr.release_year, ssk.single_year) >= extract(year from now())::integer
               then array['Lançamentos']
             when coalesce(sr.release_year, ssk.single_year) <= 2005
               then array['Clássicos']
             else '{}'::text[]
           end
      ) as x
      where x is not null and x <> ''
    )
  from shared_series_knowledge ssk
  where sr.normalized_title = ssk.normalized_title
    and sr.is_adult = false
    and (p_server_id is null or sr.server_id = p_server_id);

  return jsonb_build_object(
    'movies_classified', v_movies_updated,
    'series_classified', v_series_updated
  );
end;
$$;

revoke all on function public.reconcile_vod_intelligence(uuid) from public;
grant execute on function public.reconcile_vod_intelligence(uuid) to anon, authenticated, service_role;

-- Função RPC rápida de sumário de facetas (Categorias Inteligentes, Gêneros e Anos disponíveis nos servidores ativos)
create or replace function public.get_vod_smart_facets(
  p_media_type text,
  p_server_ids uuid[]
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_smart_cats jsonb := '[]'::jsonb;
  v_genres jsonb := '[]'::jsonb;
  v_years jsonb := '[]'::jsonb;
  v_adult_count bigint := 0;
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not (select app_internal.is_trusted_backend()) then
    raise exception 'Unauthorized';
  end if;

  if p_media_type = 'series' then
    select coalesce(jsonb_agg(jsonb_build_object('name', sc, 'count', cnt) order by cnt desc), '[]'::jsonb)
    into v_smart_cats
    from (
      select sc, count(*) as cnt
      from public.series s, lateral unnest(s.smart_categories) as sc
      where s.server_id = any(p_server_ids) and s.is_adult = false
      group by sc
    ) t;

    select coalesce(jsonb_agg(jsonb_build_object('name', g, 'count', cnt) order by g asc), '[]'::jsonb)
    into v_genres
    from (
      select g, count(*) as cnt
      from public.series s, lateral unnest(s.genres) as g
      where s.server_id = any(p_server_ids) and s.is_adult = false
      group by g
    ) t;

    select coalesce(jsonb_agg(jsonb_build_object('year', release_year, 'count', cnt) order by release_year desc), '[]'::jsonb)
    into v_years
    from (
      select release_year, count(*) as cnt
      from public.series s
      where s.server_id = any(p_server_ids) and s.is_adult = false and s.release_year is not null
      group by release_year
      order by release_year desc
      limit 40
    ) t;

    select count(*) into v_adult_count
    from public.series s
    where s.server_id = any(p_server_ids) and s.is_adult = true;
  else
    select coalesce(jsonb_agg(jsonb_build_object('name', sc, 'count', cnt) order by cnt desc), '[]'::jsonb)
    into v_smart_cats
    from (
      select sc, count(*) as cnt
      from public.vod_movies m, lateral unnest(m.smart_categories) as sc
      where m.server_id = any(p_server_ids) and m.is_adult = false
      group by sc
    ) t;

    select coalesce(jsonb_agg(jsonb_build_object('name', g, 'count', cnt) order by g asc), '[]'::jsonb)
    into v_genres
    from (
      select g, count(*) as cnt
      from public.vod_movies m, lateral unnest(m.genres) as g
      where m.server_id = any(p_server_ids) and m.is_adult = false
      group by g
    ) t;

    select coalesce(jsonb_agg(jsonb_build_object('year', release_year, 'count', cnt) order by release_year desc), '[]'::jsonb)
    into v_years
    from (
      select release_year, count(*) as cnt
      from public.vod_movies m
      where m.server_id = any(p_server_ids) and m.is_adult = false and m.release_year is not null
      group by release_year
      order by release_year desc
      limit 40
    ) t;

    select count(*) into v_adult_count
    from public.vod_movies m
    where m.server_id = any(p_server_ids) and m.is_adult = true;
  end if;

  return jsonb_build_object(
    'smartCategories', v_smart_cats,
    'genres', v_genres,
    'years', v_years,
    'adultCount', v_adult_count
  );
end;
$$;

revoke all on function public.get_vod_smart_facets(text, uuid[]) from public;
grant execute on function public.get_vod_smart_facets(text, uuid[]) to anon, authenticated, service_role;
