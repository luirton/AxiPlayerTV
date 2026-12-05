import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { FocusableCard } from '../../src/components/tv/FocusableCard';
import { TVBackButton } from '../../src/components/tv/TVBackButton';
import { TVMovieDetailsModal } from '../../src/components/tv/TVMovieDetailsModal';
import { xtreamClient, XtreamClient } from '../../src/services/xtreamClient';
import { backendApi } from '../../src/services/backendApi';
import { colors } from '../../src/theme/colors';
import { VodStream } from '../../src/types/iptv';

const KEYBOARD_KEYS = [
  ['A', 'B', 'C', 'D', 'E', 'F', '1', '2', '3'],
  ['G', 'H', 'I', 'J', 'K', 'L', '4', '5', '6'],
  ['M', 'N', 'O', 'P', 'Q', 'R', '7', '8', '9'],
  ['S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '0'],
  ['ESPAÇO', 'APAGAR', 'LIMPAR'],
];

export default function TVSearchScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedMovieForDetails, setSelectedMovieForDetails] = useState<VodStream | null>(null);
  const [resultsContainerWidth, setResultsContainerWidth] = useState<number>(0);
  const { width: windowWidth } = useWindowDimensions();

  // Layout adaptativo: calcula a largura e colunas dinamicamente para preencher a tela
  const fallbackWidth = Math.max(340, windowWidth - 72 - 360 - 48);
  const effectiveResultsWidth = resultsContainerWidth > 0 ? resultsContainerWidth : fallbackWidth;
  const innerAvailableWidth = Math.max(260, effectiveResultsWidth - 32);

  // Calcula a quantidade ideal de colunas e a largura de cada card
  const numCols = Math.max(2, Math.min(6, Math.floor((innerAvailableWidth + 12) / 142)));
  const cardWidth = Math.floor((innerAvailableWidth - (numCols - 1) * 12) / numCols);

  const handleKeyPress = (char: string) => {
    if (char === 'ESPAÇO') {
      setQuery((prev) => prev + ' ');
    } else if (char === 'APAGAR') {
      setQuery((prev) => prev.slice(0, -1));
    } else if (char === 'LIMPAR') {
      setQuery('');
      setResults([]);
    } else {
      const nextQuery = query + char;
      setQuery(nextQuery);
      performSearch(nextQuery);
    }
  };

  const performSearch = async (searchTerm: string) => {
    if (searchTerm.trim().length < 2) {
      setResults([]);
      return;
    }

    setIsSearching(true);
    try {
      // 1. Busca instantânea SQL (pg_trgm) Multi-Servidor no Supabase via Vercel
      const session = await backendApi.getSessionToken();
      if (session) {
        try {
          const cloudRes = await backendApi.searchCatalog(searchTerm);
          const totalCloud =
            (cloudRes.channels?.length || 0) +
            (cloudRes.movies?.length || 0) +
            (cloudRes.series?.length || 0);

          if (totalCloud > 0) {
            const mappedLive = (cloudRes.channels || []).map((item: any) => {
              if (item.direct_source) {
                XtreamClient.registerDirectStream('live', item.stream_id, item.direct_source);
              }
              return { ...item, type: 'live' };
            });
            const mappedVod = (cloudRes.movies || []).map((item: any) => {
              if (item.direct_source) {
                XtreamClient.registerDirectStream('movie', item.stream_id, item.direct_source);
              }
              return { ...item, type: 'movie' };
            });
            const mappedSeries = (cloudRes.series || []).map((item: any) => ({
              ...item,
              type: 'series',
              stream_id: item.series_id,
              stream_icon: item.cover || item.stream_icon,
            }));

            setResults([...mappedLive, ...mappedVod, ...mappedSeries]);
            return;
          }
        } catch (cloudSearchErr) {
          console.warn('[Search] Fallback local ativado:', cloudSearchErr);
        }
      }

      // 2. Fallback local direto
      const [liveList, vodList, seriesList] = await Promise.all([
        xtreamClient.getLiveStreams().catch(() => []),
        xtreamClient.getVodStreams().catch(() => []),
        xtreamClient.getSeries().catch(() => []),
      ]);

      const lower = searchTerm.toLowerCase();
      const filteredLive = (liveList as any[])
        .filter((item: any) => item.name?.toLowerCase().includes(lower))
        .map((item: any) => ({ ...item, type: 'live' }));

      const filteredVod = (vodList as any[])
        .filter((item: any) => item.name?.toLowerCase().includes(lower))
        .map((item: any) => ({ ...item, type: 'movie' }));

      const filteredSeries = (seriesList as any[])
        .filter((item: any) => item.name?.toLowerCase().includes(lower))
        .map((item: any) => ({
          ...item,
          type: 'series',
          stream_id: item.series_id,
          stream_icon: item.cover || item.stream_icon,
        }));

      setResults([...filteredLive, ...filteredVod, ...filteredSeries]);
    } catch (err) {
      console.error('Error during search:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleOpenItem = (item: any) => {
    if (item.type === 'movie') {
      setSelectedMovieForDetails({
        stream_id: Number(item.stream_id),
        name: item.name,
        stream_icon: item.stream_icon,
        category_id: item.category_id || '',
        container_extension: item.container_extension || 'mp4',
      } as any);
    } else if (item.type === 'series') {
      router.push({
        pathname: '/(tv)/series',
        params: {
          seriesId: String(item.series_id || item.stream_id),
          seriesTitle: item.name,
        },
      });
    } else {
      router.push({
        pathname: '/player/[id]',
        params: {
          id: String(item.stream_id),
          type: item.type,
          name: item.name,
        },
      });
    }
  };

  const handlePlayMovie = (movie: VodStream, containerExt?: string, streamUrl?: string, startPosition?: number) => {
    setSelectedMovieForDetails(null);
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

  return (
    <View style={styles.container}>
      {/* Left Column: TV On-Screen D-Pad Keyboard */}
      <View style={styles.keyboardColumn}>
        <TVBackButton
          onPress={() => (router.canGoBack() ? router.back() : router.push('/(tv)/home'))}
          label="Voltar"
          style={styles.backBtnSpacing}
        />

        <View style={styles.inputBox}>
          <Ionicons name="search" size={18} color={colors.primary} style={styles.searchIcon} />
          <Text style={styles.inputText}>
            {query || 'Digite com o controle remoto...'}
          </Text>
        </View>

        <View style={styles.keyboardGrid}>
          {KEYBOARD_KEYS.map((row, rIdx) => (
            <View key={rIdx} style={styles.keyRow}>
              {row.map((char) => (
                <TVKey
                  key={char}
                  char={char}
                  onPress={() => handleKeyPress(char)}
                />
              ))}
            </View>
          ))}
        </View>
      </View>

      {/* Right Column: Search Results */}
      <View
        style={styles.resultsColumn}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - resultsContainerWidth) > 4) {
            setResultsContainerWidth(w);
          }
        }}
      >
        <Text style={styles.resultsHeader}>
          Resultados ({results.length}) {isSearching && '...'}
        </Text>

        <FlatList
          key={`results_grid_${numCols}_${cardWidth}`}
          data={results}
          numColumns={numCols}
          keyExtractor={(item, index) => `${item.stream_id}_${index}`}
          contentContainerStyle={styles.resultsGrid}
          columnWrapperStyle={numCols > 1 ? { gap: 12, marginBottom: 14 } : undefined}
          renderItem={({ item }) => (
            <FocusableCard
              title={item.name}
              imageUrl={item.stream_icon}
              badge={item.type === 'live' ? 'Ao Vivo' : item.type === 'series' ? 'Série' : 'Filme'}
              width={cardWidth}
              aspectRatio={2 / 3}
              type={item.type === 'series' ? 'series' : 'movie'}
              onPress={() => handleOpenItem(item)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              {isSearching ? (
                <>
                  <ActivityIndicator size="large" color="#FFFFFF" />
                  <Text style={styles.emptyText}>Buscando canais, filmes e séries...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="film-outline" size={48} color="#444" />
                  <Text style={styles.emptyText}>
                    {query.length > 0 ? 'Nenhum resultado encontrado' : 'Busque canais, filmes ou séries'}
                  </Text>
                </>
              )}
            </View>
          }
        />
      </View>

      {/* Modal de Detalhes Cinematográficos para Filmes Pesquisados */}
      <TVMovieDetailsModal
        visible={!!selectedMovieForDetails}
        movie={selectedMovieForDetails}
        onClose={() => setSelectedMovieForDetails(null)}
        onPlayMovie={handlePlayMovie}
      />
    </View>
  );
}

