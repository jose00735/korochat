// The "Editor de código" skin's scenery: a code editor around WhatsApp, rain behind it, and consoles that seem busy.
// All of it is invented here. Nothing runs, nothing is read from the computer, nothing is sent.
globalThis.korochatIDE = (() => {
  'use strict';
  const R = Math.random, pick = l => l[R() * l.length | 0], int = (a, b) => a + (R() * (b - a + 1) | 0), two = n => String(n).padStart(2, '0');
  const CRATES = ['serde', 'tokio', 'bytes', 'hashbrown', 'tracing', 'parking_lot', 'rustls', 'hyper', 'tower', 'smallvec', 'regex', 'itoa', 'memchr', 'futures-util', 'ahash', 'indexmap', 'arrayvec', 'thiserror', 'slab', 'mio'];
  const MODS = ['queue', 'scheduler', 'cache', 'parser', 'router', 'session', 'index', 'codec', 'storage', 'planner'], DOES = ['drains_in_order', 'survives_restart', 'rejects_bad_input', 'keeps_capacity', 'merges_ranges', 'is_idempotent', 'evicts_oldest', 'retries_twice', 'splits_evenly', 'handles_empty'];
  const PATHS = ['/v2/jobs', '/v2/jobs/next', '/health', '/v2/index/rebuild', '/v2/metrics', '/v2/blobs', '/v2/locks'];
  const now = () => { const d = new Date(); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(':'); };
  let box, timers = [], on = false, loop = 0;
  const $ = i => box.querySelector('#' + i);
  function line(where, ...parts) { // parts: text, or [class, text]
    const l = document.createElement('div'); for (const p of parts) { const s = document.createElement('span'); if (Array.isArray(p)) { s.className = p[0]; s.textContent = p[1]; } else s.textContent = p; l.append(s); }
    const w = $(where); w.append(l); while (w.childElementCount > 40) w.firstChild.remove();
  }
  function* build() {
    for (;;) {
      line('ia', ['d', '[watch] '], `change in crates/atlas-${pick(MODS)}/src/lib.rs`); yield 700;
      line('ia', ['k', '❯ '], 'cargo test --workspace'); yield 500;
      for (let i = int(4, 11); i--;) { line('ia', ['g', '   Compiling '], `${pick(CRATES)} v${int(0, 4)}.${int(0, 30)}.${int(0, 12)}`); yield int(90, 800); }
      const m = pick(MODS); line('ia', ['g', '   Compiling '], `atlas-${m} v0.9.${int(1, 40)}`); yield 1800;
      if (R() < .4) { line('ia', ['y', 'warning'], ': unused variable: `span`'); line('ia', ['b', '  --> '], `crates/atlas-${m}/src/lib.rs:${int(20, 480)}:${int(5, 40)}`); yield 600; }
      line('ia', ['g', '    Finished '], `\`test\` profile in ${int(3, 21)}.${two(int(0, 99))}s`); yield 400;
      const n = int(6, 14); for (let i = n; i--;) { line('ia', `test ${m}::${pick(DOES)} ... `, ['g', 'ok']); yield int(40, 420); }
      line('ia', 'test result: ', ['g', 'ok'], `. ${n} passed; 0 failed; finished in 0.${two(int(4, 99))}s`); yield int(4000, 9000);
    }
  }
  function* logs() {
    for (;;) {
      const r = R(), t = ['d', now() + ' '];
      if (r < .74) { const ms = int(1, 90), c = pick([200, 200, 200, 201, 204, 304]); line('ib', t, ['g', 'INFO  '], `${pick(['GET ', 'POST'])} ${pick(PATHS)} `, ['k', String(c)], ` ${ms}ms`); }
      else if (r < .92) line('ib', t, ['b', 'DEBUG '], `worker-${int(1, 8)} took batch ${int(1000, 9999).toString(16)} (${int(3, 64)} items)`);
      else line('ib', t, ['y', 'WARN  '], `slow flush on shard ${int(0, 15)}: ${int(210, 900)}ms`);
      yield pick([80, 160, 400, 900, 1700]);
    }
  }
  const load = Array.from({length:8}, () => R() * 60 + 10), wave = Array(60).fill(0); let mem = 41;
  function* monitor() {
    for (;;) {
      const bar = (v, n = 18) => '▮'.repeat(Math.round(v / 100 * n)).padEnd(n, '·'); mem = Math.min(78, Math.max(30, mem + R() * 3 - 1.5));
      load.forEach((v, i) => load[i] = Math.min(99, Math.max(3, v + R() * 34 - 17))); wave.push(R() * R() * 8 | 0); wave.shift();
      const procs = [['rustc', 38], ['rust-analyzer', 21], ['atlasd', 12], ['postgres', 6], ['node', 4]].map(([n, c]) => `${n.padEnd(15)}${(c + R() * 9).toFixed(1).padStart(5)}%`);
      $('ic').textContent = load.map((v, i) => `cpu${i} ${bar(v)} ${String(v | 0).padStart(2)}%   ${procs[i] || ''}`).concat(`mem  ${bar(mem)} ${mem | 0}%`, '', 'net  ' + wave.map(v => ' ▁▂▃▄▅▆▇'[v]).join('')).join('\n'); yield 1000;
    }
  }
  function play(g) { const slot = timers.push(0) - 1; (function next() { if (on) timers[slot] = setTimeout(next, g.next().value); })(); }

  /* The rain, in steps as on a terminal: about twenty pictures a second are enough, and cost little. */
  const SIGNS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789:=*+<>', CELL = 15; let drops = [], last = 0, size = '';
  function rain(t) {
    if (!on) return; loop = requestAnimationFrame(rain); if (t - last < 48) return; last = t;
    const c = $('rain'), g = c.getContext('2d', {alpha:false}), css = getComputedStyle(document.documentElement), wall = css.getPropertyValue('--k-wall-rgb'), ink = css.getPropertyValue('--k-accent-rgb'), head = css.getPropertyValue('--k-text');
    if (size !== innerWidth + 'x' + innerHeight + wall) { size = innerWidth + 'x' + innerHeight + wall; c.width = innerWidth; c.height = innerHeight; g.fillStyle = `rgb(${wall})`; g.fillRect(0, 0, c.width, c.height); drops = Array.from({length:Math.ceil(innerWidth / CELL)}, () => ({y:R() * -60, v:.3 + R() * .6})); }
    g.fillStyle = `rgba(${wall}, .09)`; g.fillRect(0, 0, c.width, c.height); g.font = '14px monospace';
    drops.forEach((d, x) => {
      const before = Math.floor(d.y); d.y += d.v; const y = Math.floor(d.y); if (y === before) return;
      g.fillStyle = `rgba(${ink}, .8)`; g.fillText(d.s || pick(SIGNS), x * CELL, before * CELL); d.s = pick(SIGNS); g.fillStyle = head; g.fillText(d.s, x * CELL, y * CELL);
      if (y * CELL > c.height && R() < .04) { d.y = R() * -30; d.v = .3 + R() * .6; }
    });
  }
  return {
    html: `<div id="ide" hidden><canvas id="rain"></canvas><div id="itop"><div class="im"><i></i>${['File', 'Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal', 'Help'].map(x => `<span>${x}</span>`).join('')}<b>session.ts — atlas</b></div><div class="it"><span class="on">session.ts</span><span>scheduler.rs</span><span>Cargo.toml</span><button id="vendor" hidden>vendor.lock</button></div></div>
      <div id="icon"><section><h4>cargo watch</h4><div id="ia"></div></section><section><h4>logs: staging</h4><div id="ib"></div></section><section><h4>monitor</h4><pre id="ic"></pre></section></div><div id="ibar"><span>⎇ main*</span><span>0↓ 2↑</span><span>⚠ 1</span><b></b><span>Ln 128, Col 14</span><span>Spaces: 2</span><span>UTF-8</span><span>TypeScript</span></div></div>`,
    attach: el => { box = el; },
    show: v => { box.hidden = !v; },
    run(v) {
      if (v === on) return; on = v; timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(loop); if (!v) return;
      if (matchMedia('(prefers-reduced-motion:reduce)').matches) { on = false; if (!$('ia').childElementCount) { const a = build(), b = logs(); for (let i = 0; i < 24; i++) { a.next(); b.next(); } monitor().next(); } return; }
      if (!$('ib').childElementCount) { const b = logs(), a = build(); for (let i = 0; i < 14; i++) { b.next(); a.next(); } } // as if it had been open for a while
      play(build()); play(logs()); play(monitor()); loop = requestAnimationFrame(rain);
    },
  };
})();
