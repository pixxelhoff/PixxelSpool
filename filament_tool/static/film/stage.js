// The stage of the films: 800 × 520 units, whatever the screen. Everything on it is a normal element of the page, drawn flat and from the front,
// so it has the colors, the writing and the look of PixxelSpool. A film only says where things are at a given time.
const Film = {};
(() => {
const ease = Film.ease = { io: (k) => k * k * k * (k * (6 * k - 15) + 10), out: (k) => 1 - Math.pow(1 - k, 3), in: (k) => k * k, lin: (k) => k,
  back: (k) => 1 + 2.1 * Math.pow(k - 1, 3) + 1.1 * Math.pow(k - 1, 2) };
// how far the time t is between a and b (0…1)
const part = Film.part = (t, a, b, e = ease.io) => e(Math.min(1, Math.max(0, (t - a) / (b - a))));
const mix = Film.mix = (a, b, k) => a + (b - a) * k;
// there from a to b: comes and goes softly
Film.show = (t, a, b = 1e9, soft = .4) => part(t, a, a + soft, ease.out) * (1 - part(t, b, b + soft));
// on the way from pose A to pose B, up in an arc
Film.fly = (k, A, B, up = 60) => { const q = ease.io(k); return { x: mix(A.x, B.x, q), y: mix(A.y, B.y, q) - 4 * q * (1 - q) * up, r: mix(A.r || 0, B.r || 0, ease.io(Math.min(1, k * 1.15))), s: mix(A.s ?? 1, B.s ?? 1, q) }; };

// an element on the stage; x and y are its middle. set() touches the page only when something changed.
const node = Film.node = (parent, html) => {
  const t = document.createElement("template"); t.innerHTML = html.trim(); const e = t.content.firstElementChild; e.classList.add("pf-n"); parent.append(e); let was = "", seen = -1;
  const n = { e, $: (c) => e.querySelector(c), set({ x = 0, y = 0, s = 1, sx = 1, sy = 1, r = 0, o = 1 }) {
    const a = Math.round(Math.min(1, Math.max(0, o)) * 100) / 100; if (a !== seen) { e.style.opacity = a; e.style.visibility = a ? "" : "hidden"; seen = a; } if (!a) return n;
    const m = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) translate(-50%,-50%)${r ? ` rotate(${r.toFixed(2)}deg)` : ""}${s * sx !== 1 || s * sy !== 1 ? ` scale(${(s * sx).toFixed(4)},${(s * sy).toFixed(4)})` : ""}`; if (m !== was) e.style.transform = was = m; return n; },
    text(c, s) { const q = c ? e.querySelector(c) : e; if (q.textContent !== s) q.textContent = s; return n; }, on(c, name, v) { const q = c ? e.querySelector(c) : e; if (q.classList.contains(name) !== !!v) q.classList.toggle(name, !!v); return n; },
    css(c, p, v) { const q = c ? e.querySelector(c) : e; if (q.style.getPropertyValue(p) !== v) q.style.setProperty(p, v); return n; } };
  return n;
};
// where the camera looks: [[time, x, y, zoom, back], …]. Between two shots it zooms evenly towards the next one, as a real camera does,
// and on a long way it steps back for a moment (back: 0…1).
Film.shots = (t, list, e = ease.io) => { let k = 0; while (k < list.length - 1 && t >= list[k + 1][0]) k++; const A = list[k], B = list[k + 1]; if (!B || t <= A[0]) return A.slice(1, 4);
  const q = part(t, A[0], B[0], e), z = Math.exp(mix(Math.log(A[3]), Math.log(B[3]), q)), f = Math.abs(A[3] - B[3]) < .01 ? q : (1 / A[3] - 1 / z) / (1 / A[3] - 1 / B[3]); return [mix(A[1], B[1], f), mix(A[2], B[2], f), z * (1 - (B[4] || 0) * Math.sin(Math.PI * q))]; };
// several things that move together, as seen by a camera: look at (x, y), z times as large
Film.group = (parent) => { const e = document.createElement("div"); e.className = "pf-g"; parent.append(e); let was = ""; return { e, look(x = 400, y = 260, z = 1) { const m = `translate(400px,260px) scale(${z.toFixed(4)}) translate(${(-x).toFixed(2)}px,${(-y).toFixed(2)}px)`; if (m !== was) e.style.transform = was = m; },
  fade(o) { e.style.opacity = o; e.style.visibility = o > 0 ? "" : "hidden"; } }; };
})();
