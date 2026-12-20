// The films of the setup assistant, drawn in 3D: a small renderer on WebGL2, no library.
// Soft shadows from two lights (a lamp and the sky), a studio that reflects in the surfaces, and a floor that is only its shadow.
const Film = {};
(() => {
const V = Film.V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, k) => a.map((v, i) => v + (b[i] - v) * k),
};
// 4×4 matrices, column by column
const M = Film.M = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp(fov, asp, n, f) { const k = 1 / Math.tan(fov / 2), d = 1 / (n - f); return new Float32Array([k / asp, 0, 0, 0, 0, k, 0, 0, 0, 0, (f + n) * d, -1, 0, 0, 2 * f * n * d, 0]); },
  ortho(r, n, f) { const d = 1 / (n - f); return new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, 2 * d, 0, 0, 0, (f + n) * d, 1]); },
  look(eye, at, up = [0, 1, 0]) {
    const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]);
  },
  // place, turn (quaternion) and size
  pose(p, q, s = 1) {
    const [x, y, z, w] = q || [0, 0, 0, 1];
    return new Float32Array([(1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s, 0, 2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s, 0,
      2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s, 0, p[0], p[1], p[2], 1]);
  },
};
const Q = Film.Q = {
  mul: ([a, b, c, d], [e, f, g, h]) => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g],
  axis: (v, a) => { const s = Math.sin(a / 2); return [v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)]; },
  // turned around x, then y, then z (degrees)
  turn: (x = 0, y = 0, z = 0) => Q.mul(Q.axis([0, 0, 1], z * Math.PI / 180), Q.mul(Q.axis([0, 1, 0], y * Math.PI / 180), Q.axis([1, 0, 0], x * Math.PI / 180))),
  mix(a, b, k) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map((v) => -v); d = -d; }
    let u = 1 - k, v = k; if (d < .9995) { const t = Math.acos(d), s = Math.sin(t); u = Math.sin(u * t) / s; v = Math.sin(v * t) / s; }
    const o = a.map((x, i) => x * u + b[i] * v), l = Math.hypot(...o); return o.map((x) => x / l);
  },
};
// "#rrggbb" as linear light
Film.rgb = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 a;
uniform mat4 uM, uVP, uS0, uS1; uniform float uFill;
out vec3 vW, vN, vP, vLN, vA; out vec4 vS0, vS1;
void main() {
  vec3 q = p; if (uFill > 0. && a.x > .5) q.xy *= uFill;         // how much is on the spool
  vec4 w = uM * vec4(q, 1.); vW = w.xyz; vN = mat3(uM) * n; vP = q; vLN = n; vA = a; vS0 = uS0 * w; vS1 = uS1 * w;
  gl_Position = uVP * w;
}`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW, vN, vP, vLN, vA; in vec4 vS0, vS1; out vec4 o;
uniform sampler2DShadow uD0, uD1; uniform sampler2D uT;
uniform vec3 uEye, uLight, uCol, uGlow, uBgA, uBgB, uSky, uGround, uTint; uniform vec2 uRes;
uniform float uRough, uMetal, uAlpha, uClip, uSoft0, uSoft1, uDark, uFlat; uniform int uKind;
const float PI = 3.14159;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float lit(sampler2DShadow m, vec4 s, float r, float bias, int n) {
  vec3 c = s.xyz * .5 + .5; if (c.x < .01 || c.y < .01 || c.x > .99 || c.y > .99 || c.z > 1.) return 1.;
  float t = ign(gl_FragCoord.xy) * 6.283, k = 0.;
  for (int i = 0; i < n; i++) { float q = sqrt((float(i) + .5) / float(n)) * r, w = t + float(i) * 2.39996; k += texture(m, vec3(c.xy + q * vec2(cos(w), sin(w)), c.z - bias)); }
  vec2 e = abs(c.xy - .5); return mix(k / float(n), 1., smoothstep(.4, .49, max(e.x, e.y)));              // no edge where the map ends
}
// the studio around the scene: a large soft light above, a narrow one at the side
vec3 studio(vec3 d, float r) {
  vec3 c = mix(uGround, uSky, smoothstep(-.35 - r, .55 + r, d.y));
  c += vec3(1., .97, .92) * smoothstep(.74 - .6 * r, .9 + .1 * r, dot(d, normalize(vec3(-.42, .8, .42)))) * mix(2.6, .5, r);
  c += vec3(.82, .9, 1.) * (1. - smoothstep(.04, .2 + .4 * r, abs(d.x - .8))) * smoothstep(-.3, .25, d.y) * mix(1.5, .25, r);
  return c;
}
vec3 backdrop() {
  vec2 u = gl_FragCoord.xy / uRes; vec3 c = mix(uBgB, uBgA, smoothstep(0., 1., u.y));
  c += uTint * .5 * (1. - smoothstep(0., .75, distance(u, vec2(.12, .95)))) ; c += uTint.bgr * .4 * (1. - smoothstep(0., .8, distance(u, vec2(.95, .7))));
  return c * (1. - .22 * pow(distance(u, vec2(.5, .55)) * 1.25, 2.4)) + (ign(gl_FragCoord.xy) - .5) / 255.;
}
float grain(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = vec4(0., 1., 57., 58.) + dot(i, vec3(1., 57., 113.));
  vec4 a = fract(sin(h) * 43758.5453), b = fract(sin(h + 113.) * 43758.5453); vec4 m = mix(a, b, f.z); return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y); }
void main() {
  if (vP.y > uClip) discard;
  if (uKind == 4) {                                              // floor and wall: only what falls on them
    float k = lit(uD0, vS0, uSoft0 * 1.5, .0012, 20), s = lit(uD1, vS1, uSoft1, .002, 24);
    if (vLN.y < .5) s = mix(1., s, .5);
    vec3 c = backdrop(); c *= mix(mix(.6, .5, uDark), 1., s) * mix(mix(.74, .62, uDark), 1., k); o = vec4(c, 1.); return;
  }
  if (uKind == 7) { o = vec4(backdrop(), 1.); return; }
  if (uKind == 6) { float d = length(vA.xy * 2. - 1.); float k = uAlpha * pow(max(0., 1. - d), 1.7); o = vec4(pow(uGlow, vec3(1. / 2.2)) * k, k * .6); return; }      // a soft glow
  vec3 N = normalize(vN), E = normalize(uEye - vW); if (dot(N, E) < 0.) N = -N;
  vec3 col = uCol; float rough = uRough, ao = vA.z;
  if (uKind == 1) {                                              // filament: the windings
    float f = abs(vLN.z) > .5 ? length(vP.xy) : vP.z, w = f * 150., fw = fwidth(w), k = 1. - smoothstep(.5, 2.4, fw);
    vec3 g = normalize(dFdx(vW) * dFdx(f) + dFdy(vW) * dFdy(f) + 1e-6); N = normalize(N + g * cos(w) * .42 * k);
    col *= 1. - .16 * k * (1. - sin(w)); rough = mix(.5, rough, k);
  }
  if (uKind == 5) { vec3 q = vP * vec3(.9, 14., 14.); if (vA.y > .5) q = vP.yxz * vec3(.9, 14., 14.); float g = grain(q) * .6 + grain(q * 2.7) * .4; col *= .84 + .28 * g; }      // wood
  vec3 L = uLight, H = normalize(L + E); float nl = max(dot(N, L), 0.), nv = max(dot(N, E), .02), nh = max(dot(N, H), 0.), vh = max(dot(E, H), 0.);
  float sh = nl > 0. ? lit(uD0, vS0, uSoft0, .0016 + .004 * (1. - nl), 12) : 0., sky = mix(.42, 1., lit(uD1, vS1, uSoft1, .004, 12)) * ao;
  vec3 F0 = mix(vec3(.04), col, uMetal), F = F0 + (1. - F0) * pow(1. - vh, 5.), Fe = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.);
  float a = rough * rough, d = nh * nh * (a * a - 1.) + 1., D = a * a / (PI * d * d), kk = a * .5 + .08, G = 1. / ((nl * (1. - kk) + kk) * (nv * (1. - kk) + kk)) * .25;
  vec3 amb = mix(uGround, uSky, N.y * .5 + .5), key = vec3(1., .965, .91) * mix(2.5, 2.2, uDark);
  if (uKind == 3) {                                              // glass: mostly what it reflects
    vec3 r = studio(reflect(-E, N), .08) * (Fe + .03) + key * min(D, 8.) * G * nl * F * sh; float al = clamp(max(r.x, max(r.y, r.z)) * .7 + uAlpha, 0., 1.);
    vec3 c = r + col * uAlpha; c = c / (1. + .35 * c); o = vec4(pow(c, vec3(1. / 2.2)) * 1., al); o.rgb *= al; return;
  }
  vec3 c = col * (1. - uMetal) * (amb * sky + key * nl * sh / PI * 1.15) + key * D * G * nl * F * sh + studio(reflect(-E, N), rough) * Fe * sky;
  if (uKind == 2) { vec3 t = pow(texture(uT, vA.xy).rgb, vec3(2.2)); c = t * 1.02 + studio(reflect(-E, N), .12) * Fe * .5; }                     // a screen
  c += uGlow;
  if (uKind != 2) { c *= 1.08; c = c * (1. + c * .08) / (1. + c * .42); }
  o = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), uAlpha);
  if (uAlpha < 1.) o.rgb *= uAlpha;
}`;
const VD = `#version 300 es
layout(location=0) in vec3 p; layout(location=2) in vec3 a; uniform mat4 uM, uVP; uniform float uFill; out float vY;
void main() { vec3 q = p; if (uFill > 0. && a.x > .5) q.xy *= uFill; vY = q.y; gl_Position = uVP * uM * vec4(q, 1.); }`;
const FD = `#version 300 es
precision highp float; in float vY; uniform float uClip; void main() { if (vY > uClip) discard; }`;
const FLOOR = 4, GLASS = 3, GLOW = 6;

