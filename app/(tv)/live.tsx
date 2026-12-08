import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  BackHandler,
  Modal,
  DeviceEventEmitter,
} from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { xtreamClient } from '../../src/services/xtreamClient';
import { storage } from '../../src/services/storage';
import { colors } from '../../src/theme/colors';
import { IptvCategory, LiveChannel, LivePlaylistGroup, EpgProgram } from '../../src/types/iptv';
import { TVLiveOSD } from '../../src/components/tv/TVLiveOSD';

function matchCategoryForChannel(
  allCategories: IptvCategory[],
  channel?: LiveChannel | null
): IptvCategory | null {
  if (!channel || !channel.category_id) return null;
  const targetCatId = String(channel.category_id);
  const targetPlaylistId = channel.playlist_id ? String(channel.playlist_id) : '';

  const exact = allCategories.find((c) => String(c.category_id) === targetCatId);
  if (exact) return exact;

  if (targetPlaylistId) {
    const byPlaylistAndRaw = allCategories.find(
      (c) =>
        c.playlist_id === targetPlaylistId &&
        (String(c.raw_category_id || '') === targetCatId || String(c.category_id).endsWith(`:${targetCatId}`))
    );
    if (byPlaylistAndRaw) return byPlaylistAndRaw;
  }

  const byRaw = allCategories.find(
    (c) =>
      String(c.raw_category_id || '') === targetCatId ||
      String(c.category_id).endsWith(`:${targetCatId}`)
  );
  return byRaw || null;
}

