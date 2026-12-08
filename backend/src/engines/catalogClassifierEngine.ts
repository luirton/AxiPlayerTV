import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '../lib/supabase';
import { getOrEnrichMetadata } from './metadataEngine';

export const SMART_CATEGORIES_DISPLAY_ORDER = [
  'Lançamentos',
  'Netflix',
  'Prime Video',
  'Disney+',
  'Max (HBO)',
  'Animes',
  'Globoplay',
  'Apple TV+',
  'Paramount+',
  'Infantil & Animação',
  'Doramas & Asiáticos',
  'Novelas & Turcas',
  'Marvel & DC',
  'Cinema 4K UHD',
  'Dramas Curtos & Reels',
  'Nacionais',
  'Documentários & Biografias',
  'Premiados & Oscar',
  'Clássicos',
  'Legendados',
  'Outros Streamings',
  'Shows & Especiais',
  'Catálogo Geral',
] as const;

export const CANONICAL_GENRES_ORDER = [
  'Ação',
  'Animação',
  'Animes',
  'Aventura',
  'Comédia',
  'Documentário',
  'Drama',
  'Família',
  'Fantasia',
  'Faroeste',
  'Ficção Científica',
  'Guerra',
  'História',
  'Mistério',
  'Musical',
  'Policial',
  'Reality & Talk',
  'Romance',
  'Suspense',
  'Terror',
] as const;

const ANIME_SINGLE_WORDS = new Set([
  'isekai', 'shippuden', 'shounen', 'shonen', 'mahou', 'maou', 'yuusha', 'tensei',
  'shinigami', 'hokage', 'saiyajin', 'sharingan', 'akatsuki', 'ghibli', 'naruto',
  'boruto', 'kimetsu', 'yaiba', 'shingeki', 'kyojin', 'bleach', 'pokemon', 'digimon',
  'beyblade', 'bakugan', 'medabots', 'evangelion', 'chihiro', 'totoro', 'mononoke',
  'ponyo', 'suzume', 'akira', 'haikyuu', 'kuroko', 'baki', 'konosuba', 'tensura',
  'danmachi', 'frieren', 'dandadan', 'mashle', 'overlord', 'gundam', 'macross',
  'hellsing', 'berserk', 'claymore', 'dororo', 'inuyasha', 'yashahime', 'ranma',
  'precure', 'bocchi', 'beastars', 'parasyte', 'kiseijuu', 'mieruko', 'nagatoro',
  'gotoubun', 'jigokuraku', 'noblesse', 'trigun', 'megalobox', 'bakuman', 'shokugeki',
  'gintama', 'doraemon', 'mazinger', 'devilman', 'kusuriya', 'oregairu', 'monogatari',
  'bakemonogatari', 'kizumonogatari', 'durarara', 'uzumaki', 'horimiya', 'toradora',
  'clannad', 'anohana', 'noragami', 'steins',
]);

const ANIME_ROMAJI_IN_ANIMATION = new Set([
  'wo', 'ga', 'datta', 'shita', 'kun', 'chan', 'sama', 'senpai', 'sensei',
  'ojousama', 'reijou', 'akuyaku', 'lv2', 'kusoge', 'kusogee', 'motoyuusha',
  'joshikousei', 'doukichan',
]);