function TVKey({ char, onPress }: { char: string; onPress: () => void }) {
  const [isFocused, setIsFocused] = useState(false);
  const isSpecial = char.length > 1;

  return (
    <Pressable
      focusable={true}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.keyButton,
        isSpecial && styles.specialKey,
        isFocused && styles.keyFocused,
      ]}
    >
      <Text style={[styles.keyText, isFocused && styles.keyTextFocused]}>
        {char}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#000000',
    padding: 16,
  },
  keyboardColumn: {
    width: 360,
    maxWidth: '42%',
    backgroundColor: '#121212',
    borderWidth: 1.5,
    borderColor: '#242424',
    borderRadius: 10,
    padding: 16,
    marginRight: 16,
  },
  backBtnSpacing: {
    marginBottom: 14,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
  },
  searchIcon: {
    marginRight: 8,
  },
  inputText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  keyboardGrid: {
    flex: 1,
    justifyContent: 'center',
  },
  keyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  keyButton: {
    flex: 1,
    aspectRatio: 1,
    backgroundColor: '#1C1C1E',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 6,
    marginHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
  },
  specialKey: {
    aspectRatio: undefined,
    paddingVertical: 10,
  },
  keyFocused: {
    borderColor: '#FFFFFF',
    backgroundColor: colors.focusGray,
  },
  keyText: {
    color: '#D0D0D5',
    fontSize: 14,
    fontWeight: 'bold',
  },
  keyTextFocused: {
    color: '#000000',
  },
  resultsColumn: {
    flex: 1,
    backgroundColor: '#121212',
    borderWidth: 1.5,
    borderColor: '#242424',
    borderRadius: 10,
    padding: 16,
  },
  resultsHeader: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 14,
    letterSpacing: 0.3,
  },
  resultsGrid: {
    paddingBottom: 32,
  },
  emptyContainer: {
    paddingTop: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: '#8E95A5',
    marginTop: 12,
    fontSize: 13,
  },
});
