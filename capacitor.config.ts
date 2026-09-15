import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pointage.livraison',
  appName: 'Pointage Pro',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    webContentsDebuggingEnabled: true,
  },
  server: {
    cleartext: true,
    androidScheme: 'https',
  },
};

export default config;