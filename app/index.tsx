import { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, Text, Animated, Easing, ActivityIndicator, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { storage } from '../src/services/storage';
import { backendApi } from '../src/services/backendApi';

// Prevenção segura do auto-hide no boot inicial (com tratamento para não travar no Expo Go)
try {
  SplashScreen.preventAutoHideAsync().catch(() => {});
} catch {
  // Ignora se não for suportado no ambiente atual
}

export default function TVSplashScreen() {
  const router = useRouter();
  const [statusText, setStatusText] = useState('Iniciando...');
  const navigatedRef = useRef(false);

  // Animation values
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;

  const navigateToLogin = () => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    router.replace('/login');
  };

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    const hideTimer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 150);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 450,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();

    let isMounted = true;

    async function initTVApp() {
      try {
        if (isMounted) setStatusText('Verificando sua conta...');

        const [savedUser, sessionToken, currentActive] = await Promise.all([
          storage.getAuthUser(),
          backendApi.getSessionToken(),
          storage.getActiveProfile(),
        ]);

        let resolvedActive = currentActive;

        // Se houver sessão na nuvem, sincroniza as listas salvas na conta do usuário
        if (sessionToken) {
          if (isMounted) {
            setStatusText(
              savedUser
                ? `Sincronizando listas de @${savedUser.username}...`
                : 'Sincronizando catálogo na nuvem...'
            );
          }

          const cloudSession = await Promise.race([
            backendApi.fetchAuthenticatedAccountSession(),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 3200)),
          ]).catch(() => null);

          if (cloudSession) {
            if (cloudSession.user) {
              await storage.setAuthUser(cloudSession.user);
            }
            if (cloudSession.accounts.length > 0) {
              await storage.saveAccounts(cloudSession.accounts);
              const stillExists =
                resolvedActive &&
                cloudSession.accounts.some(
                  (a) =>
                    a.id === resolvedActive?.id ||
                    (a.cloudAccountId && a.cloudAccountId === resolvedActive?.cloudAccountId)
                );

              if (!stillExists) {
                resolvedActive = cloudSession.accounts[0];
                await storage.setActiveAccount(resolvedActive);
              } else if (resolvedActive) {
                const matched = cloudSession.accounts.find(
                  (a) =>
                    a.id === resolvedActive?.id ||
                    (a.cloudAccountId && a.cloudAccountId === resolvedActive?.cloudAccountId)
                );
                if (matched) {
                  resolvedActive = matched;
                  await storage.setActiveAccount(matched);
                }
              }
            }
          }
        } else if (resolvedActive) {
          if (isMounted) setStatusText('Conectando catálogo...');
          const reloadDays = await storage.getPlaylistReloadDays().catch(() => 3);
          await Promise.race([
            backendApi.ensureSessionForAccount(resolvedActive, reloadDays),
            new Promise((resolve) => setTimeout(resolve, 2500)),
          ]).catch(() => {});
        }

        if (isMounted) {
          setStatusText(resolvedActive ? 'Carregando lista IPTV...' : 'Abrindo acesso...');
        }

        setTimeout(() => {
          if (!isMounted || navigatedRef.current) return;
          navigatedRef.current = true;
          if (resolvedActive) {
            router.replace('/(tv)/home');
          } else {
            router.replace('/login');
          }
        }, 350);
      } catch (err) {
        console.warn('Erro na inicialização da TV:', err);
        if (isMounted && !navigatedRef.current) {
          navigatedRef.current = true;
          router.replace('/login');
        }
      }
    }

    initTVApp();

    return () => {
      isMounted = false;
      clearTimeout(hideTimer);
    };
  }, [router, fadeAnim, scaleAnim]);

  return (
    <Pressable
      style={styles.container}
      onPress={navigateToLogin}
      focusable={true}
    >
      <Animated.View
        style={[
          styles.contentBox,
          {
            opacity: fadeAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <Image
          source={require('../assets/splash_screen.png')}
          style={styles.splashImage}
          contentFit="contain"
          transition={250}
        />

        <View style={styles.loaderContainer}>
          <ActivityIndicator size="small" color="#CCCCCC" />
          <Text style={styles.statusText}>{statusText}</Text>
        </View>
      </Animated.View>

      <View style={styles.footerBox}>
        <Text style={styles.footerText}>Axi Player TV • Create by Axion</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentBox: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashImage: {
    width: '88%',
    height: '82%',
  },
  loaderContainer: {
    position: 'absolute',
    bottom: 50,
    alignItems: 'center',
  },
  statusText: {
    marginTop: 8,
    color: '#8A92A6',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  footerBox: {
    position: 'absolute',
    bottom: 16,
    alignItems: 'center',
  },
  footerText: {
    color: '#333333',
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1,
  },
});