const ANIME_MULTI_WORD_REGEX =
  / (dragon ball|one piece|demon slayer|jujutsu kaisen|attack on titan|boku no hero|my hero academia|chainsaw man|solo leveling|spy x family|cavaleiros do zodiaco|saint seiya|hunter x hunter|black clover|yu gi oh|yu yu hakusho|yuyu hakusho|castelo animado|spirited away|meu amigo totoro|princesa mononoke|tumulo dos vagalumes|kimi no na wa|tenki no ko|koe no katachi|death note|fullmetal alchemist|tokyo revengers|tokyo ghoul|blue lock|slam dunk|captain tsubasa|super campeoes|hajime no ippo|kengan ashura|fairy tail|edens zero|nanatsu no taizai|seven deadly sins|sword art online|mushoku tensei|slime datta ken|tate no yuusha|shield hero|goblin slayer|no game no life|log horizon|shangri la frontier|kaiju no 8|sakamoto days|wind breaker|blue exorcist|ao no exorcist|fire force|enen no shouboutai|soul eater|akame ga kill|mirai nikki|bungou stray dogs|psycho pass|code geass|gurren lagann|kill la kill|cyberpunk edgerunners|vinland saga|samurai x|rurouni kenshin|sailor moon|cardcaptor sakura|sakura card captors|madoka magica|fate stay|fate zero|fate grand|fate apocrypha|one punch man|mob psycho|dr stone|assassination classroom|ansatsu kyoushitsu|promised neverland|made in abyss|violet evergarden|oshi no ko|kaguya sama|elfen lied|komi san|uzaki chan|takagi san|kanojo okarishimasu|sono bisque|undead unluck|record of ragnarok|shuumatsu no valkyrie|tower of god|god of high school|cowboy bebop|samurai champloo|ghost in the shell|perfect blue|serial experiments lain|ergo proxy|black lagoon|banana fish|yuri on ice|initial d|mf ghost|food wars|detective conan|lupin iii|shin chan|astro boy|apothecary diaries|dungeon meshi|delicious in dungeon|youkoso jitsuryoku|kage no jitsuryokusha|eminence in shadow|angel beats|guilty crown|darling in the franxx|ousama ranking|fumetsu no anata) /;

function normalizeAsciiTokens(input?: string | null): string {
  if (!input) return '  ';
  const clean = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean ? ` ${clean} ` : '  ';
}

export function isAnimeItem(params: {
  categoryRawName?: string | null;
  rawTitle?: string | null;
  rawGenre?: string | null;
}): boolean {
  const c = normalizeAsciiTokens(params.categoryRawName);
  const t = normalizeAsciiTokens(params.rawTitle);
  const g = normalizeAsciiTokens(params.rawGenre);

  if (
    / (xxx|adulto|adultos|\+18|18\+|erotico|porn|porno|hentai|sexo) /.test(c) ||
    / (xxx|\+18|hentai) /.test(t)
  ) {
    return false;
  }

  if (
    / (anime|animes|crunchyroll|funimation|donghua) /.test(c) ||
    / (anime|animes|crunchyroll|funimation|donghua|isekai|shounen|shonen|seinen|shojo) /.test(g)
  ) {
    return true;
  }

  const titleWords = t.trim().split(' ');
  for (const w of titleWords) {
    if (ANIME_SINGLE_WORDS.has(w)) return true;
  }

  if (ANIME_MULTI_WORD_REGEX.test(t)) {
    return true;
  }

  if (/ (animacao|animation) /.test(c) || / (animacao|animation) /.test(g)) {
    for (const w of titleWords) {
      if (ANIME_ROMAJI_IN_ANIMATION.has(w)) return true;
    }
  }

  return false;
}

/**
 * Converte qualquer string de gêneros (PT-BR, Inglês, pastas IPTV) em lista padronizada de múltiplos gêneros
 */
