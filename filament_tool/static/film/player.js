// The player of the films: a picture, one line of text, a bar per scene and three buttons.
// A film is a function of the time alone, so every moment can be shown at once: for jumping, pausing and for people who do not want motion.
(() => {
const { V, Q } = Film;
const ease = Film.ease = { io: (k) => k * k * k * (k * (6 * k - 15) + 10), out: (k) => 1 - Math.pow(1 - k, 3), in: (k) => k * k, lin: (k) => k,
  back: (k) => 1 + 2.1 * Math.pow(k - 1, 3) + 1.1 * Math.pow(k - 1, 2) };
// how far the time t is between a and b (0…1)
const part = Film.part = (t, a, b, e = ease.io) => e(Math.min(1, Math.max(0, (t - a) / (b - a))));
// a value along keys [[time, value], …]: it rests before the first and after the last one
Film.keys = (t, list, e = ease.io) => { let k = 0; while (k < list.length - 1 && t >= list[k + 1][0]) k++; const A = list[k], B = list[k + 1]; if (!B || t <= A[0]) return A[1]; const q = part(t, A[0], B[0], e); return Array.isArray(A[1]) ? V.mix(A[1], B[1], q) : A[1] + (B[1] - A[1]) * q; };
// a spool on its way from pose A to pose B: up in an arc, turning on the way, coming to rest softly
Film.fly = (k, A, B, { up = 1.6, toward = 0, spin = 0 } = {}) => {
  const q = ease.io(k), a = 4 * q * (1 - q), p = V.mix(A.p, B.p, q); let r = Q.mix(A.q || [0, 0, 0, 1], B.q || [0, 0, 0, 1], part(q, .1, .9));
  if (spin) r = Q.mul(r, Q.axis([0, 0, 1], spin * (1 - q) * Math.PI * 2)); return { p: [p[0], p[1] + a * up, p[2] + a * toward], q: r, s: (A.s || 1) + ((B.s || 1) - (A.s || 1)) * q };
};

// the colors of the room, as the app looks at the moment
const looks = () => {
  const css = getComputedStyle(document.documentElement), c = (n, d) => { const v = css.getPropertyValue(n).trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : d; };
  const bg = c("--bg", "#f6f5f2"), dark = parseInt(bg.slice(1, 3), 16) < 110, accent = c("--accent", dark ? "#4c8dff" : "#1f6feb");
  return { dark, accent: Film.rgb(accent), hex: accent, theme: { bg, card: c("--card", dark ? "#22221f" : "#ffffff"), ink: c("--ink", dark ? "#ecebe7" : "#1d1d1b"), quiet: c("--quiet", "#8a8982"), line: c("--line", "#cccccc"), accent, good: c("--good", "#3fb950"), warn: c("--warn", "#e3a32b"), logo: ["#ff5c7a", "#b45cff", "#4c8dff"] },
    ...(dark ? { bgA: [.17, .17, .19], bgB: [.115, .115, .125], sky: [.5, .53, .62], ground: [.11, .1, .1], tint: [.11, .05, .14] } : { bgA: [.965, .955, .94], bgB: [.87, .855, .835], sky: [.92, .95, 1.02], ground: [.42, .39, .36], tint: [.05, .0, .035] }) };
};

// show a film in host. Returns the function that stops it. At the end host gets the event "pi-end".
Film.mount = (host, name) => {
  let stop = null; const again = () => { const t = Film.now?.host === host ? Film.now.time() : 0; stop?.(); stop = show(host, name, t, again); };
  again(); const mo = new MutationObserver(again); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });      // another look: the film takes it over where it is
  return () => { mo.disconnect(); stop(); };
};
const show = (host, name, start, again) => {
  const look = looks(), film = Film[name](look), END = film.scenes.at(-1).to, calm = document.documentElement.classList.contains("calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  host.classList.add("ps-intro");
  host.innerHTML = `<div class="pi-stage"><canvas role="img" aria-label="${esc(L("Animated tour of PixxelSpool"))}"></canvas><div class="pi-labels" aria-hidden="true"></div>
      <div class="pi-end" hidden><span class="pi-check"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg></span><b>${esc(L("That's it!"))}</b></div></div>
    <p class="pi-cap" aria-live="polite"></p>
    <div class="pi-ctl"><button type="button" data-c="prev"><svg viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></svg></button>
      <button type="button" data-c="pause" class="big"><svg viewBox="0 0 24 24"><path class="ico-pause" d="M9 6.5v11M15 6.5v11"/><path class="ico-play" d="M8.5 6.2v11.6L18 12z"/><path class="ico-again" d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4.5H9"/></svg></button>
      <button type="button" data-c="next"><svg viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></svg></button></div>
    <nav class="pi-bars" aria-label="${esc(L("Chapters"))}">${film.scenes.map((s, k) => `<button type="button" title="${esc(s.name)}" aria-label="${esc(L("Chapter {0}: {1}", k + 1, s.name))}" style="flex-grow:${s.to - s.from}"><i><b></b></i></button>`).join("")}</nav>`;
  const $ = (c) => host.querySelector(c), cv = $("canvas"), stage = $(".pi-stage"), cap = $(".pi-cap"), labels = $(".pi-labels"), end = $(".pi-end"), bars = [...host.querySelectorAll(".pi-bars button")], big = $('[data-c="pause"]');
  const name1 = (b, s) => { b.title = s; b.setAttribute("aria-label", s); }; name1($('[data-c="prev"]'), L("One step back")); name1($('[data-c="next"]'), L("One step forward"));
  let R = null; try { R = Film.renderer(cv); } catch (e) { console.warn("film", e); }
  if (!R) {                                                      // no 3D in this browser: the texts of the film as a list
    host.innerHTML = `<ol class="pi-list">${film.caps.map(([, s]) => `<li>${s}</li>`).join("")}</ol>`; host.dispatchEvent(new CustomEvent("pi-end", { bubbles: true })); return () => { host.innerHTML = ""; };
  }
  const things = Film.things(R, look), set = film.build(R, things);
  cv.addEventListener("webglcontextlost", (e) => e.preventDefault()); cv.addEventListener("webglcontextrestored", () => alive && again());
  let t = start, last = 0, playing = true, over = false, alive = true, sharp = Math.min(2, devicePixelRatio || 1), count = 0, shown = -1, scene = -1;

  // as high as the longest text needs, so nothing below ever jumps
  const fit = () => {
    const p = cap.cloneNode(); p.removeAttribute("aria-live"); p.style.cssText = `position:absolute;visibility:hidden;min-height:0;width:${cap.clientWidth}px`; host.append(p);
    let h = 0; [...film.caps.map((c) => c[1]), film.last].forEach((s) => { p.innerHTML = s; h = Math.max(h, p.offsetHeight); }); p.remove(); cap.style.minHeight = h + "px";
    const box = host.closest("#wizbody"); stage.style.maxWidth = "";                                  // in the assistant the step never scrolls: the picture gives way
    if (box) { const s = getComputedStyle(box), gap = parseFloat(getComputedStyle(host).rowGap) || 0, kids = [...host.children], rest = kids.reduce((a, k) => a + (k === stage ? 0 : k.offsetHeight), gap * (kids.length - 1)); stage.style.maxWidth = Math.max(200, Math.floor((box.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) - rest - 4) * 1.54)) + "px"; }
    size();
  };
  const size = () => { const w = Math.round(cv.clientWidth * sharp), h = Math.round(cv.clientHeight * sharp); if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; } };

  const pool = new Map();
  const write = (list) => {
    const W = cv.clientWidth, H = cv.clientHeight, seen = new Set();
    list.forEach(({ id, html, p, o = 1, cls = "" }) => {
      const at = R.at(p); if (!at || o <= .01) return; seen.add(id); let e = pool.get(id);
      if (!e) { e = document.createElement("span"); labels.append(e); pool.set(id, e); }
      if (e.dataset.h !== html) { e.dataset.h = html; e.innerHTML = html; e.className = cls; }
      const hw = e.offsetWidth / 2 + 6, x = Math.min(W - hw, Math.max(hw, at[0] * W)), y = Math.min(H - 20, Math.max(20, at[1] * H)); e.style.opacity = Math.min(1, o); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${(.7 + .3 * ease.back(Math.min(1, o))).toFixed(3)})`;
    });
    pool.forEach((e, id) => { if (!seen.has(id)) { e.remove(); pool.delete(id); } });
  };
  const draw = (time) => { size(); if (!cv.width) return; const { cam, room, labels: l = [] } = set(time); R.show(cam, look, room); write(l); };
  const say = (s) => { if (cap.dataset.s === s) return; cap.dataset.s = s; cap.classList.add("out"); clearTimeout(say.w); say.w = setTimeout(() => { cap.innerHTML = s; cap.classList.remove("out"); }, cap.textContent ? 180 : 0); };
  const tell = () => {
    let k = 0; while (k < film.caps.length - 1 && t >= film.caps[k + 1][0]) k++; if (!over) say(film.caps[k][1]);
    bars.forEach((b, j) => { b.querySelector("b").style.width = Math.min(100, Math.max(0, (t - film.scenes[j].from) / (film.scenes[j].to - film.scenes[j].from) * 100)) + "%"; });
  };
  const button = () => { big.classList.toggle("paused", !playing && !over); big.classList.toggle("ended", over); name1(big, over ? L("Watch again") : playing ? L("Pause") : L("Resume")); };
  const finish = () => {
    over = true; playing = false; button(); say(film.last); end.hidden = false; stage.classList.add("done"); end.classList.remove("on"); void end.offsetWidth; end.classList.add("on");
    host.dispatchEvent(new CustomEvent("pi-end", { bubbles: true }));
  };
  const jump = (to, go = true) => { t = Math.max(0, Math.min(END - .01, to)); over = false; playing = go; end.hidden = true; stage.classList.remove("done"); shown = -1; button(); tell(); };
  // without motion: one still picture per text, long enough to read it
  const still = (time) => { let k = 0; while (k < film.caps.length - 1 && time >= film.caps[k + 1][0]) k++; return film.caps[k][2]; };
  const frame = (now) => {
    if (!alive) return; requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    if (document.hidden || (!playing && shown === t)) return;
    if (playing) t += dt;
    if (t >= END) { t = END - .001; draw(t); shown = t; tell(); return finish(); }
    if (calm) { const s = still(t); if (s !== scene) { scene = s; draw(s); } } else { const a = performance.now(); draw(t); if (++count % 15 === 0 && count < 200 && sharp > .6 && R.wait() - a > 24) sharp *= .72; }      // a slow graphics chip: fewer points instead of a stuttering film
    shown = t; tell();
  };
  const step = (d) => { const at = film.caps.map((c) => c[0]); let k = at.findLastIndex((a) => t >= a - .01); if (over) k = at.length; else if (d < 0 && t - at[k] > 1.5) k++; jump(at[Math.max(0, Math.min(at.length - 1, k + d))]); scene = -1; };
  big.onclick = () => { if (over) return jump(0); playing = !playing; button(); };
  stage.onclick = () => { if (!over) big.onclick(); };
  $('[data-c="prev"]').onclick = () => step(-1); $('[data-c="next"]').onclick = () => (t >= film.caps.at(-1)[0] && !over ? jump(END - .05) : step(1));
  bars.forEach((b, k) => (b.onclick = () => { jump(film.scenes[k].from); scene = -1; }));
  const ro = new ResizeObserver(() => { fit(); shown = -1; scene = -1; }); ro.observe(host); if (host.closest("#wizbody")) ro.observe(host.closest("#wizbody"));
  button(); fit(); requestAnimationFrame(frame); Film.now = { draw, film, cv, host, time: () => (over ? 0 : t), stop: () => { alive = false; } };
  return () => { alive = false; ro.disconnect(); R.end(); host.innerHTML = ""; };
};
})();
