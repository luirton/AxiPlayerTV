import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  ScrollView,
  Pressable,
  Modal,
  FlatList,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { FocusableButton } from '../../src/components/tv/FocusableButton';
import { storage } from '../../src/services/storage';
import { xtreamClient, XtreamClient } from '../../src/services/xtreamClient';
import { backendApi } from '../../src/services/backendApi';
import { parseIptvLink } from '../../src/services/linkParser';
import { fetchAndParseM3u } from '../../src/services/m3uParser';
import { AxiAuthUser, SavedAccount } from '../../src/types/iptv';
import { colors } from '../../src/theme/colors';

interface SettingsCardTileProps {
  icon: keyof typeof Ionicons.glyphMap;
  iconDefaultColor: string;
  iconBgColor: string;
  title: string;
  subtitle: string;
  badgeCount: number;
  onPress: () => void;
  hasTVPreferredFocus?: boolean;
}

const SettingsCardTile = React.forwardRef<any, SettingsCardTileProps>(
  (
    {
      icon,
      iconDefaultColor,
      iconBgColor,
      title,
      subtitle,
      badgeCount,
      onPress,
      hasTVPreferredFocus,
    },
    ref
  ) => {
    const [isFocused, setIsFocused] = useState(false);

    return (
      <Pressable
        ref={ref}
        focusable={true}
        hasTVPreferredFocus={hasTVPreferredFocus}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onPress={onPress}
        style={[
          styles.listManagerTile,
          isFocused && styles.listManagerTileFocused,
        ]}
      >
        <View
          style={[
            styles.tileIconCircle,
            { backgroundColor: isFocused ? 'rgba(7, 10, 18, 0.2)' : iconBgColor },
          ]}
        >
          <Ionicons name={icon} size={24} color={isFocused ? '#070A12' : iconDefaultColor} />
        </View>
        <View style={styles.tileTextContainer}>
          <Text style={[styles.tileTitle, isFocused && styles.tileTitleFocused]}>
            {title}
          </Text>
          <Text style={[styles.tileSub, isFocused && styles.tileSubFocused]}>
            {subtitle}
          </Text>
        </View>
        <View style={[styles.tileBadge, isFocused && styles.tileBadgeFocused]}>
          <Text style={[styles.tileBadgeText, isFocused && styles.tileBadgeTextFocused]}>
            {badgeCount}
          </Text>
        </View>
      </Pressable>
    );
  }
);

function ReloadDayPillButton({
  days,
  isSelected,
  onPress,
}: {
  days: number;
  isSelected: boolean;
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
        styles.reloadDayPill,
        isSelected && styles.reloadDayPillSelected,
        isFocused && styles.reloadDayPillFocused,
      ]}
    >
      <Ionicons
        name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
        size={18}
        color={isFocused ? '#070A12' : isSelected ? colors.primary : '#6E7687'}
      />
      <Text
        style={[
          styles.reloadDayText,
          isSelected && styles.reloadDayTextSelected,
          isFocused && styles.reloadDayTextFocused,
        ]}
      >
        {days} Dias {days === 5 ? '(Recomendado)' : ''}
      </Text>
    </Pressable>
  );
}

function ModalCloseButton({ onPress }: { onPress: () => void }) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.tvModalCloseBtn,
        isFocused && styles.tvModalCloseBtnFocused,
      ]}
    >
      <Ionicons name="close" size={20} color={isFocused ? '#070A12' : '#fff'} />
      <Text style={[styles.tvModalCloseBtnText, isFocused && styles.tvModalCloseBtnTextFocused]}>
        Fechar
      </Text>
    </Pressable>
  );
}

function ModalTabButton({
  tabLabel,
  isActive,
  onPress,
}: {
  tabLabel: string;
  isActive: boolean;
  onPress: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={isActive}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.tvTabItem,
        isActive && styles.tvTabItemActive,
        isFocused && styles.tvTabItemFocused,
      ]}
    >
      <Text
        style={[
          styles.tvTabText,
          isActive && styles.tvTabTextActive,
          isFocused && styles.tvTabTextFocused,
        ]}
      >
        {tabLabel}
      </Text>
    </Pressable>
  );
}

function ModalFilterChipButton({
  label,
  isActive,
  onPress,
}: {
  label: string;
  isActive: boolean;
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
        styles.tvFilterChip,
        isActive && styles.tvFilterChipActive,
        isFocused && styles.tvChipFocused,
      ]}
    >
      <Text
        style={[
          styles.tvFilterChipText,
          isActive && styles.tvFilterChipTextActive,
          isFocused && styles.tvFilterChipTextFocused,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ListItemPlayButton({ onPress }: { onPress: () => void }) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.tvActionPlayBtn,
        isFocused && styles.tvActionPlayBtnFocused,
      ]}
    >
      <Ionicons name="play" size={16} color={isFocused ? '#070A12' : '#000'} />
      <Text style={[styles.tvActionPlayBtnText, isFocused && styles.tvActionPlayBtnTextFocused]}>
        Assistir
      </Text>
    </Pressable>
  );
}

function ListItemRemoveButton({ onPress }: { onPress: () => void }) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.tvActionRemoveBtn,
        isFocused && styles.tvActionRemoveBtnFocused,
      ]}
    >
      <Ionicons name="trash-outline" size={16} color={isFocused ? '#FFFFFF' : '#FF4D4F'} />
      <Text style={[styles.tvActionRemoveBtnText, isFocused && styles.tvActionRemoveBtnTextFocused]}>
        Remover
      </Text>
    </Pressable>
  );
}

