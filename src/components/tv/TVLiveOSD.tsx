import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  Modal,
  Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../../theme/colors';
import { IptvCategory, LiveChannel, EpgProgram } from '../../types/iptv';

interface TVLiveOSDProps {
  isDrawerOpen: boolean;
  onCloseDrawer: () => void;
  categories: IptvCategory[];
  selectedCategory: IptvCategory | null;
  onSelectCategory: (category: IptvCategory) => void;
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
  onCloseDrawer,
  categories,
  selectedCategory,
  onSelectCategory,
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

  const channelsListRef = useRef<FlatList>(null);
  const categoryListRef = useRef<FlatList>(null);

  // Ciclo de restauração nativa de foco via transição hasTVPreferredFocus (false -> true)
  // Necessário pois View.focus() imperativo é desativado por padrão no React Native Android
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

  // Fallback de segurança caso o evento onFocus seja coalescido pelo Android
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

  const activeChannelIndex = channels.findIndex(
    (c) => String(c.stream_id) === String(activeChannel?.stream_id)
  );

  // Mantém a lista de canais posicionada no canal ativo ao abrir a gaveta
  useEffect(() => {
    if (isDrawerOpen && activeChannel && channels.length > 0) {
      const chanIdx = channels.findIndex(
        (c) => String(c.stream_id) === String(activeChannel.stream_id)
      );
      if (chanIdx >= 0) {
        const timer = setTimeout(() => {
          try {
            channelsListRef.current?.scrollToIndex({
              index: chanIdx,
              animated: false,
              viewPosition: 0.3,
            });
          } catch (e) {
            channelsListRef.current?.scrollToOffset({
              offset: Math.max(0, chanIdx * 48 - 100),
              animated: false,
            });
          }
        }, 80);
        return () => clearTimeout(timer);
      }
    }
  }, [isDrawerOpen, activeChannel, channels]);