// a renderer for one canvas; null where the browser has no WebGL2
Film.renderer = (cv) => {
  const gl = cv.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" }); if (!gl) return null;
  const program = (vs, fs) => {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([k, s]) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); });
    gl.linkProgram(p); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  const main = program(VS, FS), depth = program(VD, FD);
  const map = (size) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    return { t, f, size };
  };
  const maps = [map(1536), map(768)], blank = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const R = { gl, items: [], gone: false };
  // a shape on the graphics card: 9 numbers per corner (place, normal, extra)
  R.mesh = ({ v, i }) => {
    const a = gl.createVertexArray(); gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    [0, 1, 2].forEach((k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 36, k * 12); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(i), gl.STATIC_DRAW);
    gl.bindVertexArray(null); return { a, n: i.length };
  };
  const all = R.mesh(Film.S.sheet(2, 2));
  // a drawn canvas as the picture of a screen; give the old one to replace it
  R.picture = (canvas, old) => {
    const t = old || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const x = gl.getExtension("EXT_texture_filter_anisotropic"); if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  };
  R.draw = (mesh, m, mat) => { if ((mat.alpha ?? 1) > .004) R.items.push({ mesh, m, mat }); };
  // everything collected since the last time, seen by cam { eye, at, fov }; "room" is how far the shadows reach around its middle
  R.show = (cam, look, room) => {
    const list = R.items; R.items = []; if (gl.isContextLost()) return;
    const asp = cv.width / cv.height, vp = M.mul(M.persp(cam.fov * Math.PI / 180, asp, .3, 120), M.look(cam.eye, cam.at)); R.vp = vp;
    const light = V.norm(look.light || [-.5, .95, .75]), s = [M.mul(M.ortho(room.r, 1, 70), M.look(V.add(room.at, V.mul(light, 35)), room.at)), M.mul(M.ortho(room.r, 1, 70), M.look(V.add(room.at, [0, 35, .01]), room.at))];
    const solid = list.filter((q) => ![FLOOR, GLASS, GLOW].includes(q.mat.kind) && (q.mat.alpha ?? 1) >= 1);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.useProgram(depth.p); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    maps.forEach((t, k) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.size, t.size); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(depth.u.uVP, false, s[k]);
      solid.forEach(({ mesh, m, mat }) => { if (mat.shadow === false) return; gl.uniformMatrix4fv(depth.u.uM, false, m); gl.uniform1f(depth.u.uFill, mat.fill || 0); gl.uniform1f(depth.u.uClip, mat.clip ?? 1e6); gl.bindVertexArray(mesh.a); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0); });
    });
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(...look.bgB, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const u = main.u; gl.useProgram(main.p);
    maps.forEach((t, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t.t); }); gl.activeTexture(gl.TEXTURE2);
    gl.uniform1i(u.uD0, 0); gl.uniform1i(u.uD1, 1); gl.uniform1i(u.uT, 2);
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniformMatrix4fv(u.uS0, false, s[0]); gl.uniformMatrix4fv(u.uS1, false, s[1]);
    gl.uniform3fv(u.uEye, cam.eye); gl.uniform3fv(u.uLight, light); gl.uniform2f(u.uRes, cv.width, cv.height);
    gl.uniform3fv(u.uBgA, look.bgA); gl.uniform3fv(u.uBgB, look.bgB); gl.uniform3fv(u.uSky, look.sky); gl.uniform3fv(u.uGround, look.ground); gl.uniform3fv(u.uTint, look.tint); gl.uniform1f(u.uDark, look.dark ? 1 : 0);
    gl.uniform1f(u.uSoft0, .16 / room.r); gl.uniform1f(u.uSoft1, .75 / room.r);
    const far = (q) => Math.hypot(q.m[12] - cam.eye[0], q.m[13] - cam.eye[1], q.m[14] - cam.eye[2]);      // near things first: what they hide is not worked out
    const one = ({ mesh, m, mat }) => {
      gl.uniformMatrix4fv(u.uM, false, m); gl.uniform1i(u.uKind, mat.kind || 0); gl.uniform3fv(u.uCol, mat.col || [1, 1, 1]); gl.uniform3fv(u.uGlow, mat.glow || [0, 0, 0]);
      gl.uniform1f(u.uRough, mat.rough ?? .5); gl.uniform1f(u.uMetal, mat.metal || 0); gl.uniform1f(u.uAlpha, mat.alpha ?? 1); gl.uniform1f(u.uFill, mat.fill || 0); gl.uniform1f(u.uClip, mat.clip ?? 1e6);
      gl.bindTexture(gl.TEXTURE_2D, mat.tex || blank); gl.bindVertexArray(mesh.a); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0);
    };
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.uniformMatrix4fv(u.uVP, false, M.pose([0, 0, 0])); one({ mesh: all, m: M.pose([0, 0, 0]), mat: { kind: 7 } });
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    solid.sort((a, b) => far(a) - far(b)).forEach(one); list.filter((q) => q.mat.kind === FLOOR).forEach(one);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    list.filter((q) => q.mat.kind !== FLOOR && !solid.includes(q)).sort((a, b) => far(b) - far(a)).forEach(one);
    gl.depthMask(true); gl.bindVertexArray(null);
  };
  // where a point of the room is in the picture (0…1), or null behind the camera
  R.at = (p) => { const m = R.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; if (!m || w <= 0) return null;
    return [.5 + .5 * (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, .5 - .5 * (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w]; };
  // the time when all of it is really drawn
  R.wait = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now(); };
  R.end = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  return R;
};
})();
