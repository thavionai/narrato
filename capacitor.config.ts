import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.thavionai.narrato',
  appName: 'Narrato',
  webDir: 'www',
  // The app shell loads the live deployment — updates ship with every
  // web deploy, no app-store release needed for app changes.
  server: {
    url: 'https://narrato-tau.vercel.app',
  },
  ios: {
    backgroundColor: '#0b0d13',
  },
};

export default config;
