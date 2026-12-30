// The overlay on WhatsApp Web: the lock, what is hidden, the panel and the skins. It never reads or sends a message.
(() => {
  'use strict';
  if (window.top !== window) return;
  const io = globalThis.korochatIO; // storage and the agent: see io-extension.js and io-script.js
  const root = document.documentElement;
  const NORMAL = {skin:'station', idle:60, tab:false, start:true, names:false, photos:false, previews:false, messages:false, media:false, writing:false, hover:true, title:true,
    camera:false, mic:false, location:true, notify:true, rtc:false, clip:false, screen:true, links:true, key:''};
  const PRESETS = {
    calm:['Tranquilo', {idle:300, tab:false, names:false, photos:false, previews:false, messages:false, media:false, writing:false, camera:false, mic:false, location:true, notify:false, rtc:false, clip:false, screen:false, links:true, title:false}],
    street:['En público', {idle:30, tab:false, names:true, photos:true, previews:true, messages:false, media:true, writing:false, camera:false, mic:false, location:true, notify:true, rtc:false, clip:false, screen:true, links:true, title:true}],
    vault:['Máximo', {idle:15, tab:true, names:true, photos:true, previews:true, messages:true, media:true, writing:true, camera:true, mic:true, location:true, notify:true, rtc:true, clip:true, screen:true, links:true, title:true}],
  };
  const SKINS = [['station', 'Estación'], ['none', 'WhatsApp original']];
  const GROUPS = [
    ['Difuminar', [['names', 'Nombres'], ['photos', 'Fotos de perfil'], ['previews', 'Último mensaje de la lista'], ['messages', 'Mensajes'], ['media', 'Fotos y videos'], ['writing', 'Lo que escribo'], ['hover', 'Mostrar al pasar el ratón']]],
    ['Permisos cerrados para WhatsApp', [['camera', 'Cámara'], ['mic', 'Micrófono y notas de voz'], ['rtc', 'Llamadas (ocultan tu dirección IP)'], ['screen', 'Compartir pantalla'], ['location', 'Ubicación'], ['clip', 'Leer el portapapeles']]],
    ['Discreción', [['notify', 'Avisos sin nombre ni texto'], ['title', 'Título de la pestaña neutro'], ['links', 'Limpiar rastreo y preguntar antes de abrir enlaces']]],
  ];
  const BLOCKED = {camera:'la cámara', mic:'el micrófono', location:'la ubicación', rtc:'una llamada', clip:'leer el portapapeles', screen:'compartir pantalla'};
  let S = {...NORMAL}, ready = false, locked = true, used = Date.now(), able = false, asking = 0, id = '', stop = null;

  /* ---------- the layer ---------- */
  root.classList.add('koro-shut'); // before anything is painted
  const host = document.createElement('div'); host.id = 'korochat';
  const sh = host.attachShadow({mode:'closed'});
  sh.innerHTML = `<style>${io.css('panel')}</style><div id="w"><button id="tab" title="korochat">K</button><div id="strip"><b>korochat</b><span id="state"></span><button id="lock">Bloquear</button></div>
    <div id="panel" hidden></div><div id="note" hidden></div>
    <div id="gate"><div id="tape"></div><div id="gcard"><i id="badge"></i><h1>Acceso restringido</h1><p id="gt">Comprobando…</p><form id="gf" hidden><input id="pin" type="password" placeholder="PIN de respaldo" autocomplete="off"><button>Abrir</button></form><button id="usepin" hidden>Usar el PIN de respaldo</button><p id="ge"></p></div></div></div>`;
  const $ = i => sh.getElementById(i);
  const attach = () => { if (host.parentNode !== root) root.append(host); };
  attach(); new MutationObserver(attach).observe(root, {childList:true}); // WhatsApp redraws a lot
  let nt; const note = (t, ms = 5000) => { $('note').textContent = t; $('note').hidden = false; clearTimeout(nt); nt = setTimeout(() => $('note').hidden = true, ms); };

  function apply() {
    root.dataset.koroSkin = S.skin; $('w').dataset.skin = S.skin;
    for (const k of ['names', 'photos', 'previews', 'messages', 'media', 'writing', 'hover']) root.classList.toggle('koro-' + k, !!S[k]);
    document.dispatchEvent(new CustomEvent('korochat-rules', {detail:JSON.stringify(S)}));
    $('state').textContent = !able ? 'Sin bloqueo: vincula un teléfono en korochat' : S.idle ? `Se bloquea a los ${S.idle < 60 ? S.idle + ' s' : S.idle / 60 + ' min'}` : 'Bloqueo automático apagado';
  }
  const save = o => { S = {...S, ...o}; io.save(S); apply(); };

  /* ---------- lock ---------- */
  function shut() { locked = true; root.classList.add('koro-shut'); $('w').classList.add('shut'); panel(false); }
  function lock() {
    if (!able || locked) return;
    shut();
    document.activeElement?.blur?.(); document.querySelectorAll('video,audio').forEach(m => m.pause()); getSelection()?.removeAllRanges();
    gate();
  }
  function open() { locked = false; asking++; id = ''; used = Date.now(); root.classList.remove('koro-shut'); $('w').classList.remove('shut'); $('gf').hidden = true; $('pin').value = $('ge').textContent = ''; }
  async function gate() {
    const me = ++asking;
    while (locked && me === asking) {
      const s = await io.ask('status', {});
      if (me !== asking) return;
      if (s.error) {
        $('gt').textContent = s.error === 'key' ? 'Falta conectar esta pestaña con korochat: pega aquí la clave que está en korochat, Bloqueo, «Clave para WhatsApp Web».' : 'No encuentro a korochat en este computador. Ábrelo y espera un momento.';
        if (s.error === 'key') { $('gf').hidden = false; $('pin').placeholder = 'Clave'; $('gf').dataset.key = 1; }
        // Never locked before on this computer: there is nothing to guard yet, and it must not shut the user out.
        if (!S.armed) { able = false; if (s.error !== 'key') { open(); apply(); note('Sin korochat abierto no hay bloqueo.'); return; } open(); apply(); note('Falta la clave de korochat: pulsa K para ponerla.', 9000); return; }
        await new Promise(r => setTimeout(r, 2500)); continue;
      }
      delete $('gf').dataset.key; $('pin').placeholder = 'PIN de respaldo';
      able = s.set; if (S.armed !== able) save({armed:able}); apply();
      if (!able) return open();
      $('gt').textContent = !s.phones ? 'Escribe tu PIN para abrir.' : s.here ? 'Tu teléfono está conectado: confirma con tu huella.' : 'Abre korochat en tu teléfono, en este mismo Wi-Fi, y confirma con tu huella.';
      if (!s.phones) $('gf').hidden = false;
      $('usepin').hidden = !s.pin || !$('gf').hidden;
      if (!id) id = (await io.ask('ask', {})).id || '';
      const w = await io.ask('wait', {id});
      if (me !== asking) return;
      if (w.state === 'open') return open();
      if (w.state !== 'waiting') { id = ''; await new Promise(r => setTimeout(r, 400)); }
    }
  }
  $('usepin').onclick = () => { $('gf').hidden = false; $('usepin').hidden = true; $('pin').focus(); };
  $('gf').onsubmit = async e => {
    e.preventDefault(); const v = $('pin').value.trim(); $('pin').value = '';
    if ($('gf').dataset.key) { save({key:v}); $('gf').hidden = true; return gate(); }
    const r = await io.ask('pin', {id, pin:v});
    if (r.open) open(); else $('ge').textContent = r.wait ? `Espera ${r.wait} segundos.` : 'Ese no es el PIN.';
  };
  async function watch() { // "lock now" from the phone
    let seen = null;
    for (;;) { const r = await io.ask('watch', {locked:seen ?? 0}); if (r.error) { await new Promise(r => setTimeout(r, 5000)); continue; } if (seen !== null && r.locked !== seen) lock(); seen = r.locked; }
  }
  const mine = e => e.composedPath().includes(host);
  for (const n of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'paste', 'copy', 'cut', 'drop', 'dragover', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'pointerdown', 'touchstart'])
    addEventListener(n, e => {
      if (n === 'keydown' && e.altKey && e.shiftKey && e.code === 'KeyL') { e.preventDefault(); e.stopImmediatePropagation(); return lock(); }
      if (locked) { if (!mine(e)) { e.preventDefault(); e.stopImmediatePropagation(); } } else used = Date.now();
    }, {capture:true, passive:false});
  addEventListener('mousemove', () => { if (!locked) used = Date.now(); }, {capture:true, passive:true});
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.tab) lock(); });
  setInterval(() => { if (!locked && S.idle && Date.now() - used >= S.idle * 1000) lock(); if (locked && document.activeElement && document.activeElement !== document.body && document.activeElement !== host) document.activeElement.blur(); neutral(); }, 500);
  function neutral() { const t = S.title || locked ? 'WhatsApp' : null; if (t && document.title !== t) document.title = t; }

  /* ---------- links ---------- */
  const TRACK = /^(utm_\w+|fbclid|gclid|igsh|igshid|si|mc_eid|ref_src|yclid|msclkid|_hsenc|_hsmi|vero_id)$/i;
  function clean(h) { const u = new URL(h); u.search = u.search.slice(1).split('&').filter(p => p && !TRACK.test(p.split('=')[0])).join('&'); return u; }
  addEventListener('click', e => {
    const a = S.links && !locked && e.composedPath().find(n => n.tagName === 'A' && /^https?:/.test(n.href || ''));
    if (!a || mine(e) || /(^|\.)whatsapp\.(com|net)$/.test(a.hostname)) return;
    e.preventDefault(); e.stopImmediatePropagation(); const u = clean(a.href); // stopped first: whatever fails after this opens nothing
    $('panel').innerHTML = '<h2>¿Abrir este enlace?</h2><p class="host"></p><p class="full"></p><div class="opts"><button data-go>Abrir</button><button data-close>Cancelar</button></div>';
    // The real name, as the browser will use it: imitated letters show as xn--.
    $('panel').querySelector('.host').textContent = u.hostname; $('panel').querySelector('.full').textContent = u.href; $('panel').hidden = false;
    $('panel').querySelector('[data-go]').onclick = () => { panel(false); window.open(u.href, '_blank', 'noopener,noreferrer'); };
  }, true);
  document.addEventListener('korochat-blocked', e => { if (BLOCKED[e.detail]) note(`WhatsApp pidió ${BLOCKED[e.detail]}: está cerrado. Puedes abrirlo en el panel (K).`); });

  /* ---------- panel ---------- */
  function panel(on) {
    $('panel').hidden = !on; if (!on) return;
    const sw = ([k, t]) => `<label><input type="checkbox" data-k="${k}" ${S[k] ? 'checked' : ''}><span>${t}</span><button data-help="${k}" title="Para qué sirve">?</button></label>`;
    const now = Object.entries(PRESETS).find(([, [, p]]) => Object.keys(p).every(k => p[k] === S[k]));
    $('panel').innerHTML = `<h2>korochat</h2><button data-help="idle">Guía: para qué sirve cada opción</button><h3>Nivel</h3><div class="opts">${Object.entries(PRESETS).map(([k, [t]]) => `<button data-p="${k}" class="${now && now[0] === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <h3>Aspecto</h3><div class="opts">${SKINS.map(([k, t]) => `<button data-s="${k}" class="${S.skin === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <h3>Bloqueo sin uso</h3><div class="opts">${[[15, '15 s'], [30, '30 s'], [60, '1 min'], [300, '5 min'], [0, 'Nunca']].map(([v, t]) => `<button data-i="${v}" class="${S.idle === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${sw(['tab', 'Bloquear al cambiar de pestaña'])}${sw(['start', 'Bloquear al abrir WhatsApp Web'])}<p>Alt+Mayús+L bloquea al instante.</p>
      ${GROUPS.map(([t, l]) => `<h3>${t}</h3>${l.map(sw).join('')}`).join('')}
      <h3>Clave para WhatsApp Web</h3><p>Está en korochat, en Bloqueo.</p><div class="opts"><input type="password" id="k" placeholder="${S.key ? 'Guardada' : 'Pégala aquí'}"><button data-key>Guardar</button></div><button data-close>Cerrar</button>`;
  }
  function guide(from) { // in a layer of its own inside the panel, so that the panel's own buttons stay as they are
    $('panel').innerHTML = '<div id="guide"></div>'; $('panel').scrollTop = 0;
    korochatGuide.open($('guide'), {from, close:() => panel(true), get:k => k === 'idle' ? !!S.idle : S[k], set:(k, on) => save({[k]:k === 'idle' ? (on ? 60 : 0) : on})});
  }
  $('panel').onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.g) return; if (b.dataset.help) { e.preventDefault(); return guide(b.dataset.help); }
    if ('close' in b.dataset) return panel(false);
    if (b.dataset.p) save(PRESETS[b.dataset.p][1]); else if (b.dataset.s) save({skin:b.dataset.s}); else if (b.dataset.i) save({idle:+b.dataset.i});
    else if ('key' in b.dataset) { save({key:$('k').value.trim()}); shut(); return gate(); } else return;
    const y = $('panel').scrollTop; panel(true); $('panel').scrollTop = y; };
  $('panel').onchange = e => { if (e.target.dataset.k) save({[e.target.dataset.k]:e.target.checked}); };
  $('tab').onclick = () => panel($('panel').hidden);
  $('lock').onclick = () => able ? lock() : note('Para bloquear, abre korochat en este computador y vincula tu teléfono o pon un PIN.');

  $('w').classList.add('shut');
  io.load().then(s => { S = {...NORMAL, ...s}; ready = true; apply(); if (S.start || !S.armed) gate(); else { able = true; open(); apply(); } watch(); });
})();