function formatExpirationDate(expDate?: string | number | null, isLoading?: boolean): string {
  if (isLoading) {
    return 'Consultando...';
  }
  if (!expDate || expDate === 'null' || expDate === '0' || expDate === 0) {
    return 'Ilimitada / Vitalícia';
  }

  if (typeof expDate === 'string' && isNaN(Number(expDate))) {
    return expDate;
  }

  const timestamp = Number(expDate);
  if (!timestamp || isNaN(timestamp)) {
    return 'Ilimitada / Vitalícia';
  }

  const dateMs = timestamp < 10000000000 ? timestamp * 1000 : timestamp;
  const date = new Date(dateMs);

  if (isNaN(date.getTime())) {
    return 'Ilimitada / Vitalícia';
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();

  const now = Date.now();
  const diffDays = Math.ceil((dateMs - now) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return `${day}/${month}/${year} (Expirada)`;
  } else if (diffDays === 0) {
    return `${day}/${month}/${year} (Expira hoje)`;
  } else if (diffDays === 1) {
    return `${day}/${month}/${year} (Expira amanhã)`;
  } else {
    return `${day}/${month}/${year} (${diffDays} dias restantes)`;
  }
}

function getExpiryColor(expDate?: string | number | null, isLoading?: boolean): string {
  if (isLoading) return '#9AA4BC';
  if (!expDate || expDate === 'null' || expDate === '0' || expDate === 0) {
    return '#4CD964';
  }
  const timestamp = Number(expDate);
  if (!timestamp || isNaN(timestamp)) return '#4CD964';

  const dateMs = timestamp < 10000000000 ? timestamp * 1000 : timestamp;
  const now = Date.now();
  const diffDays = Math.ceil((dateMs - now) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return '#FF4D4D';
  if (diffDays <= 7) return '#F5A623';
  return '#4CD964';
}

export default function TVSettingsScreen() {
  const router = useRouter();
  const [authUser, setAuthUser] = useState<AxiAuthUser | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [unifiedMode, setUnifiedMode] = useState<boolean>(true);
  const [profile, setProfile] = useState<any>(null);
  const [expDate, setExpDate] = useState<string | null>(null);
  const [isLoadingExp, setIsLoadingExp] = useState<boolean>(false);
  const [settings, setSettings] = useState<any>(null);
  const [isReloadingList, setIsReloadingList] = useState<boolean>(false);

  // Add Playlist Modal State (incluir lista sem desconectar)
  const [addPlaylistModalVisible, setAddPlaylistModalVisible] = useState<boolean>(false);
  const [addTab, setAddTab] = useState<'link' | 'xtream'>('link');
  const [newListName, setNewListName] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newServerUrl, setNewServerUrl] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isAddingPlaylist, setIsAddingPlaylist] = useState(false);
  const [focusedModalField, setFocusedModalField] = useState<string | null>(null);

  // Link Cloud Account Modal State (se entrou sem login anteriormente)
  const [accountModalVisible, setAccountModalVisible] = useState<boolean>(false);
  const [accountModalTab, setAccountModalTab] = useState<'login' | 'register'>('register');
  const [cloudUsername, setCloudUsername] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudDisplayName, setCloudDisplayName] = useState('');
  const [isSavingCloudAuth, setIsSavingCloudAuth] = useState(false);

  // Focus states for saved playlists list
  const [focusedSavedAcc, setFocusedSavedAcc] = useState<string | null>(null);
  const [focusedDeleteAcc, setFocusedDeleteAcc] = useState<string | null>(null);
  const [focusedToggleAcc, setFocusedToggleAcc] = useState<string | null>(null);
  const [focusedUnifiedToggle, setFocusedUnifiedToggle] = useState<boolean>(false);

  // Lists Data
  const [favChannels, setFavChannels] = useState<any[]>([]);
  const [favMovies, setFavMovies] = useState<any[]>([]);
  const [favSeries, setFavSeries] = useState<any[]>([]);
  const [continueWatching, setContinueWatching] = useState<any[]>([]);
  const [myList, setMyList] = useState<any[]>([]);
  const [watchLater, setWatchLater] = useState<any[]>([]);

  // List Manager Modal State
  const [listManagerVisible, setListManagerVisible] = useState<boolean>(false);
  const [listManagerTab, setListManagerTab] = useState<'favorites' | 'continue' | 'mylist' | 'watchlater'>('favorites');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'live' | 'movie' | 'series'>('all');

  const firstFocusRef = React.useRef<any>(null);

  useEffect(() => {
    loadSettings();
    const timer = setTimeout(() => {
      firstFocusRef.current?.focus?.();
    }, 120);
    return () => clearTimeout(timer);
  }, []);

  const loadSettings = async () => {
    const [
      storedUser,
      accountsList,
      unified,
      active,
      currentSettings,
      channels,
      movies,
      series,
      list,
      later,
      progress,
    ] = await Promise.all([
      storage.getAuthUser(),
      storage.getAccounts(),
      backendApi.getUnifiedMode().catch(() => true),
      storage.getActiveProfile(),
      storage.getSettings(),
      storage.getFavoriteChannels(),
      storage.getFavoriteMovies(),
      storage.getFavoriteSeries(),
      storage.getMyList(),
      storage.getWatchLater(),
      storage.getAllWatchProgress(),
    ]);
    setAuthUser(storedUser);
    setSavedAccounts(accountsList || []);
    setUnifiedMode(unified);
    setProfile(active);

    // Sincroniza listas da conta em segundo plano
    backendApi
      .fetchAuthenticatedAccountSession()
      .then(async (session) => {
        if (session?.user) {
          setAuthUser(session.user);
          await storage.setAuthUser(session.user);
        }
        if (session?.accounts && session.accounts.length > 0) {
          setSavedAccounts(session.accounts);
          await storage.saveAccounts(session.accounts);
        }
      })
      .catch(() => {});
    if (active?.expDate) {
      setExpDate(active.expDate);
    }

    if (active?.serverUrl && active?.username && active?.password) {
      if (!active.expDate) {
        setIsLoadingExp(true);
      }
      const client = new XtreamClient(active.serverUrl, active.username, active.password);
      client
        .authenticate()
        .then(async (auth) => {
          if (auth?.user_info?.exp_date !== undefined) {
            const freshExp = auth.user_info.exp_date || null;
            setExpDate(freshExp);
            const updatedProfile = {
              ...active,
              expDate: freshExp,
              status: auth.user_info.status || 'Active',
              maxConnections: auth.user_info.max_connections,
            };
            await storage.saveAccount(updatedProfile);
            await storage.setActiveAccount(updatedProfile);
            setProfile(updatedProfile);
          }
        })
        .catch((err) => {
          console.warn('Não foi possível verificar expiração da conta em segundo plano:', err);
        })
        .finally(() => {
          setIsLoadingExp(false);
        });
    }

    setSettings(currentSettings);
    setFavChannels(channels || []);
    setFavMovies(movies || []);
    setFavSeries(series || []);
    setMyList(list || []);
    setWatchLater(later || []);
    setContinueWatching(progress || []);
  };

  const handleSelectReloadDays = async (days: number) => {
    const updated = await storage.saveSettings({ playlistReloadDays: days });
    setSettings(updated);
  };

  const handleForceReloadPlaylist = async () => {
    if (!profile) {
      Alert.alert('Conta não encontrada', 'Faça login novamente.');
      return;
    }
    setIsReloadingList(true);
    try {
      xtreamClient.setCredentials(profile.serverUrl, profile.username, profile.password);
      await XtreamClient.clearPersistentCache();

      // Dispara ressincronização completa dos servidores ativos no Supabase via Vercel + Motor Inteligente
      await backendApi.forceSyncReload(true).catch((e) => {
        console.warn('Aviso ao forçar sync na nuvem:', e);
      });
      backendApi.triggerCatalogClassification(false).catch(() => {});

      // Atualiza também os dados da conta / expiração
      try {
        const auth = await xtreamClient.authenticate();
        if (auth?.user_info?.exp_date !== undefined) {
          const freshExp = auth.user_info.exp_date || null;
          setExpDate(freshExp);
          const updatedProfile = {
            ...profile,
            expDate: freshExp,
            status: auth.user_info.status || 'Active',
            maxConnections: auth.user_info.max_connections,
          };
          await storage.saveAccount(updatedProfile);
          await storage.setActiveAccount(updatedProfile);
          setProfile(updatedProfile);
        }
      } catch (authErr) {
        console.warn('Erro ao reautenticar na recarga:', authErr);
      }

      await Promise.all([
        xtreamClient.getLiveCategories(),
        xtreamClient.getVodCategories(),
        xtreamClient.getSeriesCategories(),
      ]);

      await storage.markPlaylistReloaded();
      const updated = await storage.getSettings();
      setSettings(updated);
      Alert.alert(
        'Lista Atualizada',
        'Canais, filmes e séries foram sincronizados com sucesso junto ao servidor IPTV!'
      );
    } catch (e: any) {
      Alert.alert('Erro ao Atualizar', e?.message || 'Falha ao conectar ao servidor IPTV.');
    } finally {
      setIsReloadingList(false);
    }
  };

  const getLastReloadText = () => {
    const last = settings?.lastPlaylistReloadTimestamp;
    if (!last) return 'Nunca sincronizado';
    const diffHours = Math.floor((Date.now() - last) / (1000 * 60 * 60));
    if (diffHours < 1) return 'Atualizado há poucos minutos';
    if (diffHours < 24) return `Atualizado há ${diffHours} horas`;
    const diffDays = Math.floor(diffHours / 24);
    return `Atualizado há ${diffDays} ${diffDays === 1 ? 'dia' : 'dias'}`;
  };

  const handleClearCache = async () => {
    Alert.alert(
      'Limpar Cache',
      'Deseja limpar os dados temporários de EPG, capas e memória?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar',
          style: 'destructive',
          onPress: async () => {
            await XtreamClient.clearPersistentCache();
            Alert.alert('Sucesso', 'Cache temporário de TV esvaziado.');
          },
        },
      ]
    );
  };

  const handleSwitchActivePlaylist = async (target: SavedAccount) => {
    try {
      await storage.setActiveAccount(target);
      setProfile(target);
      setExpDate(target.expDate || null);
      xtreamClient.setCredentials(target.serverUrl, target.username, target.password || '');
      await XtreamClient.clearPersistentCache().catch(() => {});
      if (target.cloudAccountId) {
        await backendApi.setPrimaryCloudAccount(target.cloudAccountId).catch(() => {});
      }
      Alert.alert(
        'Lista Ativada',
        `A lista "${target.name}" agora é a sua lista principal ativa.`
      );
    } catch {
      Alert.alert('Erro', 'Não foi possível alternar para esta lista.');
    }
  };

  const handleToggleUnifiedInSettings = async () => {
    const nextVal = !unifiedMode;
    setUnifiedMode(nextVal);
    await backendApi.updateMultiServerSettings({ unifiedMode: nextVal }).catch(() => {});
  };

  const handleToggleAccountUnifiedInSettings = async (item: SavedAccount) => {
    const nextEnabled = item.isEnabledInUnified === false;
    const updatedItem: SavedAccount = { ...item, isEnabledInUnified: nextEnabled };
    await storage.saveAccount(updatedItem);
    const refreshed = await storage.getAccounts();
    setSavedAccounts(refreshed);
    if (item.cloudAccountId) {
      await backendApi
        .updateMultiServerSettings({ accountId: item.cloudAccountId, isEnabled: nextEnabled })
        .catch(() => {});
    }
  };

  const handleDeleteSavedPlaylist = (item: SavedAccount) => {
    if (savedAccounts.length <= 1) {
      Alert.alert(
        'Única Lista Ativa',
        'Adicione outra lista antes de remover esta, ou use "Sair da Conta" no final da página.'
      );
      return;
    }

    Alert.alert(
      'Remover Lista IPTV',
      `Deseja remover a lista "${item.name}" da sua conta?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: async () => {
            if (item.cloudAccountId) {
              await backendApi.removeCloudAccount(item.cloudAccountId).catch(() => {});
            }
            await storage.removeAccount(item.id);
            const remaining = await storage.getAccounts();
            setSavedAccounts(remaining);

            if (profile?.id === item.id && remaining.length > 0) {
              const nextActive = remaining[0];
              await storage.setActiveAccount(nextActive);
              setProfile(nextActive);
              setExpDate(nextActive.expDate || null);
              xtreamClient.setCredentials(nextActive.serverUrl, nextActive.username, nextActive.password || '');
              await XtreamClient.clearPersistentCache().catch(() => {});
            }
          },
        },
      ]
    );
  };

  const handleSaveNewPlaylistInSettings = async () => {
    if (addTab === 'link' && !newLinkUrl.trim()) {
      Alert.alert('Link Obrigatório', 'Cole ou digite o link da nova lista.');
      return;
    }
    if (addTab === 'xtream' && (!newServerUrl.trim() || !newUsername.trim() || !newPassword.trim())) {
      Alert.alert('Campos Obrigatórios', 'Informe URL do Servidor, Usuário e Senha da lista.');
      return;
    }

    setIsAddingPlaylist(true);
    try {
      let createdAccount: SavedAccount | null = null;
      let cloudPayload: any = {};

      if (addTab === 'link') {
        const parsed = parseIptvLink(newLinkUrl.trim());
        if (parsed.username && parsed.password && parsed.serverUrl) {
          let srv = parsed.serverUrl;
          let auth;
          try {
            const client = new XtreamClient(srv, parsed.username, parsed.password);
            auth = await client.authenticate();
          } catch {
            if (srv.includes(':80')) {
              srv = srv.replace(':80', '');
              const clientAlt = new XtreamClient(srv, parsed.username, parsed.password);
              auth = await clientAlt.authenticate();
            } else {
              throw new Error('Não foi possível autenticar este link no servidor IPTV.');
            }
          }

          createdAccount = {
            id: `${parsed.username}@${srv}`,
            name: newListName.trim() || auth.user_info.username || 'Nova Lista TV',
            serverUrl: srv,
            username: parsed.username,
            password: parsed.password,
            isEnabledInUnified: true,
            createdAt: Date.now(),
            lastLogin: Date.now(),
            expDate: auth.user_info?.exp_date || null,
            status: auth.user_info?.status || 'Active',
            maxConnections: auth.user_info?.max_connections,
          };
          cloudPayload = {
            link: newLinkUrl.trim(),
            serverUrl: srv,
            username: parsed.username,
            password: parsed.password,
            expDate: createdAccount.expDate,
            status: createdAccount.status,
          };
        } else {
          const m3uDirect = await fetchAndParseM3u(newLinkUrl.trim(), 20000);
          if (m3uDirect.channels.length === 0 && m3uDirect.movies.length === 0) {
            throw new Error('Nenhum canal ou filme encontrado neste link.');
          }
          const accUser = parsed.username || 'm3u_user';
          const accSrv = parsed.serverUrl || newLinkUrl.trim();
          createdAccount = {
            id: `${accUser}@${accSrv}`,
            name: newListName.trim() || 'Lista M3U TV',
            serverUrl: accSrv,
            username: accUser,
            password: parsed.password || '',
            isM3u: true,
            m3uUrl: newLinkUrl.trim(),
            isEnabledInUnified: true,
            createdAt: Date.now(),
            lastLogin: Date.now(),
          };
          cloudPayload = { link: newLinkUrl.trim() };
        }
      } else {
        let cleanUrl = newServerUrl.trim();
        if (cleanUrl.startsWith('https://') && (cleanUrl.includes(':80/') || cleanUrl.endsWith(':80'))) {
          cleanUrl = cleanUrl.replace('https://', 'http://');
        }
        let client = new XtreamClient(cleanUrl, newUsername.trim(), newPassword.trim());
        let auth;
        try {
          auth = await client.authenticate();
        } catch (err: any) {
          if (cleanUrl.includes(':80')) {
            const alt = cleanUrl.replace(':80', '');
            client = new XtreamClient(alt, newUsername.trim(), newPassword.trim());
            auth = await client.authenticate();
          } else {
            throw err;
          }
        }
        const finalSrv = client.getServerUrl();
        createdAccount = {
          id: `${newUsername.trim()}@${finalSrv}`,
          name: newListName.trim() || auth.user_info.username || 'Nova Lista TV',
          serverUrl: finalSrv,
          username: newUsername.trim(),
          password: newPassword.trim(),
          isEnabledInUnified: true,
          createdAt: Date.now(),
          lastLogin: Date.now(),
          expDate: auth.user_info?.exp_date || null,
          status: auth.user_info?.status || 'Active',
          maxConnections: auth.user_info?.max_connections,
        };
        cloudPayload = {
          serverUrl: finalSrv,
          username: newUsername.trim(),
          password: newPassword.trim(),
          expDate: createdAccount.expDate,
          status: createdAccount.status,
        };
      }

      if (createdAccount) {
        await storage.saveAccount(createdAccount);
        await storage.setActiveAccount(createdAccount);
        xtreamClient.setCredentials(
          createdAccount.serverUrl,
          createdAccount.username,
          createdAccount.password || ''
        );
        await XtreamClient.clearPersistentCache().catch(() => {});

        try {
          const reloadDays = await storage.getPlaylistReloadDays().catch(() => 3);
          const cloudRes = await backendApi.connectAccount({
            ...cloudPayload,
            profileName: createdAccount.name,
            reloadDays,
            clientVerified: true,
            makePrimary: true,
          });
          if (cloudRes?.account?.id) {
            createdAccount = {
              ...createdAccount,
              cloudAccountId: cloudRes.account.id,
              isEnabledInUnified: true,
              priority: 1,
            };
            await storage.saveAccount(createdAccount);
            await storage.setActiveAccount(createdAccount);
          }
        } catch (e) {
          console.warn('Aviso ao sincronizar nova lista na nuvem:', e);
        }

        const refreshed = await storage.getAccounts();
        setSavedAccounts(refreshed);
        setProfile(createdAccount);
        setExpDate(createdAccount.expDate || null);

        setNewListName('');
        setNewLinkUrl('');
        setNewServerUrl('');
        setNewUsername('');
        setNewPassword('');
        setAddPlaylistModalVisible(false);

        Alert.alert(
          'Lista Incluída com Sucesso!',
          `A lista "${createdAccount.name}" foi salva na sua conta e já está pronta para uso.`
        );
      }
    } catch (err: any) {
      Alert.alert('Erro ao Incluir Lista', err?.message || 'Verifique os dados da lista e tente novamente.');
    } finally {
      setIsAddingPlaylist(false);
    }
  };

  const handleSaveCloudAccountModal = async () => {
    if (!cloudUsername.trim() || !cloudPassword) {
      Alert.alert('Campos Obrigatórios', 'Informe Login e Senha.');
      return;
    }
    setIsSavingCloudAuth(true);
    try {
      const res = await backendApi.authenticateUserAccount({
        action: accountModalTab,
        username: cloudUsername.trim(),
        password: cloudPassword,
        displayName: cloudDisplayName.trim() || cloudUsername.trim(),
      });
      await storage.setAuthUser(res.user);
      setAuthUser(res.user);

      // Se a conta na nuvem já tinha listas, mescla/atualiza; se não tinha e o aparelho já tem listas locais, envia as locais para a conta!
      if (res.accounts.length > 0) {
        await storage.saveAccounts(res.accounts);
        setSavedAccounts(res.accounts);
        const primary = res.accounts[0];
        await storage.setActiveAccount(primary);
        setProfile(primary);
        xtreamClient.setCredentials(primary.serverUrl, primary.username, primary.password || '');
      } else if (savedAccounts.length > 0) {
        const reloadDays = await storage.getPlaylistReloadDays().catch(() => 3);
        for (const acc of savedAccounts) {
          await backendApi
            .connectAccount({
              link: acc.isM3u ? acc.m3uUrl : undefined,
              serverUrl: acc.serverUrl,
              username: acc.username,
              password: acc.password || '',
              profileName: acc.name,
              reloadDays,
              clientVerified: true,
              expDate: acc.expDate,
              status: acc.status,
              makePrimary: profile?.id === acc.id,
            })
            .catch(() => {});
        }
        const refreshedSession = await backendApi.fetchAuthenticatedAccountSession().catch(() => null);
        if (refreshedSession?.accounts?.length) {
          await storage.saveAccounts(refreshedSession.accounts);
          setSavedAccounts(refreshedSession.accounts);
        }
      }

      setCloudPassword('');
      setAccountModalVisible(false);
      Alert.alert(
        'Conta Conectada!',
        `Suas listas agora ficam guardadas automaticamente no login @${res.user.username}.`
      );
    } catch (err: any) {
      Alert.alert('Falha na Conta', err?.message || 'Não foi possível autenticar.');
    } finally {
      setIsSavingCloudAuth(false);
    }
  };

  const handleLogout = async () => {
    Alert.alert(
      authUser ? `Sair da Conta (@${authUser.username})` : 'Sair da Conta',
      'Suas listas continuarão salvas no seu Login e Senha na nuvem para quando quiser entrar novamente. Deseja sair desta TV?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sair da Conta',
          style: 'destructive',
          onPress: async () => {
            await backendApi.logoutCloudSession();
            await storage.clearFullUserSession();
            router.replace('/login');
          },
        },
      ]
    );
  };

  const totalFavoritesCount = (favChannels || []).length + (favMovies || []).length + (favSeries || []).length;
  const continueMoviesCount = (continueWatching || []).filter((i) => i && i.type !== 'series').length;
  const continueSeriesCount = (continueWatching || []).filter((i) => i && i.type === 'series').length;
  const myListMoviesCount = (myList || []).filter((i) => i && i.type === 'movie').length;
  const myListSeriesCount = (myList || []).filter((i) => i && i.type === 'series').length;
  const watchLaterMoviesCount = (watchLater || []).filter((i) => i && i.type === 'movie').length;
  const watchLaterSeriesCount = (watchLater || []).filter((i) => i && i.type === 'series').length;

  const currentTabTotalCount =
    listManagerTab === 'favorites'
      ? totalFavoritesCount
      : listManagerTab === 'continue'
      ? continueWatching.length
      : listManagerTab === 'mylist'
      ? myList.length
      : watchLater.length;

  const currentTabMoviesCount =
    listManagerTab === 'favorites'
      ? favMovies.length
      : listManagerTab === 'continue'
      ? continueMoviesCount
      : listManagerTab === 'mylist'
      ? myListMoviesCount
      : watchLaterMoviesCount;

  const currentTabSeriesCount =
    listManagerTab === 'favorites'
      ? favSeries.length
      : listManagerTab === 'continue'
      ? continueSeriesCount
      : listManagerTab === 'mylist'
      ? myListSeriesCount
      : watchLaterSeriesCount;

  const handleOpenListManager = (tab: 'favorites' | 'continue' | 'mylist' | 'watchlater') => {
    setListManagerTab(tab);
    setCategoryFilter('all');
    setListManagerVisible(true);
  };

  const handleChangeTab = (tab: 'favorites' | 'continue' | 'mylist' | 'watchlater') => {
    setListManagerTab(tab);
    setCategoryFilter('all');
  };

  const handlePlayListItem = (item: {
    id: string | number;
    type: 'live' | 'movie' | 'series';
    title: string;
    poster?: string;
    extension?: string;
    streamUrl?: string;
    startPosition?: number | string;
    seriesId?: string;
    seriesTitle?: string;
    seasonNum?: number | string;
    episodeNum?: number | string;
  }) => {
    setListManagerVisible(false);
    if (item.type === 'live') {
      router.push({
        pathname: '/(tv)/live',
        params: { channelId: String(item.id) },
      });
    } else {
      router.push({
        pathname: '/player/[id]',
        params: {
          id: String(item.id),
          type: item.type,
          name: item.title,
          container: item.extension || 'mp4',
          icon: item.poster,
          streamUrl: item.streamUrl,
          startPosition: item.startPosition ? String(item.startPosition) : undefined,
          seriesId: item.seriesId,
          seriesTitle: item.seriesTitle,
          seasonNum: item.seasonNum ? String(item.seasonNum) : undefined,
          episodeNum: item.episodeNum ? String(item.episodeNum) : undefined,
        },
      });
    }
  };

  const handleRemoveListItem = (
    tab: 'favorites' | 'continue' | 'mylist' | 'watchlater',
    item: { id: string | number; type: 'live' | 'movie' | 'series'; title: string }
  ) => {
    const isContinue = tab === 'continue';
    Alert.alert(
      isContinue ? 'Remover do Histórico' : 'Remover Item',
      isContinue
        ? `Deseja remover "${item.title}" de Continuar Assistindo?`
        : `Deseja remover "${item.title}" desta lista?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: async () => {
            if (tab === 'favorites') {
              if (item.type === 'live') {
                await storage.removeFavoriteChannel(Number(item.id));
              } else if (item.type === 'movie') {
                await storage.removeFavoriteMovie(Number(item.id));
              } else {
                await storage.removeFavoriteSeries(Number(item.id));
              }
            } else if (tab === 'continue') {
              await storage.removeWatchProgress(item.id);
            } else if (tab === 'mylist') {
              await storage.removeFromMyList(item.id);
            } else if (tab === 'watchlater') {
              await storage.removeFromWatchLater(item.id);
            }
            await loadSettings();
          },
        },
      ]
    );
  };

  const getDisplayedItems = () => {
    if (listManagerTab === 'favorites') {
      let items: Array<{
        id: string | number;
        title: string;
        poster?: string;
        type: 'live' | 'movie' | 'series';
        subtitle: string;
        extension?: string;
        streamUrl?: string;
        startPosition?: number | string;
        seriesId?: string;
        seriesTitle?: string;
        seasonNum?: number | string;
        episodeNum?: number | string;
        progressPct?: number;
      }> = [];

      if (categoryFilter === 'all' || categoryFilter === 'live') {
        items = items.concat(
          (favChannels || []).map((c) => ({
            id: c.stream_id,
            title: c.name,
            poster: c.stream_icon,
            type: 'live' as const,
            subtitle: 'TV Ao Vivo',
          }))
        );
      }
      if (categoryFilter === 'all' || categoryFilter === 'movie') {
        items = items.concat(
          (favMovies || []).map((m) => ({
            id: m.stream_id,
            title: m.name,
            poster: m.stream_icon,
            type: 'movie' as const,
            subtitle: `Filme ${m.rating ? '• ⭐ ' + m.rating : ''}`,
            extension: m.container_extension || 'mp4',
          }))
        );
      }
      if (categoryFilter === 'all' || categoryFilter === 'series') {
        items = items.concat(
          (favSeries || []).map((s) => ({
            id: s.series_id,
            title: s.name,
            poster: s.cover,
            type: 'series' as const,
            subtitle: `Série ${s.rating ? '• ⭐ ' + s.rating : ''}`,
          }))
        );
      }
      return items;
    }

    if (listManagerTab === 'continue') {
      let items = (continueWatching || []).filter(Boolean);
      if (categoryFilter === 'movie') {
        items = items.filter((i) => i.type !== 'series');
      } else if (categoryFilter === 'series') {
        items = items.filter((i) => i.type === 'series');
      }
      return items.map((i) => {
        const posSec = i.positionSec || 0;
        const durSec = i.durationSec || 0;
        const pct = durSec > 0 ? Math.round((posSec / durSec) * 100) : 0;
        const posMin = Math.floor(posSec / 60);
        const durMin = Math.floor(durSec / 60);
        const timeText = durMin > 0 ? `${posMin} min de ${durMin} min (${pct}%)` : `${posMin} min assistidos`;
        return {
          id: i.id,
          title: i.title || 'Sem título',
          poster: i.poster,
          type: (i.type === 'live' ? 'live' : i.type === 'series' ? 'series' : 'movie') as 'live' | 'movie' | 'series',
          subtitle: `${i.type === 'series' ? 'Série' : 'Filme'} • ${timeText}`,
          progressPct: pct,
          extension: i.extension,
          streamUrl: i.streamUrl,
          startPosition: i.positionSec,
          seriesId: i.seriesId ? String(i.seriesId) : undefined,
          seriesTitle: i.seriesTitle,
          seasonNum: i.seasonNum,
          episodeNum: i.episodeNum,
        };
      });
    }

    if (listManagerTab === 'mylist') {
      let items = (myList || []).filter(Boolean);
      if (categoryFilter === 'movie') {
        items = items.filter((i) => i.type === 'movie');
      } else if (categoryFilter === 'series') {
        items = items.filter((i) => i.type === 'series');
      }
      return items.map((i) => ({
        id: i.id,
        title: i.title || 'Sem título',
        poster: i.poster,
        type: i.type,
        subtitle: `${i.type === 'movie' ? 'Filme' : 'Série'}${i.genre ? ' • ' + i.genre : ''}`,
        extension: i.extension,
      }));
    }

    let items = (watchLater || []).filter(Boolean);
    if (categoryFilter === 'movie') {
      items = items.filter((i) => i.type === 'movie');
    } else if (categoryFilter === 'series') {
      items = items.filter((i) => i.type === 'series');
    }
    return items.map((i) => ({
      id: i.id,
      title: i.title || 'Sem título',
      poster: i.poster,
      type: i.type,
      subtitle: `${i.type === 'movie' ? 'Filme' : 'Série'}${i.genre ? ' • ' + i.genre : ''}`,
      extension: i.extension,
    }));
  };

  const getEmptyMessage = () => {
    if (categoryFilter !== 'all') {
      const typeLabel =
        categoryFilter === 'live'
          ? 'de TV ao vivo'
          : categoryFilter === 'movie'
          ? 'de filme'
          : 'de série';
      return `Nenhum item ${typeLabel} encontrado nesta categoria.`;
    }
    if (listManagerTab === 'favorites') {
      return 'Você ainda não favoritou canais, filmes ou séries.';
    }
    if (listManagerTab === 'continue') {
      return 'Nenhum vídeo em andamento no histórico de reprodução.';
    }
    if (listManagerTab === 'mylist') {
      return 'Sua lista está vazia. Adicione filmes ou séries para acompanhar.';
    }
    return 'Nenhum título foi marcado para assistir depois.';
  };

  const currentReloadDays = settings?.playlistReloadDays || 3;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.headerTitle}>Configurações do Axi Player TV</Text>
      <Text style={styles.headerSubtitle}>Gerenciamento de conta, sincronização e sistema</Text>

      {/* Minhas Listas & Coleções */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>📂 MINHAS LISTAS & COLEÇÕES</Text>
        <Text style={styles.sectionSubtitle}>
          Gerencie seus títulos favoritos, lista pessoal e histórico de reprodução:
        </Text>

        <View style={styles.listManagerGrid}>
          {/* Card Meus Favoritos */}
          <SettingsCardTile
            ref={firstFocusRef}
            hasTVPreferredFocus={true}
            icon="star"
            iconDefaultColor="#FFD700"
            iconBgColor="rgba(255, 215, 0, 0.15)"
            title="⭐ Meus Favoritos"
            subtitle="Canais, Filmes e Séries"
            badgeCount={totalFavoritesCount}
            onPress={() => handleOpenListManager('favorites')}
          />

          {/* Card Continuar Assistindo */}
          <SettingsCardTile
            icon="play-forward-circle"
            iconDefaultColor="#00E5FF"
            iconBgColor="rgba(0, 229, 255, 0.15)"
            title="▶ Continuar Assistindo"
            subtitle="Histórico em andamento"
            badgeCount={continueWatching.length}
            onPress={() => handleOpenListManager('continue')}
          />

          {/* Card Minha Lista */}
          <SettingsCardTile
            icon="bookmark"
            iconDefaultColor={colors.primary}
            iconBgColor="rgba(0, 168, 225, 0.15)"
            title="📑 Minha Lista"
            subtitle="Títulos salvos na sua lista"
            badgeCount={myList.length}
            onPress={() => handleOpenListManager('mylist')}
          />

          {/* Card Assistir Depois */}
          <SettingsCardTile
            icon="time"
            iconDefaultColor="#FF9F0A"
            iconBgColor="rgba(255, 159, 10, 0.15)"
            title="🕒 Assistir Depois"
            subtitle="Títulos para assistir mais tarde"
            badgeCount={watchLater.length}
            onPress={() => handleOpenListManager('watchlater')}
          />
        </View>
      </View>

      {/* Sincronização & Intervalo de Recarga (3 a 5 dias) */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🔄 SINCRONIZAÇÃO DA LISTA IPTV</Text>
        <Text style={styles.sectionSubtitle}>
          Defina o intervalo em dias para recarregar canais e filmes automaticamente ao ligar a TV:
        </Text>

        <View style={styles.reloadDaysRow}>
          {[3, 4, 5].map((days) => (
            <ReloadDayPillButton
              key={days}
              days={days}
              isSelected={currentReloadDays === days}
              onPress={() => handleSelectReloadDays(days)}
            />
          ))}
        </View>

        <View style={styles.reloadStatusRow}>
          <View>
            <Text style={styles.statusLabel}>Última Atualização:</Text>
            <Text style={styles.statusValue}>{getLastReloadText()}</Text>
          </View>

          <FocusableButton
            label={isReloadingList ? 'Sincronizando...' : 'Atualizar Lista Agora'}
            icon="sync"
            variant="primary"
            onPress={handleForceReloadPlaylist}
          />
        </View>
      </View>

      {/* Conta na Nuvem & Gerenciador de Listas IPTV (Sem precisar desconectar) */}
      <View style={styles.card}>
        <View style={styles.playlistManagerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>🔐 CONTA & MINHAS LISTAS IPTV SALVAS</Text>
            <Text style={styles.sectionSubtitle}>
              {authUser
                ? `Logado como @${authUser.username} • Adicione ou troque de lista abaixo sem precisar desconectar:`
                : 'Crie ou entre com um Login e Senha para guardar suas listas na nuvem e nunca perdê-las:'}
            </Text>
          </View>

          <View style={styles.playlistManagerHeaderBtns}>
            {!authUser && (
              <FocusableButton
                label="Vincular Login e Senha"
                icon="person-add-outline"
                variant="secondary"
                onPress={() => setAccountModalVisible(true)}
              />
            )}
            <FocusableButton
              label="+ Incluir Nova Lista"
              icon="add-circle-outline"
              variant="primary"
              onPress={() => setAddPlaylistModalVisible(true)}
            />
          </View>
        </View>

        {savedAccounts.length > 1 && (
          <Pressable
            focusable={true}
            onFocus={() => setFocusedUnifiedToggle(true)}
            onBlur={() => setFocusedUnifiedToggle(false)}
            onPress={handleToggleUnifiedInSettings}
            style={[
              styles.settingsUnifiedBanner,
              unifiedMode && styles.settingsUnifiedBannerActive,
              focusedUnifiedToggle && styles.settingsUnifiedBannerFocused,
            ]}
          >
            <Ionicons
              name={unifiedMode ? 'layers' : 'layers-outline'}
              size={20}
              color={focusedUnifiedToggle ? '#070A12' : unifiedMode ? '#00E5FF' : '#9AA4BC'}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.settingsUnifiedTitle,
                  focusedUnifiedToggle && { color: '#070A12' },
                ]}
              >
                {unifiedMode
                  ? 'Catálogo Multi-Servidor Unificado: ATIVO'
                  : 'Catálogo Multi-Servidor Unificado: DESATIVADO'}
              </Text>
              <Text
                style={[
                  styles.settingsUnifiedSub,
                  focusedUnifiedToggle && { color: '#1E293B' },
                ]}
              >
                {unifiedMode
                  ? 'Juntando canais, filmes e versões de todas as listas marcadas abaixo'
                  : 'Exibindo apenas a lista principal selecionada'}
              </Text>
            </View>
          </Pressable>
        )}

        <View style={styles.savedPlaylistsList}>
          {savedAccounts.map((acc) => {
            const isCurrentActive =
              profile?.id === acc.id ||
              (acc.cloudAccountId && profile?.cloudAccountId === acc.cloudAccountId);
            const isFocusedRow = focusedSavedAcc === acc.id;
            const isDelFocused = focusedDeleteAcc === acc.id;
            const isTogFocused = focusedToggleAcc === acc.id;
            const isEnabledUnified = acc.isEnabledInUnified !== false;

            return (
              <View key={acc.id} style={styles.savedPlaylistRow}>
                {savedAccounts.length > 1 && unifiedMode && (
                  <Pressable
                    focusable={true}
                    onFocus={() => setFocusedToggleAcc(acc.id)}
                    onBlur={() => setFocusedToggleAcc(null)}
                    onPress={() => handleToggleAccountUnifiedInSettings(acc)}
                    style={[
                      styles.settingsUnifiedCheckBtn,
                      isEnabledUnified && styles.settingsUnifiedCheckBtnOn,
                      isTogFocused && styles.settingsUnifiedCheckBtnFocused,
                    ]}
                  >
                    <Ionicons
                      name={isEnabledUnified ? 'checkmark-circle' : 'ellipse-outline'}
                      size={18}
                      color={isTogFocused ? '#070A12' : isEnabledUnified ? '#00E5FF' : '#8A92A6'}
                    />
                  </Pressable>
                )}

                <Pressable
                  focusable={true}
                  onFocus={() => setFocusedSavedAcc(acc.id)}
                  onBlur={() => setFocusedSavedAcc(null)}
                  onPress={() => {
                    if (!isCurrentActive) {
                      handleSwitchActivePlaylist(acc);
                    }
                  }}
                  style={[
                    styles.savedPlaylistCard,
                    isCurrentActive && styles.savedPlaylistCardActive,
                    isFocusedRow && styles.savedPlaylistCardFocused,
                  ]}
                >
                  <Ionicons
                    name={isCurrentActive ? 'checkmark-circle' : 'tv-outline'}
                    size={22}
                    color={
                      isFocusedRow
                        ? '#000000'
                        : isCurrentActive
                        ? '#4CD964'
                        : '#9AA4BC'
                    }
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.savedPlaylistName,
                        isFocusedRow && { color: '#000000', fontWeight: '900' },
                      ]}
                      numberOfLines={1}
                    >
                      {acc.name}
                    </Text>
                    <Text
                      style={[
                        styles.savedPlaylistMeta,
                        isFocusedRow && { color: '#333333' },
                      ]}
                      numberOfLines={1}
                    >
                      {acc.username} • {acc.serverUrl}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.savedPlaylistBadge,
                      isCurrentActive && styles.savedPlaylistBadgeActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.savedPlaylistBadgeText,
                        isCurrentActive && { color: '#070A12', fontWeight: '900' },
                      ]}
                    >
                      {isCurrentActive ? 'PRINCIPAL ATIVA' : 'Tornar Principal'}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  focusable={true}
                  onFocus={() => setFocusedDeleteAcc(acc.id)}
                  onBlur={() => setFocusedDeleteAcc(null)}
                  onPress={() => handleDeleteSavedPlaylist(acc)}
                  style={[
                    styles.savedPlaylistDelBtn,
                    isDelFocused && styles.savedPlaylistDelBtnFocused,
                  ]}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={isDelFocused ? '#FFFFFF' : '#FF4D4F'}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>

        {/* Detalhes da Lista Principal Ativa */}
        <View style={styles.activeProfileMetaBox}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Lista Principal:</Text>
            <Text style={styles.infoValue}>{profile?.name || 'Servidor TV'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Validade do Servidor:</Text>
            <Text style={[styles.infoValue, { color: getExpiryColor(expDate, isLoadingExp) }]}>
              {formatExpirationDate(expDate, isLoadingExp)}
            </Text>
          </View>
        </View>
      </View>

      {/* Playback Settings Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>⚙️ PREFERÊNCIAS DE TRANSMISSÃO</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Formato Padrão:</Text>
          <Text style={styles.infoValue}>MPEG-TS (.ts) de Alta Resolução</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Motor de Vídeo:</Text>
          <Text style={styles.infoValue}>ExoPlayer Nativo (Hardware Decoding Ativo)</Text>
        </View>
      </View>

      {/* Developer & Version Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>⭐ AUTORIA & DESENVOLVIMENTO</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Desenvolvedor Oficial:</Text>
          <Text style={[styles.infoValue, { color: colors.primary }]}>Create by Axion</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Versão:</Text>
          <Text style={styles.infoValue}>v1.0.0 (Google TV & Android TV)</Text>
        </View>
      </View>

      {/* System Actions */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🛠️ AÇÕES DO APLICATIVO</Text>
        <View style={styles.actionButtons}>
          <FocusableButton
            label="Limpar Cache do EPG & Capas"
            icon="trash-bin-outline"
            variant="secondary"
            onPress={handleClearCache}
            style={styles.btnSpacing}
          />
          <FocusableButton
            label={authUser ? `Sair da Conta (@${authUser.username})` : 'Sair da Conta'}
            icon="log-out-outline"
            variant="danger"
            onPress={handleLogout}
            style={styles.btnSpacing}
          />
        </View>
      </View>

      {/* Modal: Incluir Nova Lista IPTV sem Desconectar */}
      <Modal
        visible={addPlaylistModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setAddPlaylistModalVisible(false)}
      >
        <View style={styles.tvModalOverlay}>
          <View style={[styles.tvModalContent, { maxWidth: 760 }]}>
            <View style={styles.tvModalHeader}>
              <View style={styles.tvModalHeaderTitleBox}>
                <Ionicons name="add-circle" size={26} color="#00E5FF" />
                <Text style={styles.tvModalTitle}>Incluir Nova Lista IPTV</Text>
              </View>
              <ModalCloseButton onPress={() => setAddPlaylistModalVisible(false)} />
            </View>

            <View style={styles.modalLegalNotice}>
              <Ionicons name="warning-outline" size={16} color="#F5A623" />
              <Text style={styles.modalLegalNoticeText}>
                Não fornecemos listas ou canais. IPTV pirata é ilegal e não nos responsabilizamos pelas listas inseridas nem pelo uso do aplicativo.
              </Text>
            </View>

            <View style={styles.tvTabsRow}>
              <ModalTabButton
                tabLabel="Link da Lista (M3U / Curto)"
                isActive={addTab === 'link'}
                onPress={() => setAddTab('link')}
              />
              <ModalTabButton
                tabLabel="Servidor / Usuário"
                isActive={addTab === 'xtream'}
                onPress={() => setAddTab('xtream')}
              />
            </View>

            <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 10, paddingBottom: 8 }}>
              <Text style={styles.modalFieldLabel}>Nome da Lista (opcional)</Text>
              <TextInput
                style={[
                  styles.modalInput,
                  focusedModalField === 'new_name' && styles.modalInputFocused,
                ]}
                value={newListName}
                onChangeText={setNewListName}
                placeholder="Ex: Lista Reserva / Servidor 2"
                placeholderTextColor="#5E6982"
                onFocus={() => setFocusedModalField('new_name')}
                onBlur={() => setFocusedModalField(null)}
              />

              {addTab === 'link' ? (
                <>
                  <Text style={styles.modalFieldLabel}>Link da Lista (M3U / HLS / Link Curto)</Text>
                  <TextInput
                    style={[
                      styles.modalInput,
                      { minHeight: 54, textAlignVertical: 'top' },
                      focusedModalField === 'new_link' && styles.modalInputFocused,
                    ]}
                    value={newLinkUrl}
                    onChangeText={setNewLinkUrl}
                    placeholder="http://servidor.com/get.php?username=..."
                    placeholderTextColor="#5E6982"
                    autoCapitalize="none"
                    autoCorrect={false}
                    multiline
                    onFocus={() => setFocusedModalField('new_link')}
                    onBlur={() => setFocusedModalField(null)}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.modalFieldLabel}>URL do Servidor / DNS</Text>
                  <TextInput
                    style={[
                      styles.modalInput,
                      focusedModalField === 'new_srv' && styles.modalInputFocused,
                    ]}
                    value={newServerUrl}
                    onChangeText={setNewServerUrl}
                    placeholder="http://servidor.com:8080"
                    placeholderTextColor="#5E6982"
                    autoCapitalize="none"
                    autoCorrect={false}
                    onFocus={() => setFocusedModalField('new_srv')}
                    onBlur={() => setFocusedModalField(null)}
                  />

                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.modalFieldLabel}>Usuário</Text>
                      <TextInput
                        style={[
                          styles.modalInput,
                          focusedModalField === 'new_user' && styles.modalInputFocused,
                        ]}
                        value={newUsername}
                        onChangeText={setNewUsername}
                        placeholder="Usuário"
                        placeholderTextColor="#5E6982"
                        autoCapitalize="none"
                        autoCorrect={false}
                        onFocus={() => setFocusedModalField('new_user')}
                        onBlur={() => setFocusedModalField(null)}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.modalFieldLabel}>Senha</Text>
                      <TextInput
                        style={[
                          styles.modalInput,
                          focusedModalField === 'new_pass' && styles.modalInputFocused,
                        ]}
                        value={newPassword}
                        onChangeText={setNewPassword}
                        placeholder="Senha"
                        placeholderTextColor="#5E6982"
                        secureTextEntry
                        onFocus={() => setFocusedModalField('new_pass')}
                        onBlur={() => setFocusedModalField(null)}
                      />
                    </View>
                  </View>
                </>
              )}

              <FocusableButton
                label={isAddingPlaylist ? 'Validando e Salvando...' : 'Salvar Lista na Conta'}
                icon="save-outline"
                variant="primary"
                onPress={handleSaveNewPlaylistInSettings}
                style={{ marginTop: 8 }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Vincular / Entrar com Login e Senha na Nuvem */}
      <Modal
        visible={accountModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setAccountModalVisible(false)}
      >
        <View style={styles.tvModalOverlay}>
          <View style={[styles.tvModalContent, { maxWidth: 640 }]}>
            <View style={styles.tvModalHeader}>
              <View style={styles.tvModalHeaderTitleBox}>
                <Ionicons name="cloud-done" size={26} color="#00E5FF" />
                <Text style={styles.tvModalTitle}>Login e Senha na Nuvem</Text>
              </View>
              <ModalCloseButton onPress={() => setAccountModalVisible(false)} />
            </View>

            <View style={styles.tvTabsRow}>
              <ModalTabButton
                tabLabel="Criar Novo Login"
                isActive={accountModalTab === 'register'}
                onPress={() => setAccountModalTab('register')}
              />
              <ModalTabButton
                tabLabel="Já Tenho Conta"
                isActive={accountModalTab === 'login'}
                onPress={() => setAccountModalTab('login')}
              />
            </View>

            <View style={{ gap: 10 }}>
              {accountModalTab === 'register' && (
                <>
                  <Text style={styles.modalFieldLabel}>Seu Nome (opcional)</Text>
                  <TextInput
                    style={[
                      styles.modalInput,
                      focusedModalField === 'c_disp' && styles.modalInputFocused,
                    ]}
                    value={cloudDisplayName}
                    onChangeText={setCloudDisplayName}
                    placeholder="Ex: Minha TV"
                    placeholderTextColor="#5E6982"
                    onFocus={() => setFocusedModalField('c_disp')}
                    onBlur={() => setFocusedModalField(null)}
                  />
                </>
              )}

              <Text style={styles.modalFieldLabel}>Login de Acesso</Text>
              <TextInput
                style={[
                  styles.modalInput,
                  focusedModalField === 'c_user' && styles.modalInputFocused,
                ]}
                value={cloudUsername}
                onChangeText={setCloudUsername}
                placeholder="Ex: meu.login"
                placeholderTextColor="#5E6982"
                autoCapitalize="none"
                autoCorrect={false}
                onFocus={() => setFocusedModalField('c_user')}
                onBlur={() => setFocusedModalField(null)}
              />

              <Text style={styles.modalFieldLabel}>Senha</Text>
              <TextInput
                style={[
                  styles.modalInput,
                  focusedModalField === 'c_pass' && styles.modalInputFocused,
                ]}
                value={cloudPassword}
                onChangeText={setCloudPassword}
                placeholder="Mínimo 4 caracteres"
                placeholderTextColor="#5E6982"
                secureTextEntry
                onFocus={() => setFocusedModalField('c_pass')}
                onBlur={() => setFocusedModalField(null)}
              />

              <FocusableButton
                label={
                  isSavingCloudAuth
                    ? 'Conectando...'
                    : accountModalTab === 'register'
                    ? 'Criar Conta e Guardar Minhas Listas'
                    : 'Entrar e Sincronizar Listas'
                }
                icon="checkmark-circle-outline"
                variant="primary"
                onPress={handleSaveCloudAccountModal}
                style={{ marginTop: 8 }}
              />
            </View>
          </View>
        </View>
      </Modal>
      {/* Modal: Gerenciador de Listas & Coleções */}
      <Modal
        visible={listManagerVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setListManagerVisible(false)}
      >
        <View style={styles.tvModalOverlay}>
          <View style={styles.tvModalContent}>
            {/* Modal Header */}
            <View style={styles.tvModalHeader}>
              <View style={styles.tvModalHeaderTitleBox}>
                <Ionicons
                  name={
                    listManagerTab === 'favorites'
                      ? 'star'
                      : listManagerTab === 'continue'
                      ? 'play-forward-circle'
                      : listManagerTab === 'mylist'
                      ? 'bookmark'
                      : 'time'
                  }
                  size={26}
                  color={
                    listManagerTab === 'favorites'
                      ? '#FFD700'
                      : listManagerTab === 'continue'
                      ? '#00E5FF'
                      : colors.primary
                  }
                />
                <Text style={styles.tvModalTitle}>
                  {listManagerTab === 'favorites'
                    ? 'Meus Favoritos'
                    : listManagerTab === 'continue'
                    ? 'Continuar Assistindo'
                    : listManagerTab === 'mylist'
                    ? 'Minha Lista'
                    : 'Assistir Depois'}
                </Text>
              </View>

              <ModalCloseButton onPress={() => setListManagerVisible(false)} />
            </View>

            {/* Abas Superiores */}
            <View style={styles.tvTabsRow}>
              {(['favorites', 'continue', 'mylist', 'watchlater'] as const).map((tab) => {
                const isActive = listManagerTab === tab;
                const tabLabel =
                  tab === 'favorites'
                    ? `Favoritos (${totalFavoritesCount})`
                    : tab === 'continue'
                    ? `Continuar (${continueWatching.length})`
                    : tab === 'mylist'
                    ? `Minha Lista (${myList.length})`
                    : `Depois (${watchLater.length})`;
                return (
                  <ModalTabButton
                    key={tab}
                    tabLabel={tabLabel}
                    isActive={isActive}
                    onPress={() => handleChangeTab(tab)}
                  />
                );
              })}
            </View>

            {/* Subfiltro de Categorias */}
            <View style={styles.tvFilterRow}>
              {(['all', 'live', 'movie', 'series'] as const).map((cat) => {
                if (cat === 'live' && listManagerTab !== 'favorites') return null;
                const isActive = categoryFilter === cat;
                const count =
                  cat === 'all'
                    ? currentTabTotalCount
                    : cat === 'live'
                    ? (favChannels || []).length
                    : cat === 'movie'
                    ? currentTabMoviesCount
                    : currentTabSeriesCount;
                const label =
                  cat === 'all'
                    ? `Todos (${count})`
                    : cat === 'live'
                    ? `Ao Vivo (${count})`
                    : cat === 'movie'
                    ? `Filmes (${count})`
                    : `Séries (${count})`;
                return (
                  <ModalFilterChipButton
                    key={cat}
                    label={label}
                    isActive={isActive}
                    onPress={() => setCategoryFilter(cat)}
                  />
                );
              })}
            </View>

            {/* Lista de Itens */}
            {getDisplayedItems().length === 0 ? (
              <View style={styles.tvEmptyBox}>
                <Ionicons name="folder-open-outline" size={54} color="#445" />
                <Text style={styles.tvEmptyTitle}>Nenhum item encontrado</Text>
                <Text style={styles.tvEmptyDesc}>{getEmptyMessage()}</Text>
              </View>
            ) : (
              <FlatList
                style={styles.tvItemsFlatList}
                data={getDisplayedItems()}
                keyExtractor={(item) => `${item.type}_${item.id}`}
                contentContainerStyle={styles.tvItemsContent}
                renderItem={({ item }) => (
                  <View style={styles.tvItemCard}>
                    <View style={styles.tvItemPosterBox}>
                      {item.poster ? (
                        <Image
                          source={{ uri: item.poster }}
                          style={styles.tvItemPoster}
                          contentFit="cover"
                        />
                      ) : (
                        <Ionicons
                          name={item.type === 'live' ? 'tv' : item.type === 'movie' ? 'film' : 'albums'}
                          size={24}
                          color="#777"
                        />
                      )}
                      {item.progressPct !== undefined && item.progressPct > 0 ? (
                        <View style={styles.tvPosterProgressBarTrack}>
                          <View
                            style={[
                              styles.tvPosterProgressBarFill,
                              { width: `${Math.min(Math.max(item.progressPct, 5), 100)}%` },
                            ]}
                          />
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.tvItemInfo}>
                      <Text style={styles.tvItemTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.tvItemSub} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>

                    <View style={styles.tvItemActions}>
                      <ListItemPlayButton onPress={() => handlePlayListItem(item)} />
                      <ListItemRemoveButton onPress={() => handleRemoveListItem(listManagerTab, item)} />
                    </View>
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  content: {
    padding: 24,
    paddingBottom: 48,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
  },
  headerSubtitle: {
    color: '#9AA4BC',
    fontSize: 13,
    marginTop: 4,
    marginBottom: 24,
  },
  card: {
    backgroundColor: '#121212',
    borderRadius: 12,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#242424',
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 8,
  },
  sectionSubtitle: {
    color: '#9AA4BC',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  reloadDaysRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  reloadDayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
  },
  reloadDayPillSelected: {
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
  },
  reloadDayPillFocused: {
    backgroundColor: colors.focusGray,
    borderColor: '#FFFFFF',
    borderWidth: 2,
    transform: [{ scale: 1.05 }],
    elevation: 10,
  },
  reloadDayText: {
    color: '#C5C9D6',
    fontSize: 13,
    fontWeight: '700',
  },
  reloadDayTextSelected: {
    color: '#000000',
    fontWeight: '900',
  },
  reloadDayTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  reloadStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1B2338',
  },
  statusLabel: {
    color: '#6E7687',
    fontSize: 11,
    fontWeight: '600',
  },
  statusValue: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1B2338',
  },
  infoLabel: {
    color: '#9AA4BC',
    fontSize: 13,
  },
  infoValue: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  actionButtons: {
    flexDirection: 'row',
    marginTop: 8,
  },
  btnSpacing: {
    marginRight: 16,
  },

  /* Grid de Listas & Coleções no TV Settings */
  listManagerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 6,
    marginBottom: 4,
  },
  listManagerTile: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1C1C1E',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
    paddingVertical: 14,
    paddingHorizontal: 16,
    minWidth: 260,
    flex: 1,
    gap: 12,
  },
  listManagerTileFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    borderWidth: 2,
    transform: [{ scale: 1.04 }],
    elevation: 12,
  },
  tileTitleFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  tileSubFocused: {
    color: '#333333',
    fontWeight: '700',
  },
  tileBadgeFocused: {
    backgroundColor: '#000000',
    borderColor: '#000000',
  },
  tileBadgeTextFocused: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
  tileIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTextContainer: {
    flex: 1,
    minWidth: 0,
  },
  tileTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  tileSub: {
    color: '#8E99AF',
    fontSize: 11,
  },
  tileBadge: {
    backgroundColor: '#2A2A2A',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3A3A3A',
  },
  tileBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },

  /* Modal de Gerenciamento TV */
  tvModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  tvModalContent: {
    width: '90%',
    maxHeight: '90%',
    backgroundColor: '#121212',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#242424',
    padding: 24,
  },
  tvModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#242424',
    marginBottom: 16,
  },
  tvModalHeaderTitleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tvModalTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  tvModalCloseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  tvModalCloseBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  tvModalCloseBtnFocused: {
    backgroundColor: colors.focusGray,
    borderColor: '#FFFFFF',
    borderWidth: 2,
    transform: [{ scale: 1.06 }],
    elevation: 10,
  },
  tvModalCloseBtnTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  tvBtnFocused: {
    borderColor: '#FFFFFF',
    backgroundColor: colors.focusGray,
    borderWidth: 2,
  },
  tvTabsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  tvTabItem: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
  },
  tvTabItemActive: {
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
  },
  tvTabItemFocused: {
    backgroundColor: colors.focusGray,
    borderColor: '#FFFFFF',
    borderWidth: 2,
    transform: [{ scale: 1.06 }],
    elevation: 10,
  },
  tvTabText: {
    color: '#8E99AF',
    fontSize: 13,
    fontWeight: '700',
  },
  tvTabTextActive: {
    color: '#000000',
    fontWeight: '900',
  },
  tvTabTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  tvFilterRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  tvFilterChip: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  tvFilterChipActive: {
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
  },
  tvChipFocused: {
    backgroundColor: colors.focusGray,
    borderColor: '#FFFFFF',
    borderWidth: 2,
    transform: [{ scale: 1.06 }],
    elevation: 10,
  },
  tvFilterChipText: {
    color: '#8E99AF',
    fontSize: 12,
    fontWeight: '600',
  },
  tvFilterChipTextActive: {
    color: '#000000',
    fontWeight: '900',
  },
  tvFilterChipTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  tvItemsFlatList: {
    maxHeight: 380,
  },
  tvItemsContent: {
    gap: 10,
    paddingBottom: 20,
  },
  tvItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#181818',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    padding: 10,
    gap: 14,
  },
  tvItemPosterBox: {
    width: 50,
    height: 65,
    borderRadius: 6,
    backgroundColor: '#000000',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    flexShrink: 0,
  },
  tvItemPoster: {
    width: '100%',
    height: '100%',
  },
  tvPosterProgressBarTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  tvPosterProgressBarFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  tvItemInfo: {
    flex: 1,
    minWidth: 0,
  },
  tvItemTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  tvItemSub: {
    color: '#8E99AF',
    fontSize: 12,
  },
  tvItemActions: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  tvActionPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  tvActionPlayBtnFocused: {
    backgroundColor: colors.focusGray,
    borderColor: '#FFFFFF',
    borderWidth: 2,
    transform: [{ scale: 1.06 }],
    elevation: 10,
  },
  tvActionPlayBtnText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '800',
  },
  tvActionPlayBtnTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  tvActionRemoveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 77, 79, 0.15)',
    borderWidth: 1,
    borderColor: '#FF4D4F',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  tvActionRemoveBtnFocused: {
    backgroundColor: '#FF4D4F',
    borderColor: '#FFFFFF',
    borderWidth: 2.5,
    transform: [{ scale: 1.08 }],
    elevation: 10,
  },
  tvActionRemoveBtnText: {
    color: '#FF4D4F',
    fontSize: 12,
    fontWeight: '700',
  },
  tvActionRemoveBtnTextFocused: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
  tvEmptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tvEmptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 12,
    marginBottom: 4,
  },
  tvEmptyDesc: {
    color: '#8E99AF',
    fontSize: 13,
  },
  playlistManagerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    marginBottom: 8,
  },
  playlistManagerHeaderBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  settingsUnifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#161B26',
    borderWidth: 1.5,
    borderColor: '#2A3448',
    marginBottom: 12,
  },
  settingsUnifiedBannerActive: {
    borderColor: 'rgba(0, 229, 255, 0.5)',
    backgroundColor: 'rgba(0, 229, 255, 0.08)',
  },
  settingsUnifiedBannerFocused: {
    backgroundColor: '#00E5FF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
  },
  settingsUnifiedTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  settingsUnifiedSub: {
    color: '#9AA4BC',
    fontSize: 11,
    marginTop: 2,
  },
  savedPlaylistsList: {
    gap: 8,
    marginTop: 4,
  },
  savedPlaylistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  settingsUnifiedCheckBtn: {
    width: 42,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#181C24',
    borderWidth: 1.5,
    borderColor: '#2A3448',
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsUnifiedCheckBtnOn: {
    borderColor: 'rgba(0, 229, 255, 0.45)',
    backgroundColor: 'rgba(0, 229, 255, 0.1)',
  },
  settingsUnifiedCheckBtnFocused: {
    backgroundColor: '#00E5FF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.08 }],
  },
  savedPlaylistCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  savedPlaylistCardActive: {
    borderColor: 'rgba(76, 217, 100, 0.5)',
    backgroundColor: 'rgba(76, 217, 100, 0.06)',
  },
  savedPlaylistCardFocused: {
    backgroundColor: colors.focusGray,
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
  },
  savedPlaylistName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  savedPlaylistMeta: {
    color: '#8A92A6',
    fontSize: 11,
    marginTop: 2,
  },
  savedPlaylistBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#262932',
  },
  savedPlaylistBadgeActive: {
    backgroundColor: '#4CD964',
  },
  savedPlaylistBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  savedPlaylistDelBtn: {
    width: 42,
    height: 44,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 77, 79, 0.12)',
    borderWidth: 1.5,
    borderColor: '#4A2022',
    justifyContent: 'center',
    alignItems: 'center',
  },
  savedPlaylistDelBtnFocused: {
    backgroundColor: '#FF4D4F',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.08 }],
  },
  activeProfileMetaBox: {
    marginTop: 14,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#1B2338',
  },
  modalLegalNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245, 166, 35, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 166, 35, 0.35)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  modalLegalNoticeText: {
    color: '#E2E8F0',
    fontSize: 11.5,
    lineHeight: 16,
    flex: 1,
  },
  modalFieldLabel: {
    color: '#C8D0E0',
    fontSize: 12,
    fontWeight: '600',
  },
  modalInput: {
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
  },
  modalInputFocused: {
    borderColor: '#FFFFFF',
    backgroundColor: '#262626',
  },
});
