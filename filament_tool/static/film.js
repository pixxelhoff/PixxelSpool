// PixxelSpool design film: a short film (about 48 s) about the Liquid Glass design, offered once after the update
// notes and any time from Options › App. No video file: the pictures are the app's own elements, animated with the
// Web Animations API on one clock (so the film can pause and seek), and the sound is made live with Web Audio on
// the audio clock (a pad, bass, a plucked arpeggio, soft drums and glass sounds). Sharp on every screen, in every
// language, and small. Texts go through L() like the rest of the app.
const FILM_ID = "design1";
// two scenes got one bar (2.4 s) longer each: the "More" menu and the shopping list. Times are written as in the first
// cut of the film; ft() turns them into film time (everything after a cut moves back by its gap, pictures and sound alike)
// 1.1: the "•••" menu stays open one bar longer (third cut), and the film opens with the loading screen (INTRO, one bar
// before time 0: its pictures are written at negative times, everything else moves back by it, the beat included)
const CUTS = [[24.8, 2.4], [30.1, 2.4], [31.3, 2.4]], INTRO = 2.4;
const ft = (t) => CUTS.reduce((x, [c, g]) => (t >= c ? x + g : x), t + INTRO), FILM_LEN = INTRO + 38.5 + CUTS.reduce((a, c) => a + c[1], 0);
// "1.1.0-beta.1" is shown as "1.1-beta.1"
const filmVer = (v) => String(v).replace(/^(\d+\.\d+)\.0(?=-|$)/, "$1");
const filmDue = () => pref("filmSeen", "") !== FILM_ID;

// ---------------------------------------------------------------------------------------------------- sound
function filmSound() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  let ctx; try { ctx = new AC(); } catch (e) { return null; }
  const out = ctx.createDynamicsCompressor();
  Object.assign(out, {}); out.threshold.value = -16; out.knee.value = 12; out.ratio.value = 3; out.attack.value = 0.01; out.release.value = 0.25;
  out.connect(ctx.destination);
  const fade = ctx.createGain(); fade.connect(out);   // the closing fade, apart from the sound on/off of master
  const master = ctx.createGain(); master.gain.value = 0; master.connect(fade);
  const impulse = (sec, decay) => {
    const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  };
  const rev = ctx.createConvolver(); rev.buffer = impulse(3.4, 2.8);
  const revIn = ctx.createGain(), revOut = ctx.createGain(); revOut.gain.value = 0.6; revIn.connect(rev); rev.connect(revOut); revOut.connect(master);
  // a dotted-eighth echo for the plucks
  const dl = ctx.createDelay(1.5), fb = ctx.createGain(), dlf = ctx.createBiquadFilter(), dlOut = ctx.createGain();
  dl.delayTime.value = 0.45; fb.gain.value = 0.3; dlf.type = "lowpass"; dlf.frequency.value = 3000; dlOut.gain.value = 0.45;
  dl.connect(dlf); dlf.connect(fb); fb.connect(dl); dlf.connect(dlOut); dlOut.connect(master); dlOut.connect(revIn);
  const bus = (g, r) => { const n = ctx.createGain(); n.gain.value = g; n.connect(master); const s = ctx.createGain(); s.gain.value = r; n.connect(s); s.connect(revIn); return n; };
  const padBus = bus(0.2, 0.75), bassBus = bus(0.42, 0.08), pluckBus = bus(0.13, 0.5), drumBus = bus(0.42, 0.06), fxBus = bus(0.5, 0.5);
  pluckBus.connect(dl);
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const hz = (n) => { const m = /^([A-G])(#|b)?(-?\d)$/.exec(n); return 440 * Math.pow(2, (NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (+m[3] + 1) * 12 - 69) / 12); };
  const osc = (type, f, t, end, dest) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dest); o.start(t); o.stop(end); return o; };
  const gain = (dest, v = 0) => { const g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; };
  const noise = (t, end, dest) => { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(dest); s.start(t); s.stop(end); return s; };
  const panner = (dest, p) => { if (!ctx.createStereoPanner) return dest; const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(dest); return n; };

  const pad = (t, dur, notes, v = 1) => {
    for (const [i, n] of notes.entries()) {
      const f = hz(n), g = gain(panner(padBus, (i % 2 ? 0.35 : -0.35) * (i / notes.length)));
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.4; lp.connect(g);
      lp.frequency.setValueAtTime(650, t); lp.frequency.linearRampToValueAtTime(1500, t + dur * 0.6); lp.frequency.linearRampToValueAtTime(900, t + dur + 1.5);
      const end = t + dur + 2.6;
      osc("sawtooth", f, t, end, lp).detune.value = -7;
      osc("sawtooth", f, t, end, lp).detune.value = 7;
      const sub = gain(lp, 0.6); osc("triangle", f / 2, t, end, sub);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11 * v, t + 0.8); g.gain.setTargetAtTime(0.085 * v, t + 0.8, 0.6); g.gain.setTargetAtTime(0, t + dur, 0.55);
    }
  };
  const pluck = (t, n, v = 1) => {
    const f = hz(n), g = gain(panner(pluckBus, (Math.random() - 0.5) * 0.8));
    osc("sine", f, t, t + 1.2, g); const h = gain(g, 0.35); osc("triangle", f * 2, t, t + 1.2, h);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
  };
  const bass = (t, n, dur, v = 1) => {
    const f = hz(n), g = gain(bassBus);
    osc("sine", f, t, t + dur + 0.6, g); const h = gain(g, 0.18); osc("triangle", f * 2, t, t + dur + 0.6, h);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.55 * v, t + 0.03); g.gain.setTargetAtTime(0.32 * v, t + 0.05, 0.25); g.gain.setTargetAtTime(0, t + dur, 0.12);
  };
  const kick = (t, v = 1) => {
    const g = gain(drumBus), o = osc("sine", 140, t, t + 0.5, g);
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.13);
    g.gain.setValueAtTime(0.9 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
  };
  const hat = (t, v = 1) => {
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7500;
    const g = gain(panner(drumBus, 0.3)); hp.connect(g); noise(t, t + 0.12, hp);
    g.gain.setValueAtTime(0.14 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  };
  const whoosh = (t, dur, v = 1, f0 = 250, f1 = 2600) => {
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.9;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null, g = gain(fxBus);
    if (p) { p.connect(g); bp.connect(p); p.pan.setValueAtTime(-0.6, t); p.pan.linearRampToValueAtTime(0.6, t + dur); } else bp.connect(g);
    noise(t, t + dur + 0.1, bp);
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.65); bp.frequency.exponentialRampToValueAtTime(f0 * 2.5, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * v, t + dur * 0.65); g.gain.linearRampToValueAtTime(0, t + dur);
  };
  // glass: a few inharmonic partials, the higher ones fade first
  const tink = (t, f = 2093, v = 1) => {
    [[1, 1, 1.6], [2.756, 0.45, 0.9], [5.404, 0.22, 0.5], [8.933, 0.1, 0.3]].forEach(([r, a, d]) => {
      const g = gain(panner(fxBus, 0.15)); osc("sine", f * r, t, t + d + 0.1, g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * a * v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, t + d);
    });
  };
  const drop = (t, v = 1) => {
    const g = gain(fxBus), o = osc("sine", 1500, t, t + 0.4, g);
    o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(340, t + 0.17);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.38 * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    tink(t + 0.03, 2637, 0.35 * v);
  };
  const bloop = (t, v = 1) => {
    const g = gain(fxBus), o = osc("sine", 420, t, t + 0.25, g);
    o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(820, t + 0.1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  };
  const pop = (t, v = 1) => {
    const g = gain(fxBus), o = osc("sine", 520, t, t + 0.2, g);
    o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(980, t + 0.05);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22 * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    hat(t, 0.5 * v);
  };
  const boom = (t, v = 1) => {
    const g = gain(bassBus), o = osc("sine", 62, t, t + 3, g);
    o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(42, t + 1.2);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.8 * v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 2.8);
  };
  const shimmer = (t, end) => {
    for (const [n, p] of [["D6", -0.5], ["A6", 0.5], ["E7", 0]]) {
      const g = gain(panner(padBus, p)), lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 0.4 + Math.random() * 0.5; lg.gain.value = 0.012; lfo.connect(lg); lg.connect(g.gain); lfo.start(t); lfo.stop(end);
      osc("sine", hz(n), t, end, g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.03, t + 2.5); g.gain.setTargetAtTime(0, end - 1.2, 0.4);
    }
  };

  // the score, in film seconds
  const CH = [
    ["D3", "A3", "C#4", "E4", "F#4"], ["B2", "F#3", "A3", "C#4", "D4"], ["G2", "D3", "F#3", "A3", "B3"], ["A2", "E3", "F#3", "B3", "D4"],
    ["D3", "A3", "C#4", "E4", "F#4"], ["F#2", "C#3", "E3", "A3", "C#4"], ["G2", "D3", "F#3", "A3", "B3"], ["A2", "E3", "A3", "B3", "D4"],
    ["B2", "F#3", "A3", "C#4", "D4"], ["A2", "E3", "F#3", "B3", "D4"], ["G2", "D3", "F#3", "A3", "B3"], ["E2", "B2", "D3", "F#3", "G3"],
    ["F#2", "C#3", "E3", "A3", "C#4"], ["G2", "D3", "F#3", "A3", "B3"], ["A2", "G3", "B3", "D4", "F#4"],
  ];
  const FINAL = ["D2", "A2", "F#3", "C#4", "E4", "A4"];
  const up = (n) => n.replace(/(-?\d)$/, (d) => +d + 1), down = (n) => n.replace(/(-?\d)$/, (d) => +d - 1);
  function score(T) {
    const at = (s) => T + ft(s), grid = (s) => T + INTRO + s;   // at: picture time, grid: the beat (not shifted by the cuts)
    // the opening: the loading screen with a soft glass shimmer, a chime as the bar is full, air as it lifts away
    shimmer(at(-2.4), at(5.5)); tink(at(-2.0), 3136, 0.3); tink(at(-0.5), 4186, 0.2); whoosh(at(-0.4), 0.6, 0.35, 600, 2600);
    pad(at(0), 3.6, ["D2", "A2", "D3"], 0.7);
    drop(at(0.45)); tink(at(1.25), 3136, 0.5);
    whoosh(at(3.15), 0.8, 0.8, 300, 3200);
    boom(at(3.9), 0.7); tink(at(3.9), 2349, 0.6);
    CH.forEach((c, i) => {
      const t = 3.9 + i * 2.4;
      pad(grid(t), 2.4, c, i === 0 ? 1.1 : 1);
      if (t >= 8.6) { bass(grid(t), down(c[0]), 1.1); bass(grid(t + 1.2), down(c[0]), 1.1, 0.8); }
      if (t >= 13.4) [1, 3, 2, 4, 3, 2, 4, 3].forEach((k, j) => pluck(grid(t + j * 0.3), up(c[k]), j % 2 ? 0.7 : 1));
      if (t >= 20.6) for (let j = 0; j < 8; j++) hat(grid(t + 0.15 + j * 0.3), j % 2 ? 0.6 : 1);
      if (t + INTRO >= ft(25.4)) for (let j = 0; j < 4; j++) kick(grid(t + j * 0.6), j ? 0.7 : 1);
    });
    // movement sounds, in step with the pictures
    whoosh(at(7.75), 0.9, 0.6);
    whoosh(at(13.2), 0.9, 0.7, 200, 1800);
    bloop(at(15.0)); tink(at(15.44), 2349, 0.7);
    bloop(at(16.35)); tink(at(16.79), 2794, 0.6);
    bloop(at(17.55), 0.8); whoosh(at(17.75), 1.4, 0.35, 600, 2400); tink(at(19.2), 2093, 0.8);
    whoosh(at(20.1), 0.8, 0.5, 300, 1400);
    whoosh(at(21.35), 0.45, 0.4, 500, 3000); whoosh(at(23.1), 0.45, 0.4, 3000, 600);
    pop(at(23.95), 0.9); tink(at(24.5), 3520, 0.25); tink(grid(25.32), 4186, 0.12); tink(grid(26.12), 4186, 0.12); pop(at(24.95), 0.5);
    whoosh(at(24.95), 0.7, 0.5);
    pop(at(25.55)); pop(at(25.75), 0.85); pop(at(25.95), 0.7);
    tink(at(29.02), 3136, 0.35); pop(at(30.5), 0.5); tink(at(30.9), 3520, 0.14);
    pop(at(29.95), 0.55); whoosh(grid(32.38), 0.45, 0.35, 400, 2400); pop(grid(32.5), 0.8);   // the shopping list opens
    [32.85, 33.0, 33.15].forEach((t) => tink(grid(t), 3520, 0.12)); pop(at(30.15), 0.45);
    whoosh(at(32.0), 0.75, 0.6, 250, 2200);
    // the finale: a wide chord, a deep boom and a glass chime
    pad(at(32.7), 5.8, FINAL, 1.2); boom(at(32.7)); bass(at(32.7), "D1", 4.5, 0.9);
    [2349, 2794, 3520].forEach((f, i) => tink(at(32.72 + i * 0.09), f, 0.7));
    tink(at(34.2), 4186, 0.25);
    fade.gain.setValueAtTime(1, at(36.2)); fade.gain.linearRampToValueAtTime(0, T + FILM_LEN + 1);
  }
  let muted = false;
  return {
    ctx,
    start(offset = 0) {
      const T = ctx.currentTime + 0.04 - offset;
      master.gain.cancelScheduledValues(ctx.currentTime); fade.gain.cancelScheduledValues(0); fade.gain.setValueAtTime(1, ctx.currentTime);
      master.gain.setValueAtTime(0, ctx.currentTime); master.gain.linearRampToValueAtTime(muted ? 0 : 0.9, ctx.currentTime + 0.6);
      score(T);
    },
    mute(on) { muted = on; master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(on ? 0 : 0.9, ctx.currentTime, 0.08); },
    pause() { ctx.suspend?.(); }, resume() { ctx.resume?.(); },
    close() { try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.08); } catch (e) {} setTimeout(() => ctx.close?.(), 400); },
  };
}

