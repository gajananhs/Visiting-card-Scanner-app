/*
 * Public configuration for the Tessera card website.
 *
 * - supabaseUrl:     your project URL, e.g. https://abcdefgh.supabase.co
 * - supabaseAnonKey: the project's *anon* (public) key. It is designed to be
 *                    public: row-level security limits it to the
 *                    `get_public_card` function, which only returns fields the
 *                    card owner marked public. NEVER put the service_role key here.
 * - appScheme:       custom URL scheme of the mobile app (APP_SCHEME in the app config).
 * - appPackage:      Android package name (for the invitation page's "Open in the app").
 * - iosAppStoreUrl / androidPlayStoreUrl: optional install links. The Play link gets
 *                    `referrer=invite=<token>` added so the app finds the invitation.
 * - androidApkUrl:   download link of an APPROVED production APK, shown while the app
 *                    is not on Google Play. Never a development build.
 */
window.TESSERA_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  appName: 'Tessera',
  appScheme: 'tessera',
  appPackage: 'app.tessera.cards',
  iosAppStoreUrl: '',
  androidPlayStoreUrl: '',
  androidApkUrl: '',
};
