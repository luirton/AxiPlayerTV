import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  Modal,
  Platform,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { IptvCategory, LiveChannel, LivePlaylistGroup, EpgProgram } from '../../types/iptv';

const SIDEBAR_ROW_HEIGHT = 40;
const SIDEBAR_ROW_MARGIN_V = 2;
const SIDEBAR_ROW_STRIDE = SIDEBAR_ROW_HEIGHT + SIDEBAR_ROW_MARGIN_V * 2; // 44px exatos

const CHANNEL_ROW_HEIGHT = 44;
const CHANNEL_ROW_MARGIN_V = 2;
const CHANNEL_ROW_STRIDE = CHANNEL_ROW_HEIGHT + CHANNEL_ROW_MARGIN_V * 2; // 48px exatos

const QUICK_KEYBOARD_ROWS = [
  ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'],
  ['N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'],
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'ESPAÇO', 'APAGAR', 'OK'],
];

function normalizeSearch(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

interface TVLiveOSDProps {
  isDrawerOpen: boolean;
  drawerOpenSeq?: number;
  drawerDismissInnerRef?: React.MutableRefObject<(() => boolean) | null>;
  onCloseDrawer: () => void;
  playlistGroups?: LivePlaylistGroup[];
  categories: IptvCategory[];
  selectedCategory: IptvCategory | null;
  onSelectCategory: (category: IptvCategory) => void;
  onSearchChannels?: (query: string) => Promise<LiveChannel[]>;
  channels: LiveChannel[];
  activeChannel: LiveChannel | null;
  onSelectChannel: (channel: LiveChannel) => void;
  favoriteIds: number[];
  onToggleFavorite: (channel: LiveChannel) => void;
  isOverlayOpen: boolean;
  onCloseOverlay: () => void;
  currentEpg?: EpgProgram | null;
  epgList?: EpgProgram[];
  onExitToHome: () => void;
  onPreviousChannel?: () => void;
  onNextChannel?: () => void;
  onSpatialPreviousChannel?: () => void;
  onSpatialNextChannel?: () => void;
  onOpenDrawer?: () => void;
  isPlaying?: boolean;
  onTogglePlayPause?: () => void;
  contentFit?: 'contain' | 'cover' | 'fill';
  onToggleContentFit?: () => void;
  onResetOverlayTimer?: () => void;
  isZappingBannerVisible?: boolean;
  channelIndex?: number;
  totalChannels?: number;
  previousChannel?: LiveChannel | null;
  onReturnToPreviousChannel?: () => void;
  showEpgModal?: boolean;
  onOpenEpgModal?: () => void;
  onCloseEpgModal?: () => void;
}

export const TVLiveOSD: React.FC<TVLiveOSDProps> = ({
  isDrawerOpen,
  drawerOpenSeq = 0,
  drawerDismissInnerRef,
  onCloseDrawer,
  playlistGroups = [],
  categories,
  selectedCategory,
  onSelectCategory,
  onSearchChannels,
  channels,
  activeChannel,
  onSelectChannel,
  favoriteIds,
  onToggleFavorite,
  isOverlayOpen,
  currentEpg,
  epgList = [],
  onExitToHome,
  onPreviousChannel,
  onNextChannel,
  onSpatialPreviousChannel,
  onSpatialNextChannel,
  onOpenDrawer,
  onResetOverlayTimer,
  channelIndex,
  totalChannels,
  showEpgModal: externalShowEpgModal,
  onOpenEpgModal,
  onCloseEpgModal,
}) => {
  type OverlayPillId = 'prev' | 'channels' | 'epg' | 'fav' | 'next';

  const [internalShowEpgModal, setInternalShowEpgModal] = useState(false);
  const isEpgVisible = externalShowEpgModal !== undefined ? externalShowEpgModal : internalShowEpgModal;

  const setEpgVisible = (visible: boolean) => {
    setInternalShowEpgModal(visible);
    if (visible) {
      onOpenEpgModal?.();
    } else {
      onCloseEpgModal?.();
    }
  };

  // Ciclo de restauração nativa de foco via transição hasTVPreferredFocus (false -> true)
  const [focusedPillId, setFocusedPillId] = useState<OverlayPillId>('channels');
  const [restoreFocusPulse, setRestoreFocusPulse] = useState<boolean>(true);
  const [spatialTrapsArmed, setSpatialTrapsArmed] = useState<boolean>(false);
  const isRestoringRef = useRef<boolean>(true);

  useEffect(() => {
    if (isOverlayOpen && !isDrawerOpen && !isEpgVisible) {
      isRestoringRef.current = true;
      setFocusedPillId('channels');
      setSpatialTrapsArmed(false);
      setRestoreFocusPulse(true);
    } else {
      setSpatialTrapsArmed(false);
      setRestoreFocusPulse(false);
    }
  }, [isOverlayOpen, isDrawerOpen, isEpgVisible]);

  useEffect(() => {
    if (!isOverlayOpen || isDrawerOpen || isEpgVisible || !restoreFocusPulse) return;
    const timer = setTimeout(() => {
      isRestoringRef.current = false;
      setRestoreFocusPulse(false);
      setSpatialTrapsArmed(true);
    }, 80);
    return () => clearTimeout(timer);
  }, [isOverlayOpen, isDrawerOpen, isEpgVisible, restoreFocusPulse]);

  const handlePillFocus = (pillId: OverlayPillId) => {
    const wasRestoring = isRestoringRef.current;
    isRestoringRef.current = false;
    setFocusedPillId(pillId);
    setRestoreFocusPulse(false);
    setSpatialTrapsArmed(true);
    if (!wasRestoring) {
      onResetOverlayTimer?.();
    }
  };

  // Calcula o progresso real do programa atual
  const calculateEpgProgress = () => {
    if (!currentEpg?.start_timestamp || !currentEpg?.stop_timestamp) {
      return 50;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const start = currentEpg.start_timestamp;
    const stop = currentEpg.stop_timestamp;
    if (stop <= start) return 50;
    const elapsed = Math.max(0, Math.min(stop - start, nowSec - start));
    const pct = Math.round((elapsed / (stop - start)) * 100);
    return Math.max(5, Math.min(95, pct));
  };
  const epgProgress = calculateEpgProgress();

  const isFav = activeChannel ? favoriteIds.includes(activeChannel.stream_id) : false;

  // ==========================================
  // 1. MENU GUIA DE CANAIS (TRANSLÚCIDO, EXPANSÍVEL POR LISTA IPTV, FOCO NA CATEGORIA E PROCURAR)
  // ==========================================
  if (isDrawerOpen) {
    return (
      <ChannelGuideDrawer
        key={`channel-guide-${drawerOpenSeq}`}
        drawerDismissInnerRef={drawerDismissInnerRef}
        onCloseDrawer={onCloseDrawer}
        onExitToHome={onExitToHome}
        playlistGroups={playlistGroups}
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={onSelectCategory}
        onSearchChannels={onSearchChannels}
        channels={channels}
        activeChannel={activeChannel}
        onSelectChannel={onSelectChannel}
        favoriteIds={favoriteIds}
        onToggleFavorite={onToggleFavorite}
      />
    );
  }

  // ==========================================
  // 2. GUIA DO CANAL NO OVERLAY (TRANSLÚCIDO)
  // ==========================================
  return (
    <>
      {isOverlayOpen && !isDrawerOpen && activeChannel && (
        <View style={styles.overlayContainer} pointerEvents="box-none">
          <View style={styles.bottomCardWrapper} pointerEvents="box-none">
            <View style={styles.unifiedPlayerCard}>
              {/* SEÇÃO SUPERIOR: Logo, Badges, Nome, Programa e Barra de Progresso */}
              <View style={styles.cardTopSection}>
                <View style={styles.cardLogoBox}>
                  {activeChannel.stream_icon ? (
                    <Image
                      source={{ uri: activeChannel.stream_icon }}
                      style={styles.cardLogoImage}
                      contentFit="contain"
                    />
                  ) : (
                    <Ionicons name="tv" size={32} color="#FFFFFF" />
                  )}
                </View>

                <View style={styles.cardChannelCol}>
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.liveBadge}>
                      <View style={styles.liveBadgeDot} />
                      <Text style={styles.liveBadgeText}>AO VIVO</Text>
                    </View>
                    {channelIndex !== undefined && channelIndex >= 0 && totalChannels && totalChannels > 0 ? (
                      <Text style={styles.channelNumBadge}>
                        CANAL {String(channelIndex + 1).padStart(3, '0')} / {totalChannels}
                      </Text>
                    ) : null}
                    {activeChannel.playlist_name ? (
                      <Text style={styles.channelPlaylistBadge} numberOfLines={1}>
                        • {activeChannel.playlist_name}
                      </Text>
                    ) : null}
                    {isFav && (
                      <Ionicons name="star" size={14} color="#FFA000" style={{ marginLeft: 6 }} />
                    )}
                  </View>

                  <Text style={styles.cardChannelName} numberOfLines={1}>
                    {activeChannel.name}
                  </Text>
                </View>

                <View style={styles.cardEpgCol}>
                  <Text style={styles.cardProgramTitle} numberOfLines={1}>
                    {currentEpg?.title || 'Programação Ao Vivo Contínua'}
                  </Text>

                  <View style={styles.cardProgressRow}>
                    <Text style={styles.cardTimeText}>
                      {currentEpg?.start || '12:00'}
                    </Text>
                    <View style={styles.cardProgressBarTrack}>
                      <View style={[styles.cardProgressBarFill, { width: `${epgProgress}%` }]} />
                      <View style={[styles.cardProgressBarThumb, { left: `${epgProgress}%` }]} />
                    </View>
                    <Text style={styles.cardTimeText}>
                      {currentEpg?.end || '14:00'}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.cardDivider} />

              {/* SEÇÃO INFERIOR: Botões / Pílulas Alinhadas */}
              <View style={styles.cardBottomSection}>
                {spatialTrapsArmed && (
                  <Pressable
                    focusable={true}
                    onFocus={() => {
                      isRestoringRef.current = true;
                      setSpatialTrapsArmed(false);
                      setRestoreFocusPulse(true);
                      if (onSpatialNextChannel) {
                        onSpatialNextChannel();
                      } else {
                        onNextChannel?.();
                      }
                    }}
                    style={styles.osdSpatialUpTarget}
                  />
                )}

                <View style={styles.cardButtonsRow}>
                  <LivePillButton
                    icon="chevron-back"
                    label="Canal -"
                    hasPreferredFocus={restoreFocusPulse && focusedPillId === 'prev'}
                    keepVisualFocus={focusedPillId === 'prev' && restoreFocusPulse}
                    onFocusPill={() => handlePillFocus('prev')}
                    onPress={() => {
                      onPreviousChannel?.();
                    }}
                  />

                  <LivePillButton
                    icon="list"
                    label="Canais"
                    hasPreferredFocus={restoreFocusPulse && focusedPillId === 'channels'}
                    keepVisualFocus={focusedPillId === 'channels' && restoreFocusPulse}
                    onFocusPill={() => handlePillFocus('channels')}
                    onPress={() => {
                      onOpenDrawer?.();
                    }}
                  />

                  <LivePillButton
                    icon="calendar-outline"
                    label="Programação"
                    hasPreferredFocus={restoreFocusPulse && focusedPillId === 'epg'}
                    keepVisualFocus={focusedPillId === 'epg' && restoreFocusPulse}
                    onFocusPill={() => handlePillFocus('epg')}
                    onPress={() => {
                      setEpgVisible(true);
                    }}
                  />

                  <LivePillButton
                    icon={isFav ? 'star' : 'star-outline'}
                    iconColor={isFav ? '#FFA000' : '#FFFFFF'}
                    label={isFav ? 'Favoritado' : 'Favoritar'}
                    hasPreferredFocus={restoreFocusPulse && focusedPillId === 'fav'}
                    keepVisualFocus={focusedPillId === 'fav' && restoreFocusPulse}
                    onFocusPill={() => handlePillFocus('fav')}
                    onPress={() => {
                      if (activeChannel) onToggleFavorite(activeChannel);
                      onResetOverlayTimer?.();
                    }}
                  />

                  <LivePillButton
                    icon="chevron-forward"
                    label="Canal +"
                    hasPreferredFocus={restoreFocusPulse && focusedPillId === 'next'}
                    keepVisualFocus={focusedPillId === 'next' && restoreFocusPulse}
                    onFocusPill={() => handlePillFocus('next')}
                    onPress={() => {
                      onNextChannel?.();
                    }}
                  />
                </View>

                {spatialTrapsArmed && (
                  <Pressable
                    focusable={true}
                    onFocus={() => {
                      isRestoringRef.current = true;
                      setSpatialTrapsArmed(false);
                      setRestoreFocusPulse(true);
                      if (onSpatialPreviousChannel) {
                        onSpatialPreviousChannel();
                      } else {
                        onPreviousChannel?.();
                      }
                    }}
                    style={styles.osdSpatialDownTarget}
                  />
                )}
              </View>
            </View>

            <Text style={styles.unifiedDpadHint}>
              ▲ ▼ Trocar Canal • OK Controles • ◀ Guia de Canais • Duplo Voltar: Canal Anterior
            </Text>
          </View>
        </View>
      )}

      {/* ========================================== */}
      {/* 3. MODAL DE PROGRAMAÇÃO COMPLETA (EPG)    */}
      {/* ========================================== */}
      <Modal
        visible={isEpgVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setEpgVisible(false)}
      >
        <View style={styles.epgModalBackdrop}>
          <View style={styles.epgModalCard}>
            <View style={styles.epgModalHeader}>
              <View style={styles.epgModalHeaderInfo}>
                <Ionicons name="calendar" size={24} color="#38BDF8" style={{ marginRight: 10 }} />
                <View>
                  <Text style={styles.epgModalTitle}>Programação</Text>
                  <Text style={styles.epgModalSubtitle} numberOfLines={1}>
                    {activeChannel?.name || 'Canal'}
                  </Text>
                </View>
              </View>

              <Pressable
                focusable={true}
                hasTVPreferredFocus={true}
                onPress={() => setEpgVisible(false)}
                style={({ focused }: any) => [
                  styles.epgCloseBtn,
                  focused && styles.epgCloseBtnFocused,
                ]}
              >
                {({ focused }: any) => (
                  <View style={styles.epgCloseBtnInner}>
                    <Ionicons name="close" size={18} color={focused ? '#000000' : '#FFFFFF'} />
                    <Text style={[styles.epgCloseBtnText, focused && styles.epgCloseBtnTextFocused]}>
                      Fechar (Voltar)
                    </Text>
                  </View>
                )}
              </Pressable>
            </View>

            <FlatList
              data={
                epgList && epgList.length > 0
                  ? epgList
                  : currentEpg
                  ? [currentEpg]
                  : [
                      {
                        id: 'live-default',
                        title: 'Programação Ao Vivo Contínua',
                        description: `Transmissão em tempo real de ${activeChannel?.name || 'Canal'}. A operadora não disponibilizou grade de episódios detalhada para este horário.`,
                        start: 'Agora',
                        end: 'Ao vivo',
                        lang: 'pt',
                        epg_id: '',
                        channel_id: String(activeChannel?.stream_id || ''),
                        start_timestamp: 0,
                        stop_timestamp: 0,
                      },
                    ]
              }
              keyExtractor={(item, idx) => `${item.id || idx}-${item.start || idx}`}
              contentContainerStyle={styles.epgModalListContent}
              renderItem={({ item, index }) => (
                <View style={[styles.epgModalItem, index === 0 && styles.epgModalItemCurrent]}>
                  <View style={styles.epgModalTimeCol}>
                    <Text style={styles.epgModalTimeText}>
                      {item.start ? `${item.start} - ${item.end}` : 'Ao vivo'}
                    </Text>
                    {index === 0 && (
                      <View style={styles.epgModalNowBadge}>
                        <Text style={styles.epgModalNowText}>NO AR</Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.epgModalDetailsCol}>
                    <Text style={styles.epgModalItemTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.description ? (
                      <Text style={styles.epgModalItemDesc} numberOfLines={3}>
                        {item.description}
                      </Text>
                    ) : null}
                  </View>
                </View>
              )}
            />
          </View>
        </View>
      </Modal>
    </>
  );
};

// ==========================================
// GAVETA DO GUIA DE CANAIS (MONTADA FRESCA A CADA ABERTURA PARA FOCO 100% DETERMINÍSTICO)
// ==========================================
type SidebarRow =
  | { id: string; kind: 'favorites'; category: IptvCategory; count: number }
  | {
      id: string;
      kind: 'playlist';
      playlistId: string;
      title: string;
      count: number;
      isExpanded: boolean;
      hasSelectedCat: boolean;
    }
  | { id: string; kind: 'category'; playlistId: string; category: IptvCategory; isSelected: boolean };

function ChannelGuideDrawer({
  drawerDismissInnerRef,
  onCloseDrawer,
  onExitToHome,
  playlistGroups,
  categories,
  selectedCategory,
  onSelectCategory,
  onSearchChannels,
  channels,
  activeChannel,
  onSelectChannel,
  favoriteIds,
  onToggleFavorite,
}: {
  drawerDismissInnerRef?: React.MutableRefObject<(() => boolean) | null>;
  onCloseDrawer: () => void;
  onExitToHome: () => void;
  playlistGroups: LivePlaylistGroup[];
  categories: IptvCategory[];
  selectedCategory: IptvCategory | null;
  onSelectCategory: (category: IptvCategory) => void;
  onSearchChannels?: (query: string) => Promise<LiveChannel[]>;
  channels: LiveChannel[];
  activeChannel: LiveChannel | null;
  onSelectChannel: (channel: LiveChannel) => void;
  favoriteIds: number[];
  onToggleFavorite: (channel: LiveChannel) => void;
}) {
  const sidebarListRef = useRef<FlatList<SidebarRow>>(null);
  const channelsListRef = useRef<FlatList<LiveChannel>>(null);
  const nativeInputRef = useRef<any>(null);

  // Garante grupos efetivos caso playlistGroups venha vazio
  const effectiveGroups = useMemo<LivePlaylistGroup[]>(() => {
    if (playlistGroups && playlistGroups.length > 0) {
      return playlistGroups;
    }
    const nonFavCats = categories.filter((c) => c.category_id !== 'favorites');
    if (nonFavCats.length === 0) return [];
    return [
      {
        playlistId: 'default_list',
        playlistName: 'Minha Lista IPTV',
        categories: nonFavCats,
      },
    ];
  }, [playlistGroups, categories]);

  // Resolve de forma síncrona qual Lista IPTV deve iniciar ABERTA ao abrir a Guia de Canais
  const resolveActivePlaylistId = (): string => {
    if (selectedCategory?.playlist_id) {
      return selectedCategory.playlist_id;
    }
    if (selectedCategory && selectedCategory.category_id !== 'favorites') {
      const owner = effectiveGroups.find((g) =>
        g.categories.some((c) => String(c.category_id) === String(selectedCategory.category_id))
      );
      if (owner) return owner.playlistId;
    }
    if (activeChannel?.playlist_id) {
      return activeChannel.playlist_id;
    }
    return effectiveGroups[0]?.playlistId || '';
  };

  // Inicializa com a Lista IPTV da categoria selecionada JÁ ABERTA no Frame 1!
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>(() => {
    const initialId = resolveActivePlaylistId();
    return initialId ? { [initialId]: true } : {};
  });

  // Se as listas terminarem de carregar logo após montar, garante abertura da lista ativa
  useEffect(() => {
    const targetId = resolveActivePlaylistId();
    if (targetId && expandedMap[targetId] === undefined) {
      setExpandedMap((prev) => ({ ...prev, [targetId]: true }));
    }
  }, [effectiveGroups, selectedCategory?.category_id]);

  // Estado da Busca ("Procurar") dentro da Guia de Canais
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchKeyboardOpen, setIsSearchKeyboardOpen] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<LiveChannel[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState<boolean>(false);
  const [keyboardFocusPulse, setKeyboardFocusPulse] = useState<boolean>(false);
  const searchDebounceRef = useRef<any>(null);

  // Permite que a tecla Voltar do controle remoto feche primeiro o teclado rápido de busca antes de fechar o Guia
  useEffect(() => {
    if (!drawerDismissInnerRef) return;
    drawerDismissInnerRef.current = () => {
      if (isSearchKeyboardOpen) {
        setIsSearchKeyboardOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      if (drawerDismissInnerRef) {
        drawerDismissInnerRef.current = null;
      }
    };
  }, [drawerDismissInnerRef, isSearchKeyboardOpen]);

  // Executa busca de canais em todas as listas IPTV quando searchQuery muda
  useEffect(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsSearchingRemote(false);
      return;
    }

    if (!onSearchChannels) {
      const norm = normalizeSearch(trimmed);
      setSearchResults(channels.filter((c) => normalizeSearch(c.name).includes(norm)));
      return;
    }

    let cancelled = false;
    setIsSearchingRemote(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const found = await onSearchChannels(trimmed);
        if (!cancelled) {
          setSearchResults(found || []);
        }
      } catch {
        if (!cancelled) {
          const norm = normalizeSearch(trimmed);
          setSearchResults(channels.filter((c) => normalizeSearch(c.name).includes(norm)));
        }
      } finally {
        if (!cancelled) {
          setIsSearchingRemote(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [searchQuery, onSearchChannels, channels]);

  const normSearch = normalizeSearch(searchQuery);
  const isSearchActive = normSearch.length > 0;

  // Constrói as linhas da Coluna Esquerda: Favoritos + Listas IPTV (Clica e Expande) + Categorias
  const sidebarRows = useMemo<SidebarRow[]>(() => {
    const rows: SidebarRow[] = [];

    if (!isSearchActive && (favoriteIds.length > 0 || selectedCategory?.category_id === 'favorites')) {
      const favCat = categories.find((c) => c.category_id === 'favorites') || {
        category_id: 'favorites',
        category_name: '⭐ Favoritos',
      };
      rows.push({
        id: 'fav_row',
        kind: 'favorites',
        category: favCat,
        count: favoriteIds.length,
      });
    }

    for (const group of effectiveGroups) {
      const groupNameMatches = isSearchActive && normalizeSearch(group.playlistName).includes(normSearch);
      const visibleCats = isSearchActive
        ? groupNameMatches
          ? group.categories
          : group.categories.filter((c) => normalizeSearch(c.category_name).includes(normSearch))
        : group.categories;

      if (isSearchActive && visibleCats.length === 0) {
        continue;
      }

      const hasSelectedCat = group.categories.some(
        (c) => String(c.category_id) === String(selectedCategory?.category_id)
      );
      const isExpanded = isSearchActive ? true : Boolean(expandedMap[group.playlistId]);

      rows.push({
        id: `pl:${group.playlistId}`,
        kind: 'playlist',
        playlistId: group.playlistId,
        title: group.playlistName,
        count: visibleCats.length,
        isExpanded,
        hasSelectedCat,
      });

      if (isExpanded) {
        for (const cat of visibleCats) {
          rows.push({
            id: `cat:${cat.category_id}`,
            kind: 'category',
            playlistId: group.playlistId,
            category: cat,
            isSelected: String(selectedCategory?.category_id) === String(cat.category_id),
          });
        }
      }
    }

    return rows;
  }, [effectiveGroups, expandedMap, favoriteIds.length, selectedCategory, categories, isSearchActive, normSearch]);

  // Índice exato da categoria selecionada para posicionamento e foco imediato ao abrir a Guia de Canais
  const targetCategoryRowIndex = useMemo(() => {
    if (selectedCategory?.category_id === 'favorites') {
      const favIdx = sidebarRows.findIndex((r) => r.kind === 'favorites');
      if (favIdx >= 0) return favIdx;
    }
    if (selectedCategory) {
      const catIdx = sidebarRows.findIndex(
        (r) => r.kind === 'category' && String(r.category.category_id) === String(selectedCategory.category_id)
      );
      if (catIdx >= 0) return catIdx;
    }
    const activePlIdx = sidebarRows.findIndex((r) => r.kind === 'playlist' && r.hasSelectedCat);
    return activePlIdx >= 0 ? activePlIdx : 0;
  }, [sidebarRows, selectedCategory]);

  // Pulso nativo de restauração de foco na categoria selecionada ao abrir o Guia (evita que o foco suma na Android TV)
  const [catFocusPulse, setCatFocusPulse] = useState<boolean>(true);
  const drawerHasFocusedRef = useRef<boolean>(false);

  useEffect(() => {
    if (drawerHasFocusedRef.current) return;
    // Se o Android TV não entregou o foco no Frame 1, faz o pulso false -> true em 60ms para forçar requestFocus nativo
    const t1 = setTimeout(() => {
      if (!drawerHasFocusedRef.current) {
        setCatFocusPulse(false);
      }
    }, 45);
    const t2 = setTimeout(() => {
      if (!drawerHasFocusedRef.current) {
        setCatFocusPulse(true);
      }
    }, 95);
    const t3 = setTimeout(() => {
      setCatFocusPulse(false);
    }, 260);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  const notifyDrawerItemFocused = () => {
    drawerHasFocusedRef.current = true;
    if (catFocusPulse) {
      setCatFocusPulse(false);
    }
  };

  // Posiciona a lista de categorias exatamente na categoria selecionada ao abrir
  useEffect(() => {
    if (sidebarRows.length > 0 && targetCategoryRowIndex >= 0 && !isSearchActive) {
      const timer = setTimeout(() => {
        try {
          sidebarListRef.current?.scrollToIndex({
            index: targetCategoryRowIndex,
            animated: false,
            viewPosition: 0.35,
          });
        } catch {
          sidebarListRef.current?.scrollToOffset({
            offset: Math.max(0, targetCategoryRowIndex * SIDEBAR_ROW_STRIDE - 110),
            animated: false,
          });
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [sidebarRows.length, targetCategoryRowIndex, isSearchActive]);

  // Canais exibidos na Coluna Direita (resultados da busca ou canais da categoria selecionada)
  const displayedChannels = useMemo<LiveChannel[]>(() => {
    if (!isSearchActive) return channels;
    if (searchQuery.trim().length >= 2) {
      return searchResults;
    }
    return channels.filter((c) => normalizeSearch(c.name).includes(normSearch));
  }, [isSearchActive, searchQuery, searchResults, channels, normSearch]);

  const activeChannelIndex = useMemo(
    () => displayedChannels.findIndex((c) => String(c.stream_id) === String(activeChannel?.stream_id)),
    [displayedChannels, activeChannel]
  );

  // Posiciona a lista de canais no canal em reprodução sem roubar o foco da categoria
  useEffect(() => {
    if (!isSearchActive && activeChannelIndex >= 0 && displayedChannels.length > 0) {
      const timer = setTimeout(() => {
        try {
          channelsListRef.current?.scrollToIndex({
            index: activeChannelIndex,
            animated: false,
            viewPosition: 0.35,
          });
        } catch {
          channelsListRef.current?.scrollToOffset({
            offset: Math.max(0, activeChannelIndex * CHANNEL_ROW_STRIDE - 100),
            animated: false,
          });
        }
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [activeChannelIndex, displayedChannels.length, isSearchActive]);

  const togglePlaylistExpand = (playlistId: string) => {
    setExpandedMap((prev) => ({
      ...prev,
      [playlistId]: !prev[playlistId],
    }));
  };

  const handleQuickKeyPress = (keyLabel: string) => {
    if (keyLabel === 'ESPAÇO') {
      setSearchQuery((prev) => prev + ' ');
    } else if (keyLabel === 'APAGAR') {
      setSearchQuery((prev) => prev.slice(0, -1));
    } else if (keyLabel === 'OK') {
      setIsSearchKeyboardOpen(false);
    } else {
      setSearchQuery((prev) => prev + keyLabel);
    }
  };

  const handleOpenSearchKeyboard = () => {
    const next = !isSearchKeyboardOpen;
    setIsSearchKeyboardOpen(next);
    if (next) {
      setKeyboardFocusPulse(true);
      setTimeout(() => setKeyboardFocusPulse(false), 180);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setSearchResults([]);
    setIsSearchKeyboardOpen(false);
  };

  return (
    <View style={styles.drawerOverlay} pointerEvents="box-none">
      <LinearGradient
        colors={['rgba(8, 10, 16, 0.76)', 'rgba(10, 13, 22, 0.72)']}
        style={styles.drawerContainer}
      >
        {/* Top Bar inside Drawer */}
        <View style={styles.drawerTopBar}>
          <View style={styles.drawerBrand}>
            <View style={styles.liveIndicatorDot} />
            <Text style={styles.drawerTitle}>GUIA DE CANAIS</Text>
            {effectiveGroups.length > 0 && (
              <View style={styles.listsCountPill}>
                <Text style={styles.listsCountPillText}>
                  {effectiveGroups.length} {effectiveGroups.length === 1 ? 'LISTA' : 'LISTAS'}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.topActions}>
            <OSDActionButton
              icon="arrow-back"
              label="Tela Cheia (Voltar)"
              onFocusItem={notifyDrawerItemFocused}
              onPress={onCloseDrawer}
            />
            <OSDActionButton
              icon="home-outline"
              label="Menu Principal"
              variant="accent"
              onFocusItem={notifyDrawerItemFocused}
              onPress={onExitToHome}
            />
          </View>
        </View>

        {/* Barra de Procurar dentro da Guia de Canais */}
        <View style={styles.searchBarRow}>
          <SearchTriggerBar
            query={searchQuery}
            isKeyboardOpen={isSearchKeyboardOpen}
            resultCount={isSearchActive ? displayedChannels.length : undefined}
            onFocusItem={notifyDrawerItemFocused}
            onPress={handleOpenSearchKeyboard}
          />

          {/* Input nativo discreto para controles com teclado/voz */}
          <TextInput
            ref={nativeInputRef}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.hiddenNativeInput}
            placeholder=""
            autoCorrect={false}
            autoCapitalize="none"
          />

          <SearchIconButton
            icon="keypad-outline"
            label="Digitar"
            onFocusItem={notifyDrawerItemFocused}
            onPress={() => nativeInputRef.current?.focus()}
          />

          {searchQuery.length > 0 && (
            <SearchIconButton
              icon="close-circle"
              label="Limpar"
              onFocusItem={notifyDrawerItemFocused}
              onPress={handleClearSearch}
            />
          )}
        </View>

        {/* Teclado Rápido Compacto D-Pad para TV (quando aberto) */}
        {isSearchKeyboardOpen && (
          <View style={styles.quickKeyboardBox}>
            {QUICK_KEYBOARD_ROWS.map((row, rIdx) => (
              <View key={`kb-row-${rIdx}`} style={styles.quickKeyboardRow}>
                {row.map((k, kIdx) => (
                  <QuickKeyboardKey
                    key={k}
                    label={k}
                    hasPreferredFocus={keyboardFocusPulse && rIdx === 0 && kIdx === 0}
                    onFocusItem={notifyDrawerItemFocused}
                    onPress={() => handleQuickKeyPress(k)}
                  />
                ))}
              </View>
            ))}
          </View>
        )}

        {/* Split Content: Coluna 1 (Listas IPTV -> Categorias) & Coluna 2 (Canais) */}
        <View style={styles.splitContent}>
          {/* Coluna 1: Listas IPTV (Clica e Expande) & Categorias */}
          <View style={styles.categoryColumn}>
            <View style={styles.columnHeader}>
              <Ionicons name="layers-outline" size={16} color="#38BDF8" style={{ marginRight: 7 }} />
              <Text style={styles.columnTitle} numberOfLines={1}>
                LISTAS IPTV & CATEGORIAS
              </Text>
            </View>

            <FlatList
              ref={sidebarListRef}
              data={sidebarRows}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              initialScrollIndex={
                sidebarRows.length > 0 && targetCategoryRowIndex > 0
                  ? Math.max(0, Math.min(sidebarRows.length - 1, targetCategoryRowIndex - 3))
                  : undefined
              }
              initialNumToRender={Math.max(32, targetCategoryRowIndex + 14)}
              maxToRenderPerBatch={28}
              windowSize={13}
              getItemLayout={(_, index) => ({
                length: SIDEBAR_ROW_STRIDE,
                offset: SIDEBAR_ROW_STRIDE * index,
                index,
              })}
              onScrollToIndexFailed={(info) => {
                setTimeout(() => {
                  sidebarListRef.current?.scrollToOffset({
                    offset: Math.max(0, info.index * SIDEBAR_ROW_STRIDE - 110),
                    animated: false,
                  });
                }, 60);
              }}
              renderItem={({ item, index }) => {
                const shouldHaveInitialFocus =
                  !isSearchKeyboardOpen && catFocusPulse && index === targetCategoryRowIndex;

                if (item.kind === 'playlist') {
                  return (
                    <PlaylistHeaderItem
                      title={item.title}
                      count={item.count}
                      isExpanded={item.isExpanded}
                      hasSelectedCat={item.hasSelectedCat}
                      hasPreferredFocus={shouldHaveInitialFocus}
                      onFocusItem={notifyDrawerItemFocused}
                      onPress={() => togglePlaylistExpand(item.playlistId)}
                    />
                  );
                }

                if (item.kind === 'favorites') {
                  const isSelected = selectedCategory?.category_id === 'favorites' && !isSearchActive;
                  return (
                    <CategoryListItem
                      title={`Favoritos (${item.count})`}
                      isSelected={isSelected}
                      isFavoriteTab={true}
                      indented={false}
                      hasPreferredFocus={shouldHaveInitialFocus}
                      onFocusItem={notifyDrawerItemFocused}
                      onPress={() => {
                        if (isSearchActive) handleClearSearch();
                        onSelectCategory(item.category);
                      }}
                    />
                  );
                }

                return (
                  <CategoryListItem
                    title={item.category.category_name}
                    isSelected={item.isSelected && !isSearchActive}
                    indented={true}
                    hasPreferredFocus={shouldHaveInitialFocus}
                    onFocusItem={notifyDrawerItemFocused}
                    onPress={() => {
                      if (isSearchActive) handleClearSearch();
                      onSelectCategory(item.category);
                    }}
                  />
                );
              }}
            />
          </View>

          {/* Coluna 2: Canais */}
          <View style={styles.channelColumn}>
            <View style={styles.columnHeader}>
              <Ionicons
                name={isSearchActive ? 'search' : 'tv'}
                size={16}
                color={isSearchActive ? '#38BDF8' : '#FFFFFF'}
                style={{ marginRight: 6 }}
              />
              <Ionicons name="flash" size={13} color="#FFB800" style={{ marginRight: 7 }} />
              <Text style={styles.columnTitle} numberOfLines={1}>
                {isSearchActive
                  ? `RESULTADOS PARA "${searchQuery.toUpperCase()}" (${displayedChannels.length})`
                  : `${selectedCategory?.category_name.toUpperCase() || 'CANAIS'} (${displayedChannels.length})`}
              </Text>
            </View>

            {isSearchingRemote ? (
              <View style={styles.searchLoadingBox}>
                <ActivityIndicator size="small" color="#38BDF8" />
                <Text style={styles.searchLoadingText}>Procurando em todas as listas IPTV...</Text>
              </View>
            ) : (
              <FlatList
                ref={channelsListRef}
                data={displayedChannels}
                keyExtractor={(item, idx) => `${item.stream_id}_${idx}`}
                showsVerticalScrollIndicator={false}
                initialScrollIndex={
                  !isSearchActive && activeChannelIndex > 0
                    ? Math.max(0, Math.min(displayedChannels.length - 1, activeChannelIndex - 3))
                    : undefined
                }
                onScrollToIndexFailed={(info) => {
                  setTimeout(() => {
                    channelsListRef.current?.scrollToOffset({
                      offset: Math.max(0, info.index * CHANNEL_ROW_STRIDE - 100),
                      animated: false,
                    });
                  }, 80);
                }}
                getItemLayout={(_, index) => ({
                  length: CHANNEL_ROW_STRIDE,
                  offset: CHANNEL_ROW_STRIDE * index,
                  index,
                })}
                initialNumToRender={Math.max(22, activeChannelIndex + 10)}
                maxToRenderPerBatch={25}
                windowSize={11}
                ListEmptyComponent={
                  <View style={styles.emptyChannelsBox}>
                    <Ionicons name="tv-outline" size={28} color="#64748B" />
                    <Text style={styles.emptyChannelsText}>
                      {isSearchActive
                        ? 'Nenhum canal encontrado para esta busca.'
                        : 'Selecione uma categoria à esquerda para ver os canais.'}
                    </Text>
                  </View>
                }
                renderItem={({ item, index }) => {
                  const isPlaying = String(activeChannel?.stream_id) === String(item.stream_id);
                  const isItemFav = favoriteIds.includes(item.stream_id);
                  return (
                    <ChannelListItem
                      num={index + 1}
                      channel={item}
                      isPlaying={isPlaying}
                      isFavorite={isItemFav}
                      onFocusItem={notifyDrawerItemFocused}
                      onPress={() => onSelectChannel(item)}
                      onToggleFavorite={() => onToggleFavorite(item)}
                    />
                  );
                }}
              />
            )}
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

// ==========================================
// COMPONENTES AUXILIARES
// ==========================================

function SearchTriggerBar({
  query,
  isKeyboardOpen,
  resultCount,
  onPress,
  onFocusItem,
}: {
  query: string;
  isKeyboardOpen: boolean;
  resultCount?: number;
  onPress: () => void;
  onFocusItem?: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const hasQuery = query.trim().length > 0;

  return (
    <Pressable
      focusable={true}
      onFocus={() => {
        setIsFocused(true);
        onFocusItem?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.searchBarBtn,
        isKeyboardOpen && styles.searchBarBtnActive,
        isFocused && styles.searchBarBtnFocused,
      ]}
    >
      <Ionicons
        name="search"
        size={16}
        color={isFocused ? '#000000' : '#38BDF8'}
        style={{ marginRight: 8 }}
      />
      <Text
        style={[
          styles.searchBarPlaceholder,
          hasQuery && styles.searchBarQueryText,
          isFocused && { color: '#000000', fontWeight: '900' },
        ]}
        numberOfLines={1}
      >
        {hasQuery ? query : 'Procurar canal ou categoria em todas as listas...'}
      </Text>
      {resultCount !== undefined && (
        <View style={[styles.searchResultBadge, isFocused && { backgroundColor: '#000000' }]}>
          <Text style={[styles.searchResultBadgeText, isFocused && { color: '#FFFFFF' }]}>
            {resultCount}
          </Text>
        </View>
      )}
      <Ionicons
        name={isKeyboardOpen ? 'chevron-up' : 'chevron-down'}
        size={15}
        color={isFocused ? '#000000' : '#94A3B8'}
        style={{ marginLeft: 8 }}
      />
    </Pressable>
  );
}

function SearchIconButton({
  icon,
  label,
  onPress,
  onFocusItem,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  onFocusItem?: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      onFocus={() => {
        setIsFocused(true);
        onFocusItem?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[styles.searchAuxBtn, isFocused && styles.searchAuxBtnFocused]}
    >
      <Ionicons name={icon} size={15} color={isFocused ? '#000000' : '#E2E8F0'} />
      <Text style={[styles.searchAuxBtnText, isFocused && { color: '#000000', fontWeight: '900' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function QuickKeyboardKey({
  label,
  hasPreferredFocus,
  onPress,
  onFocusItem,
}: {
  label: string;
  hasPreferredFocus?: boolean;
  onPress: () => void;
  onFocusItem?: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const isWide = label.length > 1;

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasPreferredFocus}
      onFocus={() => {
        setIsFocused(true);
        onFocusItem?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.quickKeyBtn,
        isWide && styles.quickKeyBtnWide,
        label === 'OK' && styles.quickKeyBtnAccent,
        isFocused && styles.quickKeyBtnFocused,
      ]}
    >
      <Text
        style={[
          styles.quickKeyText,
          label === 'OK' && { color: '#000000', fontWeight: '900' },
          isFocused && styles.quickKeyTextFocused,
        ]}
      >
        {label === 'APAGAR' ? '⌫' : label}
      </Text>
    </Pressable>
  );
}

// Item Cabeçalho de Lista IPTV (Clica e Expande / Recolhe)
function PlaylistHeaderItem({
  title,
  count,
  isExpanded,
  hasSelectedCat,
  hasPreferredFocus,
  onPress,
  onFocusItem,
}: {
  title: string;
  count: number;
  isExpanded: boolean;
  hasSelectedCat: boolean;
  hasPreferredFocus?: boolean;
  onPress: () => void;
  onFocusItem?: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasPreferredFocus}
      onFocus={() => {
        setIsFocused(true);
        onFocusItem?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.playlistHeaderItem,
        hasSelectedCat && !isFocused && styles.playlistHeaderItemActive,
        isFocused && styles.playlistHeaderItemFocused,
      ]}
    >
      <Ionicons
        name={isExpanded ? 'folder-open' : 'folder'}
        size={15}
        color={isFocused ? '#000000' : hasSelectedCat ? '#38BDF8' : '#E2E8F0'}
        style={{ marginRight: 8 }}
      />
      <Text
        style={[
          styles.playlistHeaderText,
          hasSelectedCat && !isFocused && { color: '#FFFFFF' },
          isFocused && styles.playlistHeaderTextFocused,
        ]}
        numberOfLines={1}
      >
        {title.toUpperCase()}
      </Text>
      <View style={[styles.playlistCountBadge, isFocused && { backgroundColor: 'rgba(0,0,0,0.15)' }]}>
        <Text style={[styles.playlistCountText, isFocused && { color: '#000000' }]}>{count}</Text>
      </View>
      <Ionicons
        name={isExpanded ? 'chevron-down' : 'chevron-forward'}
        size={16}
        color={isFocused ? '#000000' : '#94A3B8'}
        style={{ marginLeft: 6 }}
      />
    </Pressable>
  );
}

// Botão Pílula Inferior (Canais, Programação, Favoritar)
function LivePillButton({
  icon,
  iconColor,
  label,
  hasPreferredFocus,
  keepVisualFocus,
  onPress,
  onFocusPill,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  label: string;
  hasPreferredFocus?: boolean;
  keepVisualFocus?: boolean;
  onPress: () => void;
  onFocusPill?: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const showFocused = isFocused || Boolean(keepVisualFocus);

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasPreferredFocus}
      onFocus={() => {
        setIsFocused(true);
        onFocusPill?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.overlayPillBtn,
        showFocused && styles.overlayPillBtnFocused,
      ]}
    >
      <Ionicons
        name={icon}
        size={18}
        color={showFocused ? '#000000' : iconColor || '#FFFFFF'}
        style={{ marginRight: 8 }}
      />
      <Text
        style={[
          styles.overlayPillBtnText,
          showFocused && styles.overlayPillBtnTextFocused,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// Item de Categoria dentro da Lista IPTV expandida
function CategoryListItem({
  title,
  isSelected,
  isFavoriteTab,
  indented = true,
  hasPreferredFocus,
  onPress,
  onFocusItem,
}: {
  title: string;
  isSelected: boolean;
  isFavoriteTab?: boolean;
  indented?: boolean;
  hasPreferredFocus?: boolean;
  onPress: () => void;
  onFocusItem?: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasPreferredFocus}
      onFocus={() => {
        setIsFocused(true);
        onFocusItem?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.catItem,
        indented && styles.catItemIndented,
        isSelected && !isFocused && styles.catItemSelected,
        isFocused && styles.catItemFocused,
      ]}
    >
      <View style={styles.catIconsRow}>
        <Ionicons
          name={isFavoriteTab ? 'star' : isSelected ? 'radio-button-on' : 'tv-outline'}
          size={13}
          color={
            isFocused
              ? '#000000'
              : isFavoriteTab
              ? '#FFA000'
              : isSelected
              ? '#38BDF8'
              : '#94A3B8'
          }
          style={{ marginRight: 7 }}
        />
      </View>
      <Text
        style={[
          styles.catItemText,
          isSelected && !isFocused && styles.catItemTextSelected,
          isFocused && styles.catItemTextFocused,
        ]}
        numberOfLines={1}
      >
        {title.toUpperCase()}
      </Text>
      {isSelected && (
        <Ionicons
          name="chevron-forward"
          size={14}
          color={isFocused ? '#000000' : '#38BDF8'}
          style={{ marginLeft: 4 }}
        />
      )}
    </Pressable>
  );
}

// Item de Canal
function ChannelListItem({
  num,
  channel,
  isPlaying,
  isFavorite,
  onPress,
  onToggleFavorite,
  onFocusItem,
}: {
  num: number;
  channel: LiveChannel;
  isPlaying: boolean;
  isFavorite: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
  onFocusItem?: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      onFocus={() => {
        setIsFocused(true);
        onFocusItem?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      onLongPress={onToggleFavorite}
      style={[
        styles.channelItem,
        isPlaying && !isFocused && styles.channelItemPlaying,
        isFocused && styles.channelItemFocused,
      ]}
    >
      <Text style={[styles.channelNumText, isFocused && styles.channelNumTextFocused]}>
        {String(num).padStart(3, '0')}
      </Text>

      {channel.stream_icon ? (
        <Image
          source={{ uri: channel.stream_icon }}
          style={styles.channelItemLogo}
          contentFit="contain"
        />
      ) : (
        <View style={styles.channelItemLogoPlaceholder}>
          <Ionicons name="tv" size={13} color={isFocused ? '#000000' : '#888'} />
        </View>
      )}

      <Text
        style={[
          styles.channelItemName,
          isPlaying && !isFocused && { color: '#FFFFFF', fontWeight: '800' },
          isFocused && styles.channelItemNameFocused,
        ]}
        numberOfLines={1}
      >
        {channel.name}
      </Text>

      {isPlaying && (
        <Ionicons
          name="volume-high"
          size={16}
          color={isFocused ? '#000000' : '#00E5FF'}
          style={{ marginLeft: 6 }}
        />
      )}

      {isFavorite && (
        <Ionicons
          name="star"
          size={15}
          color="#FFA000"
          style={{ marginLeft: 6 }}
        />
      )}
    </Pressable>
  );
}

// Botão de Ação do Topo (Guia de Canais)
function OSDActionButton({
  onPress,
  onFocusItem,
  icon,
  label,
  variant = 'default',
  hasPreferredFocus = false,
}: {
  onPress?: () => void;
  onFocusItem?: () => void;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  variant?: 'default' | 'accent';
  hasPreferredFocus?: boolean;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const isAccent = variant === 'accent';

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasPreferredFocus}
      onFocus={() => {
        setIsFocused(true);
        onFocusItem?.();
      }}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        isAccent ? styles.exitBtn : styles.closeDrawerBtn,
        isFocused && (isAccent ? styles.exitBtnFocused : styles.closeDrawerBtnFocused),
      ]}
    >
      <Ionicons
        name={icon}
        size={15}
        color={isAccent ? '#000000' : isFocused ? '#000000' : '#FFFFFF'}
      />
      <Text
        style={[
          isAccent ? styles.exitBtnText : styles.closeDrawerBtnText,
          isFocused && { color: '#000000', fontWeight: '900' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ==========================================
// ESTILOS
// ==========================================
const styles = StyleSheet.create({
  // Drawer Overlay & Container Translúcidos
  drawerOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
    zIndex: 99,
  },
  drawerContainer: {
    width: '70%',
    height: '100%',
    padding: 14,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255, 255, 255, 0.14)',
  },
  drawerTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.10)',
  },
  drawerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  liveIndicatorDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#FF3B30',
    marginRight: 8,
  },
  drawerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  listsCountPill: {
    marginLeft: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  listsCountPillText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  topActions: {
    flexDirection: 'row',
    gap: 8,
  },
  closeDrawerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: 'rgba(26, 29, 38, 0.72)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  closeDrawerBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.05 }],
  },
  closeDrawerBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
  },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  exitBtnFocused: {
    transform: [{ scale: 1.05 }],
    elevation: 8,
  },
  exitBtnText: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 6,
  },

  // Barra de Procurar na Guia de Canais
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  searchBarBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(14, 18, 28, 0.68)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  searchBarBtnActive: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(14, 22, 38, 0.82)',
  },
  searchBarBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.01 }],
  },
  searchBarPlaceholder: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  searchBarQueryText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  searchResultBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.25)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 6,
  },
  searchResultBadgeText: {
    color: '#38BDF8',
    fontSize: 10.5,
    fontWeight: '900',
  },
  hiddenNativeInput: {
    width: 1,
    height: 1,
    opacity: 0,
    position: 'absolute',
  },
  searchAuxBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(20, 25, 38, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  searchAuxBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.04 }],
  },
  searchAuxBtnText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },

  // Teclado Rápido Compacto D-Pad
  quickKeyboardBox: {
    backgroundColor: 'rgba(12, 16, 26, 0.78)',
    borderRadius: 10,
    padding: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    gap: 5,
  },
  quickKeyboardRow: {
    flexDirection: 'row',
    gap: 4,
  },
  quickKeyBtn: {
    flex: 1,
    height: 30,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickKeyBtnWide: {
    flex: 1.8,
    paddingHorizontal: 4,
  },
  quickKeyBtnAccent: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  quickKeyBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.08 }],
    zIndex: 5,
  },
  quickKeyText: {
    color: '#F1F5F9',
    fontSize: 11,
    fontWeight: '800',
  },
  quickKeyTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },

  // Split Content: 2 Colunas Translúcidas
  splitContent: {
    flex: 1,
    flexDirection: 'row',
  },
  categoryColumn: {
    width: '45%',
    backgroundColor: 'rgba(12, 15, 24, 0.54)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    padding: 8,
    marginRight: 8,
  },
  channelColumn: {
    flex: 1,
    backgroundColor: 'rgba(12, 15, 24, 0.54)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    padding: 8,
  },
  columnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.10)',
  },
  columnTitle: {
    color: '#CBD5E1',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    flex: 1,
  },

  // Playlist Accordion Header Item (Altura fixa 40 + marginVertical 2 = 44px)
  playlistHeaderItem: {
    height: SIDEBAR_ROW_HEIGHT,
    marginVertical: SIDEBAR_ROW_MARGIN_V,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  playlistHeaderItemActive: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderColor: 'rgba(56, 189, 248, 0.45)',
  },
  playlistHeaderItemFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
  },
  playlistHeaderText: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  playlistHeaderTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  playlistCountBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
  },
  playlistCountText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '800',
  },

  // Category Item dentro da Lista IPTV (Altura fixa 40 + marginVertical 2 = 44px)
  catItem: {
    height: SIDEBAR_ROW_HEIGHT,
    marginVertical: SIDEBAR_ROW_MARGIN_V,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  catItemIndented: {
    marginLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(255, 255, 255, 0.14)',
  },
  catItemSelected: {
    backgroundColor: 'rgba(56, 189, 248, 0.22)',
    borderColor: '#38BDF8',
    borderLeftColor: '#38BDF8',
  },
  catItemFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    borderLeftColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
  },
  catIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  catItemText: {
    color: '#CBD5E1',
    fontSize: 11.5,
    fontWeight: '700',
    flex: 1,
  },
  catItemTextSelected: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
  catItemTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },

  // Channel Item (Altura fixa 44 + marginVertical 2 = 48px)
  channelItem: {
    height: CHANNEL_ROW_HEIGHT,
    marginVertical: CHANNEL_ROW_MARGIN_V,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  channelItemPlaying: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderColor: 'rgba(56, 189, 248, 0.40)',
  },
  channelItemFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
    elevation: 6,
  },
  channelNumText: {
    color: '#94A3B8',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    width: 30,
    marginRight: 6,
  },
  channelNumTextFocused: {
    color: '#000000',
    fontWeight: 'bold',
  },
  channelItemLogo: {
    width: 28,
    height: 20,
    borderRadius: 3,
    marginRight: 8,
  },
  channelItemLogoPlaceholder: {
    width: 28,
    height: 20,
    borderRadius: 3,
    backgroundColor: 'rgba(30, 34, 48, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  channelItemName: {
    color: '#E2E8F0',
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  channelItemNameFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  searchLoadingBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  searchLoadingText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  emptyChannelsBox: {
    paddingTop: 60,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyChannelsText: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
  },

  // Live Overlay Translúcido (Guia do Canal Inferior)
  overlayContainer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    zIndex: 85,
  },
  bottomCardWrapper: {
    paddingHorizontal: 28,
    paddingBottom: 20,
    alignItems: 'center',
  },
  unifiedPlayerCard: {
    width: '100%',
    flexDirection: 'column',
    backgroundColor: 'rgba(14, 18, 28, 0.72)',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 24,
    paddingVertical: 18,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.65,
    shadowRadius: 20,
    elevation: 20,
  },
  cardTopSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardLogoBox: {
    width: 76,
    height: 60,
    backgroundColor: 'rgba(8, 11, 18, 0.58)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
    marginRight: 16,
  },
  cardLogoImage: {
    width: '100%',
    height: '100%',
  },
  cardChannelCol: {
    flex: 1,
    justifyContent: 'center',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E50914',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 8,
  },
  liveBadgeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#FFFFFF',
    marginRight: 4,
  },
  liveBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  channelNumBadge: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  channelPlaylistBadge: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
    maxWidth: 160,
  },
  cardChannelName: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: 'bold',
  },
  cardEpgCol: {
    flex: 1.1,
    justifyContent: 'center',
    marginLeft: 20,
  },
  cardProgramTitle: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 8,
  },
  cardProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  cardTimeText: {
    color: '#CBD5E1',
    fontSize: 11.5,
    fontWeight: '600',
  },
  cardProgressBarTrack: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
    borderRadius: 2,
    marginHorizontal: 10,
    position: 'relative',
    justifyContent: 'center',
  },
  cardProgressBarFill: {
    height: '100%',
    backgroundColor: '#38BDF8',
    borderRadius: 2,
  },
  cardProgressBarThumb: {
    position: 'absolute',
    marginLeft: -5,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    marginVertical: 14,
  },
  cardBottomSection: {
    width: '100%',
  },
  cardButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  unifiedDpadHint: {
    textAlign: 'center',
    color: 'rgba(226, 232, 240, 0.78)',
    fontSize: 11,
    marginTop: 10,
    letterSpacing: 0.3,
  },

  // Pill Button Styles
  overlayPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  overlayPillBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    borderWidth: 2,
    transform: [{ scale: 1.05 }],
    elevation: 12,
  },
  overlayPillBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  overlayPillBtnTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  osdSpatialUpTarget: {
    position: 'absolute',
    top: -28,
    left: 0,
    right: 0,
    height: 24,
    backgroundColor: 'transparent',
  },
  osdSpatialDownTarget: {
    position: 'absolute',
    bottom: -28,
    left: 0,
    right: 0,
    height: 24,
    backgroundColor: 'transparent',
  },

  // EPG Modal Styles Translúcidos
  epgModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  epgModalCard: {
    width: '78%',
    maxHeight: '82%',
    backgroundColor: 'rgba(12, 16, 28, 0.80)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    padding: 24,
  },
  epgModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
    marginBottom: 16,
  },
  epgModalHeaderInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  epgModalTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  epgModalSubtitle: {
    color: '#CBD5E1',
    fontSize: 13,
    marginTop: 2,
  },
  epgCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: 'rgba(30, 40, 69, 0.80)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  epgCloseBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.05 }],
  },
  epgCloseBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  epgCloseBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
  },
  epgCloseBtnTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  epgModalListContent: {
    gap: 12,
    paddingBottom: 10,
  },
  epgModalItem: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  epgModalItemCurrent: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
  },
  epgModalTimeCol: {
    width: 130,
  },
  epgModalTimeText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  epgModalNowBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#38BDF8',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
  },
  epgModalNowText: {
    color: '#070A12',
    fontSize: 9,
    fontWeight: '900',
  },
  epgModalDetailsCol: {
    flex: 1,
    marginLeft: 12,
  },
  epgModalItemTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  epgModalItemDesc: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 4,
    lineHeight: 16,
  },
});
