// Inside korochat's own window: Qt carries the messages, over a channel that only this layer's world has. WhatsApp's page does not see it.
globalThis.korochatIO = (() => {
  let n = 0; const waiting = new Map();
  const door = new Promise(ok => new QWebChannel(qt.webChannelTransport, c => {
    const k = c.objects.korochat; k.answered.connect((i, r) => { const f = waiting.get(i); waiting.delete(i); if (f) try { f(JSON.parse(r)); } catch { f({error:'none'}); } }); ok(k);
  }));
  const call = async (what, q = {}) => { const k = await door, i = ++n; return new Promise(ok => { waiting.set(i, ok); k.ask(i, what, JSON.stringify(q)); }); };
  return {
    app: true,
    pass: 'KOROCHAT-PASS',
    css: n => globalThis.korochatCSS[n],
    load: () => call('settings'),
    save: s => call('save', s),
    ask: call,
    on: async f => { (await door).asked.connect(f); }, // from the symbol in the tray
    tell: async (what, v) => { (await door).tell(what, String(v)); },
  };
})();