// ---------------------------------------------------------------------------------------------------- pictures
const FILM_CSS = `
html:has(body.filmopen) { overflow: hidden; }
.film:focus { outline: none; }
.film { position: fixed; inset: 0; z-index: 400; background: #000; color: #f5f5f7; overflow: hidden; opacity: 0; transition: opacity .45s ease;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased;
  touch-action: none; user-select: none; -webkit-user-select: none; }
.film.in { opacity: 1; }
.film * { box-sizing: border-box; }
.fl-stage { position: absolute; inset: 0; overflow: hidden; }
.fl-stage > * { position: absolute; }
.fl-vig { inset: 0; pointer-events: none; z-index: 40; background: radial-gradient(120% 90% at 50% 45%, transparent 55%, rgba(0,0,0,.55)); }
.fl-orbw { inset: 0; pointer-events: none; }
.fl-orb { position: absolute; width: calc(var(--u) * 80); height: calc(var(--u) * 80); margin: calc(var(--u) * -40) 0 0 calc(var(--u) * -40); border-radius: 50%; }
.fl-h, .fl-s { left: 50%; width: min(92vw, calc(var(--u) * 96)); margin-left: calc(min(92vw, calc(var(--u) * 96)) / -2); text-align: center; z-index: 30; }
.fl-h { font-weight: 700; letter-spacing: -.035em; line-height: 1.06; font-size: calc(var(--u) * var(--hs, 6.4));
  background: linear-gradient(180deg, #fff 30%, #a7a7ad); -webkit-background-clip: text; background-clip: text; color: transparent; }
.fl-s { font-weight: 500; letter-spacing: -.01em; line-height: 1.35; color: #a1a1a6; font-size: calc(var(--u) * var(--ss, 2.5)); }
.fl-drop { left: 50%; top: 46%; width: calc(var(--u) * var(--ds, 18)); height: calc(var(--u) * var(--ds, 18)); border-radius: 50%;
  background: radial-gradient(circle at 34% 28%, rgba(255,255,255,.42), rgba(255,255,255,.07) 38%, rgba(255,255,255,.02) 66%, rgba(255,255,255,.08));
  box-shadow: inset 0 2px 2px rgba(255,255,255,.75), inset 0 -10px 22px rgba(0,0,0,.6), inset 0 0 0 1px rgba(255,255,255,.22), 0 30px 80px rgba(0,0,0,.7); }
.fl-rim { position: absolute; inset: -1px; border-radius: 50%;
  background: conic-gradient(from 0deg, #ff3c8c, #ffc928, #3ce6a0, #2896ff, #aa50ff, #ff3c8c);
  -webkit-mask: radial-gradient(closest-side, transparent 84%, #000 93%, transparent 100%); mask: radial-gradient(closest-side, transparent 84%, #000 93%, transparent 100%);
  opacity: .75; mix-blend-mode: screen; filter: blur(1.5px); }
.fl-logo { left: 50%; top: 38%; width: calc(var(--u) * var(--ls, 15)); height: calc(var(--u) * var(--ls, 15)); filter: drop-shadow(0 18px 40px rgba(216,27,120,.45)); }
.fl-word { left: 0; right: 0; text-align: center; font-weight: 800; letter-spacing: -.04em; font-size: calc(var(--u) * var(--ws, 8)); color: #f5f5f7; }
.fl-word .xx { background: linear-gradient(135deg, #ff5c7a, #d81b78); -webkit-background-clip: text; background-clip: text; color: transparent; }
.fl-shine { background: linear-gradient(100deg, #f5f5f7 0 38%, #ff6a9a 44%, #ffd23f 49%, #3fe0b0 54%, #4c8dff 59%, #f5f5f7 65% 100%) 0 0 / 260% 100%;
  -webkit-background-clip: text; background-clip: text; color: transparent; font-weight: 600; }
.fl-world { left: 50%; top: 0; width: calc(var(--u) * 94); margin-left: calc(var(--u) * -47); }
.fl-wgrid { display: grid; grid-template-columns: repeat(6, 1fr); gap: calc(var(--u) * 1.3); }
.fl-tile { height: calc(var(--u) * 15); border-radius: calc(var(--u) * 1.8); padding: calc(var(--u) * 1.2); display: flex; flex-direction: column; justify-content: space-between;
  color: #fff; font-size: calc(var(--u) * 1.5); font-weight: 600; box-shadow: inset 0 1px 0 rgba(255,255,255,.25); overflow: hidden; }
.fl-tile b { font-size: calc(var(--u) * 2.5); letter-spacing: -.02em; }
.fl-tile.light { color: #1d1d1f; }
.fl-tile.free { background: transparent; border: 1px dashed rgba(255,255,255,.16); box-shadow: none; }
.fl-wdim { inset: 0; pointer-events: none; z-index: 5; background: linear-gradient(180deg, #000 0, rgba(0,0,0,.82) 24%, rgba(0,0,0,.2) 46%, rgba(0,0,0,.25) 80%, rgba(0,0,0,.7)); }
.fl-glass { background: rgba(40,40,44,.38); -webkit-backdrop-filter: blur(22px) saturate(190%); backdrop-filter: blur(22px) saturate(190%);
  border: 1px solid rgba(255,255,255,.12);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(255,255,255,.06), 0 14px 40px rgba(0,0,0,.5); }
.fl-bar { left: 50%; z-index: 20; height: calc(var(--u) * 16); width: calc(var(--u) * 90.4); }
.fl-cap { position: absolute; left: 0; top: 0; height: 100%; width: calc(var(--u) * 72); border-radius: 999px; overflow: hidden; }
.fl-more { position: absolute; right: 0; top: 0; width: calc(var(--u) * 16); height: 100%; border-radius: 50%; display: grid; place-items: center; }
.fl-more svg { grid-area: 1 / 1; width: calc(var(--u) * 6); height: calc(var(--u) * 6); }
.fl-tab { position: absolute; top: calc(var(--u) * 1); width: calc(var(--u) * 17.5); height: calc(var(--u) * 14); display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: calc(var(--u) * .5); color: #f5f5f7; font-size: calc(var(--u) * 2.4); font-weight: 600; letter-spacing: -.01em; }
.fl-tab svg { width: calc(var(--u) * 6); height: calc(var(--u) * 6); }
.fl-tab.on { color: #4c8dff; }
.fl-tab span { white-space: nowrap; }
.fl-knob { position: absolute; left: calc(var(--u) * 1); top: calc(var(--u) * 1); width: calc(var(--u) * 17.5); height: calc(var(--u) * 14); border-radius: 999px;
  background: rgba(255,255,255,.11); box-shadow: inset 0 1px 0 rgba(255,255,255,.14); }
.fl-lens { position: absolute; left: calc(var(--u) * 1); top: calc(var(--u) * 1); width: calc(var(--u) * 17.5); height: calc(var(--u) * 14); border-radius: 999px; z-index: 3;
  overflow: hidden; background: rgba(36,36,40,.72); -webkit-backdrop-filter: blur(14px) saturate(180%) brightness(1.12); backdrop-filter: blur(14px) saturate(180%) brightness(1.12);
  box-shadow: inset 0 1.5px .5px rgba(255,255,255,.62), inset 0 -3px 6px rgba(0,0,0,.45), inset 0 0 0 .5px rgba(255,255,255,.35), 0 10px 26px rgba(0,0,0,.45); }
.fl-lens::after { content: ""; position: absolute; inset: 0; border-radius: inherit; background: radial-gradient(80% 50% at 35% 0%, rgba(255,255,255,.22), transparent 60%); }
.fl-zone { position: absolute; inset: 0; isolation: isolate; }
.fl-zone.in { -webkit-mask: radial-gradient(closest-side, #000 76%, transparent 92%); mask: radial-gradient(closest-side, #000 76%, transparent 92%); }
.fl-zone.ring { -webkit-mask: radial-gradient(closest-side, transparent 76%, #000 92%); mask: radial-gradient(closest-side, transparent 76%, #000 92%); }
.fl-ch { position: absolute; inset: 0; mix-blend-mode: screen; }
.fl-ch.r { filter: url(#lch-r); } .fl-ch.g { filter: url(#lch-g); } .fl-ch.b { filter: url(#lch-b); }
.fl-mv { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.fl-row { position: absolute; left: 0; top: 0; }
.fl-row .fl-tab { top: 0; }
.fl-menu { position: absolute; right: 0; bottom: calc(var(--u) * 19); width: calc(var(--u) * 58); border-radius: calc(var(--u) * 5.5); padding: calc(var(--u) * 2.4) calc(var(--u) * 2.2) calc(var(--u) * 1.4); z-index: 8;
  transform-origin: calc(100% - var(--u) * 8) calc(100% + var(--u) * 11); background: rgba(48,48,52,.6); display: flex; flex-direction: column; gap: calc(var(--u) * 1.3); }
.fl-mdim { inset: 0; z-index: 15; background: rgba(0,0,0,.5); pointer-events: none; }
.fl-mhead { font-size: calc(var(--u) * 2.6); font-weight: 700; letter-spacing: -.01em; }
.fl-mcap { display: flex; justify-content: space-between; align-items: baseline; gap: calc(var(--u) * 1.5); font-size: calc(var(--u) * 2.2); }
.fl-mcap span { color: #a1a1a6; font-size: calc(var(--u) * 1.9); white-space: nowrap; }
.fl-mcap span b { color: #4cd07d; }
.fl-menu .fl-mbar { height: calc(var(--u) * 1.1); margin: 0; }
.fl-mnums { display: grid; grid-template-columns: repeat(4, 1fr); text-align: center; padding-bottom: calc(var(--u) * 1.2); border-bottom: 1px solid rgba(255,255,255,.1); }
.fl-mnums span { display: flex; flex-direction: column; gap: calc(var(--u) * .2); }
.fl-mnums b { font-size: calc(var(--u) * 3.2); font-variant-numeric: tabular-nums; }
.fl-mnums em { font-style: normal; font-size: calc(var(--u) * 1.6); color: #a1a1a6; }
.fl-mconn { list-style: none; margin: 0; padding: 0 0 calc(var(--u) * 1.2); display: flex; flex-direction: column; gap: calc(var(--u) * 1); border-bottom: 1px solid rgba(255,255,255,.1); }
.fl-mconn li { display: flex; align-items: center; gap: calc(var(--u) * 1.2); font-size: calc(var(--u) * 2.1); }
.fl-mconn li > span { flex: 1; }
.fl-mconn li > i { width: calc(var(--u) * 1.2); height: calc(var(--u) * 1.2); border-radius: 50%; background: #4cd07d; box-shadow: 0 0 8px rgba(76,208,125,.6); }
.fl-mconn em { font-style: normal; color: #a1a1a6; font-size: calc(var(--u) * 1.8); }
.fl-mitem { display: flex; align-items: center; gap: calc(var(--u) * 1.8); padding: calc(var(--u) * 1.1) calc(var(--u) * 1.2); margin: 0 calc(var(--u) * -.8); border-radius: calc(var(--u) * 3); font-size: calc(var(--u) * 2.6); font-weight: 500; }
.fl-mitem svg { width: calc(var(--u) * 4); height: calc(var(--u) * 4); }
.fl-bento { left: 50%; display: grid; gap: calc(var(--u) * 2); z-index: 10; }
.fl-card { border-radius: calc(var(--u) * 4); padding: calc(var(--u) * 2.6); display: flex; flex-direction: column; gap: calc(var(--u) * 1.8); background: rgba(44,44,48,.5); }
.fl-chead { display: flex; align-items: center; gap: calc(var(--u) * 1.8); }
.fl-chead > div { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: calc(var(--u) * .4); }
.fl-chead b { font-size: calc(var(--u) * 3.2); letter-spacing: -.02em; }
.fl-k { font-size: calc(var(--u) * 1.8); color: #a1a1a6; font-weight: 600; }
.fl-sw { width: calc(var(--u) * 7); height: calc(var(--u) * 7); border-radius: 50%; flex: none; box-shadow: inset 0 -4px 8px rgba(0,0,0,.25), inset 0 2px 2px rgba(255,255,255,.35); }
.fl-dots { font-weight: 800; letter-spacing: .1em; color: #a1a1a6; font-size: calc(var(--u) * 2.4); }
.fl-pic { width: calc(var(--u) * 7); height: calc(var(--u) * 7); flex: none; color: #f5f5f7; display: grid; place-items: center; }
.fl-pic svg { width: 100%; height: 100%; }
.fl-pill { align-self: flex-start; font-size: calc(var(--u) * 1.8); font-weight: 600; color: #4cd07d; background: rgba(76,208,125,.16); border-radius: 99px; padding: calc(var(--u) * .3) calc(var(--u) * 1.2); }
.fl-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: calc(var(--u) * 1.2); }
.fl-tile2 { background: rgba(255,255,255,.07); border-radius: calc(var(--u) * 2.4); padding: calc(var(--u) * 1.5) calc(var(--u) * 1.7); display: flex; flex-direction: column; gap: calc(var(--u) * .3); min-width: 0; }
.fl-tile2 > span { font-size: calc(var(--u) * 1.75); color: #a1a1a6; }
.fl-tile2 > b { font-size: calc(var(--u) * 3.6); letter-spacing: -.02em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.fl-tile2 > em { font-style: normal; font-size: calc(var(--u) * 1.7); color: #a1a1a6; white-space: nowrap; }
.fl-meter { display: block; height: calc(var(--u) * .8); border-radius: 99px; background: rgba(255,255,255,.12); overflow: hidden; margin-top: calc(var(--u) * .6); }
.fl-meter > i { display: block; height: 100%; border-radius: 99px; background: #4cd07d; transform-origin: 0 50%; }
.fl-meter.acc > i { background: #4c8dff; }
.fl-rows { display: flex; flex-direction: column; background: rgba(255,255,255,.05); border-radius: calc(var(--u) * 2.4); overflow: hidden; }
.fl-r { position: relative; display: flex; justify-content: space-between; align-items: center; gap: calc(var(--u) * 2); padding: calc(var(--u) * 1.5) calc(var(--u) * 1.8);
  font-size: calc(var(--u) * 2.1); overflow: hidden; }
.fl-r + .fl-r { border-top: 1px solid rgba(255,255,255,.08); }
.fl-r > span { color: #a1a1a6; }
.fl-r > b { font-weight: 600; position: relative; display: inline-grid; justify-items: end; }
.fl-r > b > span { grid-area: 1 / 1; white-space: nowrap; }
.fl-btns { display: flex; gap: calc(var(--u) * 1.2); }
.fl-btn { flex: 1; text-align: center; border-radius: 99px; padding: calc(var(--u) * 1.4); font-size: calc(var(--u) * 2.1); font-weight: 600; background: rgba(255,255,255,.1); }
.fl-btn.primary { background: #2f7bf6; box-shadow: 0 8px 22px rgba(47,123,246,.4); }
.fl-li { display: flex; align-items: center; gap: calc(var(--u) * 1.8); padding: calc(var(--u) * 1.6) calc(var(--u) * 1.8); position: relative; overflow: hidden; }
.fl-li + .fl-li { border-top: 1px solid rgba(255,255,255,.08); }
.fl-li .icon { width: calc(var(--u) * 4); height: calc(var(--u) * 4); fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; color: #4c8dff; flex: none; }
.fl-li > div { flex: 1; display: flex; flex-direction: column; gap: calc(var(--u) * .3); }
.fl-li b { font-size: calc(var(--u) * 2.3); }
.fl-li em { font-style: normal; color: #a1a1a6; font-size: calc(var(--u) * 1.8); }
.fl-li .chev { color: #6e6e73; font-size: calc(var(--u) * 3); }
.fl-sheet { z-index: 16; border-radius: calc(var(--u) * 4.5); padding: calc(var(--u) * 2.6); display: flex; flex-direction: column; gap: calc(var(--u) * .4); background: rgba(48,48,52,.62); }
.fl-shead { display: flex; align-items: center; gap: calc(var(--u) * 1.8); padding-bottom: calc(var(--u) * 1.4); }
.fl-shead .icon { width: calc(var(--u) * 4.4); height: calc(var(--u) * 4.4); fill: none; stroke: #4c8dff; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; flex: none; }
.fl-shead > div, .fl-srow > div { flex: 1; display: flex; flex-direction: column; gap: calc(var(--u) * .3); min-width: 0; }
.fl-shead b { font-size: calc(var(--u) * 3.1); letter-spacing: -.02em; }
.fl-shead em { font-style: normal; color: #a1a1a6; font-size: calc(var(--u) * 1.9); }
.fl-srow { display: flex; align-items: center; gap: calc(var(--u) * 1.8); padding: calc(var(--u) * 1.3) 0; border-top: 1px solid rgba(255,255,255,.08); }
.fl-srow .fl-sw { width: calc(var(--u) * 5); height: calc(var(--u) * 5); }
.fl-srow b { font-size: calc(var(--u) * 2.4); }
.fl-qty { font-weight: 600; font-size: calc(var(--u) * 2.2); color: #a1a1a6; font-variant-numeric: tabular-nums; }
.fl-pop { z-index: 16; border-radius: calc(var(--u) * 2.8); padding: calc(var(--u) * .6) 0; background: rgba(48,48,52,.7); font-size: calc(var(--u) * 2.1); }
.fl-pop > div { padding: calc(var(--u) * 1.3) calc(var(--u) * 2.2); }
.fl-pop > div + div { border-top: 1px solid rgba(255,255,255,.08); }
.fl-pop > .bad { color: #ff6961; }
.fl-dots { display: inline-block; }
.fl-flash { position: absolute; inset: 0; background: rgba(255,255,255,.1); opacity: 0; }
.fl-end { left: 0; right: 0; display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * 1.6); z-index: 35; }
.fl-go { pointer-events: auto; border: 0; cursor: pointer; font: inherit; font-weight: 600; font-size: calc(var(--u) * 2.6); color: #fff; padding: calc(var(--u) * 1.6) calc(var(--u) * 5);
  border-radius: 99px; background: rgba(255,255,255,.14); -webkit-backdrop-filter: blur(20px) saturate(180%); backdrop-filter: blur(20px) saturate(180%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 6px 18px rgba(0,0,0,.28); }
.fl-end.wait button { pointer-events: none; }
.fl-go:hover { background: rgba(255,255,255,.2); }
.fl-again { pointer-events: auto; border: 0; background: none; color: #a1a1a6; font: inherit; font-size: calc(var(--u) * 2); cursor: pointer; padding: calc(var(--u) * 1); }
.fl-again:hover { color: #f5f5f7; }
.fl-ver { font-size: calc(var(--u) * 1.9); color: #6e6e73; }
.fl-ctl { position: absolute; top: max(14px, env(safe-area-inset-top)); right: max(14px, env(safe-area-inset-right)); z-index: 50; display: flex; gap: 8px; }
.fl-ctl button { border: 0; font: inherit; font-size: 14px; font-weight: 600; color: #f5f5f7; height: 38px; min-width: 38px; padding: 0 14px; border-radius: 99px; cursor: pointer;
  background: rgba(255,255,255,.12); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); display: grid; place-items: center; }
.fl-ctl button.ico { padding: 0; }
.fl-ctl svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.fl-ctl button:hover { background: rgba(255,255,255,.2); }
.fl-ctl .off { display: none; }
.fl-poster { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(var(--u) * 2.2); text-align: center; padding: 6vw; z-index: 45;
  transition: opacity .45s ease, filter .45s ease, transform .6s cubic-bezier(.2,.8,.2,1); }
.fl-poster.gone { opacity: 0; filter: blur(10px); transform: scale(1.06); pointer-events: none; }
.fl-poster .fl-drop { position: relative; left: auto; top: auto; margin-bottom: calc(var(--u) * 2); animation: flbreath 4s ease-in-out infinite; }
.fl-poster .fl-h { position: static; margin: 0; width: auto; }
.fl-poster .fl-s { position: static; margin: 0; width: auto; max-width: calc(var(--u) * 70); }
.fl-pbtns { display: flex; gap: 12px; margin-top: calc(var(--u) * 2); flex-wrap: wrap; justify-content: center; }
.fl-pbtns button { font-size: max(15px, calc(var(--u) * 2.3)); }
.fl-play { background: #f5f5f7 !important; color: #000 !important; display: inline-flex; align-items: center; gap: 10px; }
.fl-play svg { width: 1em; height: 1em; fill: currentColor; }
.fl-pnote { font-size: max(12px, calc(var(--u) * 1.7)); color: #6e6e73; margin: 0; }
.fl-poster .fl-rim, .film .fl-rim { animation: flspin 7s linear infinite; }
.fl-orbw .fl-orb { animation: fldrift var(--d, 11s) ease-in-out infinite alternate; }
@keyframes flspin { to { transform: rotate(360deg); } }
@keyframes flbreath { 50% { transform: scale(1.05); } }
@keyframes fldrift { to { transform: translate(var(--dx, 8vw), var(--dy, 6vh)) scale(1.12); } }
.fl-boot { inset: 0; display: grid; place-items: center; z-index: 35; pointer-events: none; }
.fl-borb { position: absolute; width: 70vmax; height: 70vmax; border-radius: 50%; }
.fl-borb.b1 { left: -28vmax; top: -30vmax; background: radial-gradient(closest-side, rgba(255,92,138,.45), transparent); }
.fl-borb.b2 { right: -30vmax; top: -8vmax; background: radial-gradient(closest-side, rgba(76,141,255,.4), transparent); }
.fl-borb.b3 { left: -6vmax; bottom: -40vmax; background: radial-gradient(closest-side, rgba(60,230,160,.32), transparent); }
.fl-bbox { position: relative; display: grid; justify-items: center; gap: calc(var(--u) * 3.4); }
.fl-bdrop { position: relative; width: calc(var(--u) * var(--bs, 20)); height: calc(var(--u) * var(--bs, 20)); border-radius: 50%; display: grid; place-items: center;
  background: radial-gradient(circle at 34% 26%, rgba(255,255,255,.55), rgba(255,255,255,.12) 40%, rgba(255,255,255,.03) 68%, rgba(255,255,255,.12));
  box-shadow: inset 0 2px 2px rgba(255,255,255,.8), inset 0 -12px 24px rgba(0,0,0,.5), inset 0 0 0 1px rgba(255,255,255,.3), 0 26px 60px rgba(0,0,0,.5); }
.fl-brim { position: absolute; inset: -2px; border-radius: 50%; background: conic-gradient(from 0deg, #ff3c8c, #ffc928, #3ce6a0, #2896ff, #aa50ff, #ff3c8c);
  -webkit-mask: radial-gradient(closest-side, transparent 82%, #000 92%, transparent 100%); mask: radial-gradient(closest-side, transparent 82%, #000 92%, transparent 100%);
  animation: flspin 2.4s linear infinite; }
.fl-bdrop img { width: 48%; height: 48%; filter: drop-shadow(0 10px 20px rgba(216,27,120,.45)); }
.fl-word.fl-bname { position: static; font-size: calc(var(--u) * var(--bn, 4)); letter-spacing: -.02em; }
.fl-bbar { position: relative; width: calc(var(--u) * var(--bb, 15)); height: max(4px, calc(var(--u) * .8)); border-radius: 99px; overflow: hidden; background: rgba(255,255,255,.12); }
.fl-bbar > i { position: absolute; inset: 0; border-radius: inherit; transform-origin: 0 50%; background: linear-gradient(90deg, #ff3c8c, #ffc928, #3ce6a0, #2896ff); }
.film.paused .fl-rim, .film.paused .fl-orb, .film.paused .fl-brim { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) { .film .fl-rim, .film .fl-brim, .fl-orbw .fl-orb, .fl-poster .fl-drop { animation: none; } }
:root.calm .film .fl-rim, :root.calm .film .fl-brim, :root.calm .fl-orbw .fl-orb, :root.calm .fl-poster .fl-drop { animation: none; }
`;

