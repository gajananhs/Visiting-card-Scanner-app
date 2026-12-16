/*
 * Event invitation page: https://<site>/invite/<token>
 *
 * Opened by people who scanned an event invitation QR code without having
 * Event Card Scanner installed (people who have it are taken straight to the
 * app by Android App Links). It shows what the invitation is for, explains
 * what happens next, and offers the download.
 *
 * Getting the invitation into the app after installation (deferred deep link):
 *  - Google Play: the store link carries `referrer=invite=<token>`; the app
 *    reads it once on first launch through the Play Install Referrer API.
 *  - Direct APK download: the Download button copies the invitation link to
 *    the clipboard (the page says so); the app looks for it once on first
 *    launch after a fresh install.
 *  - Fallback: this page remembers the invitation in this browser, offers an
 *    "Open in the app" button for after installation, and shows the code to
 *    paste into Events → Join event.
 *
 * The page can only *read* a minimal preview through the token-gated
 * `get_public_event_invitation` RPC. Joining happens in the app, after Google
 * sign-in, through `accept_event_invitation`, which checks everything again.
 * All data is inserted with textContent, never innerHTML.
 */
(function () {
  'use strict';

  var cfg = window.TESSERA_CONFIG || {};
  var app = document.getElementById('app');
  var TOKEN_RE = /^[0-9a-f]{64}$/;
  var STORE_KEY = 'ecs.pendingInvite.v1';
  var MAX_AGE_MS = 31 * 24 * 60 * 60 * 1000;
  var APP = 'Event Card Scanner';
  var scheme = /^[a-z][a-z0-9+.-]*$/i.test(cfg.appScheme || '') ? cfg.appScheme : 'tessera';
  var pkg = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/i.test(cfg.appPackage || '') ? cfg.appPackage : 'app.tessera.cards';

  /* ---------------------------------------------------------------- utils */

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  function str(v) {
    return typeof v === 'string' ? v.trim() : '';
  }

  function httpsUrl(u) {
    try {
      var url = new URL(u);
      return url.protocol === 'https:' ? url.href : null;
    } catch (e) {
      return null;
    }
  }

  function isAndroid() {
    return /Android/i.test(navigator.userAgent || '');
  }

  /** Token from /invite/<token> (or ?t=<token> on hosts without rewrites). */
  function readToken() {
    var m = /\/invite\/([0-9a-fA-F]{64})\/?$/.exec(location.pathname);
    var raw = m ? m[1] : new URLSearchParams(location.search).get('t') || '';
    raw = raw.toLowerCase();
    return TOKEN_RE.test(raw) ? raw : null;
  }

  function remember(token) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ token: token, savedAt: Date.now() }));
    } catch (e) {
      /* private mode */
    }
  }

  function forget(token) {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!saved || saved.token === token) localStorage.removeItem(STORE_KEY);
    } catch (e) {
      /* ignore */
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return legacyCopy(text);
        },
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    var ta = h('textarea', { readonly: true, 'aria-hidden': 'true', class: 'offscreen' });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function formatWhen(ev) {
    var start = formatDate(ev.startsOn);
    var end = formatDate(ev.endsOn);
    var dates = start && end && end !== start ? start + ' – ' + end : start || end;
    var times = [str(ev.startTime), str(ev.endTime)].filter(Boolean).join(' – ');
    return [dates, times].filter(Boolean).join(' · ');
  }

  function playUrl(token) {
    var base = httpsUrl(cfg.androidPlayStoreUrl || '');
    if (!base) return null;
    var url = new URL(base);
    // Google Play hands this to the app after install (Play Install Referrer API).
    url.searchParams.set('referrer', 'invite=' + token);
    return url.href;
  }

  function apkUrl() {
    return httpsUrl(cfg.androidApkUrl || '');
  }

  function openAppHref(token) {
    var path = 'invite/' + token + '?via=web';
    if (!isAndroid()) return scheme + '://' + path;
    return (
      'intent://' + path + '#Intent;scheme=' + scheme + ';package=' + pkg +
      ';S.browser_fallback_url=' + encodeURIComponent(location.href) + ';end'
    );
  }

  /* -------------------------------------------------------------- network */

  function fetchPreview(token) {
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) return Promise.reject(new Error('config'));
    return fetch(cfg.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/get_public_event_invitation', {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseAnonKey,
        Authorization: 'Bearer ' + cfg.supabaseAnonKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ p_token: token }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    });
  }

  /* --------------------------------------------------------------- render */

  function brand() {
    return h('div', { class: 'brand' }, [
      h('span', { class: 'brand-mark', 'aria-hidden': 'true' }),
      h('span', null, [APP + ' ', h('span', { class: 'brand-by', text: 'by Canares' })]),
    ]);
  }

  function show(nodes) {
    app.textContent = '';
    app.appendChild(brand());
    nodes.forEach(function (n) {
      if (n) app.appendChild(n);
    });
  }

  var STATES = {
    invalid: ['This invitation link isn’t valid', 'Check that the link is complete, or ask the organizer to send a new invitation.'],
    expired: ['This invitation has expired', 'Ask the organizer to send you a new invitation.'],
    revoked: ['This invitation was withdrawn', 'The organizer revoked this invitation. Ask them for a new one if you should still join.'],
    used_up: ['This invitation has already been used', 'It was for one person only. Ask the organizer for your own invitation.'],
    error: ['We couldn’t load this invitation', 'Check your internet connection and try again.'],
  };

  function renderState(kind, token) {
    var s = STATES[kind] || STATES.invalid;
    show([
      h('section', { class: 'state', 'data-state': kind }, [
        h('div', { class: 'state-mark', 'aria-hidden': 'true' }),
        h('h1', { class: 'state-title', text: s[0] }),
        h('p', { class: 'state-copy', text: s[1] }),
        kind === 'error'
          ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: function () { load(token); } }, ['Try again'])
          : null,
      ]),
    ]);
  }

  function detail(label, value) {
    if (!value) return null;
    return h('div', { class: 'inv-detail' }, [
      h('dt', { text: label }),
      h('dd', { text: value }),
    ]);
  }

  function renderInvite(token, p) {
    var ev = p.event || {};
    var name = str(ev.name) || 'an event';
    var inviter = str(p.inviterName);
    var place = [str(ev.location), str(ev.city)].filter(Boolean).join(', ');
    var organizer = str(ev.organizer);
    var inviteUrl = location.origin + '/invite/' + token;
    var android = isAndroid();
    var play = playUrl(token);
    var apk = apkUrl();
    var downloadHref = play || apk;
    var status = h('p', { class: 'inv-status', role: 'status' });

    function onDownload(e) {
      if (!downloadHref) return;
      e.preventDefault();
      remember(token);
      // Copy the invitation so the app can pick it up after installation.
      copyText(inviteUrl).then(function (copied) {
        status.textContent = copied
          ? 'Invitation copied. After installing, open the app and sign in with Google — it will find your invitation.'
          : 'After installing, come back to this page and tap “Open invitation in the app”.';
        setTimeout(function () {
          location.href = downloadHref;
        }, 350);
      });
    }

    var downloadBlock;
    if (!android) {
      downloadBlock = h('p', { class: 'inv-note', text: APP + ' is available for Android phones. Open this invitation on your Android phone to install the app and join.' });
    } else if (downloadHref) {
      downloadBlock = h('a', { class: 'btn btn-primary btn-download', href: downloadHref, onclick: onDownload, 'data-testid': 'download-app' }, [
        play ? 'Download App on Google Play' : 'Download App',
      ]);
    } else {
      downloadBlock = h('p', { class: 'inv-note', text: 'The download link isn’t available yet. Ask the organizer how to install ' + APP + '.' });
    }

    show([
      h('p', { class: 'inv-eyebrow', text: 'EVENT INVITATION' }),
      h('h1', { class: 'inv-title', text: name }),
      h('p', { class: 'inv-message', text: (inviter || 'The organizer') + ' invited you to join the team for “' + name + '” on ' + APP + '. Scan visiting cards at the event and see every contact the team collects, in one place.' }),
      h('dl', { class: 'inv-details' }, [
        detail('When', formatWhen(ev)),
        detail('Where', place),
        detail('Organizer', organizer || inviter),
        organizer && inviter && organizer !== inviter ? detail('Invited by', inviter) : null,
      ]),
      h('div', { class: 'cta' }, [downloadBlock, status]),
      h('ol', { class: 'inv-steps' }, [
        h('li', { text: 'Download and install ' + APP + '.' }),
        h('li', { text: 'Open the app and sign in with Google.' }),
        h('li', { text: 'You’re added to “' + name + '” automatically and the event opens.' }),
      ]),
      h('p', { class: 'inv-consent', text: 'By continuing with the download and signing in with Google, you join this event. The event team will see your name and the business cards you share with the event — never your other contacts.' }),
      h('section', { class: 'inv-fallback' }, [
        h('h2', { text: 'Already installed the app?' }),
        h('a', { class: 'btn btn-ghost', href: openAppHref(token), onclick: function () { remember(token); }, 'data-testid': 'open-in-app' }, ['Open invitation in the app']),
        h('p', { class: 'inv-note', text: 'Or open the app, go to Events → Join event and paste this code:' }),
        h('div', { class: 'inv-code-row' }, [
          h('code', { class: 'inv-code', text: token }),
          h('button', {
            class: 'btn btn-ghost btn-small',
            type: 'button',
            onclick: function (e) {
              var btn = e.currentTarget;
              copyText(token).then(function (ok) {
                btn.textContent = ok ? 'Copied' : 'Copy failed';
              });
            },
          }, ['Copy code']),
        ]),
      ]),
      p.expiresAt ? h('p', { class: 'privacy-note', text: (p.singleUse ? 'Single-use invitation · ' : '') + 'Valid until ' + formatDate(p.expiresAt) }) : null,
    ]);
    document.title = name + ' — invitation · ' + APP;
  }

  function load(token) {
    fetchPreview(token).then(
      function (p) {
        if (p && p.status === 'valid') {
          remember(token);
          renderInvite(token, p);
        } else {
          forget(token);
          renderState(p && STATES[p.status] ? p.status : 'invalid', token);
        }
      },
      function () {
        renderState('error', token);
      },
    );
  }

  window.ECS_INVITE = { readToken: readToken, playUrl: playUrl, openAppHref: openAppHref, MAX_AGE_MS: MAX_AGE_MS };

  var token = readToken();
  if (!token) renderState('invalid', null);
  else load(token);
})();
