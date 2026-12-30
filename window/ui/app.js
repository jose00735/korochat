'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const MONTHS = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const ERR = {missing:'No encuentro ese archivo. ¿La copia se movió de carpeta?', 'no-player':'Para oír audios instala ffmpeg o mpv.', unsafe:'Ese tipo de archivo puede traer un programa: korochat no lo abre. Puedes guardarlo.', later:'No está disponible ahora.', same:'Los dos PIN deben ser distintos.', short:'El PIN necesita al menos 6 caracteres.'};
let shut = true, asking = 0, chats = [], C = null, from = 0, to = 0, busy = false, kind = '';

async function api(what, q = {}) {
  const r = await fetch('/' + what + '?' + new URLSearchParams(q));
  if (r.status === 423) { if (!what.startsWith('lock/')) closed(); throw Error('locked'); }
  if (!r.ok) throw Error(await r.text());
  return r.json();
}
let tt;
function toast(s) { $('toast').textContent = s; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 4500); }
const run = f => (...a) => Promise.resolve(f(...a)).catch(e => { if (e.message !== 'locked') toast(ERR[e.message] || e.message); });
const day = t => { const d = new Date(t * 1000); return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]} de ${d.getUTCFullYear()}`; };
const short = t => { const d = new Date(t * 1000), p = n => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${String(d.getUTCFullYear()).slice(2)}`; };
const hour = t => { const d = new Date(t * 1000), h = d.getUTCHours(); return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
const num = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const COLORS = ['#a8437a', '#2f7d6b', '#b0562a', '#5a57c9', '#2b77a8', '#8a6a14', '#9a3f3f', '#567a2c', '#7d48a8', '#3d6b8a'];
const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* ---------- lock ---------- */
function closed() {
  if (shut && asking) return;
  shut = true; document.body.classList.add('shut'); document.activeElement?.blur();
  $('gpin').value = ''; $('gerr').textContent = '';
  // What was on the screen stays blurred for a moment, then it leaves this page altogether.
  setTimeout(() => { if (shut) { $('sc').textContent = $('results').textContent = $('vbox').textContent = $('card').textContent = $('q').value = ''; $('viewer').hidden = $('panel').hidden = true; } }, 1500);
  gate();
}
let id = '';
async function gate() {
  const me = ++asking;
  while (shut && me === asking) {
    try {
      const s = await api('lock/status');
      if (s.open) return opened();
      $('gtitle').textContent = 'Bloqueado';
      $('gtext').textContent = !s.phones ? 'Escribe tu PIN para abrir.' : s.here ? 'Tu teléfono está conectado: confirma con tu huella.' : 'Abre korochat en tu teléfono, en este mismo Wi-Fi, y confirma con tu huella.';
      if (!s.phones) $('gform').hidden = false;
      $('gusepin').hidden = !s.pin || !$('gform').hidden;
      if (!id) id = (await api('lock/ask')).id;
      const w = await api('lock/wait', {id});
      if (w.state === 'open') return opened();
      if (w.state === 'gone') id = '';
    } catch (e) { $('gtext').textContent = 'No puedo hablar con el servicio del bloqueo (korochat-agent). Sigo intentando.'; id = ''; await new Promise(r => setTimeout(r, 2000)); }
  }
}
function opened() {
  asking++; id = ''; shut = false; document.body.classList.remove('shut'); $('gform').hidden = true; $('gpin').value = '';
  $('chat').hidden = !!C || $('chat').hidden;
  run(async () => { await home(); if (C && chats.some(c => c.id === C.id)) return show(C.id, C.at); C = null; $('who').textContent = ''; $('chat').hidden = true; $('none').hidden = false; if (location.hash === '#lock') { location.hash = ''; await lockset(); } })();
}
$('gusepin').onclick = () => { $('gform').hidden = false; $('gusepin').hidden = true; $('gpin').focus(); };
$('gform').onsubmit = e => { e.preventDefault(); run(async () => {
  const pin = $('gpin').value; $('gpin').value = '';
  const r = await api('lock/pin', {id, pin});
  if (r.open) return opened();
  $('gerr').textContent = r.wait ? `Espera ${r.wait} segundos para volver a intentar.` : 'Ese no es el PIN.';
})(); };

/* ---------- list ---------- */
async function home() { chats = await api('chats'); list(); const s = await api('lock/status'); $('g1').textContent = s.set ? [s.phones ? 'Huella del teléfono' : '', s.pin ? 'PIN' : ''].filter(Boolean).join(' y ') + ' listo.' : 'Falta poner un PIN o vincular tu teléfono.'; }
$('guard').onclick = e => { const b = e.target.closest('[data-s]'); if (b) run({lock:lockset, install:() => api('web', {to:'install'}), open:() => api('web', {to:'open'}), key:overlayKey}[b.dataset.s])(); };
function list() {
  const q = plain($('hq').value);
  $('chats').innerHTML = chats.filter(c => plain(c.title).includes(q)).map(c => `<button class="chat${C && C.id === c.id ? ' on' : ''}" data-id="${c.id}"><span class="av" style="background:${COLORS[hash(c.title) % 10]}">${esc([...c.title][0] || '#')}</span><span class="mid"><b>${esc(c.title)}</b><small>${esc(c.preview || num(c.count) + ' mensajes')}</small></span><time>${short(c.last)}</time></button>`).join('');
}
$('hq').oninput = list;
$('chats').onclick = e => { const b = e.target.closest('.chat'); if (b) run(show)(+b.dataset.id); };
const add = folder => run(async () => {
  const r = await api('pick', {folder});
  if (r.added === null) return;
  toast(r.added ? `${r.added === 1 ? '1 chat listo' : r.added + ' chats listos'}` : 'Ahí no encontré chats de WhatsApp.');
  await home();
});
$('addzip').onclick = add(0); $('adddir').onclick = add(1);
$('now').onclick = run(async () => { const s = await api('lock/status'); if (!s.set) return lockset(); await api('lock-now'); closed(); });

/* ---------- one chat ---------- */
async function show(id, at) {
  C = await api('chat', {id}); C.at = at;
  $('none').hidden = true; $('chat').hidden = false; $('q').value = $('date').value = ''; kind = '';
  $('who').innerHTML = `<b>${esc(C.title)}</b><small>${num(C.count)} mensajes, ${short(C.first)} a ${short(C.last)}</small>`;
  list(); results(false); await jump(at ?? C.count - 1, at !== undefined && false);
  if (C.me === null && C.names.length) details();
}
function kindText(m) { return {image:'Foto', video:'Video', audio:'Nota de voz', sticker:'Sticker', doc:'Documento'}[m.k] || 'Archivo'; }
function html(m, prev) {
  const d = !prev || Math.floor(prev.t / 86400) !== Math.floor(m.t / 86400) ? `<div class="day">${day(m.t)}</div>` : '';
  if (m.from === null) return `${d}<div class="sys" data-i="${m.i}" data-t="${m.t}">${esc(m.x)}</div>`;
  const mine = C.names[m.from] === C.me, first = d || !prev || prev.from !== m.from;
  let a = '';
  if (m.f && m.here) a = m.k === 'image' || m.k === 'sticker' ? `<button class="pic ${m.k}" data-a="see"><img loading="lazy" src="/picture?id=${C.id}&i=${m.i}" alt="${kindText(m)}"></button>`
    : `<button class="att" data-a="${m.k === 'audio' ? 'play' : 'open'}">${m.k === 'audio' ? 'Oír nota de voz' : m.k === 'video' ? 'Ver video' : esc(m.f)}</button>`;
  else if (m.f || m.k === 'omit') a = `<span class="lost">${m.f ? kindText(m) + ' que no está en la copia' : 'Multimedia no incluida'}\n</span>`;
  const big = !a && /^(?:\p{Extended_Pictographic}|\u200d|\ufe0f){1,6}$/u.test(m.x);
  const x = m.k === 'gone' ? `<span class="gone">${esc(m.x)}</span>` : big ? `<span class="big">${esc(m.x)}</span>` : words(m.x);
  return `${d}<div class="row${mine ? ' me' : ''}${first ? ' first' : ''}" data-i="${m.i}" data-t="${m.t}" data-f="${m.from}"><div class="b">${first && !mine && C.names.length > 2 ? `<span class="nm" style="color:${COLORS[m.from % 10]}">${esc(C.names[m.from])}</span>` : ''}${a}${x}<span class="tm">${m.e ? 'editado ' : ''}${hour(m.t)}</span></div></div>`;
}
/* Marks what was searched, without minding accents. */
function words(x) {
  const w = plain($('q').value).split(/\s+/).filter(Boolean);
  if (!w.length) return esc(x);
  const cs = [...x], f = [], at = [];
  cs.forEach((c, i) => { for (const p of plain(c)) { f.push(p); at.push(i); } });
  const s = f.join(''), on = new Set(), where = []; f.forEach((p, i) => { for (let k = 0; k < p.length; k++) where.push(at[i]); });
  for (const y of w) for (let p = s.indexOf(y); p >= 0; p = s.indexOf(y, p + 1)) for (let k = 0; k < y.length; k++) on.add(where[p + k]);
  return cs.map((c, i) => on.has(i) ? `<mark>${esc(c)}</mark>` : esc(c)).join('').replace(/<\/mark><mark>/g, '');
}
const STEP = 80, MOST = 320;
const read = (a, n) => api('messages', {id:C.id, from:a, n});
const draw = (ms, prev) => ms.map((m, k) => html(m, k ? ms[k - 1] : prev)).join('');
async function jump(i, hit) {
  const me = C.id, a = Math.max(0, i - STEP), ms = await read(a, STEP * 2);
  if (C.id !== me) return;
  from = a; to = a + ms.length; $('sc').innerHTML = draw(ms);
  const e = $('sc').querySelector(`[data-i="${i}"]`);
  if (!e) return;
  if (hit) e.classList.add('hit');
  $('sc').scrollTop = i >= C.count - 1 && !hit ? 1e9 : e.offsetTop - $('sc').clientHeight / 2;
  moved();
}
const rows = () => $('sc').querySelectorAll('[data-i]');
/* A long chat never lies whole in the page: it grows at one end and is cut at the other. */
async function more() {
  if (busy || shut || !C) return; busy = true;
  const s = $('sc'), me = C.id;
  try {
    if (s.scrollTop < 900 && from > 0) {
      const a = Math.max(0, from - STEP), ms = await read(a, from - a);
      if (C.id !== me || !ms.length) return;
      const h = s.scrollHeight, y = s.scrollTop;
      if (s.firstElementChild?.className === 'day' && Math.floor(ms.at(-1).t / 86400) === Math.floor(+rows()[0].dataset.t / 86400)) s.firstElementChild.remove();
      s.insertAdjacentHTML('afterbegin', draw(ms)); from = a;
      s.scrollTop = y + s.scrollHeight - h;
      while (to - from > MOST) { const l = s.lastElementChild; if (l.dataset.i) to--; l.remove(); }
    } else if (s.scrollHeight - s.scrollTop - s.clientHeight < 900 && to < C.count) {
      const l = [...rows()].at(-1), ms = await read(to, STEP);
      if (C.id !== me || !ms.length) return;
      s.insertAdjacentHTML('beforeend', draw(ms, {t:+l.dataset.t, from:l.dataset.f === undefined ? null : +l.dataset.f})); to += ms.length;
      const h = s.scrollHeight, y = s.scrollTop;
      while (to - from > MOST) { const f = s.firstElementChild; if (f.dataset.i) from++; f.remove(); }
      s.scrollTop = y - (h - s.scrollHeight);
    }
  } finally { busy = false; }
}
function moved() {
  const s = $('sc'), y = s.scrollTop; let e = null;
  for (const r of rows()) { if (r.offsetTop > y) break; e = r; }
  if (e) { $('float').textContent = day(+e.dataset.t); C.at = +e.dataset.i; }
  const end = to >= C.count && s.scrollHeight - y - s.clientHeight < 300;
  $('down').hidden = end; if (end) C.at = undefined;
}
$('sc').onscroll = () => { if (C && !shut) { moved(); run(more)(); } };
$('down').onclick = () => run(jump)(C.count - 1);
async function act(b) {
  const q = {id:C.id, i:b.closest('[data-i]').dataset.i};
  if (b.dataset.a === 'see') { $('vbox').innerHTML = `<img src="/picture?big=1&id=${q.id}&i=${q.i}" alt="Foto">`; $('viewer').q = q; $('viewer').hidden = false; }
  else if (b.dataset.a === 'open') await api('open', q);
  else if (b.classList.contains('on')) { await api('stop'); b.classList.remove('on'); b.textContent = 'Oír nota de voz'; }
  else { document.querySelectorAll('.att.on').forEach(o => { o.classList.remove('on'); o.textContent = 'Oír nota de voz'; }); await api('play', q); b.classList.add('on'); b.textContent = 'Parar';
    const t = setInterval(run(async () => { if (!b.classList.contains('on')) return clearInterval(t); if (!(await api('playing')).on) { clearInterval(t); b.classList.remove('on'); b.textContent = 'Oír nota de voz'; } }), 700); }
}
$('sc').onclick = e => { const b = e.target.closest('[data-a]'); if (b) run(act)(b); };
$('vclose').onclick = () => { $('viewer').hidden = true; $('vbox').textContent = ''; };
$('vsave').onclick = run(async () => toast('Guardado en ' + (await api('save', $('viewer').q)).to));

/* ---------- search ---------- */
function results(on) { $('results').hidden = !on; $('stage').hidden = on; $('count').textContent = ''; document.querySelectorAll('#kinds button').forEach(b => b.classList.toggle('on', b.dataset.k === kind)); }
let turn = 0;
async function find() {
  const q = $('q').value.trim(), me = ++turn;
  if (!q && !kind) { results(false); return moved(); }
  const r = await api('find', {id:C.id, q, kind});
  if (me !== turn) return;
  results(true); $('count').textContent = r.count === 1 ? '1 resultado' : num(r.count) + ' resultados' + (r.count > r.list.length ? `, los ${r.list.length} más nuevos` : '');
  const grid = kind === 'media' && !q; $('results').className = grid ? 'grid' : '';
  $('results').innerHTML = r.list.filter(m => !grid || (m.here && m.k === 'image')).map(m => grid ? `<button class="pic" data-i="${m.i}"><img loading="lazy" src="/picture?id=${C.id}&i=${m.i}" alt="Foto"></button>`
    : `<button class="res" data-i="${m.i}"><small>${m.from === null ? '' : esc(C.names[m.from]) + ', '}${day(m.t)}, ${hour(m.t)}</small>${m.x ? words(m.x) : kindText(m)}</button>`).join('');
  $('results').scrollTop = 0;
}
let ft; $('q').oninput = () => { clearTimeout(ft); ft = setTimeout(run(find), 180); };
$('kinds').onclick = e => { const b = e.target.closest('button'); if (b) { kind = b.dataset.k; run(find)(); } };
$('results').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { kind = ''; results(false); run(jump)(+b.dataset.i, true); } };
$('date').onkeydown = e => { if (e.key !== 'Enter') return; const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec($('date').value.trim());
  if (!m) return toast('Escribe la fecha así: 24/12/2025'); const y = +m[3] < 100 ? +m[3] + 2000 : +m[3];
  run(async () => { kind = ''; $('q').value = ''; results(false); await jump((await api('at', {id:C.id, t:Date.UTC(y, m[2] - 1, +m[1]) / 1000})).i, true); })(); };

