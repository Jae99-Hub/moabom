import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.jae99.moabom',
  appName: '모아봄',
  webDir: 'dist/app',
  ios: { contentInset: 'never' },
  plugins: { SplashScreen: { launchAutoHide: false, backgroundColor: '#faf7f1' } },
}

export default config
