import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';

// The App Store app. Its screens are built by `npm run native:build` into
// native/dist and shipped inside the app; it talks to the API on Vercel.
// The bundle id is permanent once the app is uploaded to App Store Connect.
const config: CapacitorConfig = {
  appId: 'app.cartucopia',
  appName: 'Cartucopia',
  webDir: 'native/dist',
  backgroundColor: '#FFF8EE',
  ios: {
    contentInset: 'never',
    backgroundColor: '#FFF8EE',
    scheme: 'Cartucopia',
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#FFF8EE',
      showSpinner: false,
    },
    Keyboard: { resize: KeyboardResize.Native },
  },
};

export default config;
