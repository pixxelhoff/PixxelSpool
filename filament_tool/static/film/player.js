// The player of the films: a picture, one line of text, a bar per scene and three buttons.
// A film is a function of the time alone, so every moment can be shown at once: for jumping, pausing and for people who do not want motion.
(() => {
const ease = Film.ease, part = Film.part;
const dark = () => { const n = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(); return /^#[0-9a-f]{6}$/i.test(n) && parseInt(n.slice(1, 3), 16) < 110; };

// show a film in host. Returns the function that stops it. At the end host gets the event "pi-end".
Film.mount = (host, name) => {
  const film = Film[name](), END = film.scenes.at(-1).to, calm = document.documentElement.classList.contains("calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  host.classList.add("ps-intro");
  host.innerHTML = `<div class="pi-stage"><div class="pf" role="img" aria-label="${esc(L("Animated tour of PixxelSpool"))}">${Film.defs}</div>
      <div class="pi-end" hidden><span class="pi-check"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg></span><b>${esc(L("That's it!"))}</b></div></div>
    <p class="pi-cap" aria-live="polite"></p>
    <div class="pi-ctl"><button type="button" data-c="prev"><svg viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></svg></button>
      <button type="button" data-c="pause" class="big"><svg viewBox="0 0 24 24"><path class="ico-pause" d="M9 6.5v11M15 6.5v11"/><path class="ico-play" d="M8.5 6.2v11.6L18 12z"/><path class="ico-again" d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4.5H9"/></svg></button>
      <button type="button" data-c="next"><svg viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></svg></button></div>
    <nav class="pi-bars" aria-label="${esc(L("Chapters"))}">${film.scenes.map((s, k) => `<button type="button" title="${esc(s.name)}" aria-label="${esc(L("Chapter {0}: {1}", k + 1, s.name))}" style="flex-grow:${s.to - s.from}"><i><b></b></i></button>`).join("")}</nav>`;
  const $ = (c) => host.querySelector(c), pf = $(".pf"), stage = $(".pi-stage"), cap = $(".pi-cap"), end = $(".pi-end"), bars = [...host.querySelectorAll(".pi-bars button")], big = $('[data-c="pause"]');
  const name1 = (b, s) => { b.title = s; b.setAttribute("aria-label", s); }; name1($('[data-c="prev"]'), L("One step back")); name1($('[data-c="next"]'), L("One step forward"));
  let t = 0, last = 0, playing = true, over = false, alive = true, shown = -1, scene = -1;

  // as high as the longest text needs, so nothing below ever jumps
  const fit = () => {
    const p = cap.cloneNode(); p.removeAttribute("aria-live"); p.style.cssText = `position:absolute;visibility:hidden;min-height:0;width:${cap.clientWidth}px`; host.append(p);
    let h = 0; [...film.caps.map((c) => c[1]), film.last].forEach((s) => { p.innerHTML = s; h = Math.max(h, p.offsetHeight); }); p.remove(); cap.style.minHeight = h + "px";
    const box = host.closest("#wizbody"); stage.style.maxWidth = "";                                  // in the assistant the step never scrolls: the picture gives way
    if (box) { const s = getComputedStyle(box), gap = parseFloat(getComputedStyle(host).rowGap) || 0, kids = [...host.children], rest = kids.reduce((a, k) => a + (k === stage ? 0 : k.offsetHeight), gap * (kids.length - 1)); stage.style.maxWidth = Math.max(200, Math.floor((box.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) - rest - 4) * 1.54)) + "px"; }
    size();
  };
  const size = () => { pf.style.transform = `scale(${stage.clientWidth / 800})`; };

  // each scene has a layer of its own, made when it is first seen; one fades into the next
  const draw = (time) => film.scenes.forEach((s, k) => {
    const o = (k ? part(time, s.from, s.from + .5, ease.out) : 1) * (k < film.scenes.length - 1 ? 1 - part(time, s.to, s.to + .4) : 1);
    if (o && !s.e) { s.e = document.createElement("div"); s.e.className = "pf-layer"; const next = film.scenes.slice(k + 1).find((q) => q.e); pf.insertBefore(s.e, next ? next.e : null); s.set = s.build(s.e); }
    if (!s.e) return; s.e.style.opacity = o.toFixed(3); s.e.style.display = o ? "" : "none"; if (o) s.set(Math.min(time, s.to + .5) - s.from);
  });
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
    if (calm) { const s = still(t); if (s !== scene) { scene = s; draw(s); } } else draw(t);
    shown = t; tell();
  };
  const step = (d) => { const at = film.caps.map((c) => c[0]); let k = at.findLastIndex((a) => t >= a - .01); if (over) k = at.length; else if (d < 0 && t - at[k] > 1.5) k++; jump(at[Math.max(0, Math.min(at.length - 1, k + d))]); scene = -1; };
  big.onclick = () => { if (over) return jump(0); playing = !playing; button(); };
  stage.onclick = () => { if (!over) big.onclick(); };
  $('[data-c="prev"]').onclick = () => step(-1); $('[data-c="next"]').onclick = () => (t >= film.caps.at(-1)[0] && !over ? jump(END - .05) : step(1));
  bars.forEach((b, k) => (b.onclick = () => { jump(film.scenes[k].from); scene = -1; }));
  const ro = new ResizeObserver(() => { fit(); shown = -1; scene = -1; }); ro.observe(host); if (host.closest("#wizbody")) ro.observe(host.closest("#wizbody"));
  button(); fit(); requestAnimationFrame(frame); Film.now = { draw, film, pf, host, time: () => t, stop: () => { alive = false; } };
  const look = () => { pf.classList.toggle("dark", dark()); shown = -1; scene = -1; }, mo = new MutationObserver(look), mq = matchMedia("(prefers-color-scheme: dark)"); look(); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] }); mq.addEventListener("change", look);
  return () => { alive = false; ro.disconnect(); mo.disconnect(); mq.removeEventListener("change", look); host.innerHTML = ""; };
};
})();