function openDesignFilm({ version = "", poster = true } = {}) {
  return new Promise((done) => {
    if (!document.getElementById("filmcss")) document.head.insertAdjacentHTML("beforeend", `<style id="filmcss">${FILM_CSS}</style>`);
    setPref("filmSeen", FILM_ID);
    const CALM = document.documentElement.classList.contains("calm");
    const W = innerWidth, H = innerHeight, U = Math.min(W / 100, H * 1.3 / 100, 7), tall = H > W * 1.15;
    const u = (n) => `${(n * U).toFixed(2)}px`;
    const ov = document.createElement("div"); ov.className = "film";
    ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", L("The new design"));
    ov.style.setProperty("--u", U + "px");
    if (tall) Object.entries({ "--hs": 7.6, "--ss": 3.9, "--ds": 26, "--ls": 22, "--ws": 10.5, "--bs": 30, "--bn": 6.2, "--bb": 24 }).forEach(([k, v]) => ov.style.setProperty(k, v));
    const stage = document.createElement("div"); stage.className = "fl-stage"; ov.append(stage);
    const mk = (cls, html = "", parent = stage, tag = "div") => { const e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; parent.append(e); return e; };
    const prev = document.activeElement;
    document.body.append(ov); document.body.classList.add("filmopen");
    requestAnimationFrame(() => ov.classList.add("in"));

    // ------------------------------------------------------------ timeline helpers
    const anims = [], ups = [];
    const EZ = { io: "cubic-bezier(.65,0,.35,1)", out: "cubic-bezier(.16,1,.3,1)", in: "cubic-bezier(.7,0,.84,0)", soft: "cubic-bezier(.4,0,.2,1)",
      spring: "cubic-bezier(.3,1.3,.45,1)", bounce: "cubic-bezier(.34,1.56,.64,1)", lin: "linear" };
    // one element, one track: keyframes at film seconds [[t, {props}, easing of the step after it], ...]
    // raw: the times are already picture times (inside the stretched "More" scene)
    const track = (el, keys, raw = false) => {
      keys = keys.map(([t, ...r]) => [raw ? t + INTRO : ft(t), ...r]);
      for (let i = 1; i < keys.length; i++) if (keys[i][0] < keys[i - 1][0]) keys[i][0] = keys[i - 1][0];
      const t0 = keys[0][0], t1 = keys[keys.length - 1][0], span = Math.max(0.001, t1 - t0);
      const a = el.animate(keys.map(([t, p, e]) => ({ ...p, offset: (t - t0) / span, easing: EZ[e] || e || EZ.io })), { delay: t0 * 1000, duration: span * 1000, fill: "both" });
      a.pause(); anims.push(a); return a;
    };
    const hidden = { opacity: 0 };
    // text in: from below, blurred; out: up a little, blurred
    const reveal = (el, tin, tout, { y = 2.2, blur = 12, dur = 0.75, out = 0.45 } = {}) => {
      const k = [[tin, { opacity: 0, transform: `translateY(${u(y)})`, filter: `blur(${blur}px)` }, "out"],
        [tin + dur, { opacity: 1, transform: "translateY(0px)", filter: "blur(0px)" }, "lin"]];
      if (tout != null) tout = Math.max(tout, tin + dur);
      if (tout != null) k.push([tout, { opacity: 1, transform: "translateY(0px)", filter: "blur(0px)" }, "in"],
        [tout + out, { opacity: 0, transform: `translateY(${u(-1.2)})`, filter: `blur(${blur * 0.6}px)` }]);
      return track(el, k);
    };
    const head = (text, tin, tout, sub = "", { top = tall ? 0.12 : 0.11 } = {}) => {
      const h = mk("fl-h"); h.textContent = text; h.style.top = H * top + "px"; reveal(h, tin, tout);
      if (sub) { const s = mk("fl-s"); s.textContent = sub; s.style.top = `calc(${H * top}px + ${tall ? u(19) : u(15)})`; reveal(s, tin + 0.35, tout - 0.05); }
    };

    // ------------------------------------------------------------ background: soft coloured light
    const orbw = mk("fl-orbw");
    const ORBS = [["#ff6b2c", 18, 28, "6vw", "8vh", "12s"], ["#2f6bff", 82, 30, "-7vw", "6vh", "10s"], ["#19b5a5", 70, 82, "-5vw", "-7vh", "13s"],
      ["#d81b78", 26, 78, "7vw", "-6vh", "11s"], ["#f2c230", 52, 8, "-4vw", "9vh", "14s"]];
    for (const [c, x, y, dx, dy, d] of ORBS) {
      const o = mk("fl-orb", "", orbw);
      Object.assign(o.style, { left: x + "%", top: y + "%", background: `radial-gradient(circle, ${c}cc, ${c}33 38%, transparent 68%)` });
      o.style.setProperty("--dx", dx); o.style.setProperty("--dy", dy); o.style.setProperty("--d", d);
    }
    track(orbw, [[3.7, { opacity: 0 }, "soft"], [5.4, { opacity: 0.5 }, "lin"], [24.9, { opacity: 0.5 }, "soft"], [25.8, { opacity: 0.32 }, "lin"], [32.4, { opacity: 0.32 }, "soft"], [34, { opacity: 0.8 }]]);
    mk("fl-vig");

    // ------------------------------------------------------------ 0  the loading screen (one bar before 0 s)
    // as the app starts: a glass drop with a turning rim and the logo, the name, a bar that fills; then it lifts away
    const boot = mk("fl-boot", `<i class="fl-borb b1"></i><i class="fl-borb b2"></i><i class="fl-borb b3"></i>
      <div class="fl-bbox"><div class="fl-bdrop"><i class="fl-brim"></i><img src="/static/logo-round.svg" alt=""></div>
      <div class="fl-word fl-bname" translate="no">Pi<span class="xx">xx</span>elSpool</div><i class="fl-bbar"><i></i></i></div>`);
    track(boot, [[-2.4, { opacity: 1 }, "lin"], [-0.3, { opacity: 1 }, "soft"], [0.25, { opacity: 0 }]]);
    const bbox = boot.querySelector(".fl-bbox");
    track(bbox, [[-0.4, { transform: "translateY(0px) scale(1)", filter: "blur(0px)" }, "soft"], [0.2, { transform: `translateY(${u(-2)}) scale(1.08)`, filter: "blur(8px)" }]]);
    track(boot.querySelector(".fl-bdrop"), [[-2.35, { opacity: 0, transform: "scale(.55)" }, "cubic-bezier(.3,1.35,.5,1)"], [-1.5, { opacity: 1, transform: "scale(1)" }, "soft"],
      [-0.9, { opacity: 1, transform: "scale(1.04)" }, "soft"], [-0.3, { opacity: 1, transform: "scale(1)" }]]);
    [".fl-bname", ".fl-bbar"].forEach((q, i) => track(boot.querySelector(q), [[-2.1 + i * 0.15, { opacity: 0, transform: `translateY(${u(2)})` }, "cubic-bezier(.2,.8,.3,1)"],
      [-1.45 + i * 0.15, { opacity: 1, transform: "translateY(0px)" }]]));
    track(boot.querySelector(".fl-bbar > i"), [[-1.8, { transform: "scaleX(0)" }, "cubic-bezier(.45,0,.3,1)"], [-0.5, { transform: "scaleX(1)" }]]);
    [...boot.querySelectorAll(".fl-borb")].forEach((o, i) => track(o, [[-2.4, { opacity: 0, transform: "translate(0px,0px) scale(1)" }, "soft"],
      [-1.4, { opacity: 0.55, transform: `translate(${u(i % 2 ? -3 : 3)},${u(2)}) scale(1.05)` }, "lin"], [0.2, { opacity: 0.55, transform: `translate(${u(i % 2 ? -6 : 6)},${u(4)}) scale(1.1)` }]]));

    // ------------------------------------------------------------ 1  the drop (0 – 4 s)
    const drop = mk("fl-drop"); mk("fl-rim", "", drop);
    track(drop, [[0.3, { opacity: 0, transform: "translate(-50%,-50%) scale(.08)", filter: "blur(14px)" }, "out"],
      [1.25, { opacity: 1, transform: "translate(-50%,-50%) scale(1.07)", filter: "blur(0px)" }, "soft"],
      [1.8, { opacity: 1, transform: "translate(-50%,-50%) scale(1)", filter: "blur(0px)" }, "lin"],
      [3.35, { opacity: 1, transform: "translate(-50%,-50%) scale(1)", filter: "blur(0px)" }, "in"],
      [4.3, { opacity: 0, transform: "translate(-50%,-50%) scale(9)", filter: "blur(8px)" }]]);
    const look = mk("fl-h"); look.textContent = L("A new look."); look.style.top = `calc(46% + ${tall ? u(17) : u(13)})`; reveal(look, 1.4, 3.2);

    // ------------------------------------------------------------ 2  title (4 – 8 s)
    const logo = mk("fl-logo", "", stage, "img"); logo.src = "/static/logo-round.svg"; logo.alt = "";
    track(logo, [[4.15, { opacity: 0, transform: "translate(-50%,-50%) scale(.8)", filter: "blur(16px)" }, "out"],
      [5.0, { opacity: 1, transform: "translate(-50%,-50%) scale(1)", filter: "blur(0px)" }, "lin"],
      [7.35, { opacity: 1, transform: "translate(-50%,-50%) scale(1)", filter: "blur(0px)" }, "in"],
      [7.95, { opacity: 0, transform: "translate(-50%,-50%) scale(1.08)", filter: "blur(10px)" }]]);
    const word = mk("fl-word", `Pi<span class="xx">xx</span>elSpool`); word.setAttribute("translate", "no");
    word.style.top = `calc(38% + ${tall ? u(14) : u(10)})`; reveal(word, 4.45, 7.4, { y: 2 });
    const sub = mk("fl-s fl-shine"); sub.textContent = L("Now in Liquid Glass."); sub.style.top = `calc(38% + ${tall ? u(28) : u(21)})`;
    sub.style.fontSize = u(tall ? 4.6 : 3.2); reveal(sub, 5.1, 7.45);
    track(sub, [[5.1, { backgroundPosition: "110% 0" }, "soft"], [7.3, { backgroundPosition: "-30% 0" }]]);

    // ------------------------------------------------------------ 3  glass over your spools (8 – 13.5 s)
    const world = mk("fl-world"), wgrid = mk("fl-wgrid", "", world);
    const COLS = [["10300", "#f26b1d"], ["10301", "#f5973a"], ["10602", "#6b6e74"], ["10604", "#1d4fbf"], ["10605", "#3fb8c4", 1], ["10603", "#2f7ad8"],
      ["10601", "#1a3aa6"], ["", ""], ["11200", "#d23434"], ["10402", "#f3c33a", 1], ["13800", "#8a4b2a"], ["10802", "#6b4a32"],
      ["11500", "#e6a1b9", 1], ["10501", "#2f9e5e"], ["11101", "#1c1c1e"], ["11100", "#f2f2ef", 1], ["", ""], ["10103", "#9a9a96", 1]];
    const PB = "PLA Basic";
    for (let i = 0; i < 72; i++) {
      const [id, c, light] = (i % 7 === 5 || i % 11 === 8) ? ["", ""] : COLS[(i * 5) % COLS.length];
      const t = mk("fl-tile" + (id ? (light ? " light" : "") : " free"), id ? `<b>${id}</b><span>${PB}</span>` : "", wgrid);
      if (id) t.style.background = `linear-gradient(160deg, ${c}, color-mix(in srgb, ${c} 80%, #000))`;
    }
    track(world, [[7.9, { opacity: 0, transform: "scale(1.08)", filter: "blur(12px)" }, "out"], [9.0, { opacity: 1, transform: "scale(1)", filter: "blur(0px)" }, "lin"],
      [24.95, { opacity: 1, transform: "scale(1)", filter: "blur(0px)" }, "in"], [25.65, { opacity: 0, transform: "scale(.96)", filter: "blur(14px)" }]]);
    // the "scrolling": slowly, then fast down (the bar shrinks), then a bit back up (it comes back)
    track(wgrid, [[7.9, { transform: `translateY(${u(tall ? 40 : 14)})` }, "lin"], [21.1, { transform: `translateY(${u(tall ? 10 : -6)})` }, "io"],
      [22.15, { transform: `translateY(${u(tall ? -40 : -40)})` }, "lin"], [23.05, { transform: `translateY(${u(tall ? -40 : -40)})` }, "io"],
      [23.55, { transform: `translateY(${u(tall ? -26 : -28)})` }, "lin"], [25.6, { transform: `translateY(${u(tall ? -30 : -31)})` }]]);
    const wdim = mk("fl-wdim"); track(wdim, [[7.9, hidden, "soft"], [8.8, { opacity: 1 }, "lin"], [24.95, { opacity: 1 }, "soft"], [25.65, hidden]]);

    // the bar: a glass capsule with the four main views and a round "More"
    const p = 1, tabW = 17.5, X = (i) => u(i * tabW);
    const navIco = (v) => document.querySelector(`#nav [data-view="${v}"] svg`)?.outerHTML || "";
    const navLab = (v) => esc(document.querySelector(`#nav [data-view="${v}"] span`)?.textContent.trim() || "");
    const VIEWS = ["storage", "printerview", "print", "catalog"];
    const tabHtml = (i) => `<div class="fl-tab" data-i="${i}" style="left:${u(i * tabW)}">${navIco(VIEWS[i])}<span>${navLab(VIEWS[i])}</span></div>`;
    const bar = mk("fl-bar"), cap = mk("fl-cap fl-glass", "", bar);
    const barBottom = H * (tall ? 0.05 : 0.07); bar.style.bottom = barBottom + "px";
    const knob = mk("fl-knob", "", cap);
    const tabsBox = mk("fl-row", VIEWS.map((v, i) => tabHtml(i)).join(""), cap); tabsBox.style.left = u(p); tabsBox.style.top = u(p);
    const tabs = [...tabsBox.children];
    const more = mk("fl-more fl-glass", `<svg viewBox="0 0 24 24" fill="#f5f5f7" class="dots"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>
      <svg viewBox="0 0 24 24" fill="none" stroke="#f5f5f7" stroke-width="2.2" stroke-linecap="round" class="xm"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>`, bar);
    // the lens: the middle magnifies, the rim squeezes and splits the colours (three channel copies of the row)
    const lens = mk("fl-lens", "", cap), mvs = [];
    for (const [zone, scales] of [["in", [1, 1.012, 1.024]], ["ring", [0.76, 0.8, 0.84]]]) {
      const z = mk("fl-zone " + zone, "", lens);
      ["r", "g", "b"].forEach((ch, i) => {
        const c = mk("fl-ch " + ch, "", z); c.style.transform = `scale(${scales[i]})`;
        const mv = mk("fl-mv", "", c); mvs.push(mv);
        mk("fl-row", VIEWS.map((v, j) => tabHtml(j)).join(""), mv);
      });
    }
    const zoom = Math.min(1.6, (W * 0.94) / (90.4 * U)), lift = (H - barBottom - 8 * U) - H * 0.56;
    // (only transforms on the bar itself: an opacity animation there would cut the glass off from what is behind it)
    track(bar, [[8.15, { transform: `translate(-50%, ${u(32)}) scale(.94)` }, "spring"],
      [9.15, { transform: "translate(-50%, 0px) scale(1)" }, "lin"],
      [13.25, { transform: "translate(-50%, 0px) scale(1)" }, "io"],
      [14.15, { transform: `translate(-50%, ${-lift}px) scale(${zoom})` }, "lin"],
      [20.15, { transform: `translate(-50%, ${-lift}px) scale(${zoom})` }, "io"],
      [21.0, { transform: "translate(-50%, 0px) scale(1)" }, "lin"],
      [24.95, { transform: "translate(-50%, 0px) scale(1)" }, "in"],
      [25.55, { transform: `translate(-50%, ${u(24)}) scale(.94)` }]]);
    for (const el of [cap, more]) track(el, [[8.15, { opacity: 0 }, "soft"], [8.7, { opacity: 1 }, "lin"], [24.95, { opacity: 1 }, "in"], [25.5, { opacity: 0 }]]);
    // lens moves: two taps, then a slow drag with a finger
    const lensK = [[0, { opacity: 0, transform: "translateX(0px) scale(1)" }, "lin"]], mvK = [[0, { transform: "translateX(0px)" }, "lin"]];
    const L1 = (t, x, sx, sy, op, e) => { lensK.push([t, { opacity: op, transform: `translateX(${X(x)}) scale(${sx}, ${sy})` }, e]); mvK.push([t, { transform: `translateX(-${X(x)})` }, e]); };
    const tap = (a, b, from, to) => {
      const d = b - a, D = to - from;
      L1(a, from, 1, 1, 0, "lin"); L1(a + 0.02, from, 1, 1, 1, "soft");
      L1(a + d * 0.12, from + D * 0.05, 1.28, 1.28, 1, "soft");
      L1(a + d * 0.46, from + D * 0.72, 1.36, 1.14, 1, "soft");
      L1(a + d * 0.68, from + D * 1.02, 1.18, 1.18, 1, "out");
      L1(b, to, 1, 1, 1, "soft"); L1(b + 0.16, to, 1, 1, 0, "lin");
    };
    tap(15.0, 15.44, 0, 3); tap(16.35, 16.79, 3, 1);
    // the drag: lifts under the finger, glides over two tabs, lands where it is let go
    L1(17.55, 1, 1, 1, 0, "lin"); L1(17.57, 1, 1, 1, 1, "soft"); L1(17.78, 1, 1.3, 1.3, 1, "soft");
    L1(18.2, 1.35, 1.34, 1.24, 1, "soft"); L1(18.68, 2.3, 1.33, 1.25, 1, "soft"); L1(19.05, 3.04, 1.3, 1.3, 1, "soft");
    L1(19.2, 3, 1.28, 1.28, 1, "out"); L1(19.5, 3, 1, 1, 1, "soft"); L1(19.68, 3, 1, 1, 0, "lin");
    track(lens, lensK); mvs.forEach((mv) => track(mv, mvK));
    // the plain highlight: there when the lens is not, hidden while the bar is small
    const kn = (t, x, op, e = "lin") => [t, { opacity: op, transform: `translateX(${X(x)})` }, e];
    track(knob, [kn(0, 0, 1), kn(15.0, 0, 1), kn(15.03, 0, 0), kn(15.48, 3, 0, "soft"), kn(15.64, 3, 1), kn(16.35, 3, 1), kn(16.38, 3, 0), kn(16.83, 1, 0, "soft"),
      kn(16.99, 1, 1), kn(17.55, 1, 1), kn(17.58, 1, 0), kn(19.5, 3, 0, "soft"), kn(19.68, 3, 1), kn(21.35, 3, 1, "soft"), kn(21.5, 3, 0), kn(23.45, 3, 0, "soft"), kn(23.7, 3, 1)]);
    const activeAt = (t) => (t -= INTRO, t < 15.3 ? 0 : t < 16.7 ? 3 : t < 19.3 ? 1 : 3);
    const allTabs = [...ov.querySelectorAll(".fl-tab")]; let lastOn = -1;
    ups.push((t) => { const a = activeAt(t); if (a !== lastOn) { lastOn = a; allTabs.forEach((e) => e.classList.toggle("on", +e.dataset.i === a)); } });
    // 5  smaller while scrolling: only the active tab, then back
    track(cap, [[21.4, { width: u(72) }, "cubic-bezier(.3,1.12,.5,1)"], [21.9, { width: u(16) }, "lin"], [23.15, { width: u(16) }, "cubic-bezier(.3,1.12,.5,1)"], [23.65, { width: u(72) }]]);
    tabs.forEach((tb, i) => {
      if (i === 3) {
        const dx = -((p + 3.5 * tabW) - 8 - p) * U;
        track(tb, [[21.4, { transform: "translate(0px, 0px)" }, "cubic-bezier(.3,1.12,.5,1)"], [21.9, { transform: `translate(${dx}px, ${u(1.5)})` }, "lin"],
          [23.15, { transform: `translate(${dx}px, ${u(1.5)})` }, "cubic-bezier(.3,1.12,.5,1)"], [23.65, { transform: "translate(0px, 0px)" }]]);
        track(tb.querySelector("span"), [[21.4, { opacity: 1 }, "soft"], [21.52, { opacity: 0 }, "lin"], [23.35, { opacity: 0 }, "soft"], [23.6, { opacity: 1 }]]);
      } else track(tb, [[21.4, { opacity: 1 }, "soft"], [21.52, { opacity: 0 }, "lin"], [23.32, { opacity: 0 }, "soft"], [23.58, { opacity: 1 }]]);
    });
    // and "More" springs out of its button
    track(more, [[23.85, { transform: "scale(1)" }, "soft"], [23.95, { transform: "scale(.9)" }, "spring"], [24.25, { transform: "scale(1)" }]]);
    track(more.querySelector(".dots"), [[23.95, { opacity: 1, transform: "rotate(0deg) scale(1)" }, "soft"], [24.1, { opacity: 0, transform: "rotate(90deg) scale(.5)" }, "lin"],
      [24.85, { opacity: 0, transform: "rotate(90deg) scale(.5)" }, "soft"], [25.0, { opacity: 1, transform: "rotate(0deg) scale(1)" }]]);
    track(more.querySelector(".xm"), [[23.95, { opacity: 0, transform: "rotate(-90deg) scale(.5)" }, "spring"], [24.2, { opacity: 1, transform: "rotate(0deg) scale(1)" }, "lin"],
      [24.85, { opacity: 1, transform: "rotate(0deg) scale(1)" }, "soft"], [25.0, { opacity: 0, transform: "rotate(-90deg) scale(.5)" }]]);
    // a finger taps "More", the page behind dims, the menu (as in the app: status, then the views) springs out of it
    const mdim = mk("fl-mdim");
    track(mdim, [[23.95, hidden, "soft"], [24.35, { opacity: 1 }, "lin"], [24.82, { opacity: 1 }, "soft"], [25.1, hidden]]);
    const MN = [[24, L("Spools")], [3, L("reserve")], [4, L("in the AMS")], [2, L("empty spools")]];
    const dev = (c, a, b) => `<li><i class="${c}"></i><span>${esc(a)}</span><em>${esc(b)}</em></li>`;
    const menu = mk("fl-menu fl-glass", `<div class="fl-mhead">${esc(L("Status"))}</div>
      <div class="fl-mcap"><b>${esc(L("Storage"))}</b><span>${esc(L("{0} of {1} slots", 21, 36))} · <b>58 %</b></span></div>
      <i class="fl-meter fl-mbar"><i></i></i>
      <div class="fl-mnums">${MN.map(([n, t]) => `<span><b>${n}</b><em>${esc(t)}</em></span>`).join("")}</div>
      <ul class="fl-mconn">${dev("ok", L("Printer"), L("connected"))}${dev("ok", L("NFC wireless reader"), L("ready"))}${dev("ok", L("Remote access"), L("on"))}</ul>
      <div class="fl-mitem">${navIco("statsview")}<span>${navLab("statsview")}</span></div><div class="fl-mitem">${navIco("tools")}<span>${navLab("tools")}</span></div>`, bar);
    track(menu, [[23.97, { opacity: 0, transform: "scale(.2)" }, "cubic-bezier(.24,1.25,.42,1)"], [24.5, { opacity: 1, transform: "scale(1)" }, "lin"],
      [24.82, { opacity: 1, transform: "scale(1)" }, "cubic-bezier(.5,0,.9,.5)"], [25.05, { opacity: 0, transform: "scale(.3)" }]]);
    [...menu.children].forEach((c, i) => track(c, [[24.1 + i * 0.06, { opacity: 0, transform: `translateY(${u(1.2)})`, filter: "blur(4px)" }, "out"],
      [24.5 + i * 0.06, { opacity: 1, transform: "translateY(0px)", filter: "blur(0px)" }]]));
    track(menu.querySelector(".fl-mbar > i"), [[24.3, { transform: "scaleX(0)" }, "io"], [24.79, { transform: "scaleX(.58)" }]]);
    // the views at the bottom light up one after the other, as if the finger runs over them
    [...menu.querySelectorAll(".fl-mitem")].forEach((m, i) => track(m, [[25.3 + i * 0.8, { backgroundColor: "rgba(255,255,255,0)" }, "soft"],
      [25.45 + i * 0.8, { backgroundColor: "rgba(255,255,255,.12)" }, "soft"], [26.1 + i * 0.8, { backgroundColor: "rgba(255,255,255,0)" }]], true));

    head(L("Glass that floats."), 8.55, 13.15, L("The new bar sits above your spools – and lets them shine through."));
    head(L("A drop that flows along."), 14.15, 20.1, L("It magnifies, bends the light – and follows your finger."));
    head(L("Makes room when you scroll."), 20.95, 23.7);
    head(L("And “More” springs right out of its button."), 23.85, 25.0, L("With the status, statistics and options – one tap away."));

    // ------------------------------------------------------------ 6  everything at a glance (25.5 – 32.5 s)
    head(L("Everything that matters. At a glance."), 25.4, 31.95);
    const bento = mk("fl-bento");
    const bw = tall ? 92 : 96;
    Object.assign(bento.style, { width: u(bw), marginLeft: u(-bw / 2), top: tall ? `calc(${H * 0.12}px + ${u(22)})` : `calc(${H * 0.11}px + ${u(13)})`,
      gridTemplateColumns: tall ? "1fr" : "1.12fr 1fr" });
    const opened = new Date(Date.now() - 12 * 864e5), ends = new Date(Date.now() + 72 * 60000);
    const cA = mk("fl-card fl-glass", `<div class="fl-chead"><i class="fl-sw" style="background:#f26b1d"></i><div><span class="fl-k">${PB}</span><b>Orange</b></div><span class="fl-dots">•••</span></div>
      <div class="fl-tiles"><div class="fl-tile2"><span>${esc(L("Place"))}</span><b>S-1-1</b><em>${esc(T("cabinet"))}</em></div>
        <div class="fl-tile2"><span>${esc(L("Remaining"))}</span><b class="fl-rest">1000 g</b><em>${esc(L("of {0}", gkg(1000)))} · <span class="fl-restp">100</span> %</em><i class="fl-meter"><i></i></i></div></div>
      <div class="fl-rows"><div class="fl-r"><span>${esc(L("Opened"))}</span><b><span class="a1">${esc(L("{0} days ago", 12))}</span><span class="a2">${esc(fmtDay(opened))}</span></b></div>
        <div class="fl-r"><span>${esc(L("Weighed"))}</span><b><span>${esc(L("today"))}</span></b></div></div>
      <div class="fl-btns"><span class="fl-btn primary">${esc(L("Move"))}</span><span class="fl-btn">${esc(T("markEmpty"))}</span></div>`, bento);
    if (!tall) cA.style.gridRow = "span 2";
    const cB = mk("fl-card fl-glass", `<div class="fl-chead"><span class="fl-pic">${typeof PRINTER_SVG === "string" ? PRINTER_SVG : ""}</span><div><b>Bambu Lab H2C</b><span class="fl-pill">${esc(L("Printing"))}</span></div></div>
      <div class="fl-tiles"><div class="fl-tile2"><span>${esc(L("Progress"))}</span><b><span class="fl-prog">0</span> %</b><i class="fl-meter acc"><i></i></i></div>
        <div class="fl-tile2"><span>${esc(L("Ends"))}</span><b>${esc(fmtTime(ends))}</b><em>${esc(L("{0} left", fmtMin(72)))}</em></div></div>`, bento);
    const cC = mk("fl-card fl-glass", `<div class="fl-rows">
      <div class="fl-li">${icon("list")}<div><b>${esc(L("Shopping list"))}</b><em>${esc(Lp(4, "{0} spool", "{0} spools"))}</em></div>${CHEV}<i class="fl-flash"></i></div>
      <div class="fl-li">${icon("truck")}<div><b>${esc(L("Running orders"))}</b><em>${esc(Lp(2, "{0} spool on the way", "{0} spools on the way"))}</em></div>${CHEV}</div></div>`, bento);
    cC.style.padding = "0"; cC.querySelector(".fl-rows").style.background = "transparent";
    [cA, cB, cC].forEach((c, i) => track(c, [[25.55 + i * 0.2, { opacity: 0, transform: `translateY(${u(6)}) scale(.94)`, filter: "blur(12px)" }, "cubic-bezier(.22,1.2,.36,1)"],
      [26.35 + i * 0.2, { opacity: 1, transform: "translateY(0px) scale(1)", filter: "blur(0px)" }, "lin"],
      [31.95 + i * 0.06, { opacity: 1, transform: "translateY(0px) scale(1)", filter: "blur(0px)" }, "in"],
      [32.55 + i * 0.06, { opacity: 0, transform: `translateY(${u(-2)}) scale(.97)`, filter: "blur(10px)" }]]));
    track(cA.querySelector(".fl-meter > i"), [[26.4, { transform: "scaleX(1)" }, "io"], [27.7, { transform: "scaleX(.64)" }]]);
    track(cB.querySelector(".fl-meter > i"), [[26.7, { transform: "scaleX(0)" }, "io"], [28.2, { transform: "scaleX(.32)" }]]);
    const restB = cA.querySelector(".fl-rest"), restP = cA.querySelector(".fl-restp"), prog = cB.querySelector(".fl-prog");
    const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2), span = (t, a, b) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
    ups.push((t) => {
      const r = 1000 - 360 * span(t, ft(26.4), ft(27.7)), g = Math.round(r / 5) * 5;
      restB.textContent = gkg(g); restP.textContent = Math.round(g / 10);
      prog.textContent = Math.round(32 * span(t, ft(26.7), ft(28.2)));
    });
    // one tap on the date switches from "12 days ago" to the date
    const a1 = cA.querySelector(".a1"), a2 = cA.querySelector(".a2");
    const up0 = { opacity: 1, transform: "translateY(0px)" }, upOut = { opacity: 0, transform: `translateY(${u(-1.4)})` }, upIn = { opacity: 0, transform: `translateY(${u(1.4)})` };
    track(a1, [[29.05, up0, "soft"], [29.32, upOut]]);
    track(a2, [[29.05, upIn, "soft"], [29.32, up0]]);
    // the tapped row lights up briefly (no finger circle)
    const lit = { backgroundColor: "rgba(255,255,255,.1)" }, dark = { backgroundColor: "rgba(255,255,255,0)" };
    track(cA.querySelector(".fl-r"), [[28.95, dark, "out"], [29.05, lit, "soft"], [29.6, dark]]);
    // a tap on "Shopping list": the row lights up and the list springs out of the card as a glass sheet, then closes
    track(cC.querySelector(".fl-flash"), [[29.9, { opacity: 0 }, "out"], [30.0, { opacity: 1 }, "soft"], [30.5, { opacity: 0 }]]);
    const LIST = [["#1fa9d6", "PLA Basic", "Cyan", 2], ["#d81b78", "PLA Matte", "Magenta", 1], ["#7fd8b8", "PETG HF", "Mint", 1]];
    const sheet = mk("fl-sheet fl-glass", `<div class="fl-shead">${icon("list")}<div><b>${esc(L("Shopping list"))}</b><em>${esc(Lp(4, "{0} spool", "{0} spools"))}</em></div></div>
      ${LIST.map(([c, line, name, n]) => `<div class="fl-srow"><i class="fl-sw" style="background:${c}"></i><div><span class="fl-k">${line}</span><b>${name}</b></div><span class="fl-qty">${n} ×</span></div>`).join("")}`);
    const sdim = mk("fl-mdim"); sdim.style.zIndex = 12;
    const sW = (tall ? 86 : 62) * U; sheet.style.width = sW + "px";
    const bL = bento.offsetLeft, bT = bento.offsetTop, sH = sheet.offsetHeight;
    const sL = bL + (bento.offsetWidth - sW) / 2, sT = bT + Math.max(0, (bento.offsetHeight - sH) / 2);
    Object.assign(sheet.style, { left: sL + "px", top: sT + "px",
      transformOrigin: `${bL + cC.offsetLeft + cC.offsetWidth / 2 - sL}px ${bT + cC.offsetTop + cC.offsetHeight * 0.25 - sT}px` });
    track(sdim, [[32.4, hidden, "soft"], [32.75, { opacity: 1 }, "lin"], [34.85, { opacity: 1 }, "soft"], [35.2, hidden]], true);
    track(sheet, [[32.4, { opacity: 0, transform: "scale(.25)" }, "cubic-bezier(.24,1.22,.42,1)"], [32.95, { opacity: 1, transform: "scale(1)" }, "lin"],
      [34.85, { opacity: 1, transform: "scale(1)" }, "cubic-bezier(.5,0,.9,.5)"], [35.15, { opacity: 0, transform: "scale(.3)" }]], true);
    [...sheet.children].forEach((c, i) => track(c, [[32.55 + i * 0.1, { opacity: 0, transform: `translateY(${u(1.4)})`, filter: "blur(4px)" }, "out"],
      [32.95 + i * 0.1, { opacity: 1, transform: "translateY(0px)", filter: "blur(0px)" }]], true));

    // after the list: a tap on the spool's "•••", its menu springs out of the button and shrinks back into it
    const dots = cA.querySelector(".fl-dots");
    track(dots, [[30.42, { color: "#a1a1a6", transform: "scale(1)" }, "soft"], [30.5, { color: "#ffffff", transform: "scale(.86)" }, "spring"],
      [30.8, { color: "#ffffff", transform: "scale(1)" }, "soft"], [31.7, { color: "#a1a1a6", transform: "scale(1)" }]]);
    const pop = mk("fl-pop fl-glass", [L("Move to reserve"), L("Weigh"), L("Share profile card")].map((x) => `<div>${esc(x)}</div>`).join("")
      + `<div class="bad">${esc(L("Delete spool"))}</div>`);
    const pW = 30 * U; pop.style.width = pW + "px";
    const off = (e) => { let x = 0, y = 0; for (; e && e !== stage; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return [x, y]; };   // without the cards' animated transforms
    const [dx0, dy0] = off(dots), [cx0] = off(cA);
    const dX = dx0 + dots.offsetWidth / 2, dY = dy0 + dots.offsetHeight;
    const pL = Math.min(dX + U * 2, cx0 + cA.offsetWidth - U) - pW, pT = dY + U;
    Object.assign(pop.style, { left: pL + "px", top: pT + "px", transformOrigin: `${dX - pL}px 0px` });
    track(pop, [[30.5, { opacity: 0, transform: "translateY(-6px) scale(.4)" }, "cubic-bezier(.3,1.25,.5,1)"], [30.95, { opacity: 1, transform: "none" }, "lin"],
      [31.6, { opacity: 1, transform: "none" }, "cubic-bezier(.4,0,.9,.6)"], [31.82, { opacity: 0, transform: "translateY(-6px) scale(.45)" }]]);
    [...pop.children].forEach((c, i) => track(c, [[30.6 + i * 0.05, { opacity: 0, transform: `translateY(${u(-0.8)})` }, "out"], [30.95 + i * 0.05, { opacity: 1, transform: "translateY(0px)" }]]));

    // ------------------------------------------------------------ 7  finale (32.6 s –)
    const drop2 = mk("fl-drop"); mk("fl-rim", "", drop2); drop2.style.top = "40%";
    drop2.style.setProperty("--ds", tall ? 40 : 30);
    track(drop2, [[32.6, { opacity: 0, transform: "translate(-50%,-50%) scale(.5)", filter: "blur(18px)" }, "out"], [33.7, { opacity: 0.55, transform: "translate(-50%,-50%) scale(1)", filter: "blur(0px)" }]]);
    const logo2 = mk("fl-logo", "", stage, "img"); logo2.src = "/static/logo-round.svg"; logo2.alt = ""; logo2.style.top = "40%";
    track(logo2, [[32.75, { opacity: 0, transform: "translate(-50%,-50%) scale(.82)", filter: "blur(16px)" }, "out"], [33.55, { opacity: 1, transform: "translate(-50%,-50%) scale(1)", filter: "blur(0px)" }]]);
    const end = mk("fl-end", `<div class="fl-word" style="position:static" translate="no">Pi<span class="xx">xx</span>elSpool</div>
      <div class="fl-s fl-shine" style="position:static;margin:0;width:auto;font-size:${u(tall ? 4.6 : 3.2)}">${esc(L("The new design."))}</div>
      ${version ? `<div class="fl-ver">${esc(L("Version {0}", filmVer(version)))}</div>` : ""}
      <button type="button" class="fl-go">${esc(L("Let’s go"))}</button><button type="button" class="fl-again">${esc(L("Watch again"))}</button>`);
    end.style.top = `calc(40% + ${tall ? u(24) : u(17)})`;
    [...end.children].forEach((c, i) => reveal(c, 33.0 + i * 0.28, null, { y: 1.6 }));
    ups.push((t) => { const off = t < ft(33.6); if (end.inert !== off) { end.inert = off; end.classList.toggle("wait", off); } });   // invisible buttons take no taps
    track(end.querySelector(".fl-shine"), [[33.3, { backgroundPosition: "110% 0" }, "soft"], [35.2, { backgroundPosition: "-30% 0" }]]);

    // ------------------------------------------------------------ the clock, controls, poster
    const clock = stage.animate([{ opacity: 1 }, { opacity: 1 }], { duration: FILM_LEN * 1000, fill: "forwards" }); clock.pause(); anims.push(clock);
    const ctl = mk("fl-ctl", `<button type="button" class="ico" data-f="mute" aria-label="${esc(L("Sound off"))}" title="${esc(L("Sound off"))}">
        <svg viewBox="0 0 24 24" class="s-on"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>
        <svg viewBox="0 0 24 24" class="s-off off"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg></button>
      <button type="button" class="ico" data-f="pause" aria-label="${esc(L("Pause"))}" title="${esc(L("Pause"))}">
        <svg viewBox="0 0 24 24" class="p-on"><path d="M9 6.5v11M15 6.5v11"/></svg><svg viewBox="0 0 24 24" class="p-off off"><path d="M8.5 6.2v11.6L18 12z" fill="currentColor"/></svg></button>
      <button type="button" data-f="skip">${esc(L("Skip"))}</button>`, ov);
    let snd = null, playing = false, paused = false, closed = false, raf = 0, muted = pref("filmMute", "0") === "1";
    const tNow = () => (clock.currentTime || 0) / 1000;
    const runUps = () => { const t = tNow(); ups.forEach((f) => f(t)); };
    const loop = () => { if (closed) return; runUps(); if (clock.playState !== "finished") raf = requestAnimationFrame(loop); };
    const seek = (t) => { anims.forEach((a) => (a.currentTime = t * 1000)); runUps(); };
    const setMute = (on) => {
      muted = on; setPref("filmMute", on ? "1" : "0"); snd?.mute(on);
      const b = ctl.querySelector('[data-f="mute"]'); b.querySelector(".s-on").classList.toggle("off", on); b.querySelector(".s-off").classList.toggle("off", !on);
      b.setAttribute("aria-label", L(on ? "Sound on" : "Sound off")); b.title = L(on ? "Sound on" : "Sound off");
    };
    const setPause = (on) => {
      if (!playing || clock.playState === "finished") return;
      paused = on; ov.classList.toggle("paused", on);
      // resume: play() would restart a track that has already ended, so all go to the film time and only the unfinished ones run on
      if (on) anims.forEach((a) => a.pause());
      else { const t = clock.currentTime || 0; anims.forEach((a) => { a.currentTime = t; if (t < a.effect.getComputedTiming().endTime) a.play(); }); }
      on ? snd?.pause() : snd?.resume();
      paintPause(on);
    };
    const paintPause = (on) => {
      const b = ctl.querySelector('[data-f="pause"]'); b.querySelector(".p-on").classList.toggle("off", on); b.querySelector(".p-off").classList.toggle("off", !on);
      b.setAttribute("aria-label", L(on ? "Play" : "Pause")); b.title = L(on ? "Play" : "Pause");
    };
    const play = () => {
      if (CALM) { seek(ft(30.6)); end.querySelectorAll("button").forEach((b) => { b.getAnimations().forEach((a) => a.cancel()); b.style.opacity = 1; });
        end.style.top = "auto"; end.style.bottom = "8vh"; ctl.querySelector('[data-f="pause"]').hidden = true; end.inert = false; end.classList.remove("wait"); return; }
      seek(0); snd?.close(); snd = filmSound(); if (snd) { snd.ctx.resume?.(); setMute(muted); snd.start(); }
      playing = true; paused = false; ov.classList.remove("paused"); paintPause(false);
      anims.forEach((a) => a.play()); cancelAnimationFrame(raf); loop();
      ctl.querySelector('[data-f="pause"]').hidden = false;
      clock.finished.then(() => { if (!closed) ctl.querySelector('[data-f="pause"]').hidden = true; }).catch(() => {});
    };
    const close = () => {
      if (closed) return; closed = true; cancelAnimationFrame(raf); snd?.close();
      ov.classList.remove("in"); setTimeout(() => { anims.forEach((a) => a.cancel()); ov.remove(); if (!document.querySelector(".film")) document.body.classList.remove("filmopen"); }, 460);
      document.removeEventListener("keydown", key, true); document.removeEventListener("visibilitychange", away);
      behind.forEach((x) => (x.inert = false));
      if (prev?.isConnected) prev.focus?.({ preventScroll: true });
      done();
    };
    // keys belong to the film while it is open (the app's shortcuts behind it wait); Space pauses unless a button has focus
    const key = (e) => {
      e.stopPropagation();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if ((e.key === " " || e.key === "k") && !e.target.closest?.("button")) { e.preventDefault(); setPause(!paused); }
      else if (e.key === "m") setMute(!muted);
    };
    document.addEventListener("keydown", key, true);
    // 4 the page goes to the background (another app, another tab): the film waits, a tap goes on (and is the gesture iOS wants for the sound)
    const away = () => { if (document.hidden && playing && !paused) setPause(true); };
    document.addEventListener("visibilitychange", away);
    // the app behind takes no focus (Tab stays in the film)
    const behind = [...document.body.children].filter((x) => x !== ov && !x.inert);
    behind.forEach((x) => (x.inert = true));
    ctl.querySelector('[data-f="mute"]').onclick = () => setMute(!muted);
    ctl.querySelector('[data-f="pause"]').onclick = () => setPause(!paused);
    ctl.querySelector('[data-f="skip"]').onclick = close;
    end.querySelector(".fl-go").onclick = close;
    end.querySelector(".fl-again").onclick = () => play();
    ctl.querySelector('[data-f="pause"]').hidden = true;
    setMute(muted); seek(0);
    window.__film = { seek, anims, close, tNow };   // for testing
    ov.tabIndex = -1;
    if (!poster) { play(); ov.focus({ preventScroll: true }); return; }
    // the poster: the drop breathing, a title and "Watch" (the sound may only start after a tap)
    stage.style.visibility = "hidden";
    const pos = mk("fl-poster", `<div class="fl-drop"><i class="fl-rim"></i></div>
      <div class="fl-h">${esc(L("PixxelSpool has a new look."))}</div>
      <div class="fl-pbtns"><button type="button" class="fl-go fl-play"><svg viewBox="0 0 24 24"><path d="M7 5.5v13L18.5 12z"/></svg>${esc(L("Watch the film"))}</button>
        <button type="button" class="fl-go fl-later">${esc(L("Later"))}</button></div>
      <p class="fl-pnote">${esc(L("You can watch it any time in Options › App."))}</p>`, ov);
    ctl.querySelector('[data-f="skip"]').hidden = true; ctl.querySelector('[data-f="mute"]').hidden = true;
    pos.querySelector(".fl-later").onclick = close;
    pos.querySelector(".fl-play").onclick = () => {
      pos.classList.add("gone"); setTimeout(() => pos.remove(), 650);
      stage.style.visibility = ""; ctl.querySelector('[data-f="skip"]').hidden = false; ctl.querySelector('[data-f="mute"]').hidden = false;
      play(); ov.focus({ preventScroll: true });
    };
    pos.querySelector(".fl-play").focus({ preventScroll: true });
  });
}
