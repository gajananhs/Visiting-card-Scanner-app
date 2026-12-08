/*
 * vCard 3.0 writer for the public card page — a port of
 * src/features/vcard/build.ts (escaping per RFC 2426, CRLF line endings,
 * folding at 75 octets without splitting multi-byte characters).
 */
(function (global) {
  'use strict';

  function escapeValue(value) {
    return String(value)
      .replace(/\\/g, '\\\\')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  var encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  function byteLength(s) {
    return encoder ? encoder.encode(s).length : unescape(encodeURIComponent(s)).length;
  }

  function foldLine(line) {
    if (byteLength(line) <= 75) return line;
    var parts = [];
    var current = '';
    var currentBytes = 0;
    Array.from(line).forEach(function (ch) {
      var bytes = byteLength(ch);
      var limit = parts.length === 0 ? 75 : 74;
      if (currentBytes + bytes > limit) {
        parts.push(current);
        current = '';
        currentBytes = 0;
      }
      current += ch;
      currentBytes += bytes;
    });
    if (current) parts.push(current);
    return parts.join('\r\n ');
  }

  var SOCIAL_BASE = {
    linkedin: 'https://www.linkedin.com/in/',
    twitter: 'https://x.com/',
    instagram: 'https://www.instagram.com/',
    facebook: 'https://www.facebook.com/',
  };

  function socialUrl(kind, value) {
    var v = String(value || '').trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}/i.test(v) && v.indexOf('/') >= 0) return 'https://' + v;
    var base = SOCIAL_BASE[kind];
    return base ? base + v.replace(/^@/, '') : v;
  }

  function websiteUrl(value) {
    var v = String(value || '').trim();
    if (!v) return '';
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : 'https://' + v;
  }

  /** fields: the public fields object returned by get_public_card. */
  function buildCardVCard(fields, photoUrl) {
    var f = fields || {};
    var lines = ['BEGIN:VCARD', 'VERSION:3.0'];
    var fullName = String(f.fullName || '').trim();
    var parts = fullName.split(/\s+/).filter(Boolean);
    var last = parts.length > 1 ? parts.pop() : '';
    var first = parts.join(' ');
    lines.push('N:' + [last, first, '', '', ''].map(escapeValue).join(';'));
    lines.push('FN:' + escapeValue(fullName || f.company || 'Contact'));
    if (f.company) lines.push('ORG:' + escapeValue(f.company));
    if (f.designation) lines.push('TITLE:' + escapeValue(f.designation));
    if (f.phone) lines.push('TEL;TYPE=CELL,VOICE:' + escapeValue(f.phone));
    if (f.whatsapp && String(f.whatsapp).replace(/\D/g, '') !== String(f.phone || '').replace(/\D/g, '')) {
      lines.push('TEL;TYPE=CELL,VOICE:' + escapeValue(f.whatsapp));
    }
    if (f.email) lines.push('EMAIL;TYPE=INTERNET,WORK:' + escapeValue(f.email));
    if (f.website) lines.push('URL:' + escapeValue(websiteUrl(f.website)));
    (Array.isArray(f.links) ? f.links : []).forEach(function (l) {
      if (l && l.url) lines.push('URL:' + escapeValue(websiteUrl(l.url)));
    });
    ['linkedin', 'instagram', 'facebook', 'twitter'].forEach(function (kind) {
      var url = socialUrl(kind, f[kind]);
      if (!url) return;
      lines.push('X-SOCIALPROFILE;TYPE=' + kind + ':' + escapeValue(url));
      lines.push('URL;TYPE=' + kind + ':' + escapeValue(url));
    });
    if (f.address) lines.push('ADR;TYPE=WORK:;;' + escapeValue(String(f.address).trim()) + ';;;;');
    if (f.bio) lines.push('NOTE:' + escapeValue(String(f.bio).trim()));
    if (photoUrl) lines.push('PHOTO;VALUE=URI:' + photoUrl);
    lines.push('END:VCARD');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }

  function fileName(name) {
    var base = String(name || '')
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 60);
    return (base || 'contact') + '.vcf';
  }

  global.TesseraVCard = {
    escapeValue: escapeValue,
    foldLine: foldLine,
    socialUrl: socialUrl,
    websiteUrl: websiteUrl,
    buildCardVCard: buildCardVCard,
    fileName: fileName,
  };
})(typeof window !== 'undefined' ? window : globalThis);