export function extractCanonicalGenres(sourceText?: string | null): string[] {
  const s = normalizeAsciiTokens(sourceText);
  if (s === '  ') return [];

  const found = new Set<string>();
  if (/ (acao|action) /.test(s)) found.add('Ação');
  if (/ (animacao|animation|anime|animes|cartoon|crunchyroll|funimation|donghua) /.test(s)) found.add('Animação');
  if (/ (anime|animes|crunchyroll|funimation|donghua|isekai|shounen|shonen|seinen|shojo) /.test(s)) found.add('Animes');
  if (/ (aventura|adventure) /.test(s)) found.add('Aventura');
  if (/ (comedia|comedy|stand up|humor) /.test(s)) found.add('Comédia');
  if (/ (documentario|documentarios|docu|documentary|biografia|biography|discovery plus) /.test(s)) found.add('Documentário');
  if (/ (drama|dramas|novela|novelas|soap|dorama|doramas) /.test(s)) found.add('Drama');
  if (/ (familia|family|infantil|infantis|kids) /.test(s)) found.add('Família');
  if (/ (fantasia|fantasy) /.test(s)) found.add('Fantasia');
  if (/ (faroeste|western) /.test(s)) found.add('Faroeste');
  if (/ (ficcao|ficao|sci fi|science fiction|scifi) /.test(s)) found.add('Ficção Científica');
  if (/ (guerra|war) /.test(s)) found.add('Guerra');
  if (/ (historia|history|historico|epico) /.test(s)) found.add('História');
  if (/ (misterio|mystery) /.test(s)) found.add('Mistério');
  if (/ (musica|musical|music|show|shows) /.test(s)) found.add('Musical');
  if (/ (crime|crimes|policial|mafia|investigacao) /.test(s)) found.add('Policial');
  if (/ (reality|talk|news) /.test(s)) found.add('Reality & Talk');
  if (/ (romance|romantico|romantica) /.test(s)) found.add('Romance');
  if (/ (suspense|thriller) /.test(s)) found.add('Suspense');
  if (/ (terror|horror|slasher) /.test(s)) found.add('Terror');

  return Array.from(found).sort();
}

