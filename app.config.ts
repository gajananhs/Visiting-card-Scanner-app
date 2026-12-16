import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Dynamic Expo config.
 *
 * All environment-specific values come from environment variables so that no
 * credentials or project identifiers are hard-coded. See `.env.example` and
 * `docs/BUILD.md`.
 */

/** Display name: Android launcher label, iOS home-screen name, EAS build metadata. */
const APP_NAME = process.env.APP_NAME ?? 'Event Card Scanner by Canares';
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? 'app.tessera.cards';
const SCHEME = process.env.APP_SCHEME ?? 'tessera';

/** One microphone string for every plugin that touches NSMicrophoneUsageDescription (they overwrite each other). */
const MICROPHONE_USAGE = 'Event Card Scanner records voice notes that you attach to contacts.';
const CAMERA_USAGE = 'Event Card Scanner uses the camera to scan business cards and QR codes.';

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
        NSCameraUsageDescription: CAMERA_USAGE,
        NSPhotoLibraryUsageDescription:
          'Event Card Scanner lets you pick photos of business cards, your profile photo and company logo.',
        NSContactsUsageDescription:
          'Event Card Scanner can save scanned contacts to your phone and import contacts you choose.',
        NSMicrophoneUsageDescription: MICROPHONE_USAGE,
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
      // Added by libraries or the template but never used by Tessera.
      blockedPermissions: ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.SYSTEM_ALERT_WINDOW'],
      intentFilters: host
        ? [
            {
              action: 'VIEW',
              autoVerify: true,
              // Card pages and event invitations open in the app when it is installed
              // (verified by the site's /.well-known/assetlinks.json).
              data: [
                { scheme: 'https', host, pathPrefix: '/c/' },
                { scheme: 'https', host, pathPrefix: '/invite/' },
              ],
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
      // No biometric-protected items, so no Face ID usage string.
      ['expo-secure-store', { faceIDPermission: false }],
      'expo-font',
      'expo-localization',
      'expo-web-browser',
      // Clerk (Google sign-in): registers Clerk's Android callback intent filter.
      '@clerk/expo',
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
          cameraPermission: CAMERA_USAGE,
          // Must not be `false`: that deletes the microphone string voice notes need on iOS.
          microphonePermission: MICROPHONE_USAGE,
          recordAudioAndroid: false,
          barcodeScannerEnabled: true,
        },
      ],
      [
        'expo-image-picker',
        {
          photosPermission:
            'Event Card Scanner lets you pick photos of business cards, your profile photo and company logo.',
          cameraPermission: CAMERA_USAGE,
          // Must not be `false`: that blocks RECORD_AUDIO, which voice notes need on Android.
          microphonePermission: MICROPHONE_USAGE,
        },
      ],
      [
        // Used only to save QR code images the user chooses to export.
        'expo-media-library',
        {
          photosPermission:
            'Event Card Scanner lets you pick photos of business cards, your profile photo and company logo.',
          savePhotosPermission: 'Event Card Scanner saves QR code images you choose to your photo library.',
          isAccessMediaLocationEnabled: false,
          granularPermissions: ['photo'],
        },
      ],
      [
        'expo-contacts',
        {
          contactsPermission:
            'Event Card Scanner can save scanned contacts to your phone and import contacts you choose.',
        },
      ],
      [
        'expo-audio',
        {
          microphonePermission: MICROPHONE_USAGE,
          recordAudioAndroid: true,
          // Voice notes play in the foreground only: no background audio mode / media foreground service.
          enableBackgroundPlayback: false,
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
          cameraPermission: CAMERA_USAGE,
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
