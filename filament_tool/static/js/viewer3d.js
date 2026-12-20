// 3D preview, printing again
// "Print again": printer (only those that can print it now), plate, a slot for each filament (suggested: same
// material, closest color), bed leveling and timelapse; the build plate has to be empty
// 3D preview of a print (toolpath.py): every extruded path a thin box, drawn with WebGL2 (one instance per segment).
// Dragging turns it, pinching or the wheel zooms, two fingers or the right mouse button move it, a double click
// resets the view; the slider shows the print up to a layer. viewer3d(box) → { load(url), dispose() }.
// how much of a big print the 3D view shows (Options › Appearance, per device): std, ext or max (toolpath.DETAIL);
// "auto": phones std, computers and tablets ext
const v3dDetail = () => {
  const v = pref("v3dDetail", "auto");
  if (["std", "ext", "max"].includes(v)) return v;
  return matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600 ? "std" : "ext";
};
function viewer3d(box) {
  box.innerHTML = `<div class="v3d"><canvas tabindex="0" role="img" aria-label="${esc(L("3D view: drag to turn, scroll or pinch to zoom."))}"></canvas><p class="v3dmsg sub"></p></div>
    <div class="v3dbar" hidden><input type="range" min="1" step="1" aria-label="${esc(L("Layer"))}"><span class="sub"></span></div>
    <p class="v3dthin sub" role="status" hidden><span></span> <button type="button" class="linkbtn">${esc(L("Show everything"))}</button><small hidden>${esc(L("May stutter on a phone."))}</small></p>`;
  const cv = box.querySelector("canvas"), msg = box.querySelector(".v3dmsg"), bar = box.querySelector(".v3dbar"), rng = bar.querySelector("input"), lab = bar.querySelector("span");
  const thin = box.querySelector(".v3dthin"), thinBtn = thin.querySelector("button"), thinPhone = thin.querySelector("small");
  // while loading: a small print head lays down layer after layer
  const LOAD = `<span class="v3dload" aria-hidden="true"><span class="v3dplate"></span><span class="v3dstack">${"<i></i>".repeat(7)}</span>
    <b><svg viewBox="0 0 14 17"><rect x="1" y="0" width="12" height="7.5" rx="2.2" fill="currentColor"/><rect x="4" y="7" width="6" height="3" fill="currentColor" opacity=".8"/><path d="M4.3 10h5.4l-1.9 6.2H6.2z" fill="currentColor"/></svg></b></span>`;
  const say = (t, busy) => { msg.innerHTML = t ? `${busy ? LOAD : ""}<span>${esc(t)}</span>` : ""; msg.hidden = !t; };
  const gl = cv.getContext("webgl2", { antialias: true });
  if (!gl) { say(L("This browser cannot show the 3D view.")); return { load() {}, colors() {}, dispose() {} }; }
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const program = (vs, fs) => {
    const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  // corner of the box: along (0 start, 1 end), side (-1/1), up (0 bottom, 1 top), face (0 top, 1 side, 2 bottom, 3 end)
  const P = program(`#version 300 es
    layout(location=0) in vec4 c; layout(location=1) in vec4 s; layout(location=2) in vec2 zl; layout(location=3) in vec4 m;
    uniform mat4 mvp; uniform mat3 rot; uniform vec2 org; uniform vec3 cols[32];
    out vec3 col; out vec3 nrm;
    void main() {
      vec2 a = s.xy * .01 + org, b = s.zw * .01 + org, d = b - a;
      float l = length(d); d = l > 1e-5 ? d / l : vec2(1., 0.);
      vec2 n = vec2(-d.y, d.x);
      float w = max(m.x, 10.) * .01, h = max(m.y, 4.) * .01;
      vec2 p = mix(a - d * w * .5, b + d * w * .5, c.x) + n * c.y * w * .5;
      vec3 N = c.w < .5 ? vec3(0., 0., 1.) : c.w < 1.5 ? vec3(n * c.y, 0.) : c.w < 2.5 ? vec3(0., 0., -1.) : vec3(d * (c.x * 2. - 1.), 0.);
      nrm = rot * N; col = cols[int(min(m.z, 31.))];
      gl_Position = mvp * vec4(p, zl.x * .01 - h + c.z * h, 1.);
    }`, `#version 300 es
    precision mediump float; in vec3 col; in vec3 nrm; out vec4 o;
    void main() {
      vec3 N = normalize(nrm), L = normalize(vec3(-.35, .55, .75));
      float dif = max(dot(N, L), 0.), spec = pow(max(dot(reflect(-L, N), vec3(0., 0., 1.)), 0.), 24.);
      o = vec4((.08 + .92 * col) * (.32 + .68 * dif) + .12 * spec, 1.);
    }`);
  const G = program(`#version 300 es
    layout(location=0) in vec3 p; uniform mat4 mvp; void main() { gl_Position = mvp * vec4(p, 1.); }`, `#version 300 es
    precision mediump float; uniform vec4 k; out vec4 o; void main() { o = k; }`);
  const u = (p, n) => gl.getUniformLocation(p, n);
  const uP = { mvp: u(P, "mvp"), rot: u(P, "rot"), org: u(P, "org"), cols: u(P, "cols") }, uG = { mvp: u(G, "mvp"), k: u(G, "k") };
  const T = [], I = [];
  const face = (w, pts) => { const b = T.length / 4; pts.forEach((q) => T.push(q[0], q[1], q[2], w)); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  face(0, [[0, -1, 1], [1, -1, 1], [1, 1, 1], [0, 1, 1]]);
  face(1, [[0, -1, 0], [1, -1, 0], [1, -1, 1], [0, -1, 1]]);
  face(1, [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]]);
  face(2, [[0, -1, 0], [1, -1, 0], [1, 1, 0], [0, 1, 0]]);
  face(3, [[0, -1, 0], [0, 1, 0], [0, 1, 1], [0, -1, 1]]);
  face(3, [[1, -1, 0], [1, 1, 0], [1, 1, 1], [1, -1, 1]]);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(T), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(I), gl.STATIC_DRAW);
  const segs = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, segs);
  [[1, 4, gl.UNSIGNED_SHORT, 0], [2, 2, gl.UNSIGNED_SHORT, 8], [3, 4, gl.UNSIGNED_BYTE, 12]].forEach(([loc, n, type, off]) => {
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, false, 16, off); gl.vertexAttribDivisor(loc, 1);
  });
  const gvao = gl.createVertexArray(), grid = gl.createBuffer(); gl.bindVertexArray(gvao);
  gl.bindBuffer(gl.ARRAY_BUFFER, grid); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const mul = (a, b) => { const o = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const FOV = 0.6;
  let head = null, upto = 0, gridN = 0, cols = new Float32Array(96), raf = 0, token = 0, dead = false;
  const cam = { t: [0, 0, 0], d: 100, yaw: -2.1, pitch: 0.55, r: 50 };
  const reset = () => {
    const b = head?.box; if (!b) return;
    cam.t = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    cam.r = Math.max(5, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2);
    cam.d = cam.r / Math.sin(FOV / 2) * 1.05; cam.yaw = -2.1; cam.pitch = 0.55;
  };
  const view = () => {
    const cp = Math.cos(cam.pitch), e = [cam.t[0] + cam.d * cp * Math.cos(cam.yaw), cam.t[1] + cam.d * cp * Math.sin(cam.yaw), cam.t[2] + cam.d * Math.sin(cam.pitch)];
    const z = unit(sub(e, cam.t)), x = unit(cross([0, 0, 1], z)), y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
  };
  const render = () => {
    raf = 0; if (dead) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!head?.count) return;
    const v = view(), n = cam.d * 0.02, f = cam.d + cam.r * 6, t = 1 / Math.tan(FOV / 2);
    const mvp = mul([t * h / w, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0], v);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(G); gl.uniformMatrix4fv(uG.mvp, false, mvp);
    const ink = getComputedStyle(box).color.match(/\d+(\.\d+)?/g)?.map(Number) || [128, 128, 128];
    gl.uniform4f(uG.k, ink[0] / 255, ink[1] / 255, ink[2] / 255, 0.16);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(gvao); gl.drawArrays(gl.LINES, 0, gridN); gl.disable(gl.BLEND);
    gl.useProgram(P); gl.uniformMatrix4fv(uP.mvp, false, mvp);
    gl.uniformMatrix3fv(uP.rot, false, [v[0], v[1], v[2], v[4], v[5], v[6], v[8], v[9], v[10]]);
    gl.uniform2f(uP.org, head.origin[0], head.origin[1]); gl.uniform3fv(uP.cols, cols);
    gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0, upto);
    gl.bindVertexArray(null);
  };
  const draw = () => { if (!raf && !dead) raf = requestAnimationFrame(render); };
  const showLayer = (k) => {
    const ls = head.layers; k = Math.max(1, Math.min(ls.length, k)); rng.value = k; upto = ls[k - 1] || 0;
    const z = head.z?.[k - 1];
    lab.textContent = L("Layer {0}/{1}", k, ls.length) + (z != null ? ` · ${nfix(z, 2)} mm` : "");
    draw();
  };
  rng.oninput = () => showLayer(+rng.value);
  const ro = new ResizeObserver(draw); ro.observe(cv);
  // turning, zooming and moving: pointers on the canvas, wheel, keys
  const pts = new Map();
  const pan = (dx, dy) => {
    const v = view(), s = cam.d * 2 * Math.tan(FOV / 2) / (cv.clientHeight || 1);
    for (let i = 0; i < 3; i++) cam.t[i] += (-dx * v[i * 4] + dy * v[i * 4 + 1]) * s;
  };
  const zoom = (k) => { cam.d = Math.max(cam.r * 0.05, Math.min(cam.r * 12, cam.d * k)); };
  cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey }); };
  cv.onpointermove = (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (pts.size === 1) {
      if (p.pan) pan(dx, dy); else { cam.yaw -= dx * 0.008; cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch + dy * 0.008)); }
    } else {
      const o = [...pts].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (d0 > 0 && d1 > 0) zoom(d0 / d1);
      pan(dx / 2, dy / 2);
    }
    p.x = e.clientX; p.y = e.clientY; draw();
  };
  cv.onpointerup = cv.onpointercancel = (e) => pts.delete(e.pointerId);
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.ondblclick = () => { reset(); draw(); };
  cv.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * (e.deltaMode ? 0.12 : 0.0035))); draw(); }, { passive: false });
  cv.onkeydown = (e) => {
    const k = { ArrowLeft: () => (cam.yaw += 0.15), ArrowRight: () => (cam.yaw -= 0.15), ArrowUp: () => (cam.pitch = Math.min(1.5, cam.pitch + 0.15)),
      ArrowDown: () => (cam.pitch = Math.max(-1.5, cam.pitch - 0.15)), "+": () => zoom(0.75), "=": () => zoom(0.75), "-": () => zoom(1.33), 0: reset }[e.key];
    if (k) { e.preventDefault(); e.stopPropagation(); k(); draw(); }
  };
  // a big print leaves out what is hidden inside (toolpath.py, "thinned"): say what, "Show everything" loads it all
  let base = "";
  const hint = (hd, err) => {
    const h = hd?.hidden || [], inf = h.includes(1) || h.includes(2), walls = h.includes(3);
    thin.hidden = !err && !hd?.thinned;
    thinBtn.hidden = !!(err || hd?.full);
    thinPhone.hidden = thinBtn.hidden || !matchMedia("(pointer: coarse)").matches;
    thin.firstElementChild.textContent = err || (hd?.full ? L("This print is too big to show everything: some inner parts stay hidden.")
      : inf && walls ? L("Infill and inner walls are hidden so the 3D view stays smooth.") : inf ? L("Infill is hidden so the 3D view stays smooth.")
      : L("Some details are left out so the 3D view stays smooth."));
  };
  thinBtn.onclick = (e) => { e.stopPropagation(); load(base, true); };
  // the colours of the file, or those really printed (recol: [[filament id, from, to]]; T0 is filament 1)
  let recol = null;
  const setCols = (hd) => {
    const want = [...(hd.colors || [])]; for (const [id, , to] of recol || []) want[id - 1] = to;
    cols = new Float32Array(96).fill(0.6);
    want.slice(0, 32).forEach((c, i) => { const m = /^#?([0-9a-f]{6})/i.exec(c || ""); if (m) for (let j = 0; j < 3; j++) cols[i * 3 + j] = parseInt(m[1].slice(j * 2, j * 2 + 2), 16) / 255; });
  };
  const colors = (m) => { recol = m || null; if (head) { setCols(head); draw(); } };
  async function load(url, full) {
    const keep = full && head ? +rng.value : 0;     // "Show everything": the same layer and view as before
    if (!full) base = url;
    const my = ++token; head = null; bar.hidden = true; thin.hidden = true; say(L("Loading the 3D view …"), true); draw();
    const slow = setTimeout(() => { if (my === token && !head) msg.insertAdjacentHTML("beforeend", `<small class="v3dslow">${esc(L("Big prints take a moment the first time."))}</small>`); }, 5000);
    try {
      const gz = typeof DecompressionStream === "function";
      const res = await fetch(url + (url.includes("?") ? "&" : "?") + `detail=${full ? "max" : v3dDetail()}&` + (gz ? "gz=1" : "gz=0"),
        full && AbortSignal.timeout ? { signal: AbortSignal.timeout(300000) } : {});
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(tr(d.error || d.detail || "") || L("The 3D view could not be loaded.")); }
      const buf = gz ? await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : await res.arrayBuffer();
      if (my !== token || dead) return;
      const hl = new DataView(buf).getUint32(0, true), hd = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
      if (!hd.count) { say(L("No paths found in this print file.")); return; }
      gl.getError(); gl.bindBuffer(gl.ARRAY_BUFFER, segs); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, 4 + hl), gl.STATIC_DRAW);
      if (full && gl.getError() === gl.OUT_OF_MEMORY) throw new Error(L("This device has too little memory to show everything."));
      setCols(hd);
      // the grid under the print: every 10 mm, a little past it
      const b = hd.box, g = [], x0 = Math.floor((b[0] - 10) / 10) * 10, x1 = Math.ceil((b[3] + 10) / 10) * 10, y0 = Math.floor((b[1] - 10) / 10) * 10, y1 = Math.ceil((b[4] + 10) / 10) * 10;
      for (let x = x0; x <= x1; x += 10) g.push(x, y0, -0.05, x, y1, -0.05);
      for (let y = y0; y <= y1; y += 10) g.push(x0, y, -0.05, x1, y, -0.05);
      gl.bindBuffer(gl.ARRAY_BUFFER, grid); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g), gl.STATIC_DRAW); gridN = g.length / 3;
      head = hd; if (!keep) reset(); say("");
      rng.max = hd.layers.length; bar.hidden = hd.layers.length < 2; showLayer(keep || hd.layers.length); hint(hd);
    } catch (e) {
      if (my !== token || dead) return;
      const m = e.name === "TimeoutError" ? L("The 3D view could not be loaded.") : e.message || L("The 3D view could not be loaded.");
      if (!full) { say(m); return; }
      await load(base);       // everything failed: back to the lighter view, the reason beside it
      if (head && !dead) hint(head, m);
    } finally { clearTimeout(slow); }
  }
  return { load, colors, dispose() { dead = true; token++; ro.disconnect(); gl.getExtension("WEBGL_lose_context")?.loseContext(); } };
}
// the plate picture shows the colours of the slicer. When the print took other slots, the picture is dyed: each pixel
// belongs to the file's colour it fits best, keeps its light and shade and gets the colour of the spool.
// m: [[filament id, colour of the file, colour printed]] (stats.recolor); done when the picture has loaded
// one color of the file printed in two: nobody can tell which part is which, the picture stays (as dye.py)
const unbroken = (id) => String(id ?? "").replace(/-/g, "\u2011");      // a slot id inside a sentence stays on one line
const recolClear = (m) => new Set(m.map(([, a]) => a.toUpperCase())).size === new Set(m.map(([, a, b]) => (a + b).toUpperCase())).size;
const recolAttr = (m) => m?.length && recolClear(m) ? ` data-recol="${esc(JSON.stringify(m))}"` : "";
document.addEventListener("load", (e) => { if (e.target.dataset?.recol) dye(e.target); }, true);
function dye(im) {
  const done = () => im.removeAttribute("data-recol");
  try {
    const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const C = JSON.parse(im.dataset.recol).map(([, a, b]) => {
      const f = rgb(a).map((v) => Math.max(v, 26)), t = rgb(b).map((v) => Math.max(v, 30));      // black keeps some light and shade
      return { f, t, q: f[0] ** 2 + f[1] ** 2 + f[2] ** 2, same: a.toUpperCase() === b.toUpperCase(), n: 0, hist: new Uint32Array(256) };
    });
    const w = im.naturalWidth, h = im.naturalHeight; if (!w || !h || !C.some((c) => !c.same)) return done();
    const cv = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = cv.getContext("2d");
    x.drawImage(im, 0, 0);
    const img = x.getImageData(0, 0, w, h), d = img.data, of = new Uint8Array(w * h), lit = new Float32Array(w * h);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      if (d[i + 3] < 8) continue;
      let best = 0, low = Infinity, light = 0;
      for (let k = 0; k < C.length; k++) {
        const { f, q } = C[k], s = (d[i] * f[0] + d[i + 1] * f[1] + d[i + 2] * f[2]) / q;
        const off = Math.abs(d[i] - s * f[0]) + Math.abs(d[i + 1] - s * f[1]) + Math.abs(d[i + 2] - s * f[2]) + 60 * Math.max(0, s - 1.15) + 60 * Math.max(0, 0.35 - s);
        if (off < low) { low = off; best = k; light = s; }
      }
      of[p] = best; lit[p] = light; C[best].n++; C[best].hist[Math.min(255, Math.round(light * 100))]++;
    }
    for (const c of C) { let n = 0, k = 0; for (; k < 255; k++) { n += c.hist[k]; if (n >= c.n * 0.9) break; } c.ref = Math.max(0.3, k / 100); }     // full light
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const c = C[of[p]]; if (d[i + 3] < 8 || c.same) continue;
      const v = lit[p] / c.ref, shine = Math.max(0, Math.min(1, v - 1)) * 90;
      for (let j = 0; j < 3; j++) d[i + j] = c.t[j] * Math.min(v, 1) + shine;
    }
    x.putImageData(img, 0, 0); done(); im.src = cv.toDataURL();
  } catch (e) { done(); }      // the picture as it was sliced
}
// the picture of a print with the "3D" switch: the print turns in 3D instead (viewer3d). st keeps the switch and the
// viewer while a card is drawn again; bind3d again with another url (plate) loads that one
// m: the colours really printed (recolAttr)
const shot3d = (alt, src, m) => `<div class="pshot">${src ? `<img data-shotimg${recolAttr(m)} src="${src}" alt="${esc(alt)}">` : ""}<div class="v3dhost" hidden></div>
  <button class="v3dbtn" data-v3d aria-pressed="false" aria-label="${esc(L("Show in 3D"))}">3D</button></div>`;
