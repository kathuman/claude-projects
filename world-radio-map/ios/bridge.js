/* Runs before the page's own script, in the iPhone app only. It gives app.js two things: a player that looks like an <audio>
   element but is the phone's own (Player.swift), and the same kind of link to the phone that the Android app has. */
(() => {
  const send = (what, data) => webkit.messageHandlers.radio.postMessage({ do: what, ...data });
  const KEY = 'world-radio-map.v1', kept = window.RADIO_KEPT;       // the phone's own copy, in case iOS has cleared the web storage
  try { if (kept && !localStorage.getItem(KEY)) localStorage.setItem(KEY, kept); } catch {}

  let id = 0, url = '', on = false, vol = 1;
  const player = {
    error: null,
    get src() { return url; }, set src(u) { url = u; },
    get volume() { return vol; }, set volume(v) { vol = v; send('volume', { v }); },
    getAttribute: a => a === 'src' ? url || null : null,
    setAttribute() {}, removeAttribute(a) { if (a === 'src') url = ''; }, load() {},
    canPlayType: () => 'maybe',
    play() { on = true; player.error = null; send('play', { id: ++id, url }); return Promise.resolve(); },
    pause() { if (on) { on = false; send('stop'); } }
  };
  const tests = new Map();
  window.RadioIPhone = {
    player,
    /* from Player.swift. An answer about an earlier station is dropped. */
    heard(n, what, why) {
      if (n !== id || !on) return;
      if (what === 'playing') player.onplaying?.();
      else if (what === 'waiting') player.onwaiting?.();
      else if (what === 'paused') { on = false; window.radioApp?.stop(); }                       // a call, or the headphones came out
      else if (what === 'error') { player.error = { message: why }; player.onerror?.(); }
    },
    probe: u => new Promise(done => { const n = ++probes; tests.set(n, done); send('probe', { id: n, url: u }); }),
    probed(n, fine) { tests.get(n)?.(fine); tests.delete(n); },
    state: (state, name, place) => send('state', { state, name, place }),
    keep: text => send('keep', { text }),
    sleep: minutes => send('sleep', { minutes }),
    share: text => send('share', { text }),
    save: (name, text) => send('save', { name, text }),
    output: () => send('output'),
    ready: () => send('ready')
  };
  let probes = 0;
  for (const k of ['log', 'info', 'warn', 'error']) { const f = console[k]; console[k] = (...a) => { f.apply(console, a); send('log', { text: a.map(String).join(' ') }); }; }
  addEventListener('error', e => send('log', { text: 'script error: ' + e.message }));
})();