export default function TVLiveScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const isLiveRoute = !pathname || pathname.includes('/live');

  // Categories, IPTV Playlist Groups & Channels State
  const [playlistGroups, setPlaylistGroups] = useState<LivePlaylistGroup[]>([]);
  const [categories, setCategories] = useState<IptvCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<IptvCategory | null>(null);
  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [activeChannel, setActiveChannel] = useState<LiveChannel | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [drawerOpenSeq, setDrawerOpenSeq] = useState<number>(0);

  // Stream & Video Player State
  const [streamUrl, setStreamUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);

  // OSD, Zapping Banner & Remote Navigation State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isOverlayOpen, setIsOverlayOpen] = useState(true);
  const [isZappingBannerVisible, setIsZappingBannerVisible] = useState(false);
  const [showEpgModal, setShowEpgModal] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [contentFit, setContentFit] = useState<'contain' | 'cover' | 'fill'>('contain');
  const [currentEpg, setCurrentEpg] = useState<EpgProgram | null>(null);
  const [epgList, setEpgList] = useState<EpgProgram[]>([]);
  const [showExitDialog, setShowExitDialog] = useState(false);

  // Timers and Refs
  const overlayTimerRef = useRef<any>(null);
  const tuneDebounceTimerRef = useRef<any>(null);
  const lastZappingTimeRef = useRef<number>(0);
  const lastHardwareZapTimeRef = useRef<number>(0);
  const lastZapSourceRef = useRef<'hardware' | 'spatial' | 'button'>('button');
  const fallbackTriedStreamIdRef = useRef<string | null>(null);
  const uiBlockedRef = useRef<boolean>(true);
  const streamUrlRef = useRef<string>('');
  const previousChannelRef = useRef<LiveChannel | null>(null);
  const lastBackPressRef = useRef<number>(0);
  const activeChannelRef = useRef<LiveChannel | null>(null);
  const channelsRef = useRef<LiveChannel[]>([]);
  const drawerDismissInnerRef = useRef<(() => boolean) | null>(null);

  // Ciclo nativo de restauração de foco em tela cheia (hasTVPreferredFocus: false -> true)
  const [fullscreenRestorePulse, setFullscreenRestorePulse] = useState<boolean>(true);
  const [fullscreenTrapsArmed, setFullscreenTrapsArmed] = useState<boolean>(false);

  uiBlockedRef.current = isLoading || isDrawerOpen || showExitDialog || showEpgModal || !isLiveRoute;
  streamUrlRef.current = streamUrl;

  useEffect(() => {
    activeChannelRef.current = activeChannel;
  }, [activeChannel]);

  useEffect(() => {
    channelsRef.current = channels;
  }, [channels]);

  // Initialize expo-video player (useVideoPlayer já gerencia replaceAsync quando streamUrl muda)
  const player = useVideoPlayer(streamUrl || null, (p) => {
    p.loop = false;
  });

  // Garante reprodução automática e fallback único (.m3u8 <-> .ts) sem recarregar a stream em duplicidade
  useEffect(() => {
    if (!player || !streamUrl) return;

    let isSubscribed = true;
    try {
      player.play();
      setIsPlaying(true);
    } catch (e) {
      console.warn('Erro ao iniciar reprodução no player:', e);
    }

    const sub = player.addListener('statusChange', ({ status, error }: any) => {
      if (!isSubscribed) return;
      if (status === 'readyToPlay') {
        try {
          player.play();
          setIsPlaying(true);
        } catch (err) {}
      } else if (status === 'error') {
        const currentId = String(activeChannelRef.current?.stream_id || '');
        if (currentId && fallbackTriedStreamIdRef.current !== currentId) {
          fallbackTriedStreamIdRef.current = currentId;
          console.warn('Falha no stream do canal ao vivo, acionando fallback único de formato:', error);
          setStreamUrl((prev) => {
            if (prev.endsWith('.m3u8')) return prev.replace('.m3u8', '.ts');
            if (prev.endsWith('.ts')) return prev.replace('.ts', '.m3u8');
            return prev;
          });
        }
      }
    });

    return () => {
      isSubscribed = false;
      sub?.remove?.();
    };
  }, [player, streamUrl]);

  // Load Categories, Favorites and Last Watched Channel on mount
  useEffect(() => {
    initLiveTv();
  }, []);

  const initLiveTv = async () => {
    try {
      setIsLoading(true);
      const profile = await storage.getActiveAccount();
      if (!profile) {
        setIsLoading(false);
        return;
      }

      xtreamClient.setCredentials(profile.serverUrl, profile.username, profile.password);

      // Load favorites from storage
      const favIds = await storage.getFavorites();
      setFavoriteIds(favIds);

      // Fetch live categories grouped by IPTV playlist (Lista IPTV -> Categorias -> Canais)
      let groups = await xtreamClient.getLivePlaylistGroups();
      if (!groups || groups.length === 0) {
        const fallbackCats = await xtreamClient.getLiveCategories();
        if (fallbackCats.length > 0) {
          const fallbackName = profile.name || 'Minha Lista IPTV';
          groups = [
            {
              playlistId: profile.id || 'default_list',
              playlistName: fallbackName,
              categories: fallbackCats.map((c) => ({
                ...c,
                playlist_id: profile.id || 'default_list',
                playlist_name: fallbackName,
              })),
            },
          ];
        }
      }

      setPlaylistGroups(groups);

      const allCategories: IptvCategory[] = [];
      if (favIds.length > 0) {
        allCategories.push({
          category_id: 'favorites',
          category_name: '⭐ Favoritos',
        });
      }
      for (const g of groups) {
        allCategories.push(...g.categories);
      }
      setCategories(allCategories);

      // Restore last watched channel or fallback to first real channel category
      const lastChannel = await storage.getLastLiveChannel();
      let initialCategory: IptvCategory | null = null;

      if (lastChannel && lastChannel.category_id && lastChannel.category_id !== 'favorites') {
        initialCategory = matchCategoryForChannel(allCategories, lastChannel);
      }

      // Se não encontrou categoria do último canal, inicia pela primeira categoria da primeira lista IPTV
      if (!initialCategory && groups.length > 0 && groups[0].categories.length > 0) {
        initialCategory = groups[0].categories[0];
      } else if (!initialCategory && allCategories.length > 0) {
        initialCategory = allCategories[0];
      }

      setSelectedCategory(initialCategory);

      if (initialCategory) {
        await loadCategoryChannels(initialCategory.category_id, lastChannel || undefined, true);
      }
      // Inicia direto em tela cheia com o overlay de controles visível por 6 segundos
      setIsDrawerOpen(false);
      openOverlay(6000);
    } catch (err) {
      console.error('Failed to initialize Live TV:', err);
    } finally {
      setIsLoading(false);
      setTimeout(() => {
        if (player) {
          try {
            player.play();
            setIsPlaying(true);
          } catch (e) {}
        }
      }, 350);
    }
  };

  // Abre o overlay unificado de controles com temporizador de auto-hide
  const openOverlay = useCallback((duration: number = 6000) => {
    setIsOverlayOpen(true);
    if (overlayTimerRef.current) {
      clearTimeout(overlayTimerRef.current);
    }
    overlayTimerRef.current = setTimeout(() => {
      setIsOverlayOpen(false);
    }, duration);
  }, []);

  const closeOverlay = useCallback(() => {
    if (overlayTimerRef.current) {
      clearTimeout(overlayTimerRef.current);
      overlayTimerRef.current = null;
    }
    setIsOverlayOpen(false);
  }, []);

  const resetOverlayTimer = useCallback(() => {
    openOverlay(6000);
  }, [openOverlay]);

  // Ao trocar de canal via Zapping ou controle, abre o overlay unificado diretamente
  const showZappingBanner = useCallback((duration: number = 4000) => {
    openOverlay(duration);
  }, [openOverlay]);

  const closeZappingBanner = useCallback(() => {
    closeOverlay();
  }, [closeOverlay]);

  // Alterna Play / Pause do Player de TV ao Vivo
  const togglePlayPause = useCallback(() => {
    if (!player) return;
    try {
      if (isPlaying) {
        player.pause();
        setIsPlaying(false);
      } else {
        player.play();
        setIsPlaying(true);
      }
    } catch (e) {
      console.warn('Erro ao alternar reprodução:', e);
    }
  }, [player, isPlaying]);

  // Alterna proporção de tela do vídeo
  const toggleContentFit = useCallback(() => {
    setContentFit((prev) => {
      if (prev === 'contain') return 'cover';
      if (prev === 'cover') return 'fill';
      return 'contain';
    });
  }, []);

  // Load Channels for a Category
  const loadCategoryChannels = async (
    categoryId: string,
    preferredChannel?: LiveChannel,
    autoTune: boolean = false
  ) => {
    try {
      let list: LiveChannel[] = [];

      if (categoryId === 'favorites') {
        list = await storage.getFavoriteChannels();
      } else {
        list = await xtreamClient.getLiveStreams(categoryId);
      }

      setChannels(list);

      if (autoTune) {
        const targetChannel =
          preferredChannel && list.some((c) => String(c.stream_id) === String(preferredChannel.stream_id))
            ? list.find((c) => String(c.stream_id) === String(preferredChannel.stream_id)) || preferredChannel
            : list[0] || null;

        if (targetChannel) {
          tuneChannel(targetChannel, true, true);
        }
      }
    } catch (err) {
      console.error('Failed to load category channels:', err);
    }
  };

  // Executa o carregamento da stream e EPG no player de vídeo
  const executeTuneStream = useCallback(
    async (channel: LiveChannel, forceReload: boolean = false) => {
      try {
        fallbackTriedStreamIdRef.current = null;
        const settings = await storage.getSettings().catch(() => null);
        const ext = settings?.streamFormat === 'ts' ? 'ts' : 'm3u8';
        const url = xtreamClient.getLiveStreamUrl(channel.stream_id, ext);

        if (forceReload && url === streamUrlRef.current && player) {
          try {
            player.replaceAsync(url).catch(() => {});
            player.play();
            setIsPlaying(true);
          } catch (e) {
            console.warn('Error forcing stream reload:', e);
          }
        } else {
          setStreamUrl(url);
        }

        storage.saveLastLiveChannel(channel);

        // Fetch EPG in background
        try {
          const fetchedEpg = await xtreamClient.getShortEpg(channel.stream_id);
          if (String(activeChannelRef.current?.stream_id) === String(channel.stream_id)) {
            setEpgList(fetchedEpg || []);
            if (fetchedEpg && fetchedEpg.length > 0) {
              setCurrentEpg(fetchedEpg[0]);
            } else {
              setCurrentEpg(null);
            }
          }
        } catch {
          if (String(activeChannelRef.current?.stream_id) === String(channel.stream_id)) {
            setEpgList([]);
            setCurrentEpg(null);
          }
        }
      } catch (err) {
        console.warn('Erro ao carregar canal:', err);
      }
    },
    [player]
  );

  // Tune into a Channel (Instant Video Stream Switch)
  const tuneChannel = useCallback(
    async (channel: LiveChannel, showBanner: boolean = true, forceReload: boolean = false) => {
      if (tuneDebounceTimerRef.current) {
        clearTimeout(tuneDebounceTimerRef.current);
      }

      const currentChan = activeChannelRef.current;
      const isSameChannel = currentChan && String(currentChan.stream_id) === String(channel.stream_id);

      if (isSameChannel && !forceReload) {
        if (showBanner) {
          showZappingBanner(3500);
        }
        return;
      }

      // Salva canal anterior para CH Return e limpa EPG antigo para não exibir programa do canal anterior
      if (currentChan && String(currentChan.stream_id) !== String(channel.stream_id)) {
        previousChannelRef.current = currentChan;
        setCurrentEpg(null);
        setEpgList([]);
      }

      activeChannelRef.current = channel;
      setActiveChannel(channel);

      if (showBanner) {
        showZappingBanner(3500);
      } else {
        closeZappingBanner();
      }

      await executeTuneStream(channel, forceReload);
    },
    [showZappingBanner, closeZappingBanner, executeTuneStream]
  );

  // Handle D-Pad Zapping (Next / Previous Channel) - Instantâneo na UI e Debounced no Stream
  const handleZapping = useCallback(
    (direction: 'next' | 'prev', source: 'hardware' | 'spatial' | 'button' = 'button') => {
      const now = Date.now();

      // Deduplicação inteligente entre evento nativo do controle (hardware) e foco espacial (spatial):
      // Se o evento físico da tecla já trocou o canal, ignora o evento espacial gerado pelo mesmo toque
      if (source === 'spatial' && now - lastHardwareZapTimeRef.current < 800) {
        return;
      }
      if (
        source === 'hardware' &&
        lastZapSourceRef.current === 'spatial' &&
        now - lastZappingTimeRef.current < 240
      ) {
        lastHardwareZapTimeRef.current = now;
        lastZapSourceRef.current = 'hardware';
        return;
      }

      // Intervalo curto (130ms) para permitir trocas rápidas e contínuas sem engolir cliques seguidos
      if (now - lastZappingTimeRef.current < 130) {
        return;
      }

      lastZappingTimeRef.current = now;
      lastZapSourceRef.current = source;
      if (source === 'hardware') {
        lastHardwareZapTimeRef.current = now;
      }

      const channelList = channelsRef.current;
      const currentChan = activeChannelRef.current;
      if (!channelList || channelList.length === 0) return;

      let currentIndex = -1;
      if (currentChan) {
        currentIndex = channelList.findIndex(
          (c) =>
            String(c.stream_id) === String(currentChan.stream_id) ||
            Number(c.stream_id) === Number(currentChan.stream_id)
        );
      }

      let targetIndex = 0;
      if (currentIndex === -1) {
        targetIndex = 0;
      } else if (direction === 'next') {
        targetIndex = currentIndex >= channelList.length - 1 ? 0 : currentIndex + 1;
      } else {
        targetIndex = currentIndex <= 0 ? channelList.length - 1 : currentIndex - 1;
      }

      const nextChan = channelList[targetIndex];
      if (nextChan) {
        // Salva canal anterior para CH Return e limpa EPG antigo imediatamente
        if (currentChan && String(currentChan.stream_id) !== String(nextChan.stream_id)) {
          previousChannelRef.current = currentChan;
          setCurrentEpg(null);
          setEpgList([]);
        }

        // 1. Atualização Instantânea da UI e do Guia Inferior (0ms)
        activeChannelRef.current = nextChan;
        setActiveChannel(nextChan);
        showZappingBanner(3500);

        // 2. Debounce suave de 280ms na stream pesada para permitir zapear vários canais seguidos sem travar
        if (tuneDebounceTimerRef.current) {
          clearTimeout(tuneDebounceTimerRef.current);
        }
        tuneDebounceTimerRef.current = setTimeout(() => {
          executeTuneStream(nextChan);
        }, 280);
      }
    },
    [showZappingBanner, executeTuneStream]
  );

  // Escuta teclas físicas do controle remoto (CH+, CH-, PageUp, PageDown, D-pad Up/Down)
  useEffect(() => {
    const onChannelUp = () => {
      if (!uiBlockedRef.current) {
        handleZapping('next', 'hardware');
      }
    };

    const onChannelDown = () => {
      if (!uiBlockedRef.current) {
        handleZapping('prev', 'hardware');
      }
    };

    const channelUpSub = DeviceEventEmitter.addListener('onRemoteChannelUp', onChannelUp);
    const channelDownSub = DeviceEventEmitter.addListener('onRemoteChannelDown', onChannelDown);

    const keyDownSub = DeviceEventEmitter.addListener('onRemoteKeyDown', (data: { keyCode: number }) => {
      if (uiBlockedRef.current) {
        return;
      }
      const code = data?.keyCode;
      // 19: KEYCODE_DPAD_UP, 166: KEYCODE_CHANNEL_UP, 92: KEYCODE_PAGE_UP, 87: KEYCODE_MEDIA_NEXT
      if (code === 19 || code === 166 || code === 92 || code === 87) {
        handleZapping('next', 'hardware');
      }
      // 20: KEYCODE_DPAD_DOWN, 167: KEYCODE_CHANNEL_DOWN, 93: KEYCODE_PAGE_DOWN, 88: KEYCODE_MEDIA_PREVIOUS
      else if (code === 20 || code === 167 || code === 93 || code === 88) {
        handleZapping('prev', 'hardware');
      }
    });

    return () => {
      channelUpSub.remove();
      channelDownSub.remove();
      keyDownSub.remove();
    };
  }, [handleZapping]);

  // CH Return: Alterna para o canal anterior
  const handleReturnToPreviousChannel = useCallback(() => {
    if (previousChannelRef.current) {
      const prev = previousChannelRef.current;
      tuneChannel(prev, true, false);
    }
  }, [tuneChannel]);

  // Toggle Favorite Status
  const handleToggleFavorite = async (channel: LiveChannel) => {
    await storage.toggleFavoriteChannel(channel);
    const updatedFavIds = await storage.getFavorites();
    setFavoriteIds(updatedFavIds);

    const updatedFavList = await storage.getFavoriteChannels();

    // If currently viewing favorites and channel was removed, update list
    if (selectedCategory?.category_id === 'favorites') {
      setChannels(updatedFavList);
      if (activeChannel?.stream_id === channel.stream_id && updatedFavList.length > 0) {
        tuneChannel(updatedFavList[0], false);
      }
    }
  };

  // Back Button Handling (Remote Control)
  useEffect(() => {
    const onBackPress = () => {
      if (showExitDialog) {
        setShowExitDialog(false);
        return true;
      }
      // Se a programação EPG estiver aberta, fecha
      if (showEpgModal) {
        setShowEpgModal(false);
        return true;
      }
      // Se estiver no Guia de Canais e apertar Voltar: fecha teclado de busca se aberto, senão fecha o guia
      if (isDrawerOpen) {
        if (drawerDismissInnerRef.current?.()) {
          return true;
        }
        setIsDrawerOpen(false);
        openOverlay(5000);
        return true;
      }
      // Se o overlay de controles estiver visível, fecha e assiste em tela cheia limpa
      if (isOverlayOpen) {
        closeOverlay();
        return true;
      }
      // Se o mini-banner de zapping estiver visível, fecha
      if (isZappingBannerVisible) {
        closeZappingBanner();
        return true;
      }

      // CH Return: Duplo toque na tecla Voltar (< 550ms) alterna para o canal anterior
      const now = Date.now();
      if (now - lastBackPressRef.current < 550 && previousChannelRef.current) {
        lastBackPressRef.current = 0;
        handleReturnToPreviousChannel();
        return true;
      }
      lastBackPressRef.current = now;

      // Se já estiver em tela cheia e apertar Voltar, exibe diálogo para voltar ao menu principal
      setShowExitDialog(true);
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backHandler.remove();
  }, [
    isDrawerOpen,
    isOverlayOpen,
    showExitDialog,
    isZappingBannerVisible,
    showEpgModal,
    openOverlay,
    closeOverlay,
    closeZappingBanner,
    handleReturnToPreviousChannel,
  ]);

  // Handle Category Select (carrega os canais da categoria mantendo o vídeo atual sem interrupção)
  const handleCategorySelect = (cat: IptvCategory) => {
    setSelectedCategory(cat);
    loadCategoryChannels(cat.category_id, undefined, false);
  };

  // Busca canais ao vivo em todas as listas IPTV
  const handleSearchLiveChannels = useCallback(async (query: string): Promise<LiveChannel[]> => {
    return xtreamClient.searchLiveChannelsAcrossPlaylists(query);
  }, []);

  // Handle Channel Select from Drawer (ou da Busca): sincroniza categoria/lista se veio de outra lista e sintoniza
  const handleChannelSelect = (channel: LiveChannel) => {
    setIsDrawerOpen(false);
    const matchedCat = matchCategoryForChannel(categories, channel);
    if (matchedCat && selectedCategory?.category_id !== 'favorites' && matchedCat.category_id !== selectedCategory?.category_id) {
      setSelectedCategory(matchedCat);
      loadCategoryChannels(matchedCat.category_id, undefined, false);
    }
    const currentChan = activeChannelRef.current || activeChannel;
    if (currentChan && String(currentChan.stream_id) === String(channel.stream_id)) {
      showZappingBanner(3500);
      return;
    }
    tuneChannel(matchedCat ? { ...channel, category_id: matchedCat.category_id, playlist_id: matchedCat.playlist_id } : channel, true);
  };

  // Abre o Guia garantindo que a lista IPTV esteja aberta e a categoria selecionada receba foco
  const openChannelMenu = () => {
    closeOverlay();
    closeZappingBanner();
    const currentChan = activeChannelRef.current || activeChannel;
    if (
      currentChan &&
      currentChan.category_id &&
      selectedCategory?.category_id !== 'favorites' &&
      selectedCategory?.category_id !== currentChan.category_id
    ) {
      const matchCat = matchCategoryForChannel(categories, currentChan);
      if (matchCat) {
        setSelectedCategory(matchCat);
        loadCategoryChannels(matchCat.category_id, currentChan, false);
      }
    }
    setDrawerOpenSeq((seq) => seq + 1);
    setIsDrawerOpen(true);
  };

  // Abre o Modal de Programação (EPG) e garante carregamento caso necessário
  const handleOpenEpgModal = useCallback(async () => {
    setShowEpgModal(true);
    if (overlayTimerRef.current) {
      clearTimeout(overlayTimerRef.current);
    }
    const currentChan = activeChannelRef.current || activeChannel;
    if (currentChan && (!epgList || epgList.length === 0)) {
      try {
        const fetched = await xtreamClient.getShortEpg(currentChan.stream_id);
        if (fetched && fetched.length > 0) {
          setEpgList(fetched);
          setCurrentEpg(fetched[0]);
        }
      } catch (e) {
        console.warn('Erro ao carregar EPG no modal:', e);
      }
    }
  }, [activeChannel, epgList]);

  // Garante que o foco em tela cheia sempre retorne ao centro via transição hasTVPreferredFocus (false -> true)
  const isFullscreenClean = !isLoading && !isDrawerOpen && !isOverlayOpen && !showExitDialog && !showEpgModal;

  useEffect(() => {
    if (isFullscreenClean) {
      setFullscreenTrapsArmed(false);
      setFullscreenRestorePulse(true);
    } else {
      setFullscreenTrapsArmed(false);
      setFullscreenRestorePulse(false);
    }
  }, [isFullscreenClean]);

  useEffect(() => {
    if (!isFullscreenClean || !fullscreenRestorePulse) return;
    const t = setTimeout(() => {
      setFullscreenRestorePulse(false);
      setFullscreenTrapsArmed(true);
    }, 80);
    return () => clearTimeout(t);
  }, [isFullscreenClean, fullscreenRestorePulse]);

  const activeChannelIndex = channels.findIndex(
    (c) => String(c.stream_id) === String(activeChannel?.stream_id)
  );

  return (
    <View style={styles.container}>
      {/* 1. Camada de Vídeo Contínuo em Tela Cheia (16:9 Landscape) - Sempre montada */}
      <View style={StyleSheet.absoluteFill}>
        {streamUrl ? (
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit={contentFit}
            nativeControls={false}
          />
        ) : (
          <View style={styles.blackBackground} />
        )}
      </View>

      {/* Overlay de carregamento inicial (sem desmontar a camada do player) */}
      {isLoading && (
        <View style={[StyleSheet.absoluteFill, styles.centerContainer, { backgroundColor: '#000000', zIndex: 99 }]}>
          <ActivityIndicator size="large" color="#FFFFFF" />
          <Text style={styles.loadingText}>Sintonizando canal ao vivo...</Text>
        </View>
      )}

      {/* 2. Camada Espacial de Navegação para Controle Remoto em Tela Cheia */}
      {isFullscreenClean && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {/* Tecla Cima (▲) do Controle Remoto -> Canal + */}
          {fullscreenTrapsArmed && (
            <Pressable
              focusable={true}
              onFocus={() => {
                setFullscreenTrapsArmed(false);
                setFullscreenRestorePulse(true);
                handleZapping('next', 'spatial');
              }}
              style={styles.spatialUpTarget}
            />
          )}

          {/* Tecla Esquerda (◀) do Controle Remoto -> Abre Guia de Canais */}
          {fullscreenTrapsArmed && (
            <Pressable
              focusable={true}
              onFocus={() => {
                openChannelMenu();
              }}
              style={styles.spatialLeftTarget}
            />
          )}

          {/* Tecla OK (●) do Controle Remoto -> Abre Overlay de Controles com foco nas pílulas */}
          <Pressable
            focusable={true}
            hasTVPreferredFocus={fullscreenRestorePulse}
            onFocus={() => {
              setFullscreenRestorePulse(false);
              setFullscreenTrapsArmed(true);
            }}
            onPress={() => {
              openOverlay(6000);
            }}
            style={styles.spatialCenterTarget}
          />

          {/* Tecla Direita (▶) do Controle Remoto -> Abre Controles */}
          {fullscreenTrapsArmed && (
            <Pressable
              focusable={true}
              onFocus={() => {
                openOverlay(6000);
              }}
              style={styles.spatialRightTarget}
            />
          )}

          {/* Tecla Baixo (▼) do Controle Remoto -> Canal - */}
          {fullscreenTrapsArmed && (
            <Pressable
              focusable={true}
              onFocus={() => {
                setFullscreenTrapsArmed(false);
                setFullscreenRestorePulse(true);
                handleZapping('prev', 'spatial');
              }}
              style={styles.spatialDownTarget}
            />
          )}
        </View>
      )}

      {/* 3. On-Screen Display (OSD): Overlay do Player, Gaveta de Canais & Mini-Banner de Zapping */}
      <TVLiveOSD
        isDrawerOpen={isDrawerOpen}
        drawerOpenSeq={drawerOpenSeq}
        drawerDismissInnerRef={drawerDismissInnerRef}
        onCloseDrawer={() => {
          setIsDrawerOpen(false);
          openOverlay(5000);
        }}
        playlistGroups={playlistGroups}
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={handleCategorySelect}
        onSearchChannels={handleSearchLiveChannels}
        channels={channels}
        activeChannel={activeChannel}
        onSelectChannel={handleChannelSelect}
        favoriteIds={favoriteIds}
        onToggleFavorite={handleToggleFavorite}
        isOverlayOpen={isOverlayOpen}
        onCloseOverlay={closeOverlay}
        currentEpg={currentEpg}
        epgList={epgList}
        onExitToHome={() => router.replace('/(tv)/home')}
        onPreviousChannel={() => handleZapping('prev', 'button')}
        onNextChannel={() => handleZapping('next', 'button')}
        onSpatialPreviousChannel={() => handleZapping('prev', 'spatial')}
        onSpatialNextChannel={() => handleZapping('next', 'spatial')}
        onOpenDrawer={openChannelMenu}
        isPlaying={isPlaying}
        onTogglePlayPause={togglePlayPause}
        contentFit={contentFit}
        onToggleContentFit={toggleContentFit}
        onResetOverlayTimer={resetOverlayTimer}
        isZappingBannerVisible={isZappingBannerVisible}
        channelIndex={activeChannelIndex}
        totalChannels={channels.length}
        previousChannel={previousChannelRef.current}
        onReturnToPreviousChannel={handleReturnToPreviousChannel}
        showEpgModal={showEpgModal}
        onOpenEpgModal={handleOpenEpgModal}
        onCloseEpgModal={() => {
          setShowEpgModal(false);
          openOverlay(6000);
        }}
      />

      {/* 4. Modal de Confirmação de Saída para o Menu Principal */}
      <Modal
        visible={showExitDialog}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowExitDialog(false)}
      >
        <View style={styles.exitModalBackdrop}>
          <View style={styles.exitModalCard}>
            <View style={styles.exitModalIconContainer}>
              <Ionicons name="tv-outline" size={36} color={colors.primary} />
            </View>
            <Text style={styles.exitModalTitle}>Deseja sair da TV ao Vivo?</Text>
            <Text style={styles.exitModalSubtitle}>
              O canal atual continuará pronto para retomar a qualquer momento.
            </Text>

            <View style={styles.exitModalActions}>
              <ModalActionButton
                label="Continuar Assistindo"
                isPrimary={false}
                hasPreferredFocus={true}
                onPress={() => setShowExitDialog(false)}
              />
              <ModalActionButton
                label="Sair para o Menu"
                isPrimary={true}
                onPress={() => {
                  setShowExitDialog(false);
                  router.replace('/(tv)/home');
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ModalActionButton({
  label,
  isPrimary,
  hasPreferredFocus,
  onPress,
}: {
  label: string;
  isPrimary: boolean;
  hasPreferredFocus?: boolean;
  onPress: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const isContinue = !isPrimary;

  let bg = '#1F1F28';
  let border = '#333340';
  let textColor = '#FFFFFF';

  if (isContinue) {
    // Continuar Assistindo: Branco sólido com anel de foco Cyan
    bg = '#FFFFFF';
    border = isFocused ? colors.primary : '#FFFFFF';
    textColor = '#000000';
  } else {
    // Sair para o Menu: Cyan no foco ou background escuro
    bg = isFocused ? colors.primary : '#1F1F28';
    border = isFocused ? '#FFFFFF' : '#333340';
    textColor = isFocused ? '#070A12' : '#FFFFFF';
  }

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasPreferredFocus}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.exitModalBtnBase,
        {
          backgroundColor: bg,
          borderColor: border,
          borderWidth: isFocused ? 2.5 : 1.5,
        },
        isFocused && styles.exitBtnFocused,
      ]}
    >
      <Text
        style={[
          styles.exitModalBtnTextBase,
          {
            color: textColor,
            fontWeight: isFocused ? '900' : '700',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  centerContainer: {
    flex: 1,
    backgroundColor: '#050505',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#FFFFFF',
    marginTop: 14,
    fontSize: 14,
    fontWeight: '700',
  },
  bufferingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 20,
  },
  blackBackground: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Exit Modal
  exitModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  exitModalCard: {
    width: 440,
    backgroundColor: '#121218',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#262630',
  },
  exitModalIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255, 106, 0, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  exitModalTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  exitModalSubtitle: {
    color: '#8E8E93',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  exitModalActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  exitModalBtnBase: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitModalBtnTextBase: {
    fontSize: 14,
    letterSpacing: 0.3,
  },
  exitBtnFocused: {
    transform: [{ scale: 1.06 }],
    elevation: 12,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.9,
    shadowRadius: 10,
  },
  spatialUpTarget: {
    position: 'absolute',
    top: 0,
    left: '20%',
    right: '20%',
    height: '24%',
    backgroundColor: 'transparent',
  },
  spatialDownTarget: {
    position: 'absolute',
    bottom: 0,
    left: '20%',
    right: '20%',
    height: '24%',
    backgroundColor: 'transparent',
  },
  spatialLeftTarget: {
    position: 'absolute',
    top: '25%',
    bottom: '25%',
    left: 0,
    width: '19%',
    backgroundColor: 'transparent',
  },
  spatialRightTarget: {
    position: 'absolute',
    top: '25%',
    bottom: '25%',
    right: 0,
    width: '19%',
    backgroundColor: 'transparent',
  },
  spatialCenterTarget: {
    position: 'absolute',
    top: '25%',
    bottom: '25%',
    left: '20%',
    right: '20%',
    backgroundColor: 'transparent',
  },
});
