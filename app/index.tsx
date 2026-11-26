import { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, Text, Animated, Easing, ActivityIndicator, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { storage } from '../src/services/storage';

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
    // Garante que o splash nativo oculte sem travar a interface
    SplashScreen.hideAsync().catch(() => {});
    const hideTimer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 150);

    // 1. Entrance animation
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
        // [MODO TESTE / EXPO GO]:
        // Ao testar no Expo Go, prioriza redirecionar para a tela de login/digitar URL,
        // permitindo testar a inserção de novas URLs/credenciais diretamente.
        const isExpoGo =
          Constants.appOwnership === 'expo' ||
          Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
          (Constants.executionEnvironment as string) === 'storeClient';

        if (isExpoGo) {
          if (isMounted) setStatusText('Modo Teste (Expo Go): Abrindo tela de URL...');
          setTimeout(() => {
            if (!isMounted || navigatedRef.current) return;
            navigatedRef.current = true;
            router.replace('/login');
          }, 350);
          return;
        }

        if (isMounted) setStatusText('Verificando perfil...');
        const active = await storage.getActiveProfile();

        if (isMounted) setStatusText(active ? 'Carregando lista IPTV...' : 'Iniciando...');

        setTimeout(() => {
          if (!isMounted || navigatedRef.current) return;
          navigatedRef.current = true;
          if (active) {
            router.replace('/(tv)/home');
          } else {
            router.replace('/login');
          }
        }, 400);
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
  }, [router]);

  return (
    <Pressable
      style={styles.container}
      onPress={navigateToLogin}
      focusable={true}
    >
      {/* Imagem do Novo Splash Screen Oficial (Tamanho amplo e nítido) */}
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

        {/* Loading Spinner e Status */}
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="small" color="#CCCCCC" />
          <Text style={styles.statusText}>{statusText}</Text>
        </View>
      </Animated.View>

      {/* Footer attribution */}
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
