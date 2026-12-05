const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withMainActivity, withDangerousMod } = require('expo/config-plugins');

const withAndroidTV = (config) => {
  // 1. Modifica o AndroidManifest.xml para declarar Leanback, Banner 16:9 e TV Launcher
  config = withAndroidManifest(config, async (manifestConfig) => {
    const manifest = manifestConfig.modResults.manifest;

    if (!manifest['uses-feature']) {
      manifest['uses-feature'] = [];
    }

    const ensureFeature = (name, required = 'false') => {
      const exists = manifest['uses-feature'].some((f) => f.$ && f.$['android:name'] === name);
      if (!exists) {
        manifest['uses-feature'].push({
          $: {
            'android:name': name,
            'android:required': required,
          },
        });
      }
    };

    // Touchscreen opcional (permite TV boxes sem touch) e Leanback habilitado
    ensureFeature('android.hardware.touchscreen', 'false');
    ensureFeature('android.software.leanback', 'false');

    // Adicionar banner oficial 16:9 Android TV e LEANBACK_LAUNCHER na MainActivity
    const application = manifest.application[0];
    if (application && application.$) {
      application.$['android:banner'] = '@drawable/tv_banner';
    }

    const mainActivity = application.activity && application.activity[0];

    if (mainActivity) {
      if (mainActivity.$) {
        mainActivity.$['android:banner'] = '@drawable/tv_banner';
      }

      if (!mainActivity['intent-filter']) {
        mainActivity['intent-filter'] = [];
      }

      const hasLeanback = mainActivity['intent-filter'].some(
        (filter) =>
          Array.isArray(filter.category) &&
          filter.category.some((c) => c.$ && c.$['android:name'] === 'android.intent.category.LEANBACK_LAUNCHER')
      );

      if (!hasLeanback) {
        mainActivity['intent-filter'].push({
          action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
          category: [{ $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } }],
        });
      }
    }

    return manifestConfig;
  });

  // 1.5 Copia o banner panorâmico 16:9 oficial (assets/tv_banner.png) para res/drawable e res/drawable-xhdpi
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const bannerSrc = path.join(projectRoot, 'assets', 'tv_banner.png');

      if (fs.existsSync(bannerSrc)) {
        const resDir = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
        const targetDirs = [
          path.join(resDir, 'drawable'),
          path.join(resDir, 'drawable-xhdpi'),
        ];

        for (const dir of targetDirs) {
          fs.mkdirSync(dir, { recursive: true });
          fs.copyFileSync(bannerSrc, path.join(dir, 'tv_banner.png'));
        }
      }

      return modConfig;
    },
  ]);

  // 2. Modifica MainActivity para despachar eventos de teclas do controle remoto TV para o React Native
  config = withMainActivity(config, async (mainActivityConfig) => {
    let contents = mainActivityConfig.modResults.contents;

    if (!contents.includes('dispatchKeyEvent')) {
      const dispatchCode = `
  override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean {
    if (event.action == android.view.KeyEvent.ACTION_DOWN) {
      val keyCode = event.keyCode
      when (keyCode) {
        android.view.KeyEvent.KEYCODE_CHANNEL_UP,
        android.view.KeyEvent.KEYCODE_PAGE_UP,
        android.view.KeyEvent.KEYCODE_MEDIA_NEXT -> {
          emitJsRemoteEvent("onRemoteChannelUp", keyCode)
          return true
        }
        android.view.KeyEvent.KEYCODE_CHANNEL_DOWN,
        android.view.KeyEvent.KEYCODE_PAGE_DOWN,
        android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS -> {
          emitJsRemoteEvent("onRemoteChannelDown", keyCode)
          return true
        }
      }
      emitJsRemoteEvent("onRemoteKeyDown", keyCode)
    }
    return super.dispatchKeyEvent(event)
  }

  private fun emitJsRemoteEvent(eventName: String, keyCode: Int) {
    try {
      val reactContext = reactHost?.currentReactContext
        ?: runCatching { reactNativeHost.reactInstanceManager.currentReactContext }.getOrNull()
      if (reactContext != null && reactContext.hasActiveReactInstance()) {
        val params = com.facebook.react.bridge.Arguments.createMap()
        params.putInt("keyCode", keyCode)
        reactContext.emitDeviceEvent(eventName, params)
      }
    } catch (_: Throwable) {}
  }
`;
      // Insere antes do último fecha-chaves da classe
      const lastBraceIndex = contents.lastIndexOf('}');
      if (lastBraceIndex !== -1) {
        contents = contents.slice(0, lastBraceIndex) + dispatchCode + '\n' + contents.slice(lastBraceIndex);
      }
      mainActivityConfig.modResults.contents = contents;
    }

    return mainActivityConfig;
  });

  return config;
};

module.exports = withAndroidTV;
