// Sealed envelopes: AES-256-GCM with a key made from a password that both people know. The password is never sent or kept.
globalThis.korochatCipher = (() => {
  'use strict';
  const T = new TextEncoder(), PRE = 'kc1:', ROUNDS = 600000;
  const RX = /kc1:[A-Za-z0-9+/]{40,}={0,2}(?=\.)/; // the full stop keeps the time that WhatsApp writes after it out
  // In Firefox what crypto answers belongs to the page's world, and cannot be cut from here: it is copied first.
  const own = b => { const x = new Uint8Array(b), y = new Uint8Array(x.length); y.set(x); return y; };
  const b64 = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function key(pass, salt) {
    const k = await crypto.subtle.importKey('raw', T.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:ROUNDS}, k, {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
  }
  return {
    own,
    find: t => { const m = RX.exec(String(t).replace(/\s+/g, '')); return m && m[0]; },
    async seal(text, pass) {
      // Filled up to a multiple of 64, so that the length says little.
      const raw = T.encode(text), size = Math.ceil((raw.length + 2) / 64) * 64, full = new Uint8Array(size);
      full[0] = raw.length >> 8; full[1] = raw.length & 255; full.set(raw, 2);
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const c = own(await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:T.encode(PRE)}, await key(pass, salt), full));
      const out = new Uint8Array(28 + c.length); out.set(salt); out.set(iv, 16); out.set(c, 28);
      return PRE + b64(out) + '.';
    },
    // Null: another password, or it was changed on the way.
    async open(sealed, pass) {
      try {
        const b = un(sealed.slice(PRE.length));
        const p = own(await crypto.subtle.decrypt({name:'AES-GCM', iv:b.slice(16, 28), additionalData:T.encode(PRE)}, await key(pass, b.slice(0, 16)), b.slice(28)));
        return new TextDecoder().decode(p.slice(2, 2 + (p[0] << 8 | p[1])));
      } catch { return null; }
    },
    password() { const A = 'abcdefghjkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint8Array(96)); let s = ''; for (const x of r) if (x < 248 && s.length < 20) s += A[x % 31]; return s.match(/.{5}/g).join('-'); },
  };
})();