  // Mantém a categoria ativa visível na lista
  useEffect(() => {
    if (isDrawerOpen && selectedCategory && categories.length > 0) {
      const catIdx = categories.findIndex(
        (c) => String(c.category_id) === String(selectedCategory.category_id)
      );
      if (catIdx >= 0) {
        const timer = setTimeout(() => {
          try {
            categoryListRef.current?.scrollToIndex({
              index: catIdx,
              animated: false,
              viewPosition: 0.3,
            });
          } catch (e) {
            // ignore
          }
        }, 80);
        return () => clearTimeout(timer);
      }
    }
  }, [isDrawerOpen, selectedCategory, categories]);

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
  // 1. MENU GUIA DE CANAIS (CONFORME IMAGEM 2)
  // ==========================================
  if (isDrawerOpen) {
    return (
      <View style={styles.drawerOverlay} pointerEvents="box-none">
        <LinearGradient
          colors={['#08090E', 'rgba(10, 11, 16, 0.98)']}
          style={styles.drawerContainer}
        >
          {/* Top Bar inside Drawer */}
          <View style={styles.drawerTopBar}>
            <View style={styles.drawerBrand}>
              <View style={styles.liveIndicatorDot} />
              <Text style={styles.drawerTitle}>GUIA DE CANAIS</Text>
            </View>

            <View style={styles.topActions}>
              <OSDActionButton
                icon="arrow-back"
                label="Tela Cheia (Voltar)"
                onPress={onCloseDrawer}
              />
              <OSDActionButton
                icon="home-outline"
                label="Menu Principal"
                variant="accent"
                onPress={onExitToHome}
              />
            </View>
          </View>

          {/* Split Content: Exatamente 2 Colunas (Categorias e Canais), com vídeo ao vivo à direita */}
          <View style={styles.splitContent}>
            {/* Coluna 1: Categorias */}
            <View style={styles.categoryColumn}>
              <View style={styles.columnHeader}>
                <Ionicons name="folder" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.columnTitle}>CATEGORIAS ({categories.length})</Text>
              </View>

              <FlatList
                ref={categoryListRef}
                data={categories}
                keyExtractor={(item) => item.category_id}
                showsVerticalScrollIndicator={false}
                initialNumToRender={16}
                maxToRenderPerBatch={20}
                windowSize={9}
                renderItem={({ item }) => {
                  const isSelected = selectedCategory?.category_id === item.category_id;
                  const isFavCategory = item.category_id === 'favorites';
                  return (
                    <CategoryListItem
                      title={item.category_name}
                      isSelected={isSelected}
                      isFavoriteTab={isFavCategory}
                      onPress={() => onSelectCategory(item)}
                    />
                  );
                }}
              />
            </View>

            {/* Coluna 2: Canais */}
            <View style={styles.channelColumn}>
              <View style={styles.columnHeader}>
                <Ionicons name="tv" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Ionicons name="flash" size={13} color="#FFB800" style={{ marginRight: 8 }} />
                <Text style={styles.columnTitle} numberOfLines={1}>
                  {selectedCategory?.category_name.toUpperCase() || 'CANAIS'} ({channels.length})
                </Text>
              </View>

              <FlatList
                ref={channelsListRef}
                data={channels}
                keyExtractor={(item) => String(item.stream_id)}
                showsVerticalScrollIndicator={false}
                initialScrollIndex={activeChannelIndex >= 0 ? activeChannelIndex : undefined}
                onScrollToIndexFailed={(info) => {
                  setTimeout(() => {
                    channelsListRef.current?.scrollToOffset({
                      offset: Math.max(0, info.index * 48 - 100),
                      animated: false,
                    });
                  }, 80);
                }}
                getItemLayout={(_, index) => ({
                  length: 48,
                  offset: 48 * index,
                  index,
                })}
                initialNumToRender={20}
                maxToRenderPerBatch={25}
                windowSize={11}
                renderItem={({ item, index }) => {
                  const isPlaying = String(activeChannel?.stream_id) === String(item.stream_id);
                  const isItemFav = favoriteIds.includes(item.stream_id);
                  return (
                    <ChannelListItem
                      num={index + 1}
                      channel={item}
                      isPlaying={isPlaying}
                      isFavorite={isItemFav}
                      hasPreferredFocus={isPlaying}
                      onPress={() => onSelectChannel(item)}
                      onToggleFavorite={() => onToggleFavorite(item)}
                    />
                  );
                }}
              />
            </View>
          </View>
        </LinearGradient>
      </View>
    );
  }

  // ==========================================
  // 2. GUIA DO CANAL NO OVERLAY (CONFORME IMAGEM 1)
  // ==========================================
  return (
    <>
      {isOverlayOpen && !isDrawerOpen && activeChannel && (
        <View style={styles.overlayContainer} pointerEvents="box-none">
          {/* Card Flutuante Inferior (Topo: Informações | Embaixo: Botões) */}
          <View style={styles.bottomCardWrapper} pointerEvents="box-none">
            <View style={styles.unifiedPlayerCard}>
              {/* SEÇÃO SUPERIOR: Logo, Badges, Nome, Programa e Barra de Progresso */}
              <View style={styles.cardTopSection}>
                {/* Logo da Emissora */}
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

                {/* Coluna Esquerda: Badges + Nome do Canal */}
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
                    {isFav && (
                      <Ionicons name="star" size={14} color="#FFA000" style={{ marginLeft: 6 }} />
                    )}
                  </View>

                  <Text style={styles.cardChannelName} numberOfLines={1}>
                    {activeChannel.name}
                  </Text>
                </View>

                {/* Coluna Direita: Programa Atual + Linha de Tempo / Progresso */}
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

              {/* Divisor Horizontal */}
              <View style={styles.cardDivider} />

              {/* SEÇÃO INFERIOR: Botões / Pílulas Alinhadas */}
              <View style={styles.cardBottomSection}>
                {/* Alvo Espacial Superior: Tecla Cima (▲) do Controle -> Canal + */}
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
                  {/* 1. Canal - */}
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

                  {/* 2. Canais (Lista / Gaveta) */}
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

                  {/* 3. Programação (EPG) */}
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

                  {/* 4. Favoritar */}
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

                  {/* 5. Canal + */}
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

                {/* Alvo Espacial Inferior: Tecla Baixo (▼) do Controle -> Canal - */}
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

            {/* Dica de Teclas do Controle */}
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
// COMPONENTES AUXILIARES
// ==========================================

// Botão Pílula Inferior (Canais, Programação, Favoritar - Imagem 1)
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

// Item de Categoria (Imagem 2)
function CategoryListItem({
  title,
  isSelected,
  isFavoriteTab,
  onPress,
}: {
  title: string;
  isSelected: boolean;
  isFavoriteTab?: boolean;
  onPress: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.catItem,
        isSelected && styles.catItemSelected,
        isFocused && styles.catItemFocused,
      ]}
    >
      <View style={styles.catIconsRow}>
        <Ionicons
          name={isFavoriteTab ? 'star' : 'film-outline'}
          size={14}
          color={(isFocused || isSelected) ? '#000000' : isFavoriteTab ? '#FFA000' : '#8E9AA8'}
          style={{ marginRight: 6 }}
        />
        <Ionicons
          name="flash"
          size={12}
          color={(isFocused || isSelected) ? '#000000' : '#FFB800'}
          style={{ marginRight: 8 }}
        />
      </View>
      <Text
        style={[
          styles.catItemText,
          (isSelected || isFocused) && styles.catItemTextFocused,
        ]}
        numberOfLines={1}
      >
        {title.toUpperCase()}
      </Text>
    </Pressable>
  );
}

// Item de Canal (Imagem 2)
function ChannelListItem({
  num,
  channel,
  isPlaying,
  isFavorite,
  hasPreferredFocus,
  onPress,
  onToggleFavorite,
}: {
  num: number;
  channel: LiveChannel;
  isPlaying: boolean;
  isFavorite: boolean;
  hasPreferredFocus?: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasPreferredFocus}
      onFocus={() => setIsFocused(true)}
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

// Botão de Ação do Topo (Guia de Canais - Imagem 2)
function OSDActionButton({
  onPress,
  icon,
  label,
  variant = 'default',
  hasPreferredFocus = false,
}: {
  onPress?: () => void;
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
      onFocus={() => setIsFocused(true)}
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
        color={isAccent ? '#000000' : (isFocused ? '#000000' : '#FFFFFF')}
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
  // Drawer Overlay & Container (Imagem 2)
  drawerOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    zIndex: 99,
  },
  drawerContainer: {
    width: '67%',
    height: '100%',
    padding: 14,
    borderRightWidth: 1,
    borderRightColor: '#1A1D26',
  },
  drawerTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1D26',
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
  topActions: {
    flexDirection: 'row',
    gap: 8,
  },
  closeDrawerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#1A1D26',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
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

  // Split Content: 2 Colunas (Imagem 2)
  splitContent: {
    flex: 1,
    flexDirection: 'row',
  },
  categoryColumn: {
    width: '43%',
    backgroundColor: '#0F1017',
    borderRadius: 10,
    padding: 8,
    marginRight: 8,
  },
  channelColumn: {
    flex: 1,
    backgroundColor: '#0F1017',
    borderRadius: 10,
    padding: 8,
  },
  columnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#1C1F2B',
  },
  columnTitle: {
    color: '#9EABB8',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },

  // Category Item (Imagem 2)
  catItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginVertical: 2,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  catItemSelected: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  catItemFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
  },
  catIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  catItemText: {
    color: '#8E9AA8',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  catItemTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },

  // Channel Item (Imagem 2)
  channelItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginVertical: 2,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  channelItemPlaying: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  channelItemFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
    elevation: 6,
  },
  channelNumText: {
    color: '#5E6778',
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
    backgroundColor: '#1E2230',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  channelItemName: {
    color: '#D0D8E5',
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  channelItemNameFocused: {
    color: '#000000',
    fontWeight: '900',
  },

  // Live Overlay (Imagem 1)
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
    backgroundColor: 'rgba(22, 26, 38, 0.95)',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(60, 72, 98, 0.45)',
    paddingHorizontal: 24,
    paddingVertical: 18,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.85,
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
    backgroundColor: 'rgba(10, 13, 22, 0.85)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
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
    color: '#8E9AA8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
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
    color: '#7E8B9B',
    fontSize: 11.5,
    fontWeight: '600',
  },
  cardProgressBarTrack: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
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
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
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
    color: '#6E7A8A',
    fontSize: 11,
    marginTop: 10,
    letterSpacing: 0.3,
  },

  // Pill Button Styles (Imagem 1)
  overlayPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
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

  // EPG Modal Styles
  epgModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  epgModalCard: {
    width: '78%',
    maxHeight: '82%',
    backgroundColor: '#0E1322',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#1E2845',
    padding: 24,
  },
  epgModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1E2845',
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
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 2,
  },
  epgCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#1E2845',
    borderWidth: 1.5,
    borderColor: 'transparent',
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
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  epgModalItemCurrent: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  epgModalTimeCol: {
    width: 130,
  },
  epgModalTimeText: {
    color: '#94A3B8',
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
    color: '#8E9AA8',
    fontSize: 12,
    marginTop: 4,
    lineHeight: 16,
  },
});
