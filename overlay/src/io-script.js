// As a userscript (Violentmonkey, Tampermonkey).
globalThis.korochatIO = {
  css: n => globalThis.korochatCSS[n],
  load: async () => GM_getValue('settings', {}),
  save: s => GM_setValue('settings', s),
  ask: (what, q) => new Promise(ok => GM_xmlhttpRequest({method:'POST', url:'http://127.0.0.1:47322/' + what, headers:{'X-Korochat':(GM_getValue('settings', {}).key || 'none')}, data:JSON.stringify(q), timeout:40000,
    onload:r => { try { ok(JSON.parse(r.responseText)); } catch { ok({error:'none'}); } }, onerror:() => ok({error:'none'}), ontimeout:() => ok({error:'none'})})),
};
