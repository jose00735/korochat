// Runs among the page's own code, before it: what WhatsApp may ask of the browser. Everything is closed until the settings arrive.
(() => {
  'use strict';
  // In a userscript only this is the page's own window: what is changed on another view of it, the page never sees.
  const W = window.wrappedJSObject || (typeof unsafeWindow === 'undefined' ? window : unsafeWindow);
  const give = typeof exportFunction === 'function' ? f => exportFunction(f, W) : f => f;
  const plain = o => typeof cloneInto === 'function' ? cloneInto(o, W) : o; // something that the page may read
  const no = {camera:true, mic:true, location:true, notify:true, rtc:true, clip:true, screen:true};
  // In korochat's own window the rules carry a password made at each start, so that the page can neither send rules nor see them pass.
  const PASS = '', parse = JSON.parse, detail = Object.getOwnPropertyDescriptor(W.CustomEvent.prototype, 'detail').get, stop = W.Event.prototype.stopImmediatePropagation, call = Reflect.apply;
  document.addEventListener('korochat-rules', e => { try { call(stop, e, []); const r = parse(call(detail, e, [])); if (PASS && r.pass !== PASS) return; for (const k in no) if (k in r) no[k] = !!r[k]; } catch {} });
  const said = what => document.dispatchEvent(new CustomEvent('korochat-blocked', {detail:what}));
  const denied = () => W.Promise.reject(new W.DOMException('Blocked by korochat', 'NotAllowedError'));
  const wrap = (o, name, f) => { const old = o && o[name]; if (typeof old === 'function') try { o[name] = give(function (...a) { return f.call(this, old, a); }); } catch {} };
  const N = W.Navigator.prototype, M = W.MediaDevices && W.MediaDevices.prototype;
  wrap(M, 'getUserMedia', function (old, a) {
    const c = a[0] || {}, bad = (c.video && no.camera && 'camera') || (c.audio && no.mic && 'mic');
    if (bad) { said(bad); return denied(); }
    return Reflect.apply(old, this, a);
  });
  wrap(M, 'getDisplayMedia', function (old, a) { if (no.screen) { said('screen'); return denied(); } return Reflect.apply(old, this, a); });
  const G = W.Geolocation && W.Geolocation.prototype;
  for (const n of ['getCurrentPosition', 'watchPosition']) wrap(G, n, function (old, a) { if (!no.location) return Reflect.apply(old, this, a); said('location'); if (typeof a[1] === 'function') a[1](plain({code:1, PERMISSION_DENIED:1, message:'Blocked by korochat'})); return 0; });
  for (const n of ['read', 'readText']) wrap(W.Clipboard && W.Clipboard.prototype, n, function (old, a) { if (no.clip) { said('clip'); return denied(); } return Reflect.apply(old, this, a); });
  // Calls reveal the address of the house to the other side: without this there are none.
  wrap(W.RTCPeerConnection && W.RTCPeerConnection.prototype, 'setLocalDescription', function (old, a) { if (no.rtc) { said('rtc'); return denied(); } return Reflect.apply(old, this, a); });
  // A notification says who and what on the screen, also when it is locked: it says only that there is something.
  // In korochat's own window the window does this: it has to know who wrote, to choose the tone.
  const quiet = a => no.notify && !PASS ? ['WhatsApp', plain({body:'Mensaje nuevo', tag:'korochat', silent:!!(a[1] && a[1].silent)})] : a;
  wrap(W.ServiceWorkerRegistration && W.ServiceWorkerRegistration.prototype, 'showNotification', function (old, a) { return Reflect.apply(old, this, quiet(a)); });
  if (W.Notification && typeof exportFunction !== 'function') W.Notification = new Proxy(W.Notification, {construct:(T, a) => new T(...quiet(a))});
})();
