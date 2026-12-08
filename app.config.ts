import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Dynamic Expo config.
 *
 * All environment-specific values come from environment variables so that no
 * credentials or project identifiers are hard-coded. See `.env.example` and
 * `docs/BUILD.md`.
 */

const APP_NAME = process.env.APP_NAME ?? 'Tessera';
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? 'app.tessera.cards';
const SCHEME = process.env.APP_SCHEME ?? 'tessera';

/** Host that serves the public digital-card page, e.g. `cards.example.com`. */
function cardHost(): string | null {
  const raw = process.env.EXPO_PUBLIC_CARD_BASE_URL;
  if (!raw) return null;
  try {
    return new URL(raw).host;
  } catch {
    return null;
  }
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const host = cardHost();

  return {
    ...config,
    name: APP_NAME,
    slug: 'tessera',
    scheme: SCHEME,
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    backgroundColor: '#F6F6F3',
    ios: {
      bundleIdentifier: BUNDLE_ID,
      buildNumber: '1',
      supportsTablet: true,
      associatedDomains: host ? [`applinks:${host}`] : undefined,
      infoPlist: {
        NSCameraUsageDescription:
          'Tessera uses the camera to scan business cards and QR codes.',
        NSPhotoLibraryUsageDescription:
          'Tessera lets you pick photos of business cards, your profile photo and company logo.',
        NSContactsUsageDescription:
          'Tessera can save scanned contacts to your phone and import contacts you choose.',
        NSMicrophoneUsageDescription: 'Tessera records voice notes that you attach to contacts.',
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: BUNDLE_ID,
      versionCode: 1,
      adaptiveIcon: {
        backgroundColor: '#14161A',
        foregroundImage: './assets/android-icon-foreground.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
      permissions: [
        'android.permission.CAMERA',
        'android.permission.READ_CONTACTS',
        'android.permission.WRITE_CONTACTS',
        'android.permission.RECORD_AUDIO',
        'android.permission.POST_NOTIFICATIONS',
        'android.permission.VIBRATE',
      ],
      blockedPermissions: ['android.permission.ACCESS_FINE_LOCATION'],
      intentFilters: host
        ? [
            {
              action: 'VIEW',
              autoVerify: true,
              data: [{ scheme: 'https', host, pathPrefix: '/c/' }],
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ]
        : undefined,
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      'expo-router',
      'expo-sqlite',
      'expo-secure-store',
      'expo-font',
      'expo-localization',
      'expo-web-browser',
      'expo-sharing',
      '@react-native-community/datetimepicker',
      [
        'expo-splash-screen',
        {
          image: './assets/splash-icon.png',
          imageWidth: 120,
          resizeMode: 'contain',
          backgroundColor: '#F6F6F3',
          dark: { image: './assets/splash-icon-dark.png', backgroundColor: '#0E0F11' },
        },
      ],
      [
        'expo-camera',
        {
          cameraPermission: 'Tessera uses the camera to scan business cards and QR codes.',
          microphonePermission: false,
          recordAudioAndroid: false,
          barcodeScannerEnabled: true,
        },
      ],
      [
        'expo-image-picker',
        {
          photosPermission:
            'Tessera lets you pick photos of business cards, your profile photo and company logo.',
          cameraPermission: 'Tessera uses the camera to scan business cards and QR codes.',
          microphonePermission: false,
        },
      ],
      [
        'expo-contacts',
        {
          contactsPermission:
            'Tessera can save scanned contacts to your phone and import contacts you choose.',
        },
      ],
      [
        'expo-audio',
        {
          microphonePermission: 'Tessera records voice notes that you attach to contacts.',
          recordAudioAndroid: true,
        },
      ],
      [
        'expo-notifications',
        {
          icon: './assets/notification-icon.png',
          color: '#0D8A72',
        },
      ],
      [
        'react-native-document-scanner-plugin',
        {
          cameraPermission: 'Tessera uses the camera to scan business cards and QR codes.',
        },
      ],
    ],
    experiments: {
      typedRoutes: false,
    },
    extra: {
      eas: process.env.EAS_PROJECT_ID ? { projectId: process.env.EAS_PROJECT_ID } : undefined,
    },
  };
};