export function extractSmartCategories(params: {
  categoryRawName?: string | null;
  rawTitle?: string | null;
  rawGenre?: string | null;
  qualityTag?: string | null;
  audioTag?: string | null;
  releaseYear?: number | null;
}): { isAdult: boolean; isAnime: boolean; smartCategories: string[] } {
  const c = normalizeAsciiTokens(params.categoryRawName);
  const t = normalizeAsciiTokens(params.rawTitle);
  const g = normalizeAsciiTokens(params.rawGenre);
  const rawTitle = params.rawTitle || '';
  const currentYear = new Date().getFullYear();

  if (
    / (xxx|adulto|adultos|\+18|18\+|erotico|porn|porno|hentai|sexo) /.test(c) ||
    / (xxx|\+18|hentai) /.test(t)
  ) {
    return { isAdult: true, isAnime: false, smartCategories: ['Adulto (+18)'] };
  }

  const animeDetected = isAnimeItem({
    categoryRawName: params.categoryRawName,
    rawTitle: params.rawTitle,
    rawGenre: params.rawGenre,
  });

  const cats = new Set<string>();

  if (
    (params.releaseYear && params.releaseYear >= currentYear) ||
    / (lancamento|lancamentos|cinema|estreia|estreias) /.test(c) ||
    /(\[|\()lan[cç]amentos?(\]|\))/i.test(rawTitle)
  ) {
    cats.add('Lançamentos');
  }

  if (/ netflix /.test(c)) cats.add('Netflix');
  if (/ (prime video|amazon prime|amazon) /.test(c)) cats.add('Prime Video');
  if (/ (disney|disney plus|disney\+|star plus|star\+) /.test(c)) cats.add('Disney+');
  if (/ (hbo|hbomax|max) /.test(c)) cats.add('Max (HBO)');
  if (/ globoplay /.test(c)) cats.add('Globoplay');
  if (/ (apple tv|apple tv\+|apple tv plus) /.test(c)) cats.add('Apple TV+');
  if (/ (paramount|paramount\+|paramount plus) /.test(c)) cats.add('Paramount+');

  if (animeDetected) {
    cats.add('Animes');
  }

  if (
    / (infantil|infantis|kids|familia|disney|cartoon|nickelodeon|nick jr|discovery kids|gloob) /.test(c) ||
    (!animeDetected && (/ (animacao|animation) /.test(c) || / (familia|family|kids) /.test(g)))
  ) {
    cats.add('Infantil & Animação');
  }

  if (
    / (marvel|dc comics|herois) /.test(c) ||
    (!animeDetected &&
      / (marvel|vingadores|avengers|homem aranha|spider man|iron man|homem de ferro|thor|capitao america|deadpool|wolverine|x men|guardioes da galaxia|pantera negra|black panther|doutor estranho|doctor strange|capita marvel|viuva negra|shang chi|eternos|homem formiga|batman|superman|mulher maravilha|liga da justica|aquaman|coringa|flash|shazam|adao negro|esquadrao suicida|watchmen|constantine|venom|morbius|kraven) /.test(
        t
      ))
  ) {
    cats.add('Marvel & DC');
  }

  if (/ (dorama|doramas|coreano|coreanos|coreana|k drama|asiatico|indianas) /.test(c)) {
    cats.add('Doramas & Asiáticos');
  }

  if (/ (novela|novelas|turca|turcas|mexicana|mexicanas|sbt) /.test(c) || / soap /.test(g)) {
    cats.add('Novelas & Turcas');
  }

  if (/ (dramas curtos|dramas shorts|reels shorts|curtas) /.test(c)) {
    cats.add('Dramas Curtos & Reels');
  }

  if (
    params.qualityTag === '4K' ||
    / (4k|uhd) /.test(c) ||
    /\b(4k|uhd|2160p)\b|\[dv\]|\[hdr\]/i.test(rawTitle)
  ) {
    cats.add('Cinema 4K UHD');
  }

  if (/ (nacional|nacionais|brasileir|portugues|portuguesas|brasil paralelo) /.test(c)) {
    cats.add('Nacionais');
  }

  if (
    / (documentario|documentarios|docu|documentary|biografia|discovery plus|history) /.test(c) ||
    / (documentario|documentary|biography) /.test(g)
  ) {
    cats.add('Documentários & Biografias');
  }

  if (/ (oscar|premiado|premiados) /.test(c)) {
    cats.add('Premiados & Oscar');
  }

  if (/ (classico|classicos) /.test(c) || (params.releaseYear && params.releaseYear > 1920 && params.releaseYear <= 2005)) {
    cats.add('Clássicos');
  }

  if (
    params.audioTag === 'LEG' ||
    / (legendado|legendados|legendada|legendadas) /.test(c) ||
    /(\[|\()(l|leg|sub)(\]|\))|\blegendad[oa]s?\b/i.test(rawTitle)
  ) {
    cats.add('Legendados');
  }

  if (/ (looke|lionsgate|amc plus|discovery plus|plutotv|claro video|directv|telecine|mubi|starz|mgm|hulu|peacock|universal) /.test(c)) {
    cats.add('Outros Streamings');
  }

  if (/ (show|shows|religioso|religiosos|gospel|natalino) /.test(c)) {
    cats.add('Shows & Especiais');
  }

  if (cats.size === 0) {
    cats.add('Catálogo Geral');
  }

  return {
    isAdult: false,
    isAnime: animeDetected,
    smartCategories: Array.from(cats).sort(),
  };
}

export function extractFolderReleaseYear(categoryRawName?: string | null): number | null {
  if (!categoryRawName) return null;
  if (!/(lancamento|oscar|filmes\s+20|series\s+20)/i.test(categoryRawName)) return null;
  const m = categoryRawName.match(/(19\d{2}|20[0-3]\d)/);
  return m ? Number(m[1]) : null;
}

/**
 * Camada 1: Classifica em memória V8 instantaneamente durante a ingestão de uma nova lista
 */
