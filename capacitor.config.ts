import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Keep the application id unchanged so existing installs can be updated.
  appId: 'ir.kandook.app',
  appName: 'مکدان',
  webDir: 'dist',
  androidScheme: 'https',
  server: {
    androidScheme: 'https',
  },
};

export default config;