/* ---------- panels ---------- */
const panel = h => { $('card').innerHTML = h + '<div class="line"><span></span><button data-x="close">Cerrar</button></div>'; $('panel').hidden = false; };
const opts = (name, all, on) => `<div class="opts">${all.map(([v, t]) => `<button data-x="${name}" data-v="${esc(v)}" class="${v === on ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>`;
function details() {
  panel(`<h2>${esc(C.title)}</h2><h3>¿Quién eres tú?</h3><p>Tus mensajes van a la derecha.</p>${opts('me', [...C.names.slice(0, 40).map(n => [n, n]), ['', 'No aparezco']], C.me ?? '')}
  <h3>Mensajes de cada uno</h3>${C.names.map((n, i) => [n, C.counts[i]]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, c]) => `<div class="line"><span>${esc(n)}</span><span>${num(c)}</span></div>`).join('')}
  <h3>Nombre del chat</h3><div class="line"><input id="newname" value="${esc(C.title)}"><button data-x="title">Cambiar</button></div>
  <h3>Orden de la fecha</h3>${opts('order', [['auto', 'Automático'], ['dmy', 'Día / mes'], ['mdy', 'Mes / día']], C.order)}
  <h3>Quitar de korochat</h3><p>Tu copia original no se borra.</p><button class="bad" data-x="forget">Quitar este chat</button>`);
}
$('info').onclick = details;
async function lockset() {
  const s = await api('lock/status');
  panel(`<h2>Bloqueo</h2><p>korochat se cierra tras 30 segundos sin uso. Se abre con la huella de tu teléfono, por el Wi-Fi de la casa.</p>${s.set ? '' : '<p><b>Aún no hay teléfono ni PIN, así que no se bloquea.</b></p>'}
  <h3>Teléfonos</h3>${s.names.map(p => `<div class="line"><span>${esc(p.name)}</span><button class="bad" data-x="unpair" data-v="${esc(p.id)}">Quitar</button></div>`).join('') || '<p>Ninguno.</p>'}<button class="main" data-x="pair">Vincular un teléfono</button>
  <h3>PIN de respaldo</h3><p>Sirve si el teléfono no está a mano. Mínimo 6 caracteres.</p><div class="line"><input id="newpin" type="password" placeholder="${s.pin ? 'PIN nuevo' : 'PIN'}"><button data-x="pin">Guardar</button>${s.pin ? '<button class="bad" data-x="nopin">Quitar</button>' : ''}</div>
  ${s.pin ? `<h3>PIN de coacción</h3><p>Para cuando te obligan a abrir: entra igual, pero sin los chats clasificados de WhatsApp Web y sin los chats de esta ventana.</p><div class="line"><input id="newduress" type="password" placeholder="${s.duress ? 'Otro PIN de coacción' : 'Distinto del verdadero'}"><button data-x="duress">Guardar</button>${s.duress ? '<button class="bad" data-x="noduress">Quitar</button>' : ''}</div>` : ''}
  <h3>WhatsApp en Firefox</h3><p>La ventana de korochat ya está unida a este bloqueo. La clave es solo para quien también lo use en Firefox.</p><button data-x="key">Copiar la clave para Firefox</button>
  <p>Este bloqueo protege la ventana. Las copias en el disco siguen sin cifrar.</p>`);
}
$('guide').onclick = () => { $('panel').hidden = false; $('card').innerHTML = '<div id="gbox"></div>'; korochatGuide.open($('gbox'), {get:() => undefined, set:() => {}, close:() => X.close()}); };
function overlayKey() { return run(async () => { const k = (await api('lock/overlay')).key; panel(`<h2>Clave para WhatsApp Web</h2><p>Pégala en el panel de korochat dentro de WhatsApp Web. Solo permite pedir que se abra: no deja vincular teléfonos ni cambiar el PIN.</p><p id="link">${esc(k)}</p>`); await api('copy', {text:k}); toast('Clave copiada'); })(); }
$('lockset').onclick = run(lockset);
async function pair() {
  const p = await api('lock/pair');
  panel(`<h2>Vincular un teléfono</h2><p>Abre korochat en el teléfono, en este mismo Wi-Fi, y lee este código. Sirve una vez, durante 3 minutos.</p><div id="qr"><img alt="Código para vincular" src="data:image/svg+xml,${encodeURIComponent(p.svg)}"></div><p id="link">${esc(p.link)}</p>`);
  while (!$('panel').hidden && $('qr') && !shut) {
    const r = await api('lock/pairing');
    if (r.done) { toast('Vinculado: ' + r.done); return lockset(); }
    if (!r.left) return lockset();
    await new Promise(r => setTimeout(r, 800));
  }
}
const X = {
  key: () => overlayKey(),
  close: () => { $('panel').hidden = true; $('card').textContent = ''; },
  me: v => change({me:v}), order: v => change({order:v}), title: () => change({title:$('newname').value}),
  forget: async (v, b) => { if (b.dataset.sure) { await api('forget', {id:C.id}); C = null; X.close(); $('chat').hidden = true; $('none').hidden = false; await home(); } else { b.dataset.sure = 1; b.textContent = 'Pulsa otra vez para quitarlo'; } },
  unpair: async v => { await api('lock/unpair', {id:v}); await lockset(); }, pair,
  pin: async () => { await api('lock/set-pin', {pin:$('newpin').value || '-'}); toast('PIN guardado'); await lockset(); },
  duress: async () => { await api('lock/set-duress', {pin:$('newduress').value || '-'}); toast('PIN de coacción guardado'); await lockset(); },
  noduress: async () => { await api('lock/set-duress', {pin:''}); await lockset(); },
  nopin: async () => { await api('lock/set-pin', {pin:''}); await lockset(); },
};
async function change(q) { await api('change', {id:C.id, ...q}); X.close(); await home(); await show(C.id, C.at); }
$('card').onclick = e => { const b = e.target.closest('[data-x]'); if (b) run(X[b.dataset.x])(b.dataset.v, b); };
document.onkeydown = e => { if (e.key === 'Escape' && !shut) { if (!$('viewer').hidden) $('vclose').onclick(); else if (!$('panel').hidden) X.close(); else if (C && !$('results').hidden) { kind = ''; $('q').value = ''; results(false); } }
  if (e.ctrlKey && e.key === 'l') $('now').onclick(); if (e.ctrlKey && e.key === 'f' && C) { e.preventDefault(); $('q').focus(); } };
gate();
