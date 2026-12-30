// As an extension: settings in its own storage; only its background part may talk to korochat's agent.
globalThis.korochatIO = {
  css: n => globalThis.korochatCSS[n],
  load: async () => (await chrome.storage.local.get('settings')).settings || {},
  save: s => chrome.storage.local.set({settings:s}),
  ask: async (what, q) => { try { return await chrome.runtime.sendMessage({what, q}) || {error:'none'}; } catch { return {error:'none'}; } },
};
