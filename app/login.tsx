import { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../src/theme/colors';
import { XtreamClient, xtreamClient } from '../src/services/xtreamClient';
import { storage } from '../src/services/storage';
import { backendApi } from '../src/services/backendApi';
import { AxiAuthUser, SavedAccount } from '../src/types/iptv';
import { FocusableButton } from '../src/components/tv/FocusableButton';
import { parseIptvLink, ParsedIptvLink } from '../src/services/linkParser';
import { fetchAndParseM3u } from '../src/services/m3uParser';

function DPadTabButton({
  label,
  icon,
  isActive,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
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
        styles.tabBtn,
        isActive && styles.tabBtnActive,
        isFocused && styles.tabBtnFocused,
      ]}
    >
      <Ionicons
        name={icon}
        size={18}
        color={isFocused || isActive ? '#000000' : colors.textSecondary}
      />
      <Text
        style={[
          styles.tabBtnText,
          (isActive || isFocused) && styles.tabBtnTextActive,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function TVLoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { width, height } = useWindowDimensions();
  const isLandscape = width >= height;

  // Cloud User Account State (Login & Password owner)
  const [authUser, setAuthUser] = useState<AxiAuthUser | null>(null);
  const [viewStage, setViewStage] = useState<'account' | 'playlists'>('account');
  const [accountTab, setAccountTab] = useState<'login' | 'register'>('login');

  // Cloud User Form Fields
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [showAuthPass, setShowAuthPass] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Playlist Inclusion Tabs & Fields
  const [activeTab, setActiveTab] = useState<'link' | 'xtream'>('link');
  const [profileName, setProfileName] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  // Link Form Fields (M3U, HLS, Link Curto, SSIPTV)
  const [linkInput, setLinkInput] = useState('');
  const [parsedLink, setParsedLink] = useState<ParsedIptvLink | null>(null);

  // Focus Trackers for TV Remote D-Pad
  const [focusedInput, setFocusedInput] = useState<string | null>(null);
  const [focusedAccount, setFocusedAccount] = useState<string | null>(null);
  const [focusedDelete, setFocusedDelete] = useState<string | null>(null);
  const [focusedToggle, setFocusedToggle] = useState<string | null>(null);
  const [focusedUnifiedBtn, setFocusedUnifiedBtn] = useState<boolean>(false);
  const [focusedSwitchUserBtn, setFocusedSwitchUserBtn] = useState<boolean>(false);
  const [focusedGoHomeBtn, setFocusedGoHomeBtn] = useState<boolean>(false);
  const [focusedEyeBtn, setFocusedEyeBtn] = useState<boolean>(false);

  // Saved IPTV Playlists
  const [unifiedMode, setUnifiedMode] = useState<boolean>(true);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);

  useEffect(() => {
    initializeLoginState();
  }, []);

  const initializeLoginState = async () => {
    try {
      const [storedUser, list, unified] = await Promise.all([
        storage.getAuthUser(),
        storage.getAccounts(),
        backendApi.getUnifiedMode().catch(() => true),
      ]);
      setUnifiedMode(unified);
      setSavedAccounts(list);

      if (storedUser) {
        setAuthUser(storedUser);
        setViewStage('playlists');
        // Refresh playlists from cloud in background
        backendApi
          .fetchAuthenticatedAccountSession()
          .then(async (session) => {
            if (session?.user) {
              setAuthUser(session.user);
              await storage.setAuthUser(session.user);
            }
            if (session?.accounts) {
              setSavedAccounts(session.accounts);
              await storage.saveAccounts(session.accounts);
            }
          })
          .catch(() => {});
      } else if (params.mode === 'playlists') {
        setViewStage('playlists');
      } else {
        setViewStage('account');
      }
    } catch (e) {
      console.warn('Erro ao inicializar tela de acesso:', e);
    }
  };

  const loadAccounts = async () => {
    try {
      const list = await storage.getAccounts();
      setSavedAccounts(list);
    } catch (e) {
      console.warn('Erro ao carregar contas salvas:', e);
    }
  };

  // Autenticação de Conta Pessoal (Login e Senha que guarda as listas na nuvem)
  const handleUserAccountSubmit = async () => {
    const cleanUser = authUsername.trim();
    if (!cleanUser || !authPassword) {
      Alert.alert('Campos Obrigatórios', 'Informe seu Login e sua Senha.');
      return;
    }

    if (accountTab === 'register') {
      if (cleanUser.length < 3) {
        Alert.alert('Login muito curto', 'Escolha um login com pelo menos 3 caracteres.');
        return;
      }
      if (authPassword.length < 4) {
        Alert.alert('Senha muito curta', 'Escolha uma senha com pelo menos 4 caracteres.');
        return;
      }
      if (authConfirmPassword && authPassword !== authConfirmPassword) {
        Alert.alert('Senhas diferentes', 'A confirmação de senha não confere.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      const result = await backendApi.authenticateUserAccount({
        action: accountTab,
        username: cleanUser,
        password: authPassword,
        displayName: authDisplayName.trim() || cleanUser,
      });

      await storage.setAuthUser(result.user);
      setAuthUser(result.user);
      setUnifiedMode(result.unifiedMode);

      if (result.accounts.length > 0) {
        await storage.saveAccounts(result.accounts);
        const primary = result.accounts[0];
        await storage.setActiveAccount(primary);
        xtreamClient.setCredentials(primary.serverUrl, primary.username, primary.password || '');
        await XtreamClient.clearPersistentCache().catch(() => {});
        setSavedAccounts(result.accounts);
        router.replace('/(tv)/home');
        return;
      }

      // Conta criada ou sem listas ainda -> avança para inclusão da 1ª lista
      setSavedAccounts([]);
      setViewStage('playlists');
    } catch (err: any) {
      Alert.alert(
        accountTab === 'register' ? 'Não foi possível criar a conta' : 'Falha no Login',
        err?.message || 'Verifique sua conexão com a internet e tente novamente.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogoutUserAccount = async () => {
    await backendApi.logoutCloudSession();
    await storage.clearFullUserSession();
    setAuthUser(null);
    setSavedAccounts([]);
    setAuthPassword('');
    setAuthConfirmPassword('');
    setViewStage('account');
  };

  // Monitor link input changes to extract credentials in real-time
  const handleLinkInputChange = (text: string) => {
    setLinkInput(text);
    if (text.trim().length > 10) {
      const parsed = parseIptvLink(text);
      setParsedLink(parsed);
    } else {
      setParsedLink(null);
    }
  };

  const handleServerUrlChange = (text: string) => {
    let clean = text.trim();
    if (clean.includes('get.php') || clean.includes('/p/') || clean.includes('username=')) {
      const parsed = parseIptvLink(clean);
      if (parsed.serverUrl) setServerUrl(parsed.serverUrl);
      if (parsed.username) setUsername(parsed.username);
      if (parsed.password) setPassword(parsed.password);
      return;
    }
    if (clean.startsWith('https://') && (clean.includes(':80/') || clean.endsWith(':80'))) {
      clean = clean.replace('https://', 'http://');
    }
    setServerUrl(clean);
  };

  const finalizeAddedPlaylist = async (
    baseAccount: SavedAccount,
    cloudPayload: {
      link?: string;
      serverUrl?: string;
      username?: string;
      password?: string;
      expDate?: string | null;
      status?: string;
    }
  ) => {
    await storage.saveAccount(baseAccount);
    await storage.setActiveAccount(baseAccount);
    xtreamClient.setCredentials(baseAccount.serverUrl, baseAccount.username, baseAccount.password || '');
    await XtreamClient.clearPersistentCache().catch(() => {});

    try {
      const reloadDays = await storage.getPlaylistReloadDays().catch(() => 3);
      const cloud = await backendApi.connectAccount({
        ...cloudPayload,
        profileName: baseAccount.name,
        reloadDays,
        clientVerified: true,
        makePrimary: true,
      });
      if (cloud?.account?.id) {
        const enrichedAcc: SavedAccount = {
          ...baseAccount,
          cloudAccountId: cloud.account.id,
          isEnabledInUnified: true,
          priority: 1,
        };
        await storage.saveAccount(enrichedAcc);
        await storage.setActiveAccount(enrichedAcc);
      }
    } catch (cloudErr) {
      console.warn('[Login] Aviso ao sincronizar lista na conta em nuvem:', cloudErr);
    }

    router.replace('/(tv)/home');
  };

  const handleLinkLogin = async () => {
    if (!linkInput.trim()) {
      Alert.alert('Link Obrigatório', 'Por favor, cole ou digite o link da sua lista (M3U, HLS, SSIPTV ou Link Curto).');
      return;
    }

    const parsed = parseIptvLink(linkInput);
    setLoading(true);

    try {
      // 1. Se identificamos credenciais Xtream no link
      if (parsed.username && parsed.password && parsed.serverUrl) {
        let lastErrorMsg = '';

        // Tentativa A: URL original extraída
        try {
          const client = new XtreamClient(parsed.serverUrl, parsed.username, parsed.password);
          const auth = await client.authenticate();

          const account: SavedAccount = {
            id: `${parsed.username}@${parsed.serverUrl}`,
            name: profileName.trim() || auth.user_info.username || 'Minha Lista TV',
            serverUrl: parsed.serverUrl,
            username: parsed.username,
            password: parsed.password,
            isEnabledInUnified: true,
            createdAt: Date.now(),
            lastLogin: Date.now(),
            expDate: auth.user_info?.exp_date || null,
            status: auth.user_info?.status || 'Active',
            maxConnections: auth.user_info?.max_connections,
          };

          await finalizeAddedPlaylist(account, {
            link: linkInput.trim(),
            serverUrl: parsed.serverUrl,
            username: parsed.username,
            password: parsed.password,
            expDate: account.expDate,
            status: account.status,
          });
          return;
        } catch (apiErr: any) {
          lastErrorMsg = apiErr?.message || '';
        }

        // Tentativa B: Fallback sem porta :80
        if (parsed.serverUrl.includes(':80')) {
          try {
            const altServer = parsed.serverUrl.replace(':80', '');
            const clientAlt = new XtreamClient(altServer, parsed.username, parsed.password);
            const authAlt = await clientAlt.authenticate();

            const account: SavedAccount = {
              id: `${parsed.username}@${altServer}`,
              name: profileName.trim() || authAlt.user_info.username || 'Minha Lista TV',
              serverUrl: altServer,
              username: parsed.username,
              password: parsed.password,
              isEnabledInUnified: true,
              createdAt: Date.now(),
              lastLogin: Date.now(),
              expDate: authAlt.user_info?.exp_date || null,
              status: authAlt.user_info?.status || 'Active',
              maxConnections: authAlt.user_info?.max_connections,
            };

            await finalizeAddedPlaylist(account, {
              serverUrl: altServer,
              username: parsed.username,
              password: parsed.password,
              expDate: account.expDate,
              status: account.status,
            });
            return;
          } catch (altErr: any) {
            lastErrorMsg = altErr?.message || lastErrorMsg;
          }
        }

        // Tentativa C: Download M3U direto
        try {
          const m3uResult = await fetchAndParseM3u(linkInput.trim(), 15000);
          if (m3uResult.channels.length > 0 || m3uResult.movies.length > 0) {
            const account: SavedAccount = {
              id: `${parsed.username}@${parsed.serverUrl}`,
              name: profileName.trim() || 'Lista M3U TV',
              serverUrl: parsed.serverUrl,
              username: parsed.username,
              password: parsed.password,
              isM3u: true,
              m3uUrl: linkInput.trim(),
              isEnabledInUnified: true,
              createdAt: Date.now(),
              lastLogin: Date.now(),
            };
            await finalizeAddedPlaylist(account, {
              link: linkInput.trim(),
              serverUrl: parsed.serverUrl,
              username: parsed.username,
              password: parsed.password,
            });
            return;
          }
        } catch {}

        throw new Error(lastErrorMsg || 'Não foi possível validar o link com o servidor IPTV.');
      }

      // 2. Link M3U genérico
      const m3uDirect = await fetchAndParseM3u(linkInput.trim(), 20000);
      if (m3uDirect.channels.length === 0 && m3uDirect.movies.length === 0) {
        throw new Error('Nenhum conteúdo foi encontrado no link da lista fornecido.');
      }

      const accUsername = parsed.username || 'm3u_user';
      const accPassword = parsed.password || '';
      const accServer = parsed.serverUrl || linkInput.trim();

      const account: SavedAccount = {
        id: `${accUsername}@${accServer}`,
        name: profileName.trim() || 'Lista IPTV TV',
        serverUrl: accServer,
        username: accUsername,
        password: accPassword,
        isM3u: true,
        m3uUrl: linkInput.trim(),
        isEnabledInUnified: true,
        createdAt: Date.now(),
        lastLogin: Date.now(),
      };

      await finalizeAddedPlaylist(account, {
        link: linkInput.trim(),
      });
    } catch (err: any) {
      Alert.alert(
        'Falha ao Incluir Lista',
        (err?.message || 'Verifique se o link está correto, ativo e com conexão à internet.') +
          '\n\nDica: Se a sua lista usa servidor, usuário e senha, use a aba "Servidor / Usuário".'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleXtreamLogin = async () => {
    if (!serverUrl || !username || !password) {
      Alert.alert('Campos Obrigatórios', 'Por favor, preencha URL do Servidor, Usuário e Senha.');
      return;
    }

    setLoading(true);
    try {
      let cleanUrl = serverUrl.trim();
      if (cleanUrl.startsWith('https://') && (cleanUrl.includes(':80/') || cleanUrl.endsWith(':80'))) {
        cleanUrl = cleanUrl.replace('https://', 'http://');
      }

      let client = new XtreamClient(cleanUrl, username.trim(), password.trim());
      let auth;

      try {
        auth = await client.authenticate();
      } catch (firstErr: any) {
        if (cleanUrl.includes(':80')) {
          const altServer = cleanUrl.replace(':80', '');
          client = new XtreamClient(altServer, username.trim(), password.trim());
          auth = await client.authenticate();
        } else {
          throw firstErr;
        }
      }

      const finalServerUrl = client.getServerUrl();
      const account: SavedAccount = {
        id: `${username.trim()}@${finalServerUrl}`,
        name: profileName.trim() || auth.user_info.username || 'Minha Lista TV',
        serverUrl: finalServerUrl,
        username: username.trim(),
        password: password.trim(),
        isEnabledInUnified: true,
        createdAt: Date.now(),
        lastLogin: Date.now(),
        expDate: auth.user_info?.exp_date || null,
        status: auth.user_info?.status || 'Active',
        maxConnections: auth.user_info?.max_connections,
      };

      await finalizeAddedPlaylist(account, {
        serverUrl: finalServerUrl,
        username: username.trim(),
        password: password.trim(),
        expDate: account.expDate,
        status: account.status,
      });
    } catch (err: any) {
      Alert.alert(
        'Erro ao Conectar Lista',
        (err?.message || 'Verifique os dados de acesso e a conexão com a internet.') +
          '\n\nCertifique-se de que a URL inclui http:// e a porta correta.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSavedAccount = async (account: SavedAccount) => {
    setLoading(true);
    try {
      let fixedServer = account.serverUrl;
      if (fixedServer.startsWith('https://') && (fixedServer.includes(':80/') || fixedServer.endsWith(':80'))) {
        fixedServer = fixedServer.replace('https://', 'http://');
      }
      const fixedAccount = {
        ...account,
        serverUrl: fixedServer,
        id: account.isM3u && account.m3uUrl ? `${account.username}@${account.m3uUrl}` : `${account.username}@${fixedServer}`,
      };
      await storage.saveAccount(fixedAccount);
      await storage.setActiveAccount(fixedAccount);
      xtreamClient.setCredentials(fixedAccount.serverUrl, fixedAccount.username, fixedAccount.password || '');
      await XtreamClient.clearPersistentCache().catch(() => {});

      if (fixedAccount.cloudAccountId) {
        await backendApi.setPrimaryCloudAccount(fixedAccount.cloudAccountId).catch(() => {});
      } else {
        const reloadDays = await storage.getPlaylistReloadDays().catch(() => 3);
        await backendApi.ensureSessionForAccount(fixedAccount, reloadDays).catch(() => {});
      }
      router.replace('/(tv)/home');
    } catch {
      Alert.alert('Erro', 'Não foi possível carregar a lista selecionada.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleUnifiedMode = async () => {
    const nextVal = !unifiedMode;
    setUnifiedMode(nextVal);
    await backendApi.updateMultiServerSettings({ unifiedMode: nextVal }).catch(() => {});
  };

  const handleToggleAccountUnified = async (item: SavedAccount) => {
    const currentEnabled = item.isEnabledInUnified !== false;
    const nextEnabled = !currentEnabled;
    const updatedItem: SavedAccount = { ...item, isEnabledInUnified: nextEnabled };
    await storage.saveAccount(updatedItem);
    await loadAccounts();
    if (item.cloudAccountId) {
      await backendApi
        .updateMultiServerSettings({ accountId: item.cloudAccountId, isEnabled: nextEnabled })
        .catch(() => {});
    }
  };

  const handleRemoveAccount = async (id: string) => {
    const target = savedAccounts.find((a) => a.id === id);
    if (target?.cloudAccountId) {
      await backendApi.removeCloudAccount(target.cloudAccountId).catch(() => {});
    }
    await storage.removeAccount(id);
    loadAccounts();
  };

  const getFormatBadgeLabel = (type?: string) => {
    switch (type) {
      case 'm3u':
        return 'M3U / Link Curto';
      case 'hls':
        return 'HLS Stream';
      case 'ssiptv':
        return 'SSIPTV';
      default:
        return 'Lista IPTV';
    }
  };

  const renderLegalDisclaimerCard = () => (
    <View style={styles.disclaimerCard}>
      <View style={styles.disclaimerHeader}>
        <Ionicons name="warning-outline" size={18} color="#F5A623" />
        <Text style={styles.disclaimerTitle}>Aviso Legal Importante</Text>
      </View>
      <Text style={styles.disclaimerText}>
        • <Text style={styles.disclaimerBold}>Não fornecemos listas ou canais:</Text> O Axi Player TV é apenas um reprodutor de mídia e não comercializa, distribui ou indica listas.
      </Text>
      <Text style={styles.disclaimerText}>
        • <Text style={styles.disclaimerBold}>IPTV pirata é ilegal:</Text> A transmissão de sinais sem autorização viola direitos autorais. Não nos responsabilizamos pelas listas incluídas nem pelo uso do aplicativo.
      </Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['rgba(0, 229, 255, 0.07)', 'rgba(168, 85, 247, 0.04)', '#070A12', '#05070D']}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.splitLayout, !isLandscape && styles.splitLayoutPortrait]}>
        {/* LEFT COLUMN: Brand, User Status, Legal Disclaimer, Author */}
        {isLandscape ? (
          <View style={styles.leftCol}>
            <View style={styles.brandBox}>
              <Image
                source={require('../assets/logo_silver.png')}
                style={styles.brandEmblem}
                contentFit="cover"
              />
              <Text style={styles.brandTitle}>
                AxiPlayer<Text style={styles.brandTv}>TV</Text>
              </Text>
              <Text style={styles.brandSubtitle}>Reprodutor de Mídia • Sincronizado na Nuvem</Text>

              {authUser && (
                <View style={styles.connectedUserBox}>
                  <View style={styles.connectedUserInfo}>
                    <Ionicons name="person-circle" size={20} color="#00E5FF" />
                    <Text style={styles.connectedUserText} numberOfLines={1}>
                      @{authUser.username}
                    </Text>
                  </View>
                  <Pressable
                    focusable={true}
                    onFocus={() => setFocusedSwitchUserBtn(true)}
                    onBlur={() => setFocusedSwitchUserBtn(false)}
                    onPress={handleLogoutUserAccount}
                    style={[
                      styles.switchUserSmallBtn,
                      focusedSwitchUserBtn && styles.switchUserSmallBtnFocused,
                    ]}
                  >
                    <Text
                      style={[
                        styles.switchUserSmallText,
                        focusedSwitchUserBtn && { color: '#000000', fontWeight: '900' },
                      ]}
                    >
                      Sair
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>

            {/* Legal Notice (Substitui Navegação no Controle) */}
            {renderLegalDisclaimerCard()}

            <View style={styles.authorBox}>
              <Text style={styles.authorText}>Create by Axion</Text>
            </View>
          </View>
        ) : (
          <View style={styles.headerPortrait}>
            <View style={styles.brandBoxPortrait}>
              <Image
                source={require('../assets/logo_silver.png')}
                style={styles.brandEmblemSmall}
                contentFit="cover"
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.brandTitleSmall}>
                  AxiPlayer<Text style={styles.brandTv}>TV</Text>
                </Text>
                <Text style={styles.brandSubtitleSmall}>Reprodutor de Mídia</Text>
              </View>
            </View>
            {renderLegalDisclaimerCard()}
          </View>
        )}

        {/* RIGHT COLUMN: Cloud User Login OR Playlist Inclusion */}
        <View style={[styles.rightCol, !isLandscape && styles.rightColPortrait]}>
          {viewStage === 'account' ? (
            <>
              <View style={styles.tabBar}>
                <DPadTabButton
                  label="Entrar na Conta"
                  icon="log-in-outline"
                  isActive={accountTab === 'login'}
                  onPress={() => setAccountTab('login')}
                />
                <DPadTabButton
                  label="Criar Conta (Guardar Listas)"
                  icon="person-add-outline"
                  isActive={accountTab === 'register'}
                  onPress={() => setAccountTab('register')}
                />
              </View>

              <ScrollView
                style={styles.formScroll}
                contentContainerStyle={styles.formScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.cloudInfoBanner}>
                  <Ionicons name="cloud-done-outline" size={20} color="#00E5FF" />
                  <Text style={styles.cloudInfoBannerText}>
                    {accountTab === 'login'
                      ? 'Digite seu Login e Senha para carregar automaticamente todas as listas salvas na sua conta.'
                      : 'Crie um Login e Senha gratuitos para guardar suas listas na nuvem e trocá-las sem precisar desconectar.'}
                  </Text>
                </View>

                <View style={styles.formBody}>
                  {accountTab === 'register' && (
                    <>
                      <Text style={styles.label}>Seu Nome ou Apelido (opcional)</Text>
                      <TextInput
                        style={[
                          styles.input,
                          focusedInput === 'auth_display' && styles.inputFocused,
                        ]}
                        value={authDisplayName}
                        onChangeText={setAuthDisplayName}
                        placeholder="Ex: Sala Principal"
                        placeholderTextColor="#5E6982"
                        onFocus={() => setFocusedInput('auth_display')}
                        onBlur={() => setFocusedInput(null)}
                      />
                    </>
                  )}

                  <Text style={styles.label}>Login de Acesso (Usuário)</Text>
                  <TextInput
                    style={[
                      styles.input,
                      focusedInput === 'auth_user' && styles.inputFocused,
                    ]}
                    value={authUsername}
                    onChangeText={setAuthUsername}
                    placeholder="Ex: meu.usuario"
                    placeholderTextColor="#5E6982"
                    autoCapitalize="none"
                    autoCorrect={false}
                    onFocus={() => setFocusedInput('auth_user')}
                    onBlur={() => setFocusedInput(null)}
                  />

                  <Text style={styles.label}>Senha</Text>
                  <View style={styles.passwordRow}>
                    <TextInput
                      style={[
                        styles.input,
                        { flex: 1 },
                        focusedInput === 'auth_pass' && styles.inputFocused,
                      ]}
                      value={authPassword}
                      onChangeText={setAuthPassword}
                      placeholder="Sua senha (mín. 4 caracteres)"
                      placeholderTextColor="#5E6982"
                      secureTextEntry={!showAuthPass}
                      autoCapitalize="none"
                      onFocus={() => setFocusedInput('auth_pass')}
                      onBlur={() => setFocusedInput(null)}
                    />
                    <Pressable
                      focusable={true}
                      onFocus={() => setFocusedEyeBtn(true)}
                      onBlur={() => setFocusedEyeBtn(false)}
                      onPress={() => setShowAuthPass(!showAuthPass)}
                      style={[styles.eyeBtn, focusedEyeBtn && styles.eyeBtnFocused]}
                    >
                      <Ionicons
                        name={showAuthPass ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color={focusedEyeBtn ? '#000000' : '#9AA4BC'}
                      />
                    </Pressable>
                  </View>

                  {accountTab === 'register' && (
                    <>
                      <Text style={styles.label}>Confirmar Senha</Text>
                      <TextInput
                        style={[
                          styles.input,
                          focusedInput === 'auth_confirm' && styles.inputFocused,
                        ]}
                        value={authConfirmPassword}
                        onChangeText={setAuthConfirmPassword}
                        placeholder="Repita sua senha"
                        placeholderTextColor="#5E6982"
                        secureTextEntry={!showAuthPass}
                        autoCapitalize="none"
                        onFocus={() => setFocusedInput('auth_confirm')}
                        onBlur={() => setFocusedInput(null)}
                      />
                    </>
                  )}

                  <FocusableButton
                    label={
                      authLoading
                        ? 'Autenticando...'
                        : accountTab === 'login'
                        ? 'Entrar e Carregar Minhas Listas'
                        : 'Criar Conta e Adicionar Lista'
                    }
                    icon={accountTab === 'login' ? 'log-in-outline' : 'checkmark-circle-outline'}
                    onPress={handleUserAccountSubmit}
                    style={styles.submitBtn}
                  />
                </View>
              </ScrollView>
            </>
          ) : (
            <>
              {/* Header Bar inside Playlist View */}
              <View style={styles.playlistStageHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.playlistStageTitle}>
                    {authUser
                      ? `Incluir Lista na Conta de @${authUser.username}`
                      : 'Incluir Lista de Reprodução'}
                  </Text>
                  <Text style={styles.playlistStageSub}>
                    As listas adicionadas ficam salvas automaticamente na sua conta.
                  </Text>
                </View>

                {savedAccounts.length > 0 && (
                  <Pressable
                    focusable={true}
                    onFocus={() => setFocusedGoHomeBtn(true)}
                    onBlur={() => setFocusedGoHomeBtn(false)}
                    onPress={() => router.replace('/(tv)/home')}
                    style={[styles.goHomeBtn, focusedGoHomeBtn && styles.goHomeBtnFocused]}
                  >
                    <Ionicons
                      name="home"
                      size={16}
                      color={focusedGoHomeBtn ? '#070A12' : '#00E5FF'}
                    />
                    <Text
                      style={[
                        styles.goHomeBtnText,
                        focusedGoHomeBtn && { color: '#070A12', fontWeight: '900' },
                      ]}
                    >
                      Ir para o Início
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* Tab Selector */}
              <View style={styles.tabBar}>
                <DPadTabButton
                  label="Link da Lista (M3U / HLS / Curto)"
                  icon="link-outline"
                  isActive={activeTab === 'link'}
                  onPress={() => setActiveTab('link')}
                />
                <DPadTabButton
                  label="Servidor / Usuário"
                  icon="server-outline"
                  isActive={activeTab === 'xtream'}
                  onPress={() => setActiveTab('xtream')}
                />
              </View>

              <ScrollView
                style={styles.formScroll}
                contentContainerStyle={styles.formScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {activeTab === 'link' ? (
                  <View style={styles.formBody}>
                    <Text style={styles.label}>Nome da Lista (opcional)</Text>
                    <TextInput
                      style={[
                        styles.input,
                        focusedInput === 'link_profile' && styles.inputFocused,
                      ]}
                      value={profileName}
                      onChangeText={setProfileName}
                      placeholder="Ex: Lista Principal"
                      placeholderTextColor="#5E6982"
                      onFocus={() => setFocusedInput('link_profile')}
                      onBlur={() => setFocusedInput(null)}
                    />

                    <Text style={styles.label}>Link da Lista (Cole ou Digite)</Text>
                    <TextInput
                      style={[
                        styles.input,
                        styles.inputMultiline,
                        focusedInput === 'link_url' && styles.inputFocused,
                      ]}
                      value={linkInput}
                      onChangeText={handleLinkInputChange}
                      placeholder="http://servidor.com/get.php?username=... ou link curto /p/.../m3u"
                      placeholderTextColor="#5E6982"
                      autoCapitalize="none"
                      autoCorrect={false}
                      multiline
                      numberOfLines={2}
                      onFocus={() => setFocusedInput('link_url')}
                      onBlur={() => setFocusedInput(null)}
                    />

                    {parsedLink && parsedLink.username ? (
                      <View style={styles.detectedCard}>
                        <View style={styles.detectedHeader}>
                          <Ionicons name="checkmark-circle" size={18} color="#00E676" />
                          <Text style={styles.detectedTitle}>Credenciais Identificadas</Text>
                          <View style={styles.formatBadge}>
                            <Text style={styles.formatBadgeText}>{getFormatBadgeLabel(parsedLink.type)}</Text>
                          </View>
                        </View>

                        <View style={styles.detectedRow}>
                          <Text style={styles.detectedLabel}>Servidor:</Text>
                          <Text style={styles.detectedValue} numberOfLines={1}>
                            {parsedLink.serverUrl}
                          </Text>
                        </View>

                        <View style={styles.detectedRow}>
                          <Text style={styles.detectedLabel}>Usuário:</Text>
                          <Text style={styles.detectedValue}>{parsedLink.username}</Text>
                        </View>

                        <View style={styles.detectedRow}>
                          <Text style={styles.detectedLabel}>Senha:</Text>
                          <Text style={styles.detectedValue}>••••••••••••</Text>
                        </View>
                      </View>
                    ) : null}

                    <FocusableButton
                      label={loading ? 'Salvando e Conectando...' : 'Salvar Lista na Conta e Entrar'}
                      icon="flash-outline"
                      onPress={handleLinkLogin}
                      style={styles.submitBtn}
                    />
                  </View>
                ) : (
                  <View style={styles.formBody}>
                    <Text style={styles.label}>Nome da Lista (opcional)</Text>
                    <TextInput
                      style={[
                        styles.input,
                        focusedInput === 'xtream_profile' && styles.inputFocused,
                      ]}
                      value={profileName}
                      onChangeText={setProfileName}
                      placeholder="Ex: Lista Servidor 1"
                      placeholderTextColor="#5E6982"
                      onFocus={() => setFocusedInput('xtream_profile')}
                      onBlur={() => setFocusedInput(null)}
                    />

                    <Text style={styles.label}>URL do Servidor / DNS</Text>
                    <TextInput
                      style={[
                        styles.input,
                        focusedInput === 'xtream_server' && styles.inputFocused,
                      ]}
                      value={serverUrl}
                      onChangeText={handleServerUrlChange}
                      placeholder="http://servidor.com:8080"
                      placeholderTextColor="#5E6982"
                      autoCapitalize="none"
                      autoCorrect={false}
                      onFocus={() => setFocusedInput('xtream_server')}
                      onBlur={() => setFocusedInput(null)}
                    />

                    <View style={styles.rowInputs}>
                      <View style={styles.halfInput}>
                        <Text style={styles.label}>Usuário da Lista</Text>
                        <TextInput
                          style={[
                            styles.input,
                            focusedInput === 'xtream_user' && styles.inputFocused,
                          ]}
                          value={username}
                          onChangeText={setUsername}
                          placeholder="Seu usuário"
                          placeholderTextColor="#5E6982"
                          autoCapitalize="none"
                          autoCorrect={false}
                          onFocus={() => setFocusedInput('xtream_user')}
                          onBlur={() => setFocusedInput(null)}
                        />
                      </View>

                      <View style={styles.halfInput}>
                        <Text style={styles.label}>Senha da Lista</Text>
                        <TextInput
                          style={[
                            styles.input,
                            focusedInput === 'xtream_pass' && styles.inputFocused,
                          ]}
                          value={password}
                          onChangeText={setPassword}
                          placeholder="Sua senha"
                          placeholderTextColor="#5E6982"
                          secureTextEntry
                          onFocus={() => setFocusedInput('xtream_pass')}
                          onBlur={() => setFocusedInput(null)}
                        />
                      </View>
                    </View>

                    <FocusableButton
                      label={loading ? 'Salvando e Conectando...' : 'Salvar Lista na Conta e Entrar'}
                      icon="save-outline"
                      onPress={handleXtreamLogin}
                      style={styles.submitBtn}
                    />
                  </View>
                )}

                {/* Saved Accounts Section */}
                {savedAccounts.length > 0 && (
                  <View style={styles.savedSection}>
                    <View style={styles.savedHeader}>
                      <Ionicons name="layers-outline" size={18} color={colors.primary} />
                      <Text style={styles.savedSectionTitle}>Minhas Listas Salvas na Conta</Text>
                    </View>

                    {savedAccounts.length > 1 && (
                      <Pressable
                        focusable={true}
                        onFocus={() => setFocusedUnifiedBtn(true)}
                        onBlur={() => setFocusedUnifiedBtn(false)}
                        onPress={handleToggleUnifiedMode}
                        style={[
                          styles.unifiedBannerBtn,
                          unifiedMode && styles.unifiedBannerBtnActive,
                          focusedUnifiedBtn && styles.unifiedBannerBtnFocused,
                        ]}
                      >
                        <Ionicons
                          name={unifiedMode ? 'layers' : 'layers-outline'}
                          size={18}
                          color={focusedUnifiedBtn ? '#070A12' : unifiedMode ? '#00E5FF' : '#9AA4BC'}
                        />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.unifiedBannerTitle,
                              focusedUnifiedBtn && { color: '#070A12' },
                            ]}
                          >
                            {unifiedMode
                              ? 'Catálogo Multi-Servidor Unificado: ATIVO'
                              : 'Catálogo Multi-Servidor Unificado: DESATIVADO'}
                          </Text>
                          <Text
                            style={[
                              styles.unifiedBannerSub,
                              focusedUnifiedBtn && { color: '#1E293B' },
                            ]}
                          >
                            {unifiedMode
                              ? 'Une categorias, canais, filmes e versões de todas as listas marcadas'
                              : 'Exibindo apenas a lista principal selecionada'}
                          </Text>
                        </View>
                      </Pressable>
                    )}

                    {savedAccounts.map((item) => {
                      const isItemFocused = focusedAccount === item.id;
                      const isDelFocused = focusedDelete === item.id;
                      const isToggleFocused = focusedToggle === item.id;
                      const isAccEnabled = item.isEnabledInUnified !== false;

                      return (
                        <View key={item.id} style={styles.savedRow}>
                          {savedAccounts.length > 1 && unifiedMode && (
                            <Pressable
                              focusable={true}
                              onFocus={() => setFocusedToggle(item.id)}
                              onBlur={() => setFocusedToggle(null)}
                              onPress={() => handleToggleAccountUnified(item)}
                              style={[
                                styles.unifiedToggleChip,
                                isAccEnabled && styles.unifiedToggleChipOn,
                                isToggleFocused && styles.unifiedToggleChipFocused,
                              ]}
                            >
                              <Ionicons
                                name={isAccEnabled ? 'checkmark-circle' : 'ellipse-outline'}
                                size={18}
                                color={isToggleFocused ? '#070A12' : isAccEnabled ? '#00E5FF' : '#8A92A6'}
                              />
                            </Pressable>
                          )}
                          <Pressable
                            focusable={true}
                            onFocus={() => setFocusedAccount(item.id)}
                            onBlur={() => setFocusedAccount(null)}
                            onPress={() => handleSelectSavedAccount(item)}
                            style={[
                              styles.savedCard,
                              isItemFocused && styles.savedCardFocused,
                            ]}
                          >
                            <Ionicons
                              name="tv"
                              size={22}
                              color={isItemFocused ? '#000000' : colors.textSecondary}
                            />
                            <View style={styles.savedTextWrapper}>
                              <Text style={[styles.savedName, isItemFocused && styles.savedNameFocused]}>
                                {item.name}
                              </Text>
                              <Text
                                style={[
                                  styles.savedDetails,
                                  isItemFocused && { color: '#333333' },
                                ]}
                                numberOfLines={1}
                              >
                                {item.username} • {item.serverUrl}
                              </Text>
                            </View>
                            <View style={styles.quickConnectBadge}>
                              <Text style={styles.quickConnectText}>Abrir ▶</Text>
                            </View>
                          </Pressable>

                          <Pressable
                            focusable={true}
                            onFocus={() => setFocusedDelete(item.id)}
                            onBlur={() => setFocusedDelete(null)}
                            onPress={() => handleRemoveAccount(item.id)}
                            style={[
                              styles.deleteBtn,
                              isDelFocused && styles.deleteBtnFocused,
                            ]}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={18}
                              color={isDelFocused ? '#FFFFFF' : '#FF453A'}
                            />
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                )}
              </ScrollView>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  splitLayout: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: 28,
    paddingVertical: 20,
    gap: 24,
  },
  splitLayoutPortrait: {
    flexDirection: 'column',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  headerPortrait: {
    width: '100%',
    gap: 8,
  },
  brandBoxPortrait: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandEmblemSmall: {
    width: 38,
    height: 38,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  brandTitleSmall: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  brandSubtitleSmall: {
    color: '#9AA4BC',
    fontSize: 11,
  },

  /* Left Column */
  leftCol: {
    width: '35%',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  brandBox: {
    alignItems: 'flex-start',
  },
  brandEmblem: {
    width: 62,
    height: 62,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  brandTv: {
    color: '#CCCCCC',
    fontWeight: '900',
  },
  brandSubtitle: {
    color: '#9AA4BC',
    fontSize: 12,
    marginTop: 4,
  },
  connectedUserBox: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0, 229, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(0, 229, 255, 0.35)',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    width: '100%',
    gap: 10,
  },
  connectedUserInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  connectedUserText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  switchUserSmallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#1E2536',
    borderWidth: 1,
    borderColor: '#334155',
  },
  switchUserSmallBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  switchUserSmallText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
  },

  /* Legal Disclaimer Card (Substitui Navegação no Controle) */
  disclaimerCard: {
    backgroundColor: 'rgba(245, 166, 35, 0.07)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 166, 35, 0.38)',
    borderRadius: 10,
    padding: 14,
    marginTop: 10,
  },
  disclaimerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  disclaimerTitle: {
    color: '#F5A623',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  disclaimerText: {
    color: '#CBD5E1',
    fontSize: 11.5,
    lineHeight: 17,
    marginBottom: 5,
  },
  disclaimerBold: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  authorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 4,
    alignSelf: 'flex-start',
  },
  authorText: {
    color: '#8A92A6',
    fontSize: 12,
    fontWeight: '600',
  },

  /* Right Column */
  rightCol: {
    flex: 1,
    backgroundColor: '#121212',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#242424',
    overflow: 'hidden',
    padding: 18,
  },
  rightColPortrait: {
    flex: 1,
    width: '100%',
    padding: 14,
  },
  cloudInfoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0, 229, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(0, 229, 255, 0.22)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  cloudInfoBannerText: {
    color: '#C8D0E0',
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  playlistStageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#222222',
  },
  playlistStageTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  playlistStageSub: {
    color: '#9AA4BC',
    fontSize: 11,
    marginTop: 2,
  },
  goHomeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(0, 229, 255, 0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(0, 229, 255, 0.45)',
  },
  goHomeBtnFocused: {
    backgroundColor: '#00E5FF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.05 }],
  },
  goHomeBtnText: {
    color: '#00E5FF',
    fontSize: 12,
    fontWeight: '700',
  },
  tabBar: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  tabBtnFocused: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.03 }],
    backgroundColor: colors.focusGray,
  },
  tabBtnText: {
    color: '#9AA4BC',
    fontSize: 12.5,
    fontWeight: '600',
  },
  tabBtnTextActive: {
    color: '#000000',
    fontWeight: '900',
  },

  /* Form Elements */
  formScroll: {
    flex: 1,
  },
  formScrollContent: {
    paddingBottom: 20,
  },
  formBody: {
    gap: 10,
  },
  label: {
    color: '#C8D0E0',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  input: {
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
  },
  inputMultiline: {
    minHeight: 52,
    textAlignVertical: 'top',
  },
  inputFocused: {
    borderColor: '#FFFFFF',
    backgroundColor: '#262626',
    elevation: 4,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  eyeBtn: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyeBtnFocused: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.06 }],
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 12,
  },
  halfInput: {
    flex: 1,
    gap: 4,
  },
  submitBtn: {
    marginTop: 6,
    height: 44,
  },

  /* Detected Card */
  detectedCard: {
    backgroundColor: '#10192A',
    borderWidth: 1,
    borderColor: '#00E5FF33',
    borderRadius: 8,
    padding: 12,
    marginVertical: 4,
  },
  detectedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  detectedTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  formatBadge: {
    backgroundColor: 'rgba(0, 229, 255, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  formatBadgeText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: 'bold',
  },
  detectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  detectedLabel: {
    color: '#8A92A6',
    fontSize: 12,
    width: 65,
  },
  detectedValue: {
    color: '#E0E6F0',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },

  /* Saved Accounts */
  savedSection: {
    marginTop: 20,
    borderTopWidth: 1,
    borderTopColor: '#1B2338',
    paddingTop: 16,
  },
  savedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  savedSectionTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  savedCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#1C1C1E',
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  savedCardFocused: {
    borderColor: '#FFFFFF',
    backgroundColor: colors.focusGray,
    transform: [{ scale: 1.02 }],
  },
  savedTextWrapper: {
    flex: 1,
  },
  savedName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  savedNameFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  savedDetails: {
    color: '#8A92A6',
    fontSize: 11,
    marginTop: 2,
  },
  quickConnectBadge: {
    backgroundColor: '#000000',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  quickConnectText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  deleteBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#1A141A',
    borderWidth: 1.5,
    borderColor: '#3A1E20',
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBtnFocused: {
    borderColor: '#FF453A',
    backgroundColor: '#880000',
    transform: [{ scale: 1.08 }],
  },
  unifiedBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#161B26',
    borderWidth: 1.5,
    borderColor: '#2A3448',
    marginBottom: 8,
  },
  unifiedBannerBtnActive: {
    borderColor: 'rgba(0, 229, 255, 0.5)',
    backgroundColor: 'rgba(0, 229, 255, 0.08)',
  },
  unifiedBannerBtnFocused: {
    backgroundColor: '#00E5FF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.02 }],
  },
  unifiedBannerTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  unifiedBannerSub: {
    color: '#9AA4BC',
    fontSize: 11,
    marginTop: 1,
  },
  unifiedToggleChip: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#181C24',
    borderWidth: 1.5,
    borderColor: '#2A3448',
    justifyContent: 'center',
    alignItems: 'center',
  },
  unifiedToggleChipOn: {
    borderColor: 'rgba(0, 229, 255, 0.45)',
    backgroundColor: 'rgba(0, 229, 255, 0.1)',
  },
  unifiedToggleChipFocused: {
    backgroundColor: '#00E5FF',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.08 }],
  },
});
