// Talks to korochat's agent on this computer, and to nothing else.
const PORT = 47322;
chrome.runtime.onMessage.addListener((m, from, answer) => {
  if (from.id !== chrome.runtime.id || !['status', 'ask', 'wait', 'cancel', 'watch', 'pin'].includes(m.what)) return;
  (async () => {
    try {
      const key = ((await chrome.storage.local.get('settings')).settings || {}).key || 'none';
      const r = await fetch(`http://127.0.0.1:${PORT}/${m.what}`, {method:'POST', headers:{'X-Korochat':key}, body:JSON.stringify(m.q || {})});
      answer(await r.json());
    } catch { answer({error:'none'}); }
  })();
  return true;
});
