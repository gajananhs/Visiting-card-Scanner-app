// Browser test of the event invitation page (web-card/invite.html) against a
// stubbed Supabase RPC. Builds two copies of the site (Google Play link, direct
// APK link) into a temp folder and serves them from their _expo/routes.json the
// way EAS Hosting does. Needs Playwright with Chromium:
//   node web-card/scripts/invite.e2e.cjs
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium, devices } = require('playwright');

const TOKEN = 'ab'.repeat(32);
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'web-invite-'));
const SHOTS = path.join(SITE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
fs.cpSync(path.resolve(__dirname, '..'), path.join(SITE, 'site'), {
  recursive: true,
  filter: (p) => !p.includes(`${path.sep}dist`),
});
const fakeAnon = `x.${Buffer.from('{"role":"anon"}').toString('base64url')}.y`;
for (const [variant, extra] of [
  ['dist-play', { TESSERA_ANDROID_PLAY_URL: 'https://play.google.com/store/apps/details?id=app.tessera.cards' }],
  ['dist-apk', { TESSERA_ANDROID_APK_URL: 'https://downloads.example/app.apk' }],
]) {
  execFileSync(process.execPath, [path.join(SITE, 'site/scripts/build.mjs')], {
    env: { ...process.env, TESSERA_SUPABASE_URL: 'https://stub.supabase.co', TESSERA_SUPABASE_ANON_KEY: fakeAnon, ...extra },
    stdio: 'ignore',
  });
  fs.renameSync(path.join(SITE, 'site/dist'), path.join(SITE, variant));
}

function serve(dist) {
  const routes = JSON.parse(fs.readFileSync(path.join(dist, 'server/_expo/routes.json'), 'utf8'));
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const asset = path.join(dist, 'client', url.pathname);
    if (url.pathname !== '/' && asset.startsWith(path.join(dist, 'client')) && fs.existsSync(asset) && fs.statSync(asset).isFile()) {
      res.writeHead(200, { 'Content-Type': asset.endsWith('.js') ? 'text/javascript' : asset.endsWith('.css') ? 'text/css' : 'application/octet-stream' });
      return fs.createReadStream(asset).pipe(res);
    }
    const route = routes.htmlRoutes.find((r) => new RegExp(r.namedRegex).test(url.pathname));
    const file = route ? route.file : '+not-found.html';
    const headers = { 'Content-Type': 'text/html', ...routes.headers };
    for (const ph of routes.pageHeaders) if (new RegExp(ph.namedRegex).test(url.pathname)) Object.assign(headers, ph.headers);
    res.writeHead(route ? 200 : 404, headers);
    fs.createReadStream(path.join(dist, 'server', file)).pipe(res);
  });
}

const PREVIEWS = {
  valid: {
    status: 'valid', expiresAt: '2027-01-27T10:00:00Z', singleUse: false, inviterName: 'Asha Rao',
    event: { name: 'Expo 2027 <script>alert(1)</script>', location: 'Hall 4, BIEC', city: 'Bengaluru', startsOn: '2027-01-20T06:30:00.000Z', endsOn: '2027-01-22T06:30:00.000Z', startTime: '09:30', endTime: '18:00', organizer: 'Canares' },
  },
};

let failures = 0;
function check(cond, what) {
  if (cond) console.log('  ok  ', what);
  else { failures++; console.log('  FAIL', what); }
}

