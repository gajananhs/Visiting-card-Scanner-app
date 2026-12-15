# Building Tessera for Android and iOS

Tessera uses **Continuous Native Generation**: `ios/` and `android/` are not committed. `npx expo prebuild` or EAS generates them from `app.config.ts` and the config plugins. Don't edit native folders by hand; change `app.config.ts` instead.

## Expo Go is not supported

These features use native modules that Expo Go doesn't include:

| Feature | Module |
| --- | --- |
| On-device OCR | `@react-native-ml-kit/text-recognition` (Google ML Kit Text Recognition v2) |
| Auto-crop document scanner | `react-native-document-scanner-plugin` (VisionKit / ML Kit Document Scanner) |

Use a **development build** instead. It behaves like Expo Go (fast refresh, dev menu) but contains Tessera's native code.

## Environment variables

Copy `.env.example` to `.env.local` for local builds, or define the variables per environment in EAS (`eas env:create`). Nothing secret goes in the app.

| Variable | Required | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | for cloud features | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | for cloud features | anon / publishable key (public by design; RLS protects data). **Never** the service role key. |
| `EXPO_PUBLIC_CARD_BASE_URL` | for link QR codes | where `web-card/` is deployed, e.g. `https://cards.example.com`. Also turns on iOS Universal Links and Android App Links for that host. |
| `EXPO_PUBLIC_SUPPORT_EMAIL` | optional | shown in Profile → Contact support |
| `APP_NAME`, `APP_BUNDLE_ID`, `APP_SCHEME` | optional | defaults: `Tessera`, `app.tessera.cards`, `tessera` |
| `EAS_PROJECT_ID` | for EAS / push | written to `extra.eas.projectId` |

Google sign-in (Clerk) is required; without the Clerk and Supabase variables the app stays on the sign-in screen. Without `EXPO_PUBLIC_CARD_BASE_URL`, digital cards share an offline vCard QR instead of a link QR.

## Local development builds

```bash
npm install
npx expo run:android          # Android Studio SDK + an emulator or a USB device
npx expo run:ios              # macOS with a current Xcode; simulator or device
npm start                     # later: start Metro for the installed dev build
```

The camera, document scanner and ML Kit work best on a **physical device**. The iOS simulator has no camera, but you can test OCR there by importing a card photo from the gallery.

## EAS builds (cloud: no local Xcode or Android Studio needed)

```bash
npx eas-cli@latest login
npx eas-cli@latest init                       # creates the project; set EAS_PROJECT_ID
npx eas-cli@latest build --profile development --platform android
```

| Profile | Use | Android | iOS |
| --- | --- | --- | --- |
| `development` | dev client on devices | APK | internal distribution (register devices with `eas device:create`) |
| `development-simulator` | dev client on the iOS simulator | — | simulator build |
| `preview` | testers / QA | APK (sideload) | internal distribution (ad hoc) |
| `production` | stores | AAB (Play Store), auto-incremented versionCode | App Store build, auto-incremented buildNumber |
| `production-apk` | installing a release build directly on Android phones | APK (internal distribution) | — |

The npm scripts wrap these: `build:android:dev`, `build:android:apk`, `build:android:aab`, `build:ios:dev`, `build:ios:prod`.

To build the Android development APK with EAS and install it on a phone, export your project ID so `app.config.ts` can read it, then run the build. Do not commit the ID as a hardcoded value:

```bash
EAS_PROJECT_ID=<project-id> npx eas-cli@latest build --platform android --profile development
```

### Android release

1. `npx eas-cli@latest build --profile production --platform android` generates and keeps the upload keystore unless you supply one.
2. Create the app in Google Play Console (package `app.tessera.cards` or your `APP_BUNDLE_ID`), then upload the AAB or run `eas submit --platform android`.
3. **Data safety form:** contacts, photos and audio are user content. They stay on the device unless the user signs in, and then go only to your Supabase project. No ads and no analytics SDKs.
4. App Links: put the release signing certificate's SHA-256 (Play Console → App integrity) in `web-card/.well-known/assetlinks.json`, then deploy the site.

### iOS release

1. You need an Apple Developer account. Run `npx eas-cli@latest build --profile production --platform ios`; EAS creates the certificates and provisioning profiles.
2. `eas submit --platform ios` uploads to App Store Connect / TestFlight.
3. Universal Links: put your Team ID in `web-card/.well-known/apple-app-site-association` (`<TEAMID>.app.tessera.cards`), deploy the site and set `EXPO_PUBLIC_CARD_BASE_URL` so the `applinks:` entitlement is added.
4. `ITSAppUsesNonExemptEncryption` is `false`. The app uses HTTPS, plus AES (the `aes-js` library) to encrypt the Supabase session on the device; the key is kept in the iOS Keychain or Android Keystore through SecureStore. Encrypting the user's own data for authentication is normally exempt from export documentation, but confirm this for your own situation before you submit.

## Permissions

| Permission | Why | Where it's configured |
| --- | --- | --- |
| Camera | scan cards and QR codes | `expo-camera`, `expo-image-picker`, document scanner plugins, `NSCameraUsageDescription` |
| Photos | import a card photo; card photo and logo | `expo-image-picker`, `NSPhotoLibraryUsageDescription` |
| Microphone | voice notes | `expo-audio` (`RECORD_AUDIO`, `NSMicrophoneUsageDescription`). All plugins share one microphone string, because a plugin set to `microphonePermission: false` would delete it. |
| Contacts | save a contact to the phone; import from the phone | `expo-contacts` |
| Notifications | follow-up reminders | `expo-notifications` (Android 13+ `POST_NOTIFICATIONS`) |

Blocked on purpose: `ACCESS_FINE_LOCATION`, `SYSTEM_ALERT_WINDOW` (release builds), background audio and the media-playback foreground service (voice notes play only in the foreground), and Face ID (no biometric-protected items).

Each permission is requested in context (first scan, first voice note, …). Settings → Privacy shows its current status.

## Deep links

| Link | Opens |
| --- | --- |
| `tessera://c/<slug>` | received card screen (`src/app/c/[slug].tsx`) |
| `https://<card host>/c/<slug>` | same, through Universal Links / App Links when the app is installed. Otherwise the browser shows the public page. |
| `tessera://auth/callback?code=…` | Google sign-in redirect (Supabase PKCE code) |

## Validating without a device

These run in CI or any Linux machine. They don't replace testing on a device.

```bash
npm run typecheck && npm run lint && npm test
CI=1 npx expo prebuild --no-install --clean   # inspect generated native config, then delete ios/ android/
npx expo export --platform android --platform ios --output-dir dist   # full JS bundle for both platforms
npx expo-doctor
```