export function classifyVodItemInstant(params: {
  categoryRawName?: string | null;
  rawTitle: string;
  rawGenre?: string | null;
  qualityTag?: string | null;
  audioTag?: string | null;
  parsedYear?: number | null;
}): {
  isAdult: boolean;
  releaseYear: number | null;
  genres: string[];
  smartCategories: string[];
  classificationStatus: 'instant';
} {
  const folderYear = extractFolderReleaseYear(params.categoryRawName);
  const resolvedYear = params.parsedYear || folderYear || null;

  const { isAdult, isAnime, smartCategories } = extractSmartCategories({
    categoryRawName: params.categoryRawName,
    rawTitle: params.rawTitle,
    rawGenre: params.rawGenre,
    qualityTag: params.qualityTag,
    audioTag: params.audioTag,
    releaseYear: resolvedYear,
  });

  const genreSet = new Set<string>(
    isAdult ? [] : extractCanonicalGenres(`${params.categoryRawName || ''} ${params.rawGenre || ''}`)
  );
  if (!isAdult && isAnime) {
    genreSet.add('Animes');
    genreSet.add('Animação');
  }

  return {
    isAdult,
    releaseYear: resolvedYear,
    genres: Array.from(genreSet).sort(),
    smartCategories,
    classificationStatus: 'instant',
  };
}

