const { withAndroidManifest, withMainActivity } = require('expo/config-plugins');

const withAndroidTV = (config) => {
  // 1. Modifica o AndroidManifest.xml para declarar Leanback e TV Launcher
  config = withAndroidManifest(config, async (manifestConfig) => {
    const manifest = manifestConfig.modResults.manifest;

    if (!manifest['uses-feature']) {
      manifest['uses-feature'] = [];
    }

    // Touchscreen opcional (permite TV boxes sem touch)
    manifest['uses-feature'].push({
      $: {
        'android:name': 'android.hardware.touchscreen',
        'android:required': 'false',
      },
    });

    // Leanback habilitado
    manifest['uses-feature'].push({
      $: {
        'android:name': 'android.software.leanback',
        'android:required': 'false',
      },
    });

    // Adicionar LEANBACK_LAUNCHER na MainActivity
    const application = manifest.application[0];
    const mainActivity = application.activity && application.activity[0];

    if (mainActivity) {
      if (!mainActivity['intent-filter']) {
        mainActivity['intent-filter'] = [];
      }

      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
        category: [{ $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } }],
      });
    }

    return manifestConfig;
  });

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
      val reactContext = reactNativeHost.reactInstanceManager.currentReactContext
      if (reactContext != null && reactContext.hasActiveReactInstance()) {
        val params = com.facebook.react.bridge.Arguments.createMap()
        params.putInt("keyCode", keyCode)
        reactContext
          .getJSModule(com.facebook.react.modules.core.DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit(eventName, params)
      }
    } catch (_: Exception) {}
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
