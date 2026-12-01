(function () {
  'use strict';

  var PHONE_LABELS = {
    CELL: 'Mobile',
    WORK: 'Work Phone',
    HOME: 'Home Phone',
    FAX: 'Fax',
    OTHER: 'Phone',
  };

  var EMAIL_LABELS = {
    HOME: 'Personal Email',
    WORK: 'Work Email',
    OTHER: 'Email',
  };

  function b64UrlToBytes(input) {
    var cleaned = String(input || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    var pad = cleaned.length % 4 === 0 ? '' : '='.repeat(4 - (cleaned.length % 4));
    var binary = atob(cleaned + pad);
    var out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }

  function safeHttpUrl(raw) {
    var trimmed = String(raw || '').trim();
    if (!trimmed || /[\r\n\0]/.test(trimmed)) return null;
    try {
      var u = new URL(trimmed);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch (_) {}
    return null;
  }

  function safeLinkUrl(raw) {
    var trimmed = String(raw || '').trim();
    if (!trimmed || /[\r\n\0]/.test(trimmed)) return null;
    try {
      var u = new URL(trimmed);
      if (
        u.protocol === 'https:' ||
        u.protocol === 'http:' ||
        u.protocol === 'mailto:' ||
        u.protocol === 'tel:'
      ) {
        return u.toString();
      }
    } catch (_) {}
    return null;
  }

  function escapeVCard(v) {
    return String(v || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  function normalizePhones(vc) {
    if (!vc) return [];
    if (Array.isArray(vc.phones)) {
      return vc.phones
        .filter(function (p) {
          return p && typeof p.number === 'string' && p.number.trim();
        })
        .map(function (p) {
          return {
            type: PHONE_LABELS[p.type] ? p.type : 'CELL',
            number: p.number.trim().replace(/[\r\n]+/g, ''),
          };
        });
    }
    if (typeof vc.phone === 'string' && vc.phone.trim()) {
      return [{ type: 'CELL', number: vc.phone.trim().replace(/[\r\n]+/g, '') }];
    }
    return [];
  }

  function normalizeEmails(vc) {
    if (!vc) return [];
    if (Array.isArray(vc.emails)) {
      return vc.emails
        .filter(function (e) {
          return e && typeof e.address === 'string' && e.address.trim();
        })
        .map(function (e) {
          return {
            type: EMAIL_LABELS[e.type] ? e.type : 'HOME',
            address: e.address.trim().replace(/[\r\n]+/g, ''),
          };
        });
    }
    if (typeof vc.email === 'string' && vc.email.trim()) {
      return [{ type: 'HOME', address: vc.email.trim().replace(/[\r\n]+/g, '') }];
    }
    return [];
  }

  function encodeVCard(vc) {
    var first = String(vc.firstName || '').trim();
    var last = String(vc.lastName || '').trim();
    var org = String(vc.organization || '').trim();
    var full = [first, last].filter(Boolean).join(' ') || org;
    var lines = ['BEGIN:VCARD', 'VERSION:3.0'];
    lines.push('N:' + escapeVCard(last) + ';' + escapeVCard(first) + ';;;');
    if (full) lines.push('FN:' + escapeVCard(full));
    if (org) lines.push('ORG:' + escapeVCard(org));
    if (String(vc.title || '').trim()) lines.push('TITLE:' + escapeVCard(String(vc.title).trim()));

    normalizePhones(vc).forEach(function (p) {
      if (p.type === 'OTHER') {
        lines.push('TEL:' + p.number);
      } else {
        lines.push('TEL;TYPE=' + p.type + ':' + p.number);
      }
    });

    normalizeEmails(vc).forEach(function (e) {
      if (e.type === 'OTHER') {
        lines.push('EMAIL:' + e.address);
      } else {
        lines.push('EMAIL;TYPE=' + e.type + ':' + e.address);
      }
    });

    var website = safeHttpUrl(vc.url);
    if (website) lines.push('URL:' + website);

    var street = String(vc.street || '').trim();
    var city = String(vc.city || '').trim();
    var state = String(vc.state || '').trim();
    var zip = String(vc.zip || '').trim();
    var country = String(vc.country || '').trim();
    if (street || city || state || zip || country) {
      lines.push(
        'ADR;TYPE=WORK:;;' +
          escapeVCard(street) +
          ';' +
          escapeVCard(city) +
          ';' +
          escapeVCard(state) +
          ';' +
          escapeVCard(zip) +
          ';' +
          escapeVCard(country),
      );
    }

    if (String(vc.note || '').trim()) {
      lines.push('NOTE:' + escapeVCard(String(vc.note).trim()));
    }
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  function addMetaRow(dl, label, text, href, external) {
    var row = document.createElement('div');
    var dt = document.createElement('dt');
    dt.textContent = label;
    var dd = document.createElement('dd');
    if (href) {
      var a = document.createElement('a');
      a.href = href;
      a.textContent = text;
      if (external) a.rel = 'noopener noreferrer';
      dd.appendChild(a);
    } else {
      dd.textContent = text;
    }
    row.appendChild(dt);
    row.appendChild(dd);
    dl.appendChild(row);
  }

  function renderDecrypted(root, record, keyStr) {
    while (root.firstChild) root.removeChild(root.firstChild);

    if (record.kind === 'redirect') {
      var target = safeHttpUrl(record.targetUrl);
      if (!target) {
        renderLocked(root, 'Decrypted redirect target is not a valid http/https URL.');
        return;
      }
      var rTitle = String(record.title || '').trim() || 'Redirecting…';
      document.title = rTitle;
      var h1 = document.createElement('h1');
      h1.textContent = rTitle;
      root.appendChild(h1);

      var p = document.createElement('p');
      p.className = 'subtitle';
      p.textContent = 'Taking you to your destination…';
      root.appendChild(p);

      var btn = document.createElement('a');
      btn.className = 'btn-primary';
      btn.href = target;
      btn.rel = 'noopener noreferrer';
      btn.textContent = 'Continue to ' + target;
      root.appendChild(btn);

      window.location.replace(target);
      return;
    }

    var title = String(record.title || '').trim() || String(record.slug || 'Contact');
    document.title = title;

    var heading = document.createElement('h1');
    heading.textContent = title;
    root.appendChild(heading);

    if (String(record.subtitle || '').trim()) {
      var sub = document.createElement('p');
      sub.className = 'subtitle';
      sub.textContent = String(record.subtitle).trim();
      root.appendChild(sub);
    }

    if (String(record.body || '').trim()) {
      var body = document.createElement('div');
      body.className = 'body-text';
      body.textContent = String(record.body).trim();
      root.appendChild(body);
    }

    if (record.pageType === 'vcard' && record.vcard) {
      var vc = record.vcard;
      var dl = document.createElement('dl');
      dl.className = 'meta-list';

      if (String(vc.organization || '').trim()) {
        addMetaRow(dl, 'Organization', String(vc.organization).trim());
      }
      if (String(vc.title || '').trim()) {
        addMetaRow(dl, 'Role', String(vc.title).trim());
      }

      normalizePhones(vc).forEach(function (p) {
        var cleanTel = p.number.replace(/[\s()-]+/g, '');
        addMetaRow(dl, PHONE_LABELS[p.type] || 'Phone', p.number, 'tel:' + cleanTel, false);
      });

      normalizeEmails(vc).forEach(function (e) {
        addMetaRow(dl, EMAIL_LABELS[e.type] || 'Email', e.address, 'mailto:' + e.address, false);
      });

      var website = safeHttpUrl(vc.url);
      if (website) {
        addMetaRow(dl, 'Website', website, website, true);
      }

      var addrParts = [
        String(vc.street || '').trim(),
        [String(vc.city || '').trim(), String(vc.state || '').trim()].filter(Boolean).join(', '),
        String(vc.zip || '').trim(),
        String(vc.country || '').trim(),
      ].filter(Boolean);
      if (addrParts.length > 0) {
        addMetaRow(dl, 'Address', addrParts.join(' · '));
      }

      if (String(vc.note || '').trim()) {
        addMetaRow(dl, 'Note', String(vc.note).trim());
      }

      if (dl.children.length > 0) {
        root.appendChild(dl);
      }

      var vcfString = encodeVCard(vc);
      var dlBtn = document.createElement('a');
      dlBtn.className = 'btn-primary';
      dlBtn.href = 'data:text/vcard;charset=utf-8,' + encodeURIComponent(vcfString);
      dlBtn.download = (record.slug || 'contact') + '.vcf';
      dlBtn.textContent = 'Save Contact (.vcf)';
      root.appendChild(dlBtn);
    }

    if (Array.isArray(record.links) && record.links.length > 0) {
      var nav = document.createElement('nav');
      nav.className = 'links';
      nav.setAttribute('aria-label', 'Links');
      record.links.forEach(function (l) {
        var safeUrl = safeLinkUrl(l && l.url);
        if (!safeUrl) return;
        var a = document.createElement('a');
        a.className = 'link-btn';
        a.href = safeUrl;
        a.rel = 'noopener noreferrer';
        a.textContent = String((l && l.label) || safeUrl).trim() || safeUrl;
        nav.appendChild(a);
      });
      if (nav.children.length > 0) {
        root.appendChild(nav);
      }
    }

    var footer = document.createElement('footer');
    footer.appendChild(
      document.createTextNode('End-to-end encrypted · Decrypted locally in your browser'),
    );
    var slug = String(record.slug || '').trim();
    if (slug && keyStr) {
      footer.appendChild(document.createTextNode(' · '));
      var editLink = document.createElement('a');
      var kindPrefix = record.kind === 'redirect' ? 'r' : 'p';
      editLink.href =
        '../../?edit=' +
        encodeURIComponent(kindPrefix + '/' + slug) +
        '#' +
        encodeURIComponent(keyStr);
      editLink.textContent = 'Edit page';
      editLink.style.color = '#94a3b8';
      editLink.style.textDecoration = 'none';
      editLink.style.borderBottom = '1px dotted #475569';
      footer.appendChild(editLink);
    }
    root.appendChild(footer);
  }

  function renderLocked(root, message) {
    while (root.firstChild) root.removeChild(root.firstChild);

    var h1 = document.createElement('h1');
    h1.textContent = 'Encrypted QR Page';
    root.appendChild(h1);

    var p = document.createElement('p');
    p.className = 'subtitle';
    p.textContent =
      message || 'This page is encrypted. Scan the physical QR code to open it with its key.';
    root.appendChild(p);

    var box = document.createElement('div');
    box.className = 'unlock-row';

    var input = document.createElement('input');
    input.type = 'password';
    input.placeholder = 'Paste access key (from QR #fragment)';
    input.setAttribute('aria-label', 'Access key');

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-primary';
    btn.textContent = 'Unlock';
    btn.addEventListener('click', function () {
      var raw = input.value.trim();
      var idx = raw.lastIndexOf('#');
      var key = idx !== -1 ? raw.slice(idx + 1).trim() : raw;
      if (!key) return;
      attemptUnlock(root, key);
    });

    box.appendChild(input);
    box.appendChild(btn);
    root.appendChild(box);

    var footer = document.createElement('footer');
    footer.textContent = 'Protected with AES-GCM · Key never sent to servers';
    root.appendChild(footer);
  }

  function attemptUnlock(root, keyStr) {
    var el = document.getElementById('qr-enc');
    if (!el || !el.textContent) {
      renderLocked(root, 'Encrypted payload missing from page.');
      return;
    }

    var envelope;
    try {
      envelope = JSON.parse(el.textContent);
    } catch (_) {
      renderLocked(root, 'Encrypted payload is corrupted.');
      return;
    }

    if (!window.crypto || !window.crypto.subtle) {
      renderLocked(root, 'Web Crypto is unavailable in this browser context (HTTPS required).');
      return;
    }

    var keyBytes;
    var ivBytes;
    var ctBytes;
    try {
      keyBytes = b64UrlToBytes(keyStr);
      ivBytes = b64UrlToBytes(envelope.iv);
      ctBytes = b64UrlToBytes(envelope.ct);
    } catch (_) {
      renderLocked(root, 'Invalid access key format.');
      return;
    }

    if (keyBytes.byteLength !== 16) {
      renderLocked(root, 'Invalid access key — please scan the QR code again.');
      return;
    }

    window.crypto.subtle
      .importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt'])
      .then(function (cryptoKey) {
        return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBytes }, cryptoKey, ctBytes);
      })
      .then(function (plainBuf) {
        var text = new TextDecoder().decode(plainBuf);
        var record = JSON.parse(text);
        renderDecrypted(root, record, keyStr);
      })
      .catch(function () {
        renderLocked(root, 'Unable to decrypt — the access key may be incorrect or incomplete.');
      });
  }

  function init() {
    var root = document.getElementById('app-card');
    if (!root) return;
    var key = String(window.location.hash || '').replace(/^#/, '').trim();
    if (!key) {
      renderLocked(root);
      return;
    }
    attemptUnlock(root, key);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