function bind3d(shot, st, url, m) {
  st.v3dCols = m;
  const host = shot.querySelector(".v3dhost"), btn = shot.querySelector("[data-v3d]");
  if (st.v3dEl && st.v3dEl !== host) host.replaceWith(st.v3dEl);
  const show = () => {
    const h = st.v3dEl || host;
    shot.classList.toggle("is3d", !!st.d3); btn.setAttribute("aria-pressed", String(!!st.d3)); h.hidden = !st.d3;
    if (!st.d3) return;
    if (!st.v3d) { st.v3d = viewer3d(h); st.v3dEl = h; }
    st.v3d.colors(st.v3dCols);
    if (st.v3dUrl !== url) { st.v3dUrl = url; st.v3d.load(url); }
  };
  btn.onclick = (e) => { e.stopPropagation(); st.d3 = !st.d3; show(); };
  show();
}
var reprintAms = null;     // RM: set while a "Print again" dialog is open, called when the AMS changed
// material cost of one print of a file, estimated: per filament the spool it would print from (its price), else the
// product of the file (own spools, then the line price). Returns {cost, all} or null when no price is known at all
function fileCost(fils, spoolFor = () => null) {
  let cost = 0, known = 0;
  const perG = (sp) => spoolPrice(sp) != null ? spoolPrice(sp) / (sp.weight_g || sp.net_g || FULL_G) : null;
  for (const fe of fils || []) {
    let pg = null;
    const sp = spoolFor(fe); if (sp) pg = perG(sp);
    if (pg == null) {
      const prod = fe.product_id ? (products || []).find((x) => x.id === fe.product_id) : qFileProduct(fe);
      if (prod) {
        const own = spoolsOf(prod.id).find((x) => spoolPrice(x) != null);
        pg = own ? perG(own) : prod.line_price != null ? prod.line_price / (prod.net_g || FULL_G) : null;
      }
    }
    if (pg == null && fe.cost_kg > 0) pg = fe.cost_kg / 1000;      // the price set in the slicer, as "Check 3MF" does
    if (pg != null) { cost += pg * (fe.grams || 0); known++; }
  }
  return known ? { cost, all: known === (fils || []).length } : null;
}
const costTile = (arc, plate, spoolFor) => {
  const was = arc?.plates?.find((x) => x.plate === plate?.plate)?.cost, fils = plate?.filaments;
  if (was != null) return detTile(L("Costs"), money(was), { foot: esc(L("Last print")), cls: "costtile" });
  const e = fileCost(fils, spoolFor);
  return detTile(L("Costs"), e ? "≈ " + money(e.cost) : "–", { foot: e ? esc(e.all ? L("Estimate") : L("Estimate, not every price known")) : "", cls: "costtile" });
};
// true when the file was used (started, queued, downloaded), nothing when the window was cancelled
async function printAgain(sha, pre = {}) {
  let plan; try { plan = await api(`api/archive/${sha}/plan`); } catch (e) { toast(tr(e.message)); return; }
  plan.printers.forEach((x) => { if (/^Sliced for a [\d. /]+ mm nozzle$/.test(x.why)) x.why = x.why.replace(/\./g, DEC()); });
  const can = plan.printers.filter((p) => !p.why), plates = plan.plates || [];
  const st = { printer: (can.find((p) => p.id === pre.printerId) || can.find((p) => p.name === pre.printer) || can[0])?.id || "", plate: plates.some((x) => x.plate === pre.plate) ? pre.plate : plates[0]?.plate,
    slots: {}, level: true, lapse: false, empty: false, manual: new Set(), last: {} };
  const name = fileStem(plan.name);
  let closed = false;
  // as the print card of the history: the picture (or 3D) big on the left, the info on the right
  const pr = ask(`<div class="reprint">${shot3d(name, "")}<div class="rpinfo"><div data-rpbody></div><p class="sub dnote" data-rpmsg role="status" hidden></p></div></div>`,
    { block: true, title: name, ok: L("Start print"), cls: "reprintdlg", extra: [{ label: L("Download"), value: "dl" }, ...(pre.queue ? [] : [{ label: L("Add to queue"), value: "q" }]),
      { label: L("Remove"), value: "rm", danger: true, hidden: !!pre.queue }], before: () => send() });
  const dlg = [...document.querySelectorAll(".reprintdlg")].pop(), body = dlg.querySelector("[data-rpbody]"), okBtn = dlg.querySelector("[data-dok]");
  // the title: a tap renames the file (in the archive, the queue and on the printer), as the name of a running print
  renameHead(dlg, sha, () => plan.name, (v) => { plan.name = v; });
  const pl = () => plates.find((x) => x.plate === st.plate), prn = () => plan.printers.find((x) => x.id === st.printer && !x.why);   // WZ: a printer without advanced control can be chosen, it then shows advancedMissingCard
  const ready = () => { okBtn.disabled = st.busy || !prn() || !st.empty || (pl()?.filaments || []).some((fe) => st.slots[fe.id] === "" || st.slots[fe.id] == null); };
  const slotOf = (p, gid) => p?.slots.find((x) => String(x.gid) === String(gid));
  // ARC-2: the same material as the server takes it (archive._same_type): PLA fits PLA Matte, PLA Matte not PLA Silk
  const sameType = (a, b) => { const x = String(a || "").toUpperCase().replace(/-/g, " ").split(/\s+/).filter(Boolean), y = String(b || "").toUpperCase().replace(/-/g, " ").split(/\s+/).filter(Boolean);
    return !!(x.length && y.length && x[0] === y[0] && (x.length === 1 || y.length === 1 || x.join(" ") === y.join(" "))); };
  // another material altogether: its temperatures are fixed in the file, so it cannot be chosen (archive.wrong_material)
  const wrongMat = (fe, s) => { const w = (x) => String(x || "").toUpperCase().split(/[-\s]+/).filter(Boolean)[0]; return !!s && !!w(fe.type) && !!w(s.type) && w(fe.type) !== w(s.type); };
  const slotOpts = (p, fe) => {
    const opt = (s, off) => `<option value="${s.gid}"${off ? " disabled" : String(st.slots[fe.id]) === String(s.gid) ? " selected" : ""}>${esc(traySlot(s.name, p.id))} · ${esc(slotName(p, s))}${!off && !sameType(fe.type, s.type) ? " – " + esc(L("other material")) : ""}</option>`;
    const no = p.slots.filter((s) => wrongMat(fe, s));
    return p.slots.filter((s) => !no.includes(s)).map((s) => opt(s)).join("") + (no.length ? `<optgroup label="${esc(L("Other material: slice again in Bambu Studio"))}">${no.map((s) => opt(s, true)).join("")}</optgroup>` : "");
  };
  // RM: the default slot of each filament: (a) the spool of the last print of this file, when it is in this printer's
  // AMS; (b) else a loaded slot of the same material with the closest color (CIEDE2000), one with the product used last
  // time first; (c) only within RP_TOL – a clearly other color stays open (with a hint where a fitting spool lies).
  // One slot per color: a slot already given to another color only when no other close one is left
  const RP_TOL = 15, labOf = (c) => /^#?[0-9a-f]{6}/i.test(c || "") ? rgb2lab(hex2rgb(c)) : null;
  const dist = (a, b) => { const x = labOf(a), y = labOf(b); return x && y ? dE00(x, y) : 99; };
  const traySpool = (p, s) => (overview?.ams || []).find((t) => t.printer === p.id && t.name === s.name)?.spool || null;
  const lastOf = (fils) => {      // the spool each filament had in the last print: same material, closest color and amount
    const rows = (plan.last || {})[st.plate] || Object.values(plan.last || {}).flat(), out = {};      // this plate, else any plate of the file
    for (const fe of fils) {
      let best = null;
      for (const r of rows) {
        const d = sameType(fe.type, r.line) ? dist(fe.color, r.hex) : 99;
        const sc = d + 10 * Math.abs(fe.grams - r.grams) / Math.max(fe.grams, r.grams, 1);
        if (d <= 25 && (!best || sc < best[0])) best = [sc, r];
      }
      if (best) out[fe.id] = best[1];
    }
    return out;
  };
  const autoPick = (p, fils) => {
    const out = {}, why = {}, last = lastOf(fils), taken = new Map(), pairs = [];
    // RM-6: never printed with it: the product the file names (Bambu filament id + color, from the plan) stands in for last time
    for (const fe of fils) if (!last[fe.id] && fe.product_id) last[fe.id] = { product_id: fe.product_id, spool_id: null };
    // 1.4: a replacement color chosen in "Check 3MF" or the queue: its spool's slot, whatever the color of the file
    for (const fe of fils) if ((pre.prefer || {})[fe.id]) last[fe.id] = { product_id: +pre.prefer[fe.id], spool_id: null };
    const slots = (p?.slots || []).map((s) => ({ ...s, sp: traySpool(p, s) }));
    for (const fe of fils) {
      const pp = +(pre.prefer || {})[fe.id], s = pp && slots.find((x) => x.sp?.product_id === pp && !taken.has(x.gid));
      if (s) { out[fe.id] = s.gid; why[fe.id] = "pick"; taken.set(s.gid, fe.color); }
    }
    for (const fe of fils) {
      if (fe.id in out) continue;
      const s = last[fe.id] && slots.find((x) => x.sp?.id === last[fe.id].spool_id);
      if (s) { out[fe.id] = s.gid; why[fe.id] = "last"; if (!taken.has(s.gid)) taken.set(s.gid, fe.color); }
    }
    for (const fe of fils) if (!(fe.id in out)) for (const s of slots) {
      const d = sameType(fe.type, s.type) ? dist(fe.color, s.color) : 99;
      if (d <= RP_TOL) pairs.push([(last[fe.id] && s.sp && s.sp.product_id === last[fe.id].product_id ? -1 : d) + (s.sp ? 0 : 0.01)    // a tie: the slot with a known spool
        - (fe.fid && s.fid === fe.fid ? 0.5 : 0), fe, s]);      // and the same filament line as in the file
    }
    pairs.sort((a, b) => a[0] - b[0]);
    for (const pass of [0, 1]) for (const [, fe, s] of pairs) {
      if (fe.id in out || pass === 0 && taken.has(s.gid) && dist(taken.get(s.gid), fe.color) > 3) continue;
      out[fe.id] = s.gid; why[fe.id] = "color"; if (!taken.has(s.gid)) taken.set(s.gid, fe.color);
    }
    return { out, why, last };
  };
  // not in the AMS: a spool of it in the storage or in another printer's AMS (the one of last time first, then the same
  // product, then the closest color)
  const inStore = (fe, lt) => allSpools().filter((sp) => (sp.ams_slot ? sp.printer_id && sp.printer_id !== st.printer : sp.slot_id) && sp.status !== "empty" && sameType(fe.type, sp.line))
    .map((sp) => ({ sp, d: lt && sp.id === lt.spool_id ? -2 : lt && sp.product_id === lt.product_id ? -1 : dist(fe.color, sp.hex) }))
    .filter((x) => x.d <= RP_TOL).sort((a, b) => a.d - b.d)[0]?.sp;
  // is the filament in the chosen slot enough? The same rule as while printing (main._job_view); nothing when it is
  const rpLeft = (fe) => {
    const p = prn(), fils = pl()?.filaments || [], s = p && slotOf(p, st.slots[fe.id]); if (!s || s.have_g === undefined) return "";
    const on = (gid) => fils.filter((x) => String(st.slots[x.id]) === String(gid)), needs = (gid) => on(gid).reduce((n, x) => n + (x.grams || 0), 0);
    if (on(s.gid)[0] !== fe) return "";      // several filaments from one slot: said once
    if (s.have_g == null) return `<p class="sub rphint rpleft">${esc(L("Remaining amount unknown"))}</p>`;
    const need = needs(s.gid), state = (g) => g >= need * (1 + (SET().tight_pct ?? 15) / 100) + 5 ? "" : g + (s.slack || 0) >= need ? "tight" : "short";
    if (!state(s.have_g)) return "";
    const left = s.low ? L("spool almost empty") : L(s.weighed ? "{0} left on the spool (weighed)" : "approx. {0} left on the spool", fmtW(s.have_g));
    const more = (s.same || []).map((g) => slotOf(p, g)).filter((o) => o?.have_g > needs(o.gid));      // the AMS goes on with the same filament there
    const how = state(s.have_g + more.reduce((n, o) => n + o.have_g - needs(o.gid), 0)), names = more.map((o) => traySlot(o.name, p.id)).join(", "), then = names ? ` · ${L("then {0}", names)}` : "";
    if (!how) return `<p class="sub rphint rpleft">${esc(left + then)}</p>`;
    const cur = traySpool(p, s), spare = cur && allSpools().find((x) => x.product_id === cur.product_id && x.id !== cur.id && x.in_cabinet && x.status === "stored");
    return `<p class="rphint rpleft warnc"><span>⚠︎ ${esc(L(how === "tight" ? "Tight: {0}" : s.weighed ? "Not enough: {0}" : "Probably not enough: {0}", left) + then)}</span>${s.low && how === "tight"
      ? `<span class="sub rpalt">${esc(L("The AMS measures only roughly here. Weigh the spool to be sure."))}</span>` : ""}${spare
      ? `<span class="sub rpalt">${esc(L("Spare:"))} <span class="nobr">${esc(spare.slot_id)}</span></span>` : ""}</p>`;
  };
  const rpHint = (fe) => rpPlace(fe) + rpLeft(fe);
  const rpPlace = (fe) => {
    if (st.slots[fe.id] !== "") return st.why?.[fe.id] === "last" && String(st.auto?.[fe.id]) === String(st.slots[fe.id]) ? `<p class="sub rphint">${esc(L("Same spool as last time"))}</p>` : "";
    const lt = st.last[fe.id], sp = inStore(fe, lt);
    const listed = !sp && lt?.product_id && (insights?.shopping?.noted || []).some((x) => x.id === lt.product_id);
    return `<p class="rphint warnc"><span>⚠︎ ${esc(L("Not in the AMS"))} · ${esc(!sp ? L("Not in stock.") : sp.ams_slot ? L("{0} is in {1} – put it into the AMS of this printer.", `${sp.line} ${cname(sp)}`, amsWhere(sp))
      : L("{0} lies in {1} – put it into the AMS.", `${sp.line} ${cname(sp)}`, unbroken(sp.slot_id)))}</span>${prn()?.slots?.length ? `<span class="sub rpalt">${esc(prn().slots.some((s) => !wrongMat(fe, s)) ? L("Or choose another filament from the AMS.")
        : L("The AMS only holds other materials. They need slicing again in Bambu Studio."))}</span>` : ""}${listed
      ? `<span class="sub">${esc(L("It is on your shopping list."))}</span>` : !sp && lt?.product_id ? ` <button class="small" data-rpshop="${lt.product_id}">${esc(L("Put on the shopping list"))}</button>` : ""}</p>`;
  };
  const rpSpool = (fe) => { const p = prn(), s = p && slotOf(p, st.slots[fe.id]); return s ? traySpool(p, s) : null; };   // the spool a filament prints from
  const msg = dlg.querySelector("[data-rpmsg]"), say = (t, err) => { msg.textContent = t || ""; msg.hidden = !t; msg.className = err ? "msg err" : "sub dnote"; msg.setAttribute("role", err ? "alert" : "status"); };
  // ARC-3: sent while the dialog stays open; a failure stays in it with everything chosen, for another try
  const send = async () => {
    const p = prn(), fils = pl()?.filaments || [], other = [], twice = new Map();
    for (const fe of fils) {
      const s = slotOf(p, st.slots[fe.id]); if (!s) continue;
      if (!sameType(fe.type, s.type)) other.push(`${fe.type} → ${traySlot(s.name, p.id)} (${s.type})`);
      twice.set(s.gid, [...(twice.get(s.gid) || []), fe]);
    }
    const shared = [...twice].filter(([, fs]) => new Set(fs.map((fe) => fe.color)).size > 1).map(([gid]) => traySlot(slotOf(p, gid).name, p.id));
    if (other.length || shared.length) {
      const sep = ", ", oth = other.join(sep), shr = shared.join(sep);
      const t = [other.length ? L("Another material than the print file asks for: {0}.", oth) : "",
        shared.length ? L("Several colors print from one slot: {0}.", shr) : ""].filter(Boolean).join(" ");
      if (!await askConfirm(t, { title: L("Start the print anyway?"), ok: L("Start print"), warn: true })) return false;
    }
    st.busy = true; say(L("Sending the file to the printer …"));
    try {
      await api(`api/archive/${sha}/print`, { method: "POST", body: { printer: st.printer, plate: st.plate, slots: st.slots, bed_leveling: st.level, timelapse: st.lapse, force: other.length > 0, queue: pre.queue ?? null } });
    } catch (e) {
      st.busy = false; say(tr(e.message), true); ready();
      if (closed) toast(tr(e.message), null, 10000);
      return false;
    }
    st.busy = false; say("");
    if (pre.queue != null) loadQueue();
    if (closed) { toast(L("Print started")); loadArchive(); }
    return true;
  };
  // the filament of the file and the one it is printed with, by name: "PLA Matte Black" (an unknown one by its color family)
  const hueName = (c) => { const h = /^#?([0-9a-f]{6})/i.exec(c || ""); return h ? famName(tidyFam(tidyHue("#" + h[1], ""))) : ""; };
  const fileName = (fe) => fe.name ? `${fe.name.line} ${cname(fe.name)}` : `${fe.type} ${hueName(fe.color)}`.trim();
  const slotName = (p, s) => { const sp = traySpool(p, s); return sp ? `${sp.line} ${cname(sp)}` : `${String(s.label || s.type).replace(/^Bambu /, "")} ${hueName(s.color)}`.trim(); };
  const rpWhat = (fe) => {
    const p = prn(), s = p && slotOf(p, st.slots[fe.id]), sp = s && traySpool(p, s), dot = sp ? sw({ ...sp, is_refill: 0 }) : sw(s ? s.color : fe.color), g = `<span class="sub rpg">${esc(gkg(fe.grams))}</span>`;
    const one = (swatch, name, label, cls) => `<span class="rpone ${cls}">${swatch}<span class="rpname">${label ? `<small>${esc(label)}</small>` : ""}<b>${esc(name)}</b></span></span>`;
    const same = !s || (fe.product_id && sp?.product_id ? fe.product_id === sp.product_id : sameType(fe.type, s.type) && dist(fe.color, s.color) <= RP_TOL);
    if (same) return one(dot, s ? slotName(p, s) : fileName(fe), "", "") + g;
    return one(sw(fe.color), fileName(fe), L("In the file"), "rpfrom") + `<span class="rparrow" aria-hidden="true">→</span>` + one(dot, slotName(p, s), L("Replaced by"), "rpto") + g;
  };
  // the picture, or the print in 3D, of the chosen plate
  const shot = dlg.querySelector(".pshot");
  shot.insertAdjacentHTML("afterbegin", `<img data-shotimg alt="${esc(name)}">`);
  { const im = shot.querySelector("[data-shotimg]"); im.onerror = () => { im.hidden = true; }; im.onload = () => { im.hidden = false; }; }      // ARC-11
  // in the colours of the chosen slots
  let shown = "";
  const drawShot = () => {
    const hex = (c) => { const m = /^#?([0-9a-f]{6})/i.exec(c || ""); return m ? "#" + m[1].toUpperCase() : ""; };      // slots report it without # or with the opacity
    const m = (pl()?.filaments || []).map((fe) => [fe.id, hex(fe.color), hex(slotOf(prn(), st.slots[fe.id])?.color) || hex(fe.color)]).filter((x) => x[1]);
    const other = m.some((x) => x[1] !== x[2]) ? m : null, key = JSON.stringify([st.plate, other]);
    if (key === shown) return;
    shown = key;
    const im = shot.querySelector("[data-shotimg]");
    if (other && recolClear(other)) im.dataset.recol = JSON.stringify(other); else im.removeAttribute("data-recol");
    im.src = `api/archive/${sha}/thumb?plate=${st.plate}&big=1`;
    bind3d(shot, st, `api/archive/${sha}/toolpath?plate=${st.plate}`, other);
  };
  const draw = () => {
    const p = prn(), plate = pl(), auto = autoPick(p, plate?.filaments || []);
    st.auto = auto.out; st.why = auto.why; st.last = auto.last;
    for (const fe of plate?.filaments || []) {
      if (!(fe.id in st.slots)) st.slots[fe.id] = auto.out[fe.id] ?? "";
      if (p && wrongMat(fe, slotOf(p, st.slots[fe.id]))) { st.slots[fe.id] = ""; st.manual.delete(fe.id); }      // also when the spool in the chosen slot was changed
    }
    drawShot();
    // ARC-4: the reason of the printer the file was sliced for, not of the first one
    const fit = plan.printers.find((x) => x.why !== "Sliced for another printer model") || plan.printers[0];
    const why = !plan.printers.length ? L("No printer is set up.") : !p ? tr(fit.why) : "";
    // the archived file: cost of its last print, how often and when (from the archive list, when it is loaded)
    const arc = (arcData?.files || []).find((x) => x.sha === sha);
    const sel = (label, html) => `<div class="drow rpsel"><dt>${label}</dt><dd>${html}</dd></div>`;
    // AR-HOOK advanced control: the printer cannot print yet (e.g. advanced control / developer mode missing).
    // advancedMissingCard(printer, ctx) – from the advanced-control guide, when it exists – may return its own card
    // (HTML) for that printer; without it (or when it gives "") the reason stays a note as before. Start print stays off.
    const blocked = !p && plan.printers.length ? plan.printers.find((x) => x.id === st.printer) || fit : null;
    const adv = blocked && typeof advancedMissingCard === "function" ? advancedMissingCard(blocked, { sha, plan, dlg, okBtn }) || "" : "";
    body.innerHTML = `<p class="sub rpline">${esc([String(plan.model || "").replace(/^Bambu Lab /, ""), nozLabel(plan.nozzles), arc?.prints ? Lp(arc.prints, "printed once", "printed {0} times") : "", arc?.last ? dateShort(arc.last) : ""].filter(Boolean).join(" · "))}</p>
      ${detTiles(detTile(L("Usage"), plate ? gkg(plate.grams) : "–", { foot: plate?.minutes ? esc(fmtMin(plate.minutes)) : "" }),
        costTile(arc, plate, rpSpool))}
      ${detList([
        plan.printers.length > 1 ? sel(L("Printer"), `<select data-rp="printer" aria-label="${esc(L("Printer"))}">${plan.printers.map((x) => `<option value="${esc(x.id)}"${x.why && !advBlocked(x) ? " disabled" : ""}${x.id === (st.printer || fit.id) ? " selected" : ""}>${esc(x.name)}${x.why && !advBlocked(x) && x.id !== (st.printer || fit.id) ? " – " + esc(tr(x.why)) : ""}</option>`).join("")}</select>`)
          : plan.printers.length ? detRow(L("Printer"), esc(plan.printers[0].name)) : "",
        plates.length > 1 ? sel(L("Plate"), `<select data-rp="plate" aria-label="${esc(L("Plate"))}">${plates.map((x) => `<option value="${x.plate}"${x.plate === st.plate ? " selected" : ""}>${esc(L("Plate {0}", x.plate))} · ${esc(gkg(x.grams))}</option>`).join("")}</select>`) : "",
      ])}
      ${!why && plan.model && !p.model ? `<p class="sub dnote">${esc(L("PixxelSpool does not know the model of this printer: check that the file was sliced for it."))}</p>` : ""}
      ${why ? adv || `<p class="sub dnote">${esc(why)}${fit?.why === "Not while the printer is printing" && !pre.queue ? ". " + esc(L("In the queue it is up as soon as the printer is free.")) : ""}${plan.printers.length ? "" : ` <a href="#" data-rpaddpr>${esc(L("Add printer"))}</a>`}</p>` : `<h4 class="rsec">${L("Filaments")}</h4>
      <dl class="dlist rpfils">${(plate?.filaments || []).map((fe) => `<div class="drow rpfil${st.slots[fe.id] === "" ? " rpmiss" : ""}" data-rpfil="${fe.id}"><dt data-rpwhat="${fe.id}">${rpWhat(fe)}</dt><dd>
        <select data-rpslot="${fe.id}" aria-label="${esc(L("Slot"))}"><option value="">${L("Choose slot")}</option>${slotOpts(p, fe)}</select></dd>${rpHint(fe)}</div>`).join("")}</dl>
      ${detList([
        `<div class="drow tglrow"><label class="tgl"><input type="checkbox" role="switch" data-rp="level"${st.level ? " checked" : ""} aria-label="${esc(L("Bed leveling"))}"><span class="tglui" aria-hidden="true"></span>${L("Bed leveling")}</label></div>`,
        `<div class="drow tglrow"><label class="tgl"><input type="checkbox" role="switch" data-rp="lapse"${st.lapse ? " checked" : ""} aria-label="${esc(L("Timelapse"))}"><span class="tglui" aria-hidden="true"></span>${L("Timelapse")}</label></div>`,
      ])}
      <label class="check rpempty"><input type="checkbox" data-rp="empty"${st.empty ? " checked" : ""}> ${L("The build plate is empty")}</label>`}`;
    ready();
  };
  body.onclick = async (e) => {      // RM: "Put on the shopping list" of a filament that is not in stock
    if (e.target.closest("[data-rpaddpr]")) {      // no printer yet: the dialog closes, the printer form opens
      e.preventDefault(); dlg.querySelector("[data-dc]")?.click();
      if (typeof closePrintSheet === "function") closePrintSheet();
      openOpt("bambutool"); $("#bbAdd").click(); return;
    }
    const b = e.target.closest("[data-rpshop]"); if (!b) return;
    b.disabled = true;
    try { insights = await api("api/shoplist", { method: "POST", body: { product_id: +b.dataset.rpshop, on: true } }); drawInsights(); toast(L("On the shopping list"));
      b.replaceWith(Object.assign(document.createElement("span"), { className: "sub", textContent: L("It is on your shopping list.") })); }
    catch (err) { b.disabled = false; toast(tr(err.message)); }
  };
  body.onchange = (e) => {
    const t = e.target, k = t.dataset.rp;
    if (k === "printer") { st.printer = t.value; st.slots = {}; st.manual.clear(); return draw(); }
    if (k === "plate") { st.plate = +t.value; st.slots = {}; st.manual.clear(); return draw(); }
    if (k === "level") st.level = t.checked; else if (k === "lapse") st.lapse = t.checked; else if (k === "empty") st.empty = t.checked;
    else if (t.dataset.rpslot) {
      const id = t.dataset.rpslot;
      st.slots[id] = t.value === "" ? "" : +t.value; st.manual.add(+id); drawShot();
      for (const x of pl()?.filaments || []) {      // all of them: what is left counts for every filament from a slot
        const r = body.querySelector(`[data-rpfil="${x.id}"]`); if (!r) continue;
        r.querySelectorAll(".rphint").forEach((h) => h.remove()); r.classList.toggle("rpmiss", st.slots[x.id] === ""); r.insertAdjacentHTML("beforeend", rpHint(x));
        r.querySelector("[data-rpwhat]").innerHTML = rpWhat(x);
      }
      body.querySelector(".costtile")?.insertAdjacentHTML("afterend", costTile((arcData?.files || []).find((x) => x.sha === sha), pl(), rpSpool));      // the estimate follows the chosen spool
      body.querySelector(".costtile")?.remove();
    }
    ready();
  };
  draw();
  // RM: the AMS changed (overview refresh): the slots again, the filaments not chosen by hand mapped anew
  const rpSig = () => JSON.stringify([plan.printers, (overview?.ams || []).map((t) => [t.printer, t.name, t.spool?.id])]);
  let sig = rpSig();
  const onAms = reprintAms = async () => {
    if (closed || st.busy) return;
    let np; try { np = await api(`api/archive/${sha}/plan`); } catch (e) { return; }
    if (closed || st.busy) return;
    plan.printers = np.printers; plan.last = np.last;
    const now = rpSig(); if (now === sig) return; sig = now;
    for (const k of Object.keys(st.slots)) if (!st.manual.has(+k) || !slotOf(prn(), st.slots[k])) { delete st.slots[k]; st.manual.delete(+k); }
    draw();
  };
  const v = await pr; closed = true;
  if (reprintAms === onAms) reprintAms = null;
  st.v3d?.dispose();
  if (v === "dl") { downloadArchived(sha); return true; }
  if (v === "q") return queueAdd({ ...plan, sha }, { plate: st.plate, prefer: { ...pre.prefer,      // the filaments chosen by hand stay chosen
    ...Object.fromEntries([...st.manual].map((id) => [id, traySpool(prn(), slotOf(prn(), st.slots[id]) || {})?.product_id]).filter((x) => x[1])) } });
  if (v === "rm") return removeArchived(sha, name);
  if (v !== true) return st.busy;      // closed while the file is on its way to the printer: it is used
  toast(L("Print started")); loadArchive();
  return true;
}
