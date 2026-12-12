/*
 * Tessera public card page. Vanilla JS, no build step, no trackers.
 * Fetches a card through the `get_public_card` RPC, which returns only the
 * fields the owner marked public, and renders it with the app's templates.
 * All user data is inserted with textContent / safe attributes — never innerHTML.
 */
(function () {
  'use strict';

  var cfg = window.TESSERA_CONFIG || {};
  var app = document.getElementById('app');
  var SLUG_RE = /^[0-9A-Za-z]{10,32}$/;
  var TEMPLATES = ['minimal', 'split', 'executive', 'classic', 'gradient', 'tech', 'premium', 'minimalist', 'studio'];

  /* ---------------------------------------------------------------- utils */

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') Object.assign(el.style, v);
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

  function svgIcon(name) {
    // Small inline icon set (paths from Lucide, ISC licence).
    var paths = {
      phone:
        'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z',
      mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm18 2-10 7L2 6',
      globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
      pin: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
      chat: 'M7.9 20A9 9 0 1 0 4 16.1L2 22z',
      link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
      user: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6',
    };
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', paths[name] || paths.link);
    svg.appendChild(p);
    return svg;
  }

  function str(v) {
    return typeof v === 'string' ? v.trim() : '';
  }

  /** Only http(s) URLs are ever used as link targets. */
  function safeHttpUrl(value) {
    var url = TesseraVCard.websiteUrl(value);
    try {
      var u = new URL(url);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  function prettyUrl(url) {
    return String(url).replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');
  }

  function initials(name) {
    var parts = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    if (!parts.length) return 'T';
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] || '' : '')).toUpperCase();
  }

  /* --------------------------------------------------------------- colour */

  function parseHex(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    return [0, 2, 4].map(function (i) {
      return parseInt(m[1].slice(i, i + 2), 16);
    });
  }
  function luminance(hex) {
    var rgb = parseHex(hex);
    if (!rgb) return 0;
    var c = rgb.map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var l = [luminance(a), luminance(b)].sort(function (x, y) {
      return y - x;
    });
    return (l[0] + 0.05) / (l[1] + 0.05);
  }
  function readableOn(bg) {
    return contrast(bg, '#FFFFFF') >= contrast(bg, '#14161A') ? '#FFFFFF' : '#14161A';
  }
  function mix(a, b, t) {
    var x = parseHex(a);
    var y = parseHex(b);
    if (!x || !y) return a;
    return (
      '#' +
      x
        .map(function (v, i) {
          return Math.round(v + (y[i] - v) * t)
            .toString(16)
            .padStart(2, '0');
        })
        .join('')
    );
  }
  function legibleAccent(accent, surface) {
    var c = accent;
    var towards = luminance(surface) > 0.5 ? '#000000' : '#FFFFFF';
    for (var i = 0; i < 6 && contrast(c, surface) < 3; i++) c = mix(c, towards, 0.18);
    return c;
  }

  /* ---------------------------------------------------------------- data */

  function readSlug() {
    var m = /\/c\/([^/?#]+)/.exec(location.pathname);
    var s = m ? decodeURIComponent(m[1]) : new URLSearchParams(location.search).get('s');
    return s && SLUG_RE.test(s) ? s : null;
  }

  // Random per-browser token used only to de-duplicate views (one per visitor
  // per day). It identifies nothing about the person and is hashed server-side.
  function visitorToken() {
    var key = 'tessera.visitor';
    try {
      var v = localStorage.getItem(key);
      if (v && /^[A-Za-z0-9_-]{16,64}$/.test(v)) return v;
      var bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      v = Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      localStorage.setItem(key, v);
      return v;
    } catch (e) {
      return null;
    }
  }

  function fetchCard(slug) {
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      return Promise.reject(new Error('config'));
    }
    return fetch(cfg.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/get_public_card', {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseAnonKey,
        Authorization: 'Bearer ' + cfg.supabaseAnonKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(visitorToken() ? { p_slug: slug, p_visitor: visitorToken() } : { p_slug: slug }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    });
  }

  function normalise(raw) {
    var f = (raw && raw.fields) || {};
    var t = (raw && raw.theme) || {};
    var fields = {};
    ['fullName', 'designation', 'company', 'phone', 'whatsapp', 'email', 'website', 'address', 'linkedin', 'instagram', 'facebook', 'twitter', 'bio'].forEach(
      function (k) {
        fields[k] = str(f[k]);
      },
    );
    fields.links = (Array.isArray(f.links) ? f.links : [])
      .map(function (l) {
        return { label: str(l && l.label), url: str(l && l.url) };
      })
      .filter(function (l) {
        return safeHttpUrl(l.url);
      });
    return {
      slug: raw.slug,
      fields: fields,
      theme: {
        templateId: TEMPLATES.indexOf(t.templateId) >= 0 ? t.templateId : 'minimal',
        accentColor: parseHex(t.accentColor) ? t.accentColor : '#0D8A72',
        font: t.font === 'serif' || t.font === 'mono' ? t.font : 'sans',
        align: t.align === 'center' ? 'center' : 'left',
        dark: t.dark === true,
      },
      photoUrl: safeHttpUrl(raw.photoUrl || '') ? raw.photoUrl : null,
      logoUrl: safeHttpUrl(raw.logoUrl || '') ? raw.logoUrl : null,
    };
  }

  /* -------------------------------------------------------------- render */

  function contactLines(f) {
    var lines = [];
    if (f.phone) lines.push({ kind: 'phone', text: f.phone });
    if (f.whatsapp && f.whatsapp.replace(/\D/g, '') !== f.phone.replace(/\D/g, '')) lines.push({ kind: 'chat', text: f.whatsapp });
    if (f.email) lines.push({ kind: 'mail', text: f.email });
    if (f.website) lines.push({ kind: 'globe', text: prettyUrl(f.website) });
    if (f.address) lines.push({ kind: 'pin', text: f.address.replace(/\s*\n\s*/g, ', ') });
    return lines;
  }

  function lineList(lines, max, cls) {
    return h(
      'ul',
      { class: 'c-lines ' + (cls || '') },
      lines.slice(0, max).map(function (l) {
        return h('li', { class: 'c-line' }, [svgIcon(l.kind), h('span', { text: l.text })]);
      }),
    );
  }

  function avatar(card) {
    var wrap = h('div', { class: 'c-avatar' });
    if (card.photoUrl) {
      wrap.appendChild(h('img', { src: card.photoUrl, alt: '', referrerpolicy: 'no-referrer', loading: 'eager' }));
    } else {
      wrap.appendChild(h('span', { text: initials(card.fields.fullName || card.fields.company) }));
    }
    return wrap;
  }

  function logo(card, cls) {
    return card.logoUrl ? h('img', { class: 'c-logo ' + (cls || ''), src: card.logoUrl, alt: card.fields.company ? card.fields.company + ' logo' : 'Logo', referrerpolicy: 'no-referrer' }) : null;
  }

  function identity(f, cls) {
    return h('div', { class: 'c-id ' + (cls || '') }, [
      f.fullName ? h('div', { class: 'c-name', text: f.fullName }) : null,
      f.designation ? h('div', { class: 'c-role', text: f.designation }) : null,
      f.company ? h('div', { class: 'c-company', text: f.company }) : null,
    ]);
  }

  function renderCard(card) {
    var f = card.fields;
    var t = card.theme;
    var lines = contactLines(f);
    var el = h('article', {
      class: ['card', 'card--' + t.templateId, t.dark ? 'is-dark' : '', t.align === 'center' ? 'is-center' : '', 'font-' + t.font].join(' '),
      'aria-label': 'Business card of ' + (f.fullName || f.company || 'contact'),
    });
    var deep = mix(t.accentColor, t.dark ? '#05060A' : '#1A1240', t.dark ? 0.7 : 0.55);
    var surfaces = {
      executive: t.dark ? '#0B0C0E' : '#1B1E24',
      classic: t.dark ? '#17181B' : '#FBF8F2',
      gradient: mix(t.accentColor, deep, 0.5),
      tech: t.dark ? '#0B0F14' : '#F4F6F9',
      premium: mix(t.accentColor, '#06070A', t.dark ? 0.92 : 0.84),
      minimalist: t.dark ? '#111111' : '#F3F2EE',
    };
    var surface = surfaces[t.templateId] || (t.dark ? '#141518' : '#FFFFFF');
    var onSurface = readableOn(surface);
    el.style.setProperty('--surface', surface);
    el.style.setProperty('--deep', deep);
    el.style.setProperty('--c-text', onSurface === '#FFFFFF' ? '#F4F4F1' : '#14161A');
    el.style.setProperty('--c-muted', onSurface === '#FFFFFF' ? '#A9AEB8' : '#5C616B');
    el.style.setProperty('--accent', t.accentColor);
    el.style.setProperty('--on-accent', readableOn(t.accentColor));
    el.style.setProperty('--accent-text', legibleAccent(t.accentColor, surface));
    el.style.setProperty('--avatar-bg', mix(t.accentColor, readableOn(t.accentColor), 0.16));

    var inner;
    switch (t.templateId) {
      case 'executive':
        inner = [
          h('div', { class: 'exec-rule' }),
          h('div', { class: 'c-top' }, [h('div', { class: 'exec-company', text: f.company }), logo(card)]),
          h('div', { class: 'c-bottom' }, [identity({ fullName: f.fullName, designation: f.designation }), lineList(lines, 3, 'align-end')]),
        ];
        break;
      case 'split':
        inner = [
          h('div', { class: 'split-panel' }, [avatar(card), card.logoUrl ? h('div', { class: 'split-logo' }, [logo(card)]) : null]),
          h('div', { class: 'split-body' }, [identity(f), h('div', { class: 'split-rule' }), lineList(lines, 4)]),
        ];
        break;
      case 'studio':
        inner = [
          h('div', { class: 'studio-band' }, [h('span', { class: 'studio-mark', text: initials(f.fullName || f.company), 'aria-hidden': 'true' }), logo(card, 'studio-logo')]),
          avatar(card),
          h('div', { class: 'studio-body' }, [
            identity({ fullName: f.fullName, designation: [f.designation, f.company].filter(Boolean).join(' · ') }),
          ]),
          lineList(lines, 3, 'studio-lines'),
        ];
        break;
      case 'classic':
        inner = [
          h('div', { class: 'classic-frame' }),
          card.logoUrl ? logo(card, 'classic-logo') : h('div', { class: 'classic-mono', text: initials(f.fullName || f.company) }),
          h('div', { class: 'c-name', text: f.fullName }),
          f.designation || f.company ? h('div', { class: 'classic-role', text: [f.designation, f.company].filter(Boolean).join('  ·  ') }) : null,
          h('div', { class: 'classic-rule' }),
          h('div', {
            class: 'classic-contact',
            text: lines
              .filter(function (l) {
                return l.kind !== 'pin';
              })
              .slice(0, 3)
              .map(function (l) {
                return l.text;
              })
              .join('   ·   '),
          }),
        ];
        break;
      case 'gradient':
        inner = [
          h('div', { class: 'c-top' }, [avatar(card), card.logoUrl ? h('div', { class: 'grad-logo' }, [logo(card)]) : null]),
          identity({ fullName: f.fullName, designation: [f.designation, f.company].filter(Boolean).join(' · ') }),
          lineList(lines, 3),
        ];
        break;
      case 'tech':
        inner = [
          h('div', { class: 'tech-brace', text: '{}', 'aria-hidden': 'true' }),
          h('div', { class: 'c-top' }, [
            h('div', { class: 'tech-bar' }, [h('i'), h('i'), h('i'), f.company ? h('span', { class: 'tech-path', text: '~/' + f.company }) : null]),
            logo(card),
          ]),
          h('div', { class: 'c-id' }, [
            f.fullName ? h('div', { class: 'c-name', text: f.fullName }) : null,
            f.designation ? h('div', { class: 'tech-role', text: '> ' + f.designation }) : null,
          ]),
          lineList(lines, 3, 'tech-lines'),
        ];
        break;
      case 'premium':
        inner = [
          h('div', { class: 'prem-corner', 'aria-hidden': 'true' }),
          h('div', { class: 'prem-rule', 'aria-hidden': 'true' }),
          h('div', { class: 'prem-top' }, [avatar(card), logo(card, 'prem-logo')]),
          h('div', { class: 'c-id' }, [
            f.fullName ? h('div', { class: 'c-name', text: f.fullName }) : null,
            f.designation || f.company ? h('div', { class: 'prem-role', text: [f.designation, f.company].filter(Boolean).join('  ·  ') }) : null,
          ]),
          lineList(lines, 3),
        ];
        break;
      case 'minimalist':
        inner = [
          h('div', { class: 'c-top' }, [
            h('div', { class: 'mm-brand' }, [h('i'), f.company ? h('span', { text: f.company }) : null]),
            logo(card),
          ]),
          h('div', { class: 'mm-bottom' }, [
            identity({ fullName: f.fullName, designation: f.designation }),
            h(
              'div',
              { class: 'mm-contact' },
              lines.slice(0, 3).map(function (l) {
                return h('div', { text: l.text });
              }),
            ),
          ]),
        ];
        break;
      default:
        inner = [
          h('div', { class: 'c-top' }, [h('div', { class: 'min-rule' }), logo(card)]),
          identity(f),
          lineList(lines, 3),
        ];
    }
    inner.forEach(function (n) {
      if (n) el.appendChild(n);
    });
    return el;
  }

  function scaleCards() {
    document.querySelectorAll('.card').forEach(function (card) {
      card.style.setProperty('--k', String(card.clientWidth / 340));
    });
  }

  function actionButton(icon, label, sub, href) {
    return h('a', { class: 'action', href: href, rel: 'noopener noreferrer', target: /^https?:/.test(href) ? '_blank' : null }, [
      h('span', { class: 'action-icon' }, [svgIcon(icon)]),
      h('span', { class: 'action-text' }, [h('span', { class: 'action-label', text: label }), sub ? h('span', { class: 'action-sub', text: sub }) : null]),
    ]);
  }

  function isIOS() {
    return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function isMobile() {
    return isIOS() || /Android/i.test(navigator.userAgent);
  }

  function downloadVCard(card) {
    var vcf = TesseraVCard.buildCardVCard(card.fields, card.photoUrl);
    var name = TesseraVCard.fileName(card.fields.fullName || card.fields.company);
    if (isIOS()) {
      // iOS Safari opens a data: vCard straight into the "Add to Contacts" preview.
      location.href = 'data:text/vcard;charset=utf-8,' + encodeURIComponent(vcf);
      return;
    }
    var blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1500);
  }

  function setMeta(card) {
    var f = card.fields;
    var who = f.fullName || f.company || 'Business card';
    var title = who + (cfg.appName ? ' — ' + cfg.appName : '');
    document.title = title;
    var og = document.querySelector('meta[property="og:title"]');
    if (og) og.setAttribute('content', who);
    var desc = document.querySelector('meta[property="og:description"]');
    if (desc) desc.setAttribute('content', [f.designation, f.company].filter(Boolean).join(' · ') || 'Tap to view and save this contact.');
  }

  function renderPage(card) {
    var f = card.fields;
    setMeta(card);
    app.textContent = '';
    var actions = [];
    var digits = function (s) {
      return s.replace(/[^\d+]/g, '');
    };
    if (f.phone) actions.push(actionButton('phone', 'Call', f.phone, 'tel:' + digits(f.phone)));
    if (f.whatsapp || f.phone) actions.push(actionButton('chat', 'WhatsApp', f.whatsapp || f.phone, 'https://wa.me/' + (f.whatsapp || f.phone).replace(/\D/g, '')));
    if (f.email) actions.push(actionButton('mail', 'Email', f.email, 'mailto:' + encodeURIComponent(f.email).replace(/%40/g, '@')));
    var site = f.website ? safeHttpUrl(f.website) : null;
    if (site) actions.push(actionButton('globe', 'Website', prettyUrl(site), site));
    if (f.address) actions.push(actionButton('pin', 'Directions', f.address.replace(/\s*\n\s*/g, ', '), 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(f.address)));
    ['linkedin', 'instagram', 'facebook', 'twitter'].forEach(function (k) {
      var url = f[k] ? safeHttpUrl(TesseraVCard.socialUrl(k, f[k])) : null;
      var labels = { linkedin: 'LinkedIn', instagram: 'Instagram', facebook: 'Facebook', twitter: 'X' };
      if (url) actions.push(actionButton('link', labels[k], prettyUrl(url), url));
    });
    f.links.forEach(function (l) {
      var url = safeHttpUrl(l.url);
      if (url) actions.push(actionButton('link', l.label || prettyUrl(url), l.label ? prettyUrl(url) : null, url));
    });

    var saveBtn = h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { downloadVCard(card); } }, [svgIcon('user'), h('span', { text: 'Save contact' })]);
    var openApp =
      isMobile() && cfg.appScheme
        ? h('a', { class: 'btn btn-ghost', href: cfg.appScheme + '://c/' + encodeURIComponent(card.slug) }, [h('span', { text: 'Open in ' + (cfg.appName || 'the app') })])
        : null;

    app.appendChild(h('div', { class: 'card-stage' }, [renderCard(card)]));
    app.appendChild(h('div', { class: 'cta' }, [saveBtn, openApp]));
    if (f.bio) app.appendChild(h('p', { class: 'bio', text: f.bio }));
    if (actions.length) app.appendChild(h('nav', { class: 'actions', 'aria-label': 'Contact options' }, actions));
    app.appendChild(h('p', { class: 'privacy-note', text: 'Only the details this person chose to make public are shown.' }));
    scaleCards();
  }

  function renderState(title, copy, retry) {
    app.textContent = '';
    app.appendChild(
      h('section', { class: 'state' }, [
        h('div', { class: 'state-mark', 'aria-hidden': 'true' }),
        h('h1', { class: 'state-title', text: title }),
        h('p', { class: 'state-copy', text: copy }),
        retry ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: retry, text: 'Try again' }) : null,
      ]),
    );
    document.title = title;
  }

  function load() {
    var slug = readSlug();
    if (!slug) {
      renderState('Card not found', 'This link looks incomplete. Ask the person to share it again.');
      return;
    }
    fetchCard(slug)
      .then(function (data) {
        if (!data) {
          renderState("This card isn't available", 'Its owner may have turned it off or replaced the link with a new one.');
          return;
        }
        renderPage(normalise(data));
      })
      .catch(function (err) {
        if (err && err.message === 'config') {
          renderState('Card site not configured', 'Set supabaseUrl and supabaseAnonKey in assets/config.js.');
        } else {
          renderState("Couldn't load this card", 'Check your connection and try again.', load);
        }
      });
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(scaleCards).observe(app);
  } else {
    window.addEventListener('resize', scaleCards);
  }
  load();
})();
