import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { FocusableCard } from '../../src/components/tv/FocusableCard';
import {
  TVVodFilterHeader,
  VodCatalogViewMode,
  VodSortMode,
} from '../../src/components/tv/TVVodFilterHeader';
import { TVMovieDetailsModal } from '../../src/components/tv/TVMovieDetailsModal';
import { xtreamClient } from '../../src/services/xtreamClient';
import { storage } from '../../src/services/storage';
import { colors } from '../../src/theme/colors';
import { Category, VodStream } from '../../src/types/iptv';

function resolveServerCategoryParam(ids: string[]): string {
  if (ids.length === 0 || ids.includes('all')) return 'all';
  if (ids.includes('favorites')) return 'favorites';
  if (ids.every((id) => id.startsWith('smart:'))) {
    if (ids.length === 1) return ids[0];
    return `smart:${ids.map((id) => id.slice(6)).join('|')}`;
  }
  return ids[0];
}

export default function TVMoviesScreen() {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const { categoryId: targetCategoryId, movieId: targetMovieId } = useLocalSearchParams<{
    categoryId?: string;
    movieId?: string;
  }>();

  // Cálculo responsivo de 5 colunas preenchendo a área útil ao lado da TVSidebar (72px)
  const posterCardWidth = useMemo(() => {
    const usable = Math.max(640, screenWidth - 72 - 48);
    return Math.floor((usable - 16 * 4) / 5);
  }, [screenWidth]);

  // Catalog & Smart Engine Facets State
  const [viewMode, setViewMode] = useState<VodCatalogViewMode>('smart');
  const [rawCategories, setRawCategories] = useState<Category[]>([]);
  const [smartCategories, setSmartCategories] = useState<Category[]>([]);
  const [availableGenres, setAvailableGenres] = useState<{ name: string; count: number }[]>([]);
  const [availableYears, setAvailableYears] = useState<{ year: number; count: number }[]>([]);

  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedYear, setSelectedYear] = useState<string>('all');

  const [movies, setMovies] = useState<VodStream[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [sortMode, setSortMode] = useState<VodSortMode>('default');
  const [isLoading, setIsLoading] = useState(true);
  const [isContentLoading, setIsContentLoading] = useState(false);

  // Details Modal State
  const [selectedMovieForDetails, setSelectedMovieForDetails] = useState<VodStream | null>(null);

  const buildCategoryBarList = useCallback(
    (mode: VodCatalogViewMode, favIds: number[], smartCats: Category[], rawCats: Category[]): Category[] => {
      const base: Category[] = [
        {
          category_id: 'all',
          category_name: 'Todos os Filmes',
        },
      ];
      if (favIds.length > 0) {
        base.push({
          category_id: 'favorites',
          category_name: 'Favoritos',
        });
      }
      if (mode === 'smart' && smartCats.length > 0) {
        base.push(...smartCats);
      } else {
        base.push(...rawCats);
      }
      return base;
    },
    []
  );

  const activeCategories = useMemo(
    () => buildCategoryBarList(viewMode, favoriteIds, smartCategories, rawCategories),
    [buildCategoryBarList, viewMode, favoriteIds, smartCategories, rawCategories]
  );

  const primarySelectedCategoryName = useMemo(() => {
    if (selectedCategoryIds.length === 0) return 'Todos os Filmes';
    const first = activeCategories.find((c) => c.category_id === selectedCategoryIds[0]);
    return first?.category_name || 'Filmes';
  }, [activeCategories, selectedCategoryIds]);

  useEffect(() => {
    loadMovieCatalogAndFacets();
  }, []);

  const loadMovieCatalogAndFacets = async () => {
    try {
      setIsLoading(true);
      const profile = await storage.getActiveProfile();
      if (!profile) return;
      xtreamClient.setCredentials(profile.serverUrl, profile.username, profile.password);

      const [favIds, facets] = await Promise.all([
        storage.getMovieFavorites().catch(() => []),
        xtreamClient.getVodFacets('movie').catch(() => ({
          categories: [],
          smartCategories: [],
          genres: [],
          years: [],
        })),
      ]);

      setFavoriteIds(favIds || []);
      setRawCategories(facets.categories || []);
      setSmartCategories(facets.smartCategories || []);
      setAvailableGenres(facets.genres || []);
      setAvailableYears(facets.years || []);

      const initialMode: VodCatalogViewMode =
        targetCategoryId &&
        !targetCategoryId.startsWith('smart:') &&
        targetCategoryId !== 'all' &&
        targetCategoryId !== 'favorites'
          ? 'raw'
          : facets.smartCategories.length > 0
          ? 'smart'
          : 'raw';

      setViewMode(initialMode);
      const catList = buildCategoryBarList(
        initialMode,
        favIds || [],
        facets.smartCategories || [],
        facets.categories || []
      );

      let initialIds: string[] = [];
      if (targetCategoryId && targetCategoryId !== 'all') {
        const match = catList.find((c) => String(c.category_id) === String(targetCategoryId));
        if (match) initialIds = [match.category_id];
      }
      setSelectedCategoryIds(initialIds);
      await fetchFilteredMovies(resolveServerCategoryParam(initialIds), [], 'all', 'default');

      if (targetMovieId) {
        try {
          const info = await xtreamClient.getVodInfo(Number(targetMovieId));
          if (info && info.movie_data) {
            setSelectedMovieForDetails({
              stream_id: Number(targetMovieId),
              name: info.movie_data.name || '',
              stream_icon: info.movie_data.stream_icon || '',
              container_extension: info.movie_data.container_extension || 'mp4',
            } as any);
          }
        } catch (e) {
          console.warn('Erro ao abrir detalhes do filme alvo:', e);
        }
      }
    } catch (err) {
      console.error('Error loading movie categories:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchFilteredMovies = async (
    categoryParam: string,
    genresFilter: string[],
    yearFilter: string,
    sort: VodSortMode
  ) => {
    setIsContentLoading(true);
    try {
      let list: VodStream[] = [];
      if (categoryParam === 'favorites') {
        list = await storage.getFavoriteMovies();
      } else {
        list = await xtreamClient.getVodStreamsFiltered({
          categoryId: categoryParam,
          genres: genresFilter,
          year: yearFilter === 'all' ? '' : yearFilter,
          sort,
        });
      }
      setMovies(list || []);
    } catch (err) {
      console.error('Error loading movies:', err);
    } finally {
      setIsContentLoading(false);
    }
  };

  const handleSwitchViewMode = (nextMode: VodCatalogViewMode) => {
    if (nextMode === viewMode) return;
    setViewMode(nextMode);
    setSelectedCategoryIds([]);
    fetchFilteredMovies('all', selectedGenres, selectedYear, sortMode);
  };

  const handleSelectAllCategories = () => {
    if (selectedCategoryIds.length === 0) return;
    setSelectedCategoryIds([]);
    fetchFilteredMovies('all', selectedGenres, selectedYear, sortMode);
  };

  const handleToggleCategory = (cat: Category) => {
    let nextIds: string[];
    if (cat.category_id === 'favorites') {
      nextIds = selectedCategoryIds.includes('favorites') ? [] : ['favorites'];
    } else if (viewMode === 'smart' && cat.category_id.startsWith('smart:')) {
      const base = selectedCategoryIds.filter((id) => id.startsWith('smart:'));
      nextIds = base.includes(cat.category_id)
        ? base.filter((id) => id !== cat.category_id)
        : [...base, cat.category_id];
    } else {
      nextIds = selectedCategoryIds.includes(cat.category_id) ? [] : [cat.category_id];
    }

    setSelectedCategoryIds(nextIds);
    fetchFilteredMovies(resolveServerCategoryParam(nextIds), selectedGenres, selectedYear, sortMode);
  };

  const handleToggleGenre = (genreName: string) => {
    const nextGenres = selectedGenres.includes(genreName)
      ? selectedGenres.filter((g) => g !== genreName)
      : [...selectedGenres, genreName];
    setSelectedGenres(nextGenres);
    fetchFilteredMovies(resolveServerCategoryParam(selectedCategoryIds), nextGenres, selectedYear, sortMode);
  };

  const handleClearGenres = () => {
    if (selectedGenres.length === 0) return;
    setSelectedGenres([]);
    fetchFilteredMovies(resolveServerCategoryParam(selectedCategoryIds), [], selectedYear, sortMode);
  };

  const handleSelectYear = (yearVal: string) => {
    setSelectedYear(yearVal);
    fetchFilteredMovies(resolveServerCategoryParam(selectedCategoryIds), selectedGenres, yearVal, sortMode);
  };

  const handleChangeSort = (nextSort: VodSortMode) => {
    setSortMode(nextSort);
    fetchFilteredMovies(resolveServerCategoryParam(selectedCategoryIds), selectedGenres, selectedYear, nextSort);
  };

  const handleOpenDetails = (movie: VodStream) => {
    setSelectedMovieForDetails(movie);
  };

  const handleCloseDetails = () => {
    setSelectedMovieForDetails(null);
  };

  const handlePlayMovie = (
    movie: VodStream,
    containerExt?: string,
    streamUrl?: string,
    startPosition?: number
  ) => {
    handleCloseDetails();
    router.push({
      pathname: '/player/[id]',
      params: {
        id: String(movie.stream_id),
        type: 'movie',
        name: movie.name,
        container: containerExt || movie.container_extension || 'mp4',
        icon: movie.stream_icon || '',
        streamUrl: streamUrl || '',
        startPosition: startPosition ? String(startPosition) : undefined,
      },
    });
  };

  const handleToggleFavorite = async (movie: VodStream) => {
    await storage.toggleFavoriteMovie(movie);
    const updatedFavIds = await storage.getMovieFavorites();
    setFavoriteIds(updatedFavIds);

    if (selectedCategoryIds.includes('favorites')) {
      const updatedFavs = await storage.getFavoriteMovies();
      setMovies(updatedFavs);
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      if (selectedMovieForDetails) {
        handleCloseDetails();
        return true;
      }
      return false;
    };
    const handler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => handler.remove();
  }, [selectedMovieForDetails]);

  const yearFilterOptions = useMemo(() => {
    const serverYears = availableYears.slice(0, 12).map((y) => ({
      value: String(y.year),
      label: `${y.year}`,
    }));
    return [
      { value: 'all', label: 'Todos os Anos' },
      ...serverYears,
      ...(serverYears.length > 0
        ? [
            { value: '2015-2019', label: '2015 – 2019' },
            { value: '2010-2014', label: '2010 – 2014' },
            { value: 'classic', label: 'Clássicos (até 2009)' },
          ]
        : []),
    ];
  }, [availableYears]);

  if (isLoading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Carregando Filmes...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <TVVodFilterHeader
        screenTitle="Filmes"
        mediaType="movie"
        allLabel="Todos os Filmes"
        onBack={() => (router.canGoBack() ? router.back() : router.push('/(tv)/home'))}
        viewMode={viewMode}
        hasSmartCategories={smartCategories.length > 0}
        onChangeViewMode={handleSwitchViewMode}
        sortMode={sortMode}
        onChangeSortMode={handleChangeSort}
        categories={activeCategories}
        selectedCategoryIds={selectedCategoryIds}
        onSelectAllCategories={handleSelectAllCategories}
        onToggleCategory={handleToggleCategory}
        availableGenres={availableGenres}
        selectedGenres={selectedGenres}
        onToggleGenre={handleToggleGenre}
        onClearGenres={handleClearGenres}
        yearOptions={yearFilterOptions}
        selectedYear={selectedYear}
        onSelectYear={handleSelectYear}
      />

      {/* GRADE CLEAN DE 5 COLUNAS */}
      <View style={styles.gridWrapper}>
        {isContentLoading ? (
          <View style={styles.contentLoadingContainer}>
            <ActivityIndicator size="large" color="#FFFFFF" />
            <Text style={styles.contentLoadingTitle}>Atualizando Filmes...</Text>
          </View>
        ) : (
          <FlatList
            data={movies}
            keyExtractor={(item) => String(item.stream_id)}
            numColumns={5}
            showsVerticalScrollIndicator={false}
            initialNumToRender={15}
            maxToRenderPerBatch={20}
            windowSize={9}
            contentContainerStyle={styles.gridContent}
            columnWrapperStyle={styles.gridRow}
            ListEmptyComponent={
              <View style={styles.contentLoadingContainer}>
                <Text style={styles.contentLoadingTitle}>Nenhum filme encontrado</Text>
                <Text style={styles.contentLoadingSub}>
                  Altere ou limpe os filtros selecionados para ver mais títulos.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isFav = favoriteIds.includes(item.stream_id);
              const itemYear = item.release_year || null;
              const itemGenres =
                item.genres && item.genres.length > 0
                  ? item.genres.slice(0, 2).join(' • ')
                  : undefined;

              return (
                <FocusableCard
                  title={item.title || item.name}
                  subtitle={itemGenres}
                  imageUrl={item.stream_icon}
                  type="movie"
                  rating={
                    item.rating_5based
                      ? (Number(item.rating_5based) * 2).toFixed(1)
                      : undefined
                  }
                  width={posterCardWidth}
                  aspectRatio={2 / 3}
                  style={{ marginRight: 0 }}
                  badge={isFav ? '★ FAV' : itemYear ? String(itemYear) : undefined}
                  onPress={() => handleOpenDetails(item)}
                />
              );
            }}
          />
        )}
      </View>

      <TVMovieDetailsModal
        visible={!!selectedMovieForDetails}
        movie={selectedMovieForDetails}
        currentCategoryName={primarySelectedCategoryName}
        availableCategories={rawCategories}
        favoriteIds={favoriteIds}
        onClose={handleCloseDetails}
        onPlayMovie={handlePlayMovie}
        onToggleFavorite={handleToggleFavorite}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0D11',
  },
  centerContainer: {
    flex: 1,
    backgroundColor: '#0B0D11',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#94A3B8',
    marginTop: 14,
    fontSize: 14,
  },
  gridWrapper: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 14,
  },
  gridContent: {
    paddingBottom: 36,
  },
  gridRow: {
    justifyContent: 'flex-start',
    gap: 16,
    marginBottom: 16,
  },
  contentLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  contentLoadingTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 14,
  },
  contentLoadingSub: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
    maxWidth: 440,
  },
});
