import { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, Text, Animated, Easing, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { storage } from '../src/services/storage';

// Prevent native splash screen from hiding prematurely before React Native mounts
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function TVSplashScreen() {
  const router = useRouter();
  const [statusText, setStatusText] = useState('Iniciando...');

  // Animation values
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    // Hide native splash screen smoothly so JS splash continues with animation
    SplashScreen.hideAsync().catch(() => {});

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
        if (isMounted) setStatusText('Verificando perfil...');
        const active = await storage.getActiveProfile();

        if (isMounted) setStatusText(active ? 'Carregando lista IPTV...' : 'Iniciando...');

        setTimeout(() => {
          if (!isMounted) return;
          if (active) {
            router.replace('/(tv)/home');
          } else {
            router.replace('/login');
          }
        }, 400);
      } catch (err) {
        console.warn('Erro na inicialização da TV:', err);
        if (isMounted) router.replace('/login');
      }
    }

    initTVApp();

    return () => {
      isMounted = false;
    };
  }, [router]);

  return (
    <View style={styles.container}>
      {/* Imagem do Novo Splash Screen Oficial */}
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
    </View>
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
    width: '80%',
    height: '75%',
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
