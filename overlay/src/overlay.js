// korochat over WhatsApp Web: the lock, what is hidden, classified chats, the cover and the envelopes.
// It reads the page only to know which chat is which and to find envelopes, sends nothing by itself, and talks only to this computer.
(() => {
  'use strict';
  if (window.top !== window) return;
  const io = globalThis.korochatIO, cipher = globalThis.korochatCipher; // io: io-extension.js or io-script.js
  const SKINS = globalThis.korochatSkins, root = document.documentElement;
  const HUES = ['', '#008069', '#2a62c4', '#7a4fd0', '#c2410c', '#b8234a', '#8a6a00'];
  const NORMAL = {skin:'whatsapp', mode:'auto', hue:'', codename:'', idle:60, tab:false, start:true, veil:false, coverlock:false, ink:false, names:false, photos:false, previews:false, messages:false, media:false, writing:false, hover:true, title:true,
    camera:false, mic:false, location:true, notify:true, rtc:false, clip:false, screen:true, links:true, sealed:[], salt:'', tries:[], key:'',
    badge:true, tones:true, shine:true, who:false, tray:true, tone:'gota', // these, in Plasma: only korochat's own window
    noname:false, nophoto:false, archive:false, chats:{}}; // chats: fingerprint -> {star, tone, alias, noname, nophoto}
  const none = {names:false, photos:false, previews:false, messages:false, media:false, writing:false};
  const LEVELS = {
    base:['Base', {...none, idle:300, tab:false, veil:false, coverlock:false, ink:false, camera:false, mic:false, location:true, notify:false, rtc:false, clip:false, screen:false, links:true, title:false, badge:true, tones:true, shine:true, who:false}],
    mission:['En misión', {names:true, photos:true, previews:true, messages:false, media:true, writing:false, idle:30, tab:false, veil:true, coverlock:false, ink:false, camera:false, mic:false, location:true, notify:true, rtc:false, clip:false, screen:true, links:true, title:true, badge:false, tones:true, shine:true, who:false}],
    hostile:['Zona hostil', {names:true, photos:true, previews:true, messages:true, media:true, writing:true, idle:15, tab:true, veil:true, coverlock:true, ink:true, camera:true, mic:true, location:true, notify:true, rtc:true, clip:true, screen:true, links:true, title:true, badge:false, tones:false, shine:false, who:false}],
  };
  const GROUPS = [
    ['Que nadie lea por encima del hombro', [['veil', 'Velo al salir de la ventana'], ['names', 'Ocultar nombres'], ['photos', 'Ocultar fotos de perfil'], ['previews', 'Ocultar el último mensaje de la lista'], ['noname', 'Quitar los nombres del todo'], ['nophoto', 'Quitar las fotos de perfil del todo'], ['messages', 'Ocultar mensajes'], ['media', 'Ocultar fotos y videos'], ['writing', 'Ocultar lo que escribo'], ['ink', 'Tachar con tinta negra en vez de difuminar'], ['hover', 'Mostrar al pasar el ratón']]],
    ['Permisos cerrados para WhatsApp', [['camera', 'Cámara'], ['mic', 'Micrófono y notas de voz'], ['rtc', 'Llamadas (ocultan tu dirección IP)'], ['screen', 'Compartir pantalla'], ['location', 'Ubicación'], ['clip', 'Leer el portapapeles']]],
    ['Sin dejar rastro a la vista', [['notify', 'Avisos sin nombre ni texto'], ['title', 'Título de la pestaña neutro'], ['archive', 'Sacar «Archivados» de la lista de chats'], ['links', 'Limpiar rastreo y confirmar enlaces']]],
  ];
  const DESK = [['badge', 'Número de mensajes sin leer en el icono'], ['shine', 'El icono brilla si escribe un chat especial'], ['who', 'Bloqueado, decir quién escribe (nunca el texto)'], ['tray', 'Al cerrar, seguir en la bandeja']];
  const TONES = [['none', 'Ninguno'], ['gota', 'Gota'], ['campana', 'Campana'], ['arpa', 'Arpa'], ['estrella', 'Estrella'], ['radar', 'Radar'], ['agente', 'Agente']];
  const BLOCKED = {camera:'la cámara', mic:'el micrófono', location:'la ubicación', rtc:'una llamada', clip:'leer el portapapeles', screen:'compartir pantalla'};
  // decoy: opened with the duress PIN. Classified chats do not exist then, and nothing says so.
  let S = {...NORMAL}, locked = true, covered = false, decoy = false, used = Date.now(), able = false, asking = 0, id = '', clear = null, wanted = null, desk = {own:[], autostart:false}, reading = '', passes = new Map();

  /* ---------- the layer ---------- */
  root.classList.add('koro-shut'); // before anything is painted
  if (io.app) root.classList.add('koro-app');
  const tell = (what, v) => io.tell && io.tell(what, v); // korochat's own window wants to know
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const host = document.createElement('div'); host.id = 'korochat';
  const sh = host.attachShadow({mode:'closed'});
  const SHIELD = '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.500 8-8 9.500C7.500 20 4 17 4 12V6z"/><circle cx="12" cy="11" r="2"/><path d="M12 13v3"/></svg>';
  const FINGER = '<svg viewBox="0 0 92 92"><path d="M22 60c-3-20 4-36 24-36s27 16 24 38M32 68c-5-20-2-33 14-33s18 14 15 34M42 72c-4-12-6-26 4-26s8 14 6 27M14 46c2-18 14-32 32-32s31 13 33 31"/></svg>';
  const cell = (r, c) => { const items = ['Arriendo', 'Servicios', 'Mercado', 'Transporte', 'Internet', 'Seguro', 'Papelería', 'Mantenimiento', 'Impuestos', 'Capacitación', 'Imprevistos']; const v = (r * 137 + c * 61) % 890 * 1000 + 45000;
    return r === 1 ? ['Concepto', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Total'][c - 1] : r < 13 ? c === 1 ? items[r - 2] : c < 9 ? String(v).replace(/\B(?=(\d{3})+$)/g, '.') : '' : ''; };
  const SHEET = `<div class="m"><b>Presupuesto 2027</b><span>Archivo</span><span>Editar</span><span>Ver</span><span>Insertar</span><span>Formato</span><span>Datos</span></div><div class="f">B2</div><table><tr><th></th>${[...'ABCDEFGHIJ'].map(c => `<th>${c}</th>`).join('')}</tr>${[...Array(38)].map((_, r) => `<tr class="${r === 0 ? 't' : ''}"><th>${r + 1}</th>${[...Array(10)].map((_, c) => `<td class="${c && r ? 'n' : ''}">${cell(r + 1, c + 1) || ''}</td>`).join('')}</tr>`).join('')}</table>`;
  sh.innerHTML = `<style>${io.css('panel')}</style><div id="w" class="shut">${globalThis.korochatIDE.html}<button id="tab" title="korochat">${SHIELD}</button><div id="panel" hidden><div id="ph"><b id="pt">korochat</b><button class="bare" id="pback" hidden>Volver</button><button class="bare" id="px">Cerrar</button></div><div id="pb"></div></div>
    <div id="help" role="dialog" aria-label="Ayuda" hidden></div><div id="sealed" hidden><b>CLASIFICADO</b><span>Este chat se abre solo con tu huella o tu PIN.</span><button class="main" id="unseal">Confirmar identidad</button></div><div id="note" hidden></div>
    <div id="gate"><div id="gcard"><div id="badge">${FINGER}<div id="scan"></div></div><h1 id="gh">Confirma tu identidad</h1><p id="gt">Comprobando…</p><form id="gf" hidden><input id="pin" type="password" placeholder="PIN" autocomplete="off"><button class="main">Abrir</button></form><button id="usepin" class="bare" hidden>Usar el PIN</button><p id="ge"></p></div></div><div id="cover">${SHEET}</div></div>`;
  const $ = i => sh.getElementById(i), W = $('w'), ide = globalThis.korochatIDE; ide.attach($('ide'));
  let mask = null; const IDENAME = 'session.ts — atlas';
  const attach = () => { if (host.parentNode !== root) root.append(host); };
  attach(); new MutationObserver(attach).observe(root, {childList:true}); // WhatsApp redraws a lot
  let nt; const note = (t, ms = 5000) => { $('note').textContent = t; $('note').hidden = false; clearTimeout(nt); nt = setTimeout(() => $('note').hidden = true, ms); };

  /* ---------- looks: they follow KoroUI, which tells the whole desktop whether it is light or dark ---------- */
  const night = matchMedia('(prefers-color-scheme:dark)');
  function look() {
    const k = SKINS.find(s => s.id === S.skin) || SKINS[0], dark = S.mode === 'auto' ? night.matches : S.mode === 'dark', t = {...(dark ? k.dark : k.light)};
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    if (S.hue) { t.accent = dark ? '#' + rgb(S.hue).map(v => Math.round(v * .58 + 255 * .42).toString(16).padStart(2, '0')).join('') : S.hue; t.on = dark ? '#0b0b0b' : '#ffffff'; }
    for (const n in t) { root.style.setProperty('--k-' + n, t[n]); root.style.setProperty(`--k-${n}-rgb`, rgb(t[n]).join(', ')); }
    root.style.setProperty('--k-radius', k.radius); root.style.setProperty('--k-font', k.font);
    if (k.paint) root.dataset.koroPaint = k.id; else delete root.dataset.koroPaint;
    if (mask !== !!k.scene) { mask = !!k.scene; ide.show(mask); W.classList.toggle('ide', mask); tell('mask', mask ? IDENAME : ''); }
    if (mask) { // it rests while nobody can see it, and leaves when a photo takes the whole window
      ide.run(!locked && !covered && !document.hidden); const v = !!document.querySelector('[data-testid=media-viewer],[data-animate-media-viewer],[data-animate-status-viewer]');
      root.classList.toggle('koro-viewer', v); W.classList.toggle('viewer', v); $('vendor').hidden = !S.archive; fit();
    } else ide.run(false);
    host.toggleAttribute('data-dark', dark); root.dataset.koroMode = dark ? 'dark' : 'light';
    // WhatsApp marks its own dark look like this: so its drawings change too.
    for (const e of [root, document.body]) if (e && e.classList.contains('dark') !== dark && (e === document.body || e.classList.contains('dark'))) e.classList.toggle('dark', dark);
  }
  night.addEventListener('change', look);
  function apply() {
    look();
    for (const k of ['names', 'photos', 'previews', 'messages', 'media', 'writing', 'hover', 'ink', 'noname', 'nophoto', 'archive']) root.classList.toggle('koro-' + k, !!S[k]);
    document.dispatchEvent(new CustomEvent('korochat-rules', {detail:JSON.stringify({...Object.fromEntries(Object.keys(BLOCKED).concat('notify').map(k => [k, S[k]])), pass:io.pass})}));
  }
  const save = o => { S = {...S, ...o}; const done = io.save(S); apply(); return done; };

  /* ---------- lock ---------- */
  function shut() {
    tell('decoy', 0); tell('locked', 1); reading = ''; locked = true; decoy = false; clear = null; passes.clear(); root.classList.add('koro-shut'); W.classList.remove('done'); W.classList.add('shut'); panel(false); help(false);
    $('note').hidden = true; clearTimeout(nt); // a notice may name what the duress PIN has to hide
    $('gh').textContent = 'Confirma tu identidad';
    document.activeElement?.blur?.(); document.querySelectorAll('video,audio').forEach(m => m.pause()); getSelection()?.removeAllRanges();
  }
  function lock() { if (!able || locked) return; shut(); if (S.coverlock) cover(true); gate(); }
  function open(how) {
    tell('decoy', how === 'decoy' ? 1 : 0); tell('locked', 0); locked = false; asking++; id = ''; used = Date.now(); decoy = how === 'decoy'; clear = decoy ? null : wanted; wanted = null;
    $('gf').hidden = true; $('pin').value = $('ge').textContent = ''; scan();
    root.classList.remove('koro-shut'); W.classList.remove('shut');
    if (!how) return;
    // The same greeting for both PINs.
    W.classList.add('done'); $('gh').textContent = 'Identidad confirmada'; $('gt').textContent = S.codename ? 'Adelante, ' + S.codename + '.' : 'Adelante.';
    setTimeout(() => { W.classList.remove('done'); const n = decoy ? [] : S.tries; if (n.length) { save({tries:[]}); note(`${n.length === 1 ? 'Un intento fallido' : n.length + ' intentos fallidos'} de entrar mientras no estabas. El último: ${new Date(n.at(-1)).toLocaleString('es')}.`, 12000); } }, matchMedia('(prefers-reduced-motion:reduce)').matches ? 150 : 750);
  }
  const how = r => r.cover ? 'decoy' : 'real';
  async function gate() {
    const me = ++asking;
    while (locked && me === asking) {
      const s = await io.ask('status', {});
      if (me !== asking) return;
      if (s.error) {
        // Never locked before on this computer: there is nothing to guard yet, and it must not shut the user out.
        if (!S.armed && !io.app) { able = false; open(); note(s.error === 'key' ? 'Falta la clave de korochat: ábreme con el escudo para ponerla.' : 'Sin korochat en este computador no hay bloqueo. Lo demás sí funciona.', 9000); return; }
        if (io.app) { $('gt').textContent = 'El guardián de korochat no responde. Lo intento de nuevo…'; await new Promise(r => setTimeout(r, 1500)); continue; }
        $('gt').textContent = s.error === 'key' ? 'La clave cambió. Pega la nueva: está en korochat, en Bloqueo.' : 'No encuentro a korochat en este computador. Ábrelo y espera un momento.';
        if (s.error === 'key') { $('gf').hidden = false; $('pin').placeholder = 'Clave'; $('gf').dataset.key = 1; }
        await new Promise(r => setTimeout(r, 2500)); continue;
      }
      delete $('gf').dataset.key; $('pin').placeholder = 'PIN';
      able = s.set; if (!!S.armed !== able) save({armed:able});
      if (!able) { open(); if (io.app) note('Aún no hay bloqueo: pon un PIN desde el escudo.', 9000); return; }
      $('gt').textContent = !s.phones ? 'Escribe tu PIN.' : s.here ? 'Tu teléfono está conectado: pon la huella.' : 'Abre korochat en tu teléfono, en este mismo Wi-Fi, y pon la huella.';
      if (!s.phones) $('gf').hidden = false;
      $('usepin').hidden = !s.pin || !$('gf').hidden;
      if (!id) id = (await io.ask('ask', {})).id || '';
      const w = await io.ask('wait', {id});
      if (me !== asking) return;
      if (w.state === 'open') { cover(false); return open(how(w)); }
      if (w.state !== 'waiting') { id = ''; await new Promise(r => setTimeout(r, 400)); }
    }
  }
  $('usepin').onclick = () => { $('gf').hidden = false; $('usepin').hidden = true; $('pin').focus(); };
  $('gf').onsubmit = async e => {
    e.preventDefault(); const v = $('pin').value.trim(); $('pin').value = '';
    if ($('gf').dataset.key) { await save({key:v}); $('gf').hidden = true; return gate(); }
    const r = await io.ask('pin', {id, pin:v});
    if (r.open) { if (locked) open(how(r)); return; }
    if (!r.wait || r.wait < 31) save({tries:[...S.tries, Date.now()].slice(-50)});
    $('ge').textContent = r.wait ? `Espera ${r.wait} segundos.` : 'Ese no es el PIN.';
  };
  async function watch() { // "lock now" from the phone
    let seen = null;
    for (;;) { const r = await io.ask('watch', {locked:seen ?? 0}); if (r.error) { await new Promise(r => setTimeout(r, 5000)); continue; } if (seen !== null && r.locked !== seen) lock(); seen = r.locked; }
  }

  /* ---------- the cover: a dull spreadsheet instead of WhatsApp ---------- */
  let faces = null;
  function cover(on) {
    covered = on; W.classList.toggle('cover', on); tell('cover', on ? 1 : 0);
    if (on) faces = [...document.querySelectorAll('link[rel~=icon]')].map(l => [l, l.href]);
    else if (faces) { for (const [l, h] of faces) l.href = h; faces = null; }
    neutral();
  }
  const SHEETICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='%231e7145' d='M2 1h12v14H2z'/%3E%3Cpath stroke='%23fff' d='M4 5h8M4 8h8M4 11h8M8 4v9'/%3E%3C/svg%3E";
  // How many are unread, as WhatsApp's title says, before it is made neutral. Told at once: a hidden page's clocks run slowly.
  let ours = false;
  function counted(changes) {
    if (!io.app || !changes.some(c => c.target.nodeName === 'TITLE' || c.target.parentNode?.nodeName === 'TITLE' || [...c.addedNodes].some(n => n.nodeName === 'TITLE'))) return;
    if (ours) { ours = false; return; }
    if (!document.title.includes('WhatsApp')) return; // it blinks the title now and then
    tell('count', /^\((\d+)/.exec(document.title)?.[1] || 0); neutral();
  }
  // WhatsApp makes some of its outer boxes as tall as the whole window: in the editor they get only the room between its bars.
  function fit() {
    const room = document.body ? document.body.clientHeight : 0; let boxes = [document.getElementById('app')].filter(Boolean);
    for (let d = 0; d < 10 && boxes.length && room < innerHeight - 2; d++) {
      for (const e of boxes) if (Math.abs(e.offsetHeight - innerHeight) < 2) e.setAttribute('data-koro-tall', '');
      boxes = boxes.filter(e => !/auto|scroll/.test(getComputedStyle(e).overflowY)).flatMap(e => [...e.children]).filter(e => e.offsetHeight > room).slice(0, 40);
    }
  }
  // The shield goes where WhatsApp's own side bar is empty: over one of its buttons, that button could not be pressed.
  function place() {
    if (mask || locked) return; const b = $('tab'), size = 42, put = (l, t) => { b.style.left = l; b.style.top = t; b.style.bottom = t ? 'auto' : ''; };
    const bar = [...document.querySelectorAll('button,[role=button],[data-testid^=navbar-item],a[href]')].map(e => e.getBoundingClientRect()).filter(r => r.width > 8 && r.height > 8 && r.left < 40 && r.right <= 90).sort((a, c) => a.top - c.top);
    if (bar.length < 2) { b.classList.remove('thin'); return put('', ''); }
    let top = bar[0].bottom, best = null; // the widest empty stretch between two of them
    for (const r of bar) { if (r.top - top > (best ? best[1] - best[0] : 0)) best = [top, r.top]; top = Math.max(top, r.bottom); }
    if (innerHeight - top > (best ? best[1] - best[0] : 0)) best = [top, innerHeight];
    const mid = (bar[0].left + bar[0].right) / 2;
    // At the lower end of it, near the other settings. Without room it is a strip at the edge, between two buttons.
    b.classList.toggle('thin', best[1] - best[0] < size + 12);
    if (best[1] - best[0] >= size + 12) put(Math.max(2, mid - size / 2) + 'px', best[1] - size - 6 + 'px'); else put('0px', (best[0] + best[1]) / 2 - 12 + 'px');
  }
  addEventListener('resize', () => place());
  function neutral() {
    const t = covered ? 'Presupuesto 2027' : mask ? IDENAME : S.title || locked || ['Presupuesto 2027', IDENAME].includes(document.title) ? 'WhatsApp' : null;
    if (t && document.title !== t) { ours = true; document.title = t; }
    if (covered) for (const l of document.querySelectorAll('link[rel~=icon]')) if (l.href !== SHEETICON) l.href = SHEETICON;
  }
  function panic() { if (covered) { cover(false); return; } cover(true); if (able && !locked) { shut(); gate(); } }

  /* ---------- keys and time ---------- */
  const mine = e => e.composedPath().includes(host);
  const inMain = e => e.composedPath().some(n => n.id === 'main');
  for (const n of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'paste', 'copy', 'cut', 'drop', 'dragover', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'pointerdown', 'touchstart'])
    addEventListener(n, e => {
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (n === 'keydown' && e.altKey && e.shiftKey && e.code === 'KeyL') { stop(); return lock(); }
      if (n === 'keydown' && e.altKey && e.shiftKey && e.code === 'KeyT') { stop(); return panic(); }
      if (n === 'keydown' && e.code === 'F1' && !locked && !covered) { stop(); return help($('help').hidden); }
      if (n === 'keydown' && e.code === 'Escape' && !$('help').hidden) { stop(); return help(false); }
      if (n === 'keydown' && S.archive && e.altKey && e.shiftKey && e.code === 'KeyA' && !locked && !covered) { stop(); return archived(); }
      if (locked || covered) { if (!mine(e) || (covered && n.startsWith('key'))) stop(); return; }
      used = Date.now();
      if (root.classList.contains('koro-sealed') && !mine(e) && inMain(e)) return stop();
    }, {capture:true, passive:false});
  // What is typed in the panel is not WhatsApp's business: its shortcuts would answer.
  for (const n of ['keydown', 'keyup', 'keypress', 'input', 'beforeinput', 'paste', 'copy', 'cut']) W.addEventListener(n, e => e.stopPropagation());
  addEventListener('mousemove', () => { if (!locked) used = Date.now(); }, {capture:true, passive:true});
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.tab) lock(); else if (!document.hidden) { tooLong(); scan(); } });
  const veil = on => root.classList.toggle('koro-veil', !!(on && S.veil));
  addEventListener('blur', e => { if (e.target === window) veil(true); }); addEventListener('focus', e => { if (e.target === window) { veil(false); reading = ''; scan(); } });
  root.addEventListener('mouseleave', () => veil(true)); root.addEventListener('mouseenter', () => veil(false));
  const tooLong = () => { if (!locked && S.idle && Date.now() - used >= S.idle * 1000) lock(); };
  setInterval(() => { tooLong(); if ((locked || covered) && document.activeElement && document.activeElement !== document.body && document.activeElement !== host) document.activeElement.blur(); neutral(); look(); place(); }, 500);

  /* ---------- classified chats: only a salted fingerprint of the name is kept ---------- */
  const marks = new Map(); // name -> its fingerprint
  async function mark(name) {
    if (!marks.has(name)) { const b = cipher.own(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(S.salt + '\n' + name))); marks.set(name, [...b.slice(0, 12)].map(x => x.toString(16).padStart(2, '0')).join('')); }
    return marks.get(name);
  }
  const chatName = () => { const h = document.querySelector('#main header'); return (h?.querySelector('span[title][dir=auto],span[dir=auto]')?.textContent || '').trim(); };
  const isSealed = n => S.sealed.length > 0 && S.sealed.includes(marks.get(n));
  const bare = n => n.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim(); // as the window does with a notice's title
  const about = n => S.chats[marks.get(bare(n))] || {}, known = () => S.salt && Object.keys(S.chats).length > 0;
  const shownAs = n => about(n).alias || (S.noname || about(n).noname ? 'Sin nombre' : n);
  function dress(span, name, box) { // the name that is shown, and whether there is a photo
    const c = about(name), put = (e, k, v) => { if (!e) return; if (v === false || v === undefined) { if (e.hasAttribute(k)) e.removeAttribute(k); } else if (e.getAttribute(k) !== v) e.setAttribute(k, v); };
    put(span, 'data-koro-name', span?.dataset.testid === 'author' ? false : ''); put(span, 'data-koro-alias', c.alias || false); put(span, 'data-koro-noname', c.noname ? '' : false); put(box, 'data-koro-nophoto', c.nophoto ? '' : false);
  }
  let turn = false, again = false;
  async function scan() {
    if (turn) { again = true; return; } turn = true;
    try {
      const rows = [...document.querySelectorAll('#pane-side [role=listitem],#pane-side [role=row],#side [role=listitem]')].map(r => [r, (r.querySelector('span[title]')?.getAttribute('title') || '').trim()]);
      const here = chatName();
      const head = document.querySelector('#main header'), authors = known() ? [...document.querySelectorAll('#main [data-testid=author]')] : [];
      if (known()) await Promise.all([...new Set(rows.map(r => bare(r[1])).concat(bare(here), authors.map(a => bare(a.textContent))))].filter(Boolean).map(mark));
      for (const [r, n] of rows) dress(r.querySelector('span[title]'), n, r);
      if (head) dress(head.querySelector('span[title][dir=auto],span[dir=auto]'), here, head); for (const a of authors) dress(a, a.textContent);
      if (S.sealed.length) await Promise.all([...new Set(rows.map(r => r[1]).concat(here))].filter(Boolean).map(mark));
      // With the duress PIN they leave the list, and those below close the gap.
      const at = rows.map(([r]) => r.getBoundingClientRect()), gone = rows.map(([, n]) => decoy && isSealed(n));
      rows.forEach(([r, n], i) => {
        const s = isSealed(n) && !decoy && n !== clear;
        if (s !== r.hasAttribute('data-koro-sealed')) r.toggleAttribute('data-koro-sealed', s);
        if (gone[i] !== r.hasAttribute('data-koro-gone')) r.toggleAttribute('data-koro-gone', gone[i]);
        const shift = decoy ? rows.reduce((a, _, j) => a + (gone[j] && at[j].top < at[i].top && !rows[j][0].contains(r) ? at[j].height : 0), 0) : 0, v = shift ? `0 ${-shift}px` : '';
        if (r.style.translate !== v && (v || r.dataset.koroMoved)) { r.style.translate = v; if (v) r.dataset.koroMoved = 1; else delete r.dataset.koroMoved; }
      });
      if (clear && here && here !== clear) clear = null; // leaving it classifies it again
      const hide = !!here && isSealed(here) && here !== clear;
      if (io.app && here && S.salt) { const m = await mark(bare(here)); if (!locked && !hide && m !== reading && document.hasFocus()) tell('here', reading = m); } // read: it shines no more
      root.classList.toggle('koro-sealed', hide); $('sealed').hidden = !hide || decoy;
      if (hide && !decoy) { const b = document.querySelector('#main').getBoundingClientRect(); Object.assign($('sealed').style, {left:b.left + 'px', top:b.top + 'px', width:b.width + 'px', height:b.height + 'px'}); }
      for (const m of document.querySelectorAll('#main .copyable-text:not([data-koro-cipher])')) if (m.textContent.includes('kc1:') && !m.isContentEditable && cipher.find(m.textContent)) m.dataset.koroCipher = '';
    } finally { turn = false; if (again) { again = false; scan(); } }
  }
  let st = 0; new MutationObserver(changes => { counted(changes); if (!st) st = requestAnimationFrame(() => { st = 0; scan(); }); }).observe(root, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['title']});
  addEventListener('resize', () => scan());
  $('unseal').onclick = () => { if (!able) return note('Para abrirlo hace falta el bloqueo de korochat: pon un PIN o vincula tu teléfono.'); wanted = chatName(); const w = wanted; shut(); wanted = w; $('gh').textContent = 'Expediente clasificado'; gate(); };
  const salted = n => { if (!S.salt) { save({salt:cipher.password()}); marks.clear(); } return mark(n); };
  async function change(n, o) { // what is kept of a chat; only what is not as usual
    const m = await salted(bare(n)), c = Object.fromEntries(Object.entries({...S.chats[m], ...o}).filter(([, v]) => v)), l = {...S.chats}; if (Object.keys(c).length) l[m] = c; else delete l[m];
    save({chats:l}); await scan();
  }
  function archived() {
    const b = ['chatlist-panel-archived-button', 'navbar-item-archived', 'navbar-item-archived-chats'].map(t => document.querySelector(`[data-testid=${t}]`)).find(Boolean);
    if (!b) return note('No encuentro tus archivados. Vuelve a la lista de chats y prueba otra vez.');
    panel(false); (b.matches('button,[role=button]') ? b : b.querySelector('button,[role=button]') || b.closest('button,[role=button]') || b).click();
  }
  async function star() {
    const n = chatName(); if (!n) return note('Abre primero el chat de esa persona.');
    const on = !about(n).star; await change(n, on ? {star:true, tone:'estrella'} : {star:false, tone:''}); if (!on) tell('here', marks.get(bare(n)));
    panel(true); $('star')?.scrollIntoView({block:'center'}); if (on) tell('play', 'estrella');
  }
  async function ownTone(k) { // a file of the user, for everyone or for this chat
    const n = chatName(), r = await io.ask('tone-add', {}); if (r.error) return; desk = r;
    if (r.made === 'no') note('Ese archivo no se pudo usar como tono.'); else if (r.made) { tone(k, r.made, n); if (!locked && !$('panel').hidden) again_(); }
  }
  function tone(k, v, n = chatName()) {
    const m = marks.get(bare(n)); if (k === 'tone') save({tone:v}); else if (S.chats[m]) save({chats:{...S.chats, [m]:{...S.chats[m], tone:v}}});
    tell('play', v);
  }
  async function classify() {
    const n = chatName(); if (!n) return note('Abre primero el chat que quieres clasificar.');
    if (!able) return note('Primero activa el bloqueo: pon un PIN en korochat o vincula tu teléfono.');
    const m = await salted(n); const on = !S.sealed.includes(m);
    save({sealed:on ? [...S.sealed, m] : S.sealed.filter(x => x !== m)}); clear = on ? null : n; await scan(); panel(false); note(on ? 'Clasificado. Se abre solo con tu identidad.' : 'Ya no está clasificado.');
  }

  /* ---------- envelopes ---------- */
  let fuse;
  function write() {
    const n = chatName(); page('Sobre cifrado', `<p>Escribe aquí, no en WhatsApp. Al chat solo llega texto cifrado, y la otra persona lo abre con korochat y la misma clave.</p><textarea id="secret" maxlength="1200" placeholder="Tu secreto"></textarea><h3>Clave compartida</h3><div class="opts"><input id="pass" type="password" autocomplete="off" placeholder="Mínimo 10 caracteres" value="${esc(passes.get(n) || '')}"><button data-newpass>Crear una</button></div><p>Dile la clave en persona o por otro medio, nunca por este chat. No se guarda: se olvida al bloquear.</p><button class="main" data-put>Poner en el chat</button><p id="we"></p>`);
  }
  async function put() {
    const t = $('secret').value, p = $('pass').value, box = document.querySelector('#main footer [contenteditable=true],#main footer [contenteditable=""]');
    if (!t.trim()) return $('we').textContent = 'Falta el mensaje.'; if ([...p].length < 10) return $('we').textContent = 'La clave necesita al menos 10 caracteres.';
    if (!box) return $('we').textContent = 'Abre primero el chat.';
    if (box.textContent.trim()) return $('we').textContent = 'Hay algo escrito en el chat: envíalo o bórralo primero.';
    $('we').textContent = 'Cifrando…'; const c = await cipher.seal(t, p); passes.set(chatName(), p); $('secret').value = '';
    panel(false); box.focus(); document.execCommand('insertText', false, c);
    setTimeout(() => note(cipher.find(box.textContent) + '.' === c ? 'Listo: revisa que empiece por kc1 y pulsa enviar.' : 'WhatsApp no recibió bien el texto. No lo envíes: bórralo y prueba otra vez.', 8000), 250);
  }
  function read(c) { page('Sobre cifrado', `<p>Alguien selló este mensaje. Escribe la clave que acordaron.</p><div class="opts"><input id="pass" type="password" autocomplete="off" placeholder="Clave" value="${esc(passes.get(chatName()) || '')}"><button class="main" data-unseal>Abrir</button></div><p id="we"></p>`); $('pb').dataset.c = c; }
  async function unseal() {
    const p = $('pass').value, n = chatName(); $('we').textContent = 'Abriendo…'; const t = await cipher.open($('pb').dataset.c, p);
    if (locked || !$('we')) return; if (t === null) return $('we').textContent = 'No abre: la clave es otra, o alguien cambió el mensaje.';
    passes.set(n, p); page('Se borra en 30 segundos', '<div id="plain"></div><div id="fuse"></div><button data-burn>Quemar ahora</button><p>Se borra de esta pantalla. En el chat queda solo el texto cifrado.</p>');
    $('plain').textContent = t; $('fuse').animate([{transform:'scaleX(1)'}, {transform:'scaleX(0)'}], 30000); clearTimeout(fuse); fuse = setTimeout(() => { if ($('plain')) panel(false); }, 30000);
  }

  /* ---------- links ---------- */
  const TRACK = /^(utm_\w+|fbclid|gclid|igsh|igshid|si|mc_eid|ref_src|yclid|msclkid|_hsenc|_hsmi|vero_id)$/i;
  function clean(h) { const u = new URL(h); u.search = u.search.slice(1).split('&').filter(p => p && !TRACK.test(p.split('=')[0])).join('&'); return u; }
  addEventListener('click', e => {
    if (locked || covered || mine(e)) return; const path = e.composedPath();
    const c = path.find(n => n.dataset && 'koroCipher' in n.dataset);
    if (c) { const f = cipher.find(c.textContent); if (f) { e.preventDefault(); e.stopImmediatePropagation(); return read(f); } }
    const a = S.links && path.find(n => n.tagName === 'A' && /^https?:/.test(n.href || ''));
    if (!a || /(^|\.)whatsapp\.(com|net)$/.test(a.hostname)) return;
    e.preventDefault(); e.stopImmediatePropagation(); const u = clean(a.href); // stopped first: whatever fails after this opens nothing
    page('¿Abrir este enlace?', '<p>Vas a salir hacia:</p><p class="host"></p><p class="full"></p><div class="opts"><button class="main" data-go>Abrir</button><button data-close>Cancelar</button></div>');
    // The real name, as the browser will use it: imitated letters show as xn--.
    $('pb').querySelector('.host').textContent = u.hostname; $('pb').querySelector('.full').textContent = u.href;
    $('pb').querySelector('[data-go]').onclick = () => { panel(false); window.open(u.href, '_blank', 'noopener,noreferrer'); };
  }, true);
  document.addEventListener('korochat-blocked', e => { if (BLOCKED[e.detail] && !locked) note(`WhatsApp pidió ${BLOCKED[e.detail]}: está cerrado. Se cambia en el escudo.`); });

  /* ---------- panel ---------- */
  function page(title, html, back) { $('panel').hidden = false; $('pt').textContent = title; $('pback').hidden = !back; $('pb').innerHTML = html; $('pb').scrollTop = 0; }
  function panel(on) {
    clearTimeout(fuse); $('panel').hidden = !on; $('pb').textContent = ''; delete $('pb').dataset.c; if (!on) return;
    const sw = ([k, t]) => `<label class="sw"><span>${t}</span><button data-help="${k}" title="Para qué sirve">?</button><input type="checkbox" data-k="${k}" ${S[k] ? 'checked' : ''}></label>`;
    const now = Object.keys(LEVELS).find(k => Object.entries(LEVELS[k][1]).every(([n, v]) => S[n] === v)), pick = (a, l, on) => `<div class="opts">${l.map(([v, t]) => `<button data-${a}="${v}" class="${v === on ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    const n = chatName(), z = !decoy && isSealed(n);
    const tones = (k, on) => `<div class="opts">${TONES.concat(desk.own.map(o => [o, o.slice(4)])).map(([v, t]) => `<button data-tone="${k}" data-v="${esc(v)}" class="${v === on ? 'on' : ''}">${esc(t)}</button>`).join('')}<button data-own="${k}">Un archivo mío…</button></div>`;
    const me = n ? about(n) : {}, sp = io.app && me.star, mineSw = (k, t) => `<label class="sw"><span>${t}</span><input type="checkbox" data-c="${k}" ${me[k] ? 'checked' : ''}></label>`;
    page('korochat', `${S.codename ? `<p>Agente ${esc(S.codename)}</p>` : ''}<div class="big"><button data-do="lock">Bloquear</button><button data-do="cover">Tapadera</button><button data-do="write">Sobre cifrado</button></div>
      <p>${able ? 'Alt+Mayús+L bloquea. Alt+Mayús+T pone la tapadera, y otra vez la quita.' : io.app ? 'Aún no hay bloqueo: pon un PIN o vincula tu teléfono.' : 'Aún no hay bloqueo: abre korochat en este computador, pon un PIN o vincula tu teléfono, y pega abajo la clave.'}</p>
      <div class="opts">${io.app ? `<button data-do="setup">${able ? 'Bloqueo y chats viejos' : 'Poner un PIN'}</button>` : ''}<button data-do="help">Ayuda: todo lo que hace (F1)</button><button data-help="idle">Guía: para qué sirve cada opción</button></div>
      <h3>Nivel de riesgo</h3>${pick('level', Object.entries(LEVELS).map(([k, v]) => [k, v[0]]), now)}
      <h3>Este chat</h3><p>${n ? esc(shownAs(n)) : 'No hay un chat abierto.'}</p><div class="opts"><button data-do="classify">${z ? 'Quitar de clasificados' : 'Clasificar este chat'}</button><button class="bare" data-help="sealed">Para qué sirve</button></div>${io.app && n ? `<div class="opts" id="star"><button data-do="star" class="${sp ? 'on' : ''}">${sp ? '★ Especial: quitar' : '☆ Hacer especial'}</button><button class="bare" data-help="special">Para qué sirve</button></div>${sp ? `<p>Su tono:</p>${tones('special', me.tone)}` : ''}` : ''}
      ${n ? `<div class="opts"><input id="alias" maxlength="40" value="${esc(me.alias)}" placeholder="Alias: el nombre que se verá"><button data-do="alias">Guardar alias</button><button class="bare" data-help="alias">?</button></div>${mineSw('noname', 'Quitar su nombre')}${mineSw('nophoto', 'Quitar su foto')}` : ''}
      ${S.archive ? '<div class="opts"><button data-do="archived">Abrir otros chats</button></div><p>Son los archivados. También con Alt+Mayús+A.</p>' : ''}
      ${io.app ? `<h3>En el escritorio</h3>${sw(['tones', 'Tono al llegar un mensaje'])}${S.tones ? tones('tone', S.tone) : ''}${DESK.map(sw).join('')}<label class="sw"><span>Abrir al iniciar sesión, en la bandeja</span><input type="checkbox" data-k="autostart" ${desk.autostart ? 'checked' : ''}></label><p>Si oyes dos tonos, apaga los de WhatsApp en Ajustes, Notificaciones.</p>` : ''}
      <h3>Bloqueo sin uso</h3>${pick('idle', [[15, '15 s'], [30, '30 s'], [60, '1 min'], [300, '5 min'], [0, 'Nunca']], S.idle)}${sw(['tab', 'Bloquear al ocultar la ventana'])}${sw(['start', 'Bloquear al abrir WhatsApp'])}${sw(['coverlock', 'Bloquear con la tapadera puesta'])}
      ${GROUPS.map(([t, l]) => `<h3>${t}</h3>${l.map(sw).join('')}`).join('')}
      <h3>Aspecto</h3>${pick('skin', SKINS.map(s => [s.id, s.name]), S.skin)}${pick('mode', [['auto', 'Como KoroUI'], ['light', 'Claro'], ['dark', 'Oscuro']], S.mode)}<div class="opts">${HUES.map(h => `<button class="hue ${S.hue === h ? 'on' : ''}" data-hue="${h}" title="${h ? 'Color ' + h : 'El del aspecto'}" style="background:${h || 'conic-gradient(#00a884,#2a62c4,#b8234a,#f2b61f,#00a884)'}"></button>`).join('')}</div>
      <h3>Nombre en clave</h3><div class="opts"><input id="code" maxlength="24" value="${esc(S.codename)}" placeholder="Solo lo ves tú"><button data-do="code">Guardar</button></div>${io.app ? '' : `
      <h3>Clave de korochat</h3><p>Une esta pestaña con el bloqueo. Está en korochat, en Bloqueo.</p><div class="opts"><input type="password" id="k" placeholder="${S.key ? 'Guardada' : 'Pégala aquí'}"><button data-do="key">Guardar</button></div>`}`);
  }
  /* Everything that korochat does. After the duress PIN it does not speak of what that PIN hides. */
  function help(on) {
    const h = $('help'); h.hidden = !on; h.textContent = ''; if (!on) return; panel(false);
    h.innerHTML = korochatHelp.html(!!io.app, decoy ? ['duress', 'sealed'] : []); $('hq').focus();
    $('hq').oninput = e => korochatHelp.find(h, e.target.value); $('hx').onclick = () => help(false);
    $('hb').onclick = e => { const b = e.target.closest('[data-card]'); if (b) { help(false); guide(b.dataset.card); } };
  }
  function guide(from) { // in a layer of its own inside the panel, so that the panel's own buttons stay as they are
    page('Guía', '<div id="guide"></div>');
    korochatGuide.open($('guide'), {from, close:() => panel(true), get:k => k === 'idle' ? !!S.idle : typeof S[k] === 'boolean' ? S[k] : undefined, set:(k, on) => save({[k]:k === 'idle' ? (on ? 60 : 0) : on})});
  }
  const again_ = () => { const y = $('pb').scrollTop; panel(true); $('pb').scrollTop = y; };
  const DO = {help:() => help(true), star, archived, alias:async () => { const n = chatName(); await change(n, {alias:$('alias').value.trim()}); again_(); }, setup:() => tell('setup', 1), lock:() => able ? lock() : note('Para bloquear, pon un PIN en korochat o vincula tu teléfono.'), cover:panic, write, classify, code:() => { save({codename:$('code').value.trim()}); panel(true); }, key:async () => { const v = $('k').value.trim(); shut(); await save({key:v}); gate(); }};
  $('pb').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.g) return; const d = b.dataset;
    if (d.help) { e.preventDefault(); return guide(d.help); } if ('close' in d || 'burn' in d) return panel(false);
    if (d.own) return ownTone(d.own); if (d.tone) { tone(d.tone, d.v); return again_(); }
    if (d.do) return DO[d.do](); if ('put' in d) return put(); if ('unseal' in d) return unseal(); if ('newpass' in d) { $('pass').type = 'text'; $('pass').value = cipher.password(); return; }
    if (d.level) save(LEVELS[d.level][1]); else if (d.skin) save({skin:d.skin, hue:''}); else if (d.mode) save({mode:d.mode}); else if ('hue' in d) save({hue:d.hue}); else if (d.idle) save({idle:+d.idle}); else return;
    again_(); };
  $('pb').onchange = e => { const k = e.target.dataset.k; if (e.target.dataset.c) { change(chatName(), {[e.target.dataset.c]:e.target.checked}).then(again_); return; } if (k === 'autostart') { desk.autostart = e.target.checked; tell(k, desk.autostart ? 1 : 0); return; } if (k === 'tones' || k === 'archive') { save({[k]:e.target.checked}); return again_(); } if (k) save({[e.target.dataset.k]:e.target.checked}); };
  new MutationObserver(() => W.classList.toggle('side', !$('panel').hidden)).observe($('panel'), {attributes:true, attributeFilter:['hidden']});
  // The PIN was put just now, in the other window.
  if (io.app) addEventListener('focus', async () => { if (able || locked) return; const s = await io.ask('status', {}); if (s.set) { able = true; save({armed:true}); note('Bloqueo listo. Alt+Mayús+L bloquea ya.'); } });
  $('vendor').onclick = archived;
  $('tab').onclick = () => panel($('panel').hidden); $('px').onclick = () => panel(false);

  // Settings from before korochat was in Plasma: the new ones as the chosen level has them, and no number on the icon where the title had none.
  const older = s => { if (!io.app || !('title' in s) || 'badge' in s) return {}; const l = Object.values(LEVELS).find(l => Object.entries(l[1]).every(([k, v]) => !(k in s) || s[k] === v)); return {...(l ? l[1] : {}), badge:!s.title}; };
  if (io.app) { io.on(what => { if (what === 'cover') panic(); else if (what === 'help') { if (!locked && !covered) help(true); } else if (what === 'lock') able ? lock() : note('Para bloquear, pon un PIN desde el escudo.'); }); io.ask('plasma', {}).then(r => { if (r.own) desk = r; }); }

  io.load().then(s => { const more = older(s); S = {...NORMAL, ...more, ...s}; if (io.app && !S.salt) { S.salt = cipher.password(); io.save(S); } else if ('badge' in more) io.save(S); if (!SKINS.some(k => k.id === S.skin)) S.skin = 'whatsapp'; apply(); globalThis.korochatReady = true; tell('ready', 1); if (S.start || !S.armed) { if (S.armed && S.coverlock) cover(true); gate(); } else { able = true; open(); } watch(); });
})();
