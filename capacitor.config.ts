import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.pulse.mobile',
  appName: 'Pulse',
  webDir: 'dist',
  backgroundColor: '#141A24',
  server: {
    // L'interface est servie localement depuis https://localhost (aucun serveur distant).
    androidScheme: 'https',
  },
  android: {
    // Refuse tout contenu HTTP dans une page HTTPS.
    allowMixedContent: false,
    captureInput: true,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      style: 'DARK',
    },
  },
};

export default config;