async function runWithConcurrency<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>) {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

/**
 * Camada 2: Motor completo pós-adição de lista (Reconciliação SQL Cruzada < 1s + Enriquecimento Externo IMDb/Cinemeta/iTunes BR)
 */
export async function runServerClassificationEngine(
  serverId: string,
  options: { enrichExternalBatchSize?: number } = {}
): Promise<{
  reconciled: any;
  enrichedMovies: number;
  enrichedSeries: number;
}> {
  const startedAt = performance.now();
  const db = getSupabaseAdmin();
  const batchLimit = Math.max(0, options.enrichExternalBatchSize ?? 60);

  // 1. Executa reconciliação SQL rápida por índices B-Tree (propaga anos, Animes e gêneros entre versões/servidores + cache)
  const { data: reconciled, error: rpcErr } = await db.rpc('reconcile_vod_intelligence', {
    p_server_id: serverId,
  });
  if (rpcErr) {
    console.warn('[ClassifierEngine] Aviso em reconcile_vod_intelligence:', rpcErr.message);
  }

  let enrichedMovies = 0;
  let enrichedSeries = 0;

  if (batchLimit > 0) {
    // 2. Seleciona títulos únicos sem metadados externos completos (priorizando quem ainda não tem ano ou gênero)
    const [{ data: movieCandidates }, { data: seriesCandidates }] = await Promise.all([
      db
        .from('vod_movies')
        .select('title, raw_name, normalized_title, release_year, genres, smart_categories')
        .eq('server_id', serverId)
        .eq('is_adult', false)
        .eq('classification_status', 'instant')
        .or('release_year.is.null,genres.eq.{}')
        .order('sort_order', { ascending: true })
        .limit(batchLimit * 2),
      db
        .from('series')
        .select('title, raw_name, normalized_title, release_year, genres, smart_categories')
        .eq('server_id', serverId)
        .eq('is_adult', false)
        .eq('classification_status', 'instant')
        .or('release_year.is.null,genres.eq.{}')
        .order('sort_order', { ascending: true })
        .limit(Math.ceil(batchLimit * 1.2)),
    ]);

    const uniqueMovies = new Map<string, any>();
    for (const m of movieCandidates || []) {
      if (m.normalized_title && !uniqueMovies.has(m.normalized_title) && uniqueMovies.size < batchLimit) {
        uniqueMovies.set(m.normalized_title, m);
      }
    }

    const uniqueSeries = new Map<string, any>();
    const seriesCap = Math.max(15, Math.floor(batchLimit / 2));
    for (const s of seriesCandidates || []) {
      if (s.normalized_title && !uniqueSeries.has(s.normalized_title) && uniqueSeries.size < seriesCap) {
        uniqueSeries.set(s.normalized_title, s);
      }
    }

    await runWithConcurrency(Array.from(uniqueMovies.values()), 6, async (candidate) => {
      try {
        const meta = await getOrEnrichMetadata(candidate.raw_name || candidate.title, 'movie');
        if (!meta) return;

        const yearNum = meta.year && /^(19\d{2}|20[0-3]\d)$/.test(meta.year) ? Number(meta.year) : candidate.release_year;
        const mergedGenres = Array.from(
          new Set([...(candidate.genres || []), ...(meta.genres || [])])
        ).sort();

        const currentYear = new Date().getFullYear();
        const nextSmart = new Set<string>(
          (candidate.smart_categories || []).filter((c: string) => c !== 'Catálogo Geral')
        );
        if (mergedGenres.includes('Animes')) nextSmart.add('Animes');
        if (mergedGenres.includes('Documentário')) nextSmart.add('Documentários & Biografias');
        if (yearNum && yearNum >= currentYear) nextSmart.add('Lançamentos');
        if (yearNum && yearNum > 1920 && yearNum <= 2005) nextSmart.add('Clássicos');
        if (nextSmart.size === 0) nextSmart.add('Catálogo Geral');

        const updates: Record<string, any> = {
          classification_status: 'enriched',
          genres: mergedGenres,
          smart_categories: Array.from(nextSmart).sort(),
        };
        if (yearNum) updates.release_year = yearNum;
        if (meta.genre) updates.genre = meta.genre;
        if (meta.plot) updates.plot = meta.plot;
        if (meta.backdrop) updates.backdrop_url = meta.backdrop;
        if (meta.metadataId) updates.metadata_id = meta.metadataId;

        await db
          .from('vod_movies')
          .update(updates)
          .eq('server_id', serverId)
          .eq('normalized_title', candidate.normalized_title);

        enrichedMovies++;
      } catch {}
    });

    await runWithConcurrency(Array.from(uniqueSeries.values()), 6, async (candidate) => {
      try {
        const meta = await getOrEnrichMetadata(candidate.raw_name || candidate.title, 'series');
        if (!meta) return;

        const yearNum = meta.year && /^(19\d{2}|20[0-3]\d)$/.test(meta.year) ? Number(meta.year) : candidate.release_year;
        const mergedGenres = Array.from(
          new Set([...(candidate.genres || []), ...(meta.genres || [])])
        ).sort();

        const currentYear = new Date().getFullYear();
        const nextSmart = new Set<string>(
          (candidate.smart_categories || []).filter((c: string) => c !== 'Catálogo Geral')
        );
        if (mergedGenres.includes('Animes')) nextSmart.add('Animes');
        if (mergedGenres.includes('Documentário')) nextSmart.add('Documentários & Biografias');
        if (yearNum && yearNum >= currentYear) nextSmart.add('Lançamentos');
        if (yearNum && yearNum > 1920 && yearNum <= 2005) nextSmart.add('Clássicos');
        if (nextSmart.size === 0) nextSmart.add('Catálogo Geral');

        const updates: Record<string, any> = {
          classification_status: 'enriched',
          genres: mergedGenres,
          smart_categories: Array.from(nextSmart).sort(),
        };
        if (yearNum) updates.release_year = yearNum;
        if (meta.genre) updates.genre = meta.genre;
        if (meta.plot) updates.plot = meta.plot;
        if (meta.backdrop) updates.backdrop_url = meta.backdrop;
        if (meta.metadataId) updates.metadata_id = meta.metadataId;

        await db
          .from('series')
          .update(updates)
          .eq('server_id', serverId)
          .eq('normalized_title', candidate.normalized_title);

        enrichedSeries++;
      } catch {}
    });
  }

  metric('vod.classifier.enriched_items', enrichedMovies + enrichedSeries, { outcome: 'success' });
  metric('vod.classifier.duration_ms', performance.now() - startedAt);

  return {
    reconciled: reconciled || null,
    enrichedMovies,
    enrichedSeries,
  };
}