async function withPage(browser, base, opts, status, fn) {
  const ctx = await browser.newContext({ ...opts, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const rpcCalls = [];
  await page.route('https://stub.supabase.co/**', async (route) => {
    const body = route.request().postDataJSON();
    rpcCalls.push({ url: route.request().url(), body, headers: route.request().headers() });
    if (status === 'network') return route.abort();
    const payload = status === 'valid' ? PREVIEWS.valid : { status };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(payload) });
  });
  const navigations = [];
  await page.route('https://play.google.com/**', (r) => { navigations.push(r.request().url()); r.fulfill({ status: 200, body: 'play' }); });
  await page.route('https://downloads.example/**', (r) => { navigations.push(r.request().url()); r.fulfill({ status: 200, body: 'apk' }); });
  try {
    await fn(page, rpcCalls, navigations, ctx);
  } finally {
    await ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  const android = devices['Pixel 7'];
  const small = { ...devices['Galaxy S5'] };
  const iphone = devices['iPhone 13'];

  const play = serve(path.join(SITE, 'dist-play')).listen(4801);
  const apk = serve(path.join(SITE, 'dist-apk')).listen(4802);
  const P = 'http://127.0.0.1:4801';
  const A = 'http://127.0.0.1:4802';

  console.log('Valid invitation, Android, Google Play configured');
  await withPage(browser, P, android, 'valid', async (page, calls, navs) => {
    const res = await page.goto(`${P}/invite/${TOKEN}`);
    check(res.status() === 200, 'route /invite/<token> serves the page');
    check(res.headers()['x-robots-tag'] === 'noindex, nofollow, noarchive', 'noindex header');
    check(res.headers()['cache-control'] === 'no-store', 'no-store header');
    check(res.headers()['referrer-policy'] === 'no-referrer', 'no-referrer header');
    await page.waitForSelector('.inv-title');
    check((await page.textContent('.inv-title')) === PREVIEWS.valid.event.name, 'event name shown as text (no HTML injection)');
    check((await page.$$('script')).length === 2, 'no injected script elements');
    const text = await page.textContent('main');
    check(/Asha Rao invited you/.test(text), 'invitation message with inviter');
    check(/Hall 4, BIEC, Bengaluru/.test(text), 'location');
    check(/January 20, 2027/.test(text) && /January 22, 2027/.test(text) && /09:30 – 18:00/.test(text), 'date range and time');
    check(/Canares/.test(text), 'organizer');
    check(/signing in with Google, you join this event/i.test(text), 'explains that download + sign-in joins');
    check(/Event Card Scanner/.test(await page.textContent('.brand')), 'branding');
    check(calls.length === 1 && /get_public_event_invitation$/.test(calls[0].url) && calls[0].body.p_token === TOKEN, 'calls the public preview RPC with the token');
    check(!('referer' in calls[0].headers), 'RPC request sends no Referer');
    const href = await page.getAttribute('[data-testid=download-app]', 'href');
    const u = new URL(href);
    check(u.host === 'play.google.com' && u.searchParams.get('id') === 'app.tessera.cards', 'download goes to Play listing');
    check(u.searchParams.get('referrer') === `invite=${TOKEN}`, 'Play link carries the invite as install referrer');
    const open = await page.getAttribute('[data-testid=open-in-app]', 'href');
    check(open.startsWith(`intent://invite/${TOKEN}?via=web#Intent;scheme=tessera;package=app.tessera.cards;S.browser_fallback_url=`), 'Open-in-app uses an Android intent link with fallback');
    check(/Copy code/.test(text) && text.includes(TOKEN), 'shows the code to paste');
    check(JSON.parse(await page.evaluate(() => localStorage.getItem('ecs.pendingInvite.v1'))).token === TOKEN, 'remembers the invitation in this browser');
    await page.screenshot({ path: path.join(SHOTS, 'invite-android.png'), fullPage: true });
    await page.click('[data-testid=download-app]');
    await page.waitForTimeout(800);
    check(navs.some((n) => n.includes('play.google.com') && n.includes('referrer=invite%3D' + TOKEN)), 'tapping Download opens Play with the referrer');
  });

  console.log('Valid invitation, Android, direct APK (not on Play yet)');
  await withPage(browser, A, android, 'valid', async (page, calls, navs) => {
    await page.goto(`${A}/invite/${TOKEN}`);
    await page.waitForSelector('[data-testid=download-app]');
    check((await page.getAttribute('[data-testid=download-app]', 'href')) === 'https://downloads.example/app.apk', 'download goes to the approved APK');
    await page.click('[data-testid=download-app]');
    await page.waitForTimeout(800);
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    check(clip === `${A}/invite/${TOKEN}`, 'Download copies the invitation link for the app to find');
    check(navs.includes('https://downloads.example/app.apk'), 'then starts the APK download');
  });

  console.log('Small Android screen');
  await withPage(browser, P, small, 'valid', async (page) => {
    await page.goto(`${P}/invite/${TOKEN}`);
    await page.waitForSelector('.inv-title');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(!overflow, 'no horizontal overflow at 360px');
    await page.screenshot({ path: path.join(SHOTS, 'invite-small.png'), fullPage: true });
  });

  console.log('iPhone');
  await withPage(browser, P, iphone, 'valid', async (page) => {
    await page.goto(`${P}/invite/${TOKEN}`);
    await page.waitForSelector('.inv-title');
    check(/available for Android phones/.test(await page.textContent('main')), 'explains Android only');
    check((await page.$('[data-testid=download-app]')) === null, 'no Android download on iPhone');
  });

  for (const status of ['expired', 'revoked', 'used_up', 'invalid']) {
    console.log(`State: ${status}`);
    await withPage(browser, P, android, status, async (page) => {
      await page.evaluate(() => 0);
      await page.goto(`${P}/`);
      await page.evaluate((t) => localStorage.setItem('ecs.pendingInvite.v1', JSON.stringify({ token: t, savedAt: Date.now() })), TOKEN);
      await page.goto(`${P}/invite/${TOKEN}`);
      await page.waitForSelector(`[data-state=${status}]`);
      const text = await page.textContent('main');
      check(!/Expo 2027|Bengaluru|Asha/.test(text), `${status}: reveals no event details`);
      check((await page.$('[data-testid=download-app]')) === null, `${status}: no join/download offer`);
      check((await page.evaluate(() => localStorage.getItem('ecs.pendingInvite.v1'))) === null, `${status}: forgets the stored invitation`);
      if (status === 'expired') await page.screenshot({ path: path.join(SHOTS, 'invite-expired.png') });
    });
  }

  console.log('Malformed token never calls the server');
  await withPage(browser, P, android, 'valid', async (page, calls) => {
    await page.goto(`${P}/invite.html?t=not-a-token`);
    await page.waitForSelector('[data-state=invalid]');
    check(calls.length === 0, 'no RPC for a malformed token');
  });

  console.log('Network error offers retry');
  await withPage(browser, P, android, 'network', async (page) => {
    await page.goto(`${P}/invite/${TOKEN}`);
    await page.waitForSelector('[data-state=error]');
    check(/Try again/.test(await page.textContent('main')), 'retry button');
  });

  console.log('Interrupted: home page resumes a remembered invitation');
  await withPage(browser, P, android, 'valid', async (page) => {
    await page.goto(`${P}/invite/${TOKEN}`);
    await page.waitForSelector('.inv-title');
    await page.goto(`${P}/`);
    const link = await page.$('.inv-resume');
    check(link !== null && (await link.getAttribute('href')) === `/invite/${TOKEN}`, 'home page links back to the invitation');
  });

  console.log('Card pages still work');
  await withPage(browser, P, android, 'valid', async (page) => {
    const res = await page.goto(`${P}/c/AbCdEf1234567x`);
    check(res.status() === 200 && res.headers()['x-robots-tag'] === 'noindex, nofollow, noarchive', 'card route unchanged');
  });

  play.close();
  apk.close();
  await browser.close();
  console.log(`Screenshots: ${SHOTS}`);
  console.log(failures ? `${failures} FAILED` : 'ALL INVITE PAGE CHECKS PASSED');
  process.exit(failures ? 1 : 0);
})();
