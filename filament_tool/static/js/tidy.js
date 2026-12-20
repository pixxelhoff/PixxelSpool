// Tidying up: suggest an order and walk through it
// ------------------------------------------------------------ tidy up: lines together, colors in order
// The suggestion comes from the server (fewest moves); it is shown on the grid first, then carried out step by step
// in "Reorganize". The steps stay fixed (also over a reload) so a spool parked for a moment finds its way back.
let TIDY = (() => { try { return JSON.parse(pref("tidy", "") || "null"); } catch (e) { return null; } })();
const tidySave = () => setPref("tidy", TIDY ? JSON.stringify(TIDY) : "");
// how to order (step 1 of tidying up): by line or by color, looks as blocks, a free slot after each block, each
// block from a new level, color strip or Bambu number. by/groups/gap are remembered, rows and hue start from the
// storage's settings every time.
let TIDY_HOW = (() => { try { return JSON.parse(pref("tidyHow", "") || "{}") || {}; } catch (e) { return {}; } })();
const tidyLooks = () => [["clear", L("Translucent")], ["silk", L("Silk")], ["sparkle", L("Galaxy & glitter")], ["metal", L("Metal")], ["multi", L("Multi-color")], ["glow", L("Glow")], ["wood", L("Wood & marble")]];
function lookOf(sp) {      // the same as _look in tidying.py
  const several = (sp.kind || "single") !== "single", own = sp.look_p || (several ? "" : sp.look_l);      // other brands: set for the color or its line ("plain" = none)
  if (own === "plain") return "";
  if (own && tidyLooks().some((x) => x[0] === own)) return own;
  const line = sp.line || "", name = sp.name_en || sp.color_name || "", low = (line + " " + name).toLowerCase();
  if (/translucent|transparent|\bclear\b/.test(low)) return "clear";
  if (several || /multi-color|gradient|dynamic/.test(low)) return "multi";
  if (low.includes("silk")) return "silk";
  if (/sparkle|galaxy|glitter/.test(low)) return "sparkle";
  if (/metal/i.test(line)) return "metal";
  if (low.includes("glow")) return "glow";
  if (/wood|marble/.test(low)) return "wood";
  return "";
}
// the order of tidying up as on the server (tidying._hue_key, _spool_key, _tidy_key): the pictures in "Suggest order" show it
const T_METAL = /\b(gold|golden|silver|bronze|copper|brass|titan|titanium|chrome|aluminium|aluminum|steel)\b/i, T_PALE = /\b(beige|ivory|bone|cream|elfenbein|knochen)/i, T_PINK = /(pink|rosa|rose|magenta|fuchsia|plum|pflaume)/i;
const pyRound = (x) => { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1; };      // Python's round()
function tidyHue(hex, name = "") {
  const h = String(hex || "").replace(/^#/, "").slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(h)) return [7, 0, 0];
  const n = parseInt(h, 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, val = mx, sat = mx ? d / mx : 0, light = (mx + mn) / 2;
  const rc = (mx - r) / d, gc = (mx - g) / d, bc = (mx - b) / d, hh = d ? (mx === r ? bc - gc : mx === g ? 2 + rc - bc : 4 + gc - rc) / 6 : 0;   // as colorsys
  const deg = (hh - Math.floor(hh)) * 360;       // Python's % 1.0
  const m = name && name.match(T_METAL);
  if (m) { const i = ["gold", "silver", "bronze", "copper"].findIndex((x) => m[1].toLowerCase().startsWith(x.slice(0, 4))); return [6, i < 0 ? 4 : i, -light]; }
  if (name && T_PALE.test(name)) return [0, 0, -light];
  if (sat < 0.15 || (sat < 0.3 && val < 0.7 && !(deg >= 10 && deg <= 60))) {
    const warm = sat >= 0.04 && deg >= 15 && deg <= 70;
    if (sat < 0.15 && (val > 0.93 || (warm && val > 0.75))) return [0, 0, -light];
    return light < 0.3 ? [1, 0, light] : [2, 0, light];
  }
  if (deg >= 10 && deg <= 50 && (val < 0.72 || (sat < 0.35 && val < 0.9))) return [5, 0, -light];
  let pos = deg >= 335 ? deg - 360 : deg;
  if ((name && T_PINK.test(name)) || (deg >= 285 && pos > 0)) pos = 360 + (deg < 335 ? deg : deg - 335 + 300) / 10;
  return [3, pyRound(pos / 10), -light];
}
// the color family of a hue key, for the pictures: which families are shown first when there is no room for all
const tidyFam = (k) => k[0] === 0 ? "white" : k[0] === 1 ? "black" : k[0] === 2 ? "grey" : k[0] === 5 ? "brown" : k[0] === 6 ? "metal" : k[0] === 7 ? "other"
  : k[1] <= 1 ? "red" : k[1] <= 4 ? "orange" : k[1] <= 7 ? "yellow" : k[1] <= 16 ? "green" : k[1] <= 24 ? "blue" : k[1] <= 35 ? "purple" : "pink";
const FAM_FIRST = ["white", "red", "yellow", "green", "blue", "purple", "orange", "pink", "black", "grey", "brown", "metal", "other"];
// a color name on a small tile: "Kirsch-rosa", "Marine-blau" – the browser alone would break "Kirschro-sa", "Mari-neblau"
const brkName = (n) => esc(n).replace(/(?<!\p{L})(\p{L}{3,})(schwarz|weiß|grau|rot|rosa|orange|gelb|grün|blau|violett|lila|braun|beige|silber|gold)(?!\p{L})/gu, (_, a, b) => `<span class="byhand">${a.replace(/^Kasta/, "Kasta\u00ad").replace(/^Schar/, "Schar\u00ad")}\u00ad${b}</span>`);
const FAM_DOT = { white: "#fff", black: "#1a1a1a", grey: "#8e9196", red: "#d92b2b", orange: "#f58220", yellow: "#f5cf1b", green: "#2fa84f", blue: "#2374d8", purple: "#8449c6", pink: "#f06ea9", brown: "#7a4b2a" };
const famName = (f) => ({ multi: L("Multi-color"), white: L("White"), black: L("Black"), grey: L("Grey"), brown: L("Brown"), metal: L("Metal"), other: L("Other"), red: L("Red"), orange: L("Orange"),
  yellow: L("Yellow"), green: L("Green"), blue: L("Blue"), purple: L("Purple"), pink: L("Pink") })[f] || "";
// a few colors of a sorted list for a picture: the runs of one family in their order, up to k runs (white and the
// rainbow first), d colors of each; so the picture shows the order over all colors, not only the first ones
// by Bambu number the families are Bambu Lab's: the third digit (1 white/grey/black, 2 red/pink, 3 orange ... 8 brown)
const BAMBU_FAM = { 1: "white", 2: "red", 3: "orange", 4: "yellow", 5: "green", 6: "blue", 7: "purple", 8: "brown" };
const famOfX = (x, hue) => !hue && x.bambu_no ? BAMBU_FAM[String(x.bambu_no)[2]] || "other" : tidyFam(tidyHue(x.hex, x.name_en || ""));
function famPick(xs, k, d, hue) {
  const runs = [];
  for (const x of xs) { const f = famOfX(x, hue), last = runs[runs.length - 1]; if (last && last.f === f) last.c.push(x); else runs.push({ f, c: [x] }); }
  const once = new Set(), first = runs.map((r, i) => [FAM_FIRST.indexOf(r.f), i, r.f]).filter((x) => !once.has(x[2]) && once.add(x[2]));    // one run of each family
  const keep = new Set(first.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, k).map((x) => x[1]));
  const out = runs.map((r, i) => ({ f: r.f, i, c: r.c.slice(0, d) })).filter((r) => keep.has(r.i));
  return { runs: out, more: out.reduce((n, r) => n + r.c.length, 0) < xs.length };
}
const cmpKey = (a, b) => {
  if (!Array.isArray(a)) return a < b ? -1 : a > b ? 1 : 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmpKey(a[i], b[i]); if (c) return c; }
  return a.length - b.length;
};
const tidyMat = (line) => {     // db.material: the first word that is a material
  for (const w of String(line || "").split(/\s+/)) { const m = w.toUpperCase().match(/^(PLA|PETG|PET|TPU|TPE|ABS|ASA|HIPS|PAHT|PA\d*|PC|PPA|PPS|PVA|BVOH|SUPPORT|OTHER|SONSTIGES)(?![A-Z])/); if (m) return m[1]; }
  return "";
};
function tidyKeys(lineOrder) {
  const sortKey = (line, no) => { const i = lineOrder.indexOf(line), rank = i < 0 ? lineOrder.length : i; return [rank, i < 0 ? String(line || "").toLowerCase() : "", String(no || "~")]; };
  const mats = [...new Set(lineOrder.map(tidyMat))];
  return {
    line: (x, hue) => {      // _spool_key
      const k = sortKey(x.line, x.bambu_no), h = tidyHue(x.hex, x.name_en || "");
      return !hue && !x.bambu_no ? [...k, h, x.product_id || 0] : [k[0], k[1], ...(hue ? [h] : []), k[2], x.product_id || 0];
    },
    color: (x, hue, groups, mix = false) => {     // _tidy_key with by = "color" (mix: by = "mix", the materials mixed)
      const mat = tidyMat(x.line) || x.line, lk = lookOf(x), look = groups.has(lk) ? lk : "", h = tidyHue(x.hex, x.name_en || "");
      const col = hue ? h : x.bambu_no ? [0, String(x.bambu_no).slice(2), String(x.bambu_no)] : [1, h];
      return [mix ? [0, ""] : [mats.includes(mat) ? mats.indexOf(mat) : mats.length, mat], look ? tidyLooks().findIndex((t) => t[0] === look) + 1 : 0, col, sortKey(x.line, x.bambu_no), x.product_id || 0];
    },
  };
}
// width of a frame name in the tidy pictures (10.5 px, semibold)
let thCtx = null;
function thTextW(t) {
  if (!t) return 0;
  if (!thCtx) { thCtx = document.createElement("canvas").getContext("2d"); thCtx.font = `600 10.5px ${getComputedStyle(document.body).fontFamily}`; }
  return thCtx.measureText(t).width;
}
// example colors for the pictures when the storage holds none yet
const TIDY_DEMO = [["PLA Basic", 10100, "#FFFFFF", "Jade White"], ["PLA Basic", 10101, "#000000", "Black"], ["PLA Basic", 10103, "#8E9089", "Gray"], ["PLA Basic", 10200, "#C12E1F", "Red"],
  ["PLA Basic", 10201, "#F7E6DE", "Beige"], ["PLA Basic", 10300, "#FF6A13", "Orange"], ["PLA Basic", 10400, "#F4EE2A", "Yellow"], ["PLA Basic", 10501, "#00AE42", "Bambu Green"],
  ["PLA Basic", 10601, "#0A2989", "Blue"], ["PLA Basic", 10700, "#5E43B7", "Purple"], ["PLA Matte", 11100, "#FFFFFF", "Ivory White"], ["PLA Matte", 11101, "#000000", "Charcoal"],
  ["PLA Matte", 11200, "#DE4343", "Scarlet Red"], ["PLA Matte", 11500, "#61C680", "Grass Green"], ["PLA Matte", 11600, "#0078BF", "Marine Blue"], ["PLA Silk+", 13201, "#F7ADA6", "Rose Gold"],
  ["PLA Silk+", 13507, "#96DCB9", "Mint"], ["PLA Silk+", 13604, "#008BDA", "Blue"]].map(([line, no, hex, name], i) => ({ line, bambu_no: String(no), hex, name_en: name, color_name: name, product_id: -1 - i, kind: "single" }));
const tidyQuery = (cab, h, fresh = false) => `api/tidy?cab=${encodeURIComponent(cab || "")}${h.gaps ? "&gaps=1" : ""}${h.only?.length ? "&only=" + h.only.join(",") : ""}${h.keep ? "&keep=1" : ""}${h.res ? "&reserve=1" : ""}&by=${h.by || "line"}`
  + `&groups=${(h.groups || []).join(",")}&gap=${+h.gap || 0}&rows=${h.rows == null ? "" : h.rows ? 1 : 0}&hue=${h.hue == null ? "" : h.hue ? 1 : 0}`
  + `${h.orders ? "&orders=1" : ""}&pin=${encodeURIComponent(JSON.stringify(fresh ? {} : SORT.pin || {}))}&hold=${fresh ? "" : (SORT.hold || []).join(",")}`
  + `${!h.gaps && SORT.batch ? "&prefer=" + manyScanned().join(",") : ""}${h.asis ? "&asis=1" : ""}`;     // storing many spools: the scanned ones come in first
async function tidySuggest(cab, h = SORT.how) {
  try {
    if (!h) {       // without step 1 (new spools from the reserve): the remembered way, the storage's settings
      h = { by: TIDY_HOW.by || "color", groups: TIDY_HOW.groups || [], gap: +TIDY_HOW.gap || 0, rows: null, hue: null, keep: false, res: !SORT.noRes, orders: TIDY_HOW.orders !== false };
      SORT.pin = {}; SORT.hold = []; SORT.step1 = false;
    }
    const r = await api(tidyQuery(cab, h));
    SORT.how = h; SORT.ops = []; SORT.target = r.target; SORT.plan = r.steps; SORT.cab = cab; SORT.tight = r.tight || []; SORT.waiting = r.waiting || 0; SORT.res = r.reserve || 0; SORT.left = r.left || 0; SORT.leftOrd = r.left_orders || 0;
    SORT.ordered = r.ordered || {}; SORT.before = false;
    if (SORT.batch) manySave();
    await refresh(); drawSortBar();
  } catch (err) { toast(tr(err.message)); }
}
// step 1: how should the storage be ordered?
async function tidyStart(cab = SORT.cab || "") {
  const cabs = CABS().filter((c) => overview.slots.some((x) => x.kind === "cabinet" && x.cabinet === c.key && x.spools.length));
  const inCab = (k) => overview.slots.filter((x) => x.kind === "cabinet" && (!k || x.cabinet === k)).flatMap((x) => x.spools);
  let waiting = 0, onOrder = 0, waitHome = {}, lineOrder = [];
  try { const r0 = await api(tidyQuery(cab, { by: "line" })); waiting = r0.waiting || 0; onOrder = r0.on_order || 0; waitHome = r0.waiting_home || {}; lineOrder = r0.line_order || []; } catch (e) {}
  // one storage: only the spools from the reserve that go there (waiting_home: where each would go)
  const waitN = () => (st.cab ? Object.values(waitHome).filter((k) => k === st.cab).length : waiting);
  const rowsOf = (k) => (k ? cabs.filter((c) => c.key === k) : cabs).some((c) => c.line_rows);
  const base = SORT.batch && SORT.how && !SORT.how.gaps ? SORT.how : TIDY_HOW;     // storing many spools: the way shown in the preview
  const st = { cab, by: base.by || "color", groups: new Set(base.groups || []), gap: +TIDY_HOW.gap || 0, gapN: Math.max(1, +TIDY_HOW.gapN || +TIDY_HOW.gap || 1), tight: [], rows: rowsOf(cab),
    hue: base.hue != null ? !!base.hue : SET().color_order !== "number", keep: false, res: waiting > 0 && !SORT.noRes, orders: TIDY_HOW.orders !== false };
  const tgl = (k, on, label, sub = "", off = false, help = "", extra = "") => `<label class="tgl${off ? " off" : ""}"><input type="checkbox" role="switch" data-th="${k}"${on ? " checked" : ""}${off ? " disabled" : ""}><span class="tglui" aria-hidden="true"></span><span>${help ? withI(esc(label), ihelp(help)) : esc(label)}${sub ? `<br><span class="sub${sub.startsWith("!!") ? " warntxt" : ""}">${sub[0] === "!" ? `<span class="warnmark" aria-hidden="true">!</span>${esc(sub.replace(/^!!?/, ""))}` : esc(sub)}</span>` : ""}</span>${extra}</label>`;
  // small pictures of the two ways: framed groups with a name, the dots inside carry B / M (Basic, Matte)
  const grp = (name, cols) => `<span class="thgrp"><small>${esc(name) || "&nbsp;"}</small><span>${cols.map(([c, t]) => `<i style="background:${c}${t ? `;color:${textOn(c)}` : ""}">${t || ""}</i>`).join("")}</span></span>`;
  const dots = (...g) => `<span class="thdots" aria-hidden="true">${g.join("")}</span>`;
  const keys = tidyKeys(lineOrder), MORE = `<span class="thmore">…</span>`;
  // the two pictures show the order with the settings below: color order, blocks of their own, a free slot, a new level
  const pics = (spools) => {
    const seen = new Set(), items = [];
    for (const x of spools) { const k = x.product_id ?? `${x.line}|${x.hex}`; if (!seen.has(k)) { seen.add(k); items.push(x); } }
    if (!items.length) items.push(...TIDY_DEMO);
    const sorted = (f) => items.map((x) => [f(x), x]).sort((a, b) => cmpKey(a[0], b[0])).map((r) => r[1]);
    // line by line: the first three lines, each with its colors
    const lines = [];
    for (const x of sorted((x) => keys.line(x, st.hue))) {
      let l = lines.find((g) => g.name === x.line);
      if (!l) { if (lines.length === 3) continue; lines.push(l = { name: x.line, c: [] }); }
      l.c.push(x);
    }
    // the pictures as small storage levels of w slots, laid out as the storage does it: "new level" → a block starts on a
    // new level and the rest of the level stays empty, "free slot" → one after each block; a long block goes on below
    const levels = (blocks, w, max) => {
      const rows = [[]]; let col = 0, full = false;
      const put = (c) => { if (full) return; if (col === w) { if (rows.length === max) { full = true; return; } rows.push([]); col = 0; } rows[rows.length - 1].push(c); col++; };
      blocks.forEach((b, bi) => {
        if (st.rows && col) while (col < w) { rows[rows.length - 1].push({ rest: true }); col++; }
        b.cells.forEach((c, i) => {
          // a named frame (line, color family) does not start in the last slot or two of a level: there its name would
          // stand far from where it begins. It goes on below, the level ends shorter
          const g = c.g ?? c.fam, prev = b.cells[i - 1];
          if (col && (!prev || (prev.g ?? prev.fam) !== g)) {
            let n = 0; while (b.cells[i + n] && (b.cells[i + n].g ?? b.cells[i + n].fam) === g) n++;
            const need = Math.min(n, Math.max(2, Math.ceil((thTextW(c.fam) + 6) / 20)));
            if (w - col < need) { if (rows.length === max) full = true; else { rows.push([]); col = 0; } }
          }
          put({ ...c, b: bi });
        });
        if (b.more) put({ more: true }); for (let g = 0; g < st.gap; g++) put({ free: true });
      });
      if (st.rows && !full) while (col < w) { rows[rows.length - 1].push({ rest: true }); col++; }
      // the pieces of each level; a block split over two levels carries its name where it begins
      const pieces = rows.map((r) => {
        const out = []; let seg = null;
        for (const c of r) {
          if (c.rest || c.free || c.more) { seg = null; out.push(c); continue; }
          if (!seg || seg.b !== c.b || seg.g !== (c.g ?? c.fam)) out.push(seg = { b: c.b, g: c.g ?? c.fam, fam: c.fam, cells: [] });
          seg.cells.push(c);
        }
        return out;
      });
      const named = new Map();
      pieces.flat().filter((x) => x.cells).forEach((x) => { const k = `${x.b}|${x.g}`; if (!named.has(k)) named.set(k, x); });
      // a name wider than its colors widens the frame (no "Sch…"); the empty slots right after it make room for that
      return pieces.map((r) => { let skip = 0;
        return `<span class="throw">${r.map((x) => {
          if (x.rest && skip) { skip--; return ""; }
          if (!x.cells) return x.more ? MORE : `<i class="${x.free ? "thfree" : "threst"}"></i>`;
          const name = named.get(`${x.b}|${x.g}`) === x ? x.fam : "";
          skip = Math.max(0, Math.ceil((thTextW(name) - (x.cells.length * 20 - 3)) / 20));
          return grp(name, x.cells.map((c) => [c.hex || "#888888", c.t]));
        }).join("")}</span>`; }).join("");
    };
    const left = levels(lines.map((l) => { const p = famPick(l.c, 7, 1, st.hue); return { cells: p.runs.flatMap((r) => r.c.map((x) => ({ hex: x.hex, fam: l.name }))), more: p.more }; }), 10, 3);
    // by color: the first material (mix: all materials together), its plain colors in their families, then the looks
    // chosen as blocks of their own
    const colorPic = (mix) => {
      const byCol = sorted((x) => keys.color(x, st.hue, st.groups, mix)), mat0 = tidyMat(byCol[0].line) || byCol[0].line;
      const inMat = mix ? byCol : byCol.filter((x) => (tidyMat(x.line) || x.line) === mat0);
      const own = tidyLooks().filter(([k]) => st.groups.has(k)).map(([k, t]) => [t, inMat.filter((x) => lookOf(x) === k)]).filter((b) => b[1].length).slice(0, 2);
      let plain = inMat.filter((x) => !st.groups.has(lookOf(x)));
      if (mix) {   // all mixed: the colors of the three most common lines are example enough (a short legend)
        const n = new Map(); plain.forEach((x) => n.set(x.line, (n.get(x.line) || 0) + 1));
        const top = new Set([...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]));
        plain = plain.filter((x) => top.has(x.line));
      }
      const manyMats = new Set(inMat.map((x) => tidyMat(x.line) || x.line)).size > 1;
      const letters = new Map(), letter = (line) => {        // B Basic, M Matte, S Silk+ ... one letter per line (several materials: "B PETG Basic")
        if (!letters.has(line)) {
          const w = String(line || "").split(/\s+/), at = w.findIndex((x) => tidyMat(x)), rest = (at >= 0 ? w.slice(at + 1) : w.slice(1)).join(" ") || w[0] || "?";
          const used = [...letters.values()].map((x) => x[0]);
          let t = rest[0].toUpperCase(); if (used.includes(t)) t = rest[0].toUpperCase() + (rest[1] || "").toLowerCase();
          letters.set(line, [t, manyMats ? line : rest]);
        }
        return letters.get(line)[0];
      };
      // the plain colors: two of each family (white and the rainbow first), each family framed with its name
      const pp = famPick(plain, own.length ? 6 : 9, 2, st.hue);
      const pic = levels([
        ...(plain.length ? [{ cells: pp.runs.flatMap((r) => r.c.map((x) => ({ hex: x.hex, t: letter(x.line), fam: famName(r.f), g: r.i }))), more: pp.more }] : []),
        ...own.map(([t, xs]) => ({ cells: xs.slice(0, 4).map((x) => ({ hex: x.hex, t: letter(x.line), fam: t })), more: xs.length > 4 }))], 8, 3);
      return `<span class="thpic">${dots(pic)}<span class="thleg" aria-hidden="true">${[...letters.values()].map(([t, n]) => `<span class="nobr"><i>${esc(t)}</i> ${esc(n)}</span>`).join(" ")}</span></span>`;
    };
    return { left: `<span class="thpic">${dots(left)}</span>`, right: colorPic(false), mix: colorPic(true) };
  };
  const live = () => {
    // the lines and materials really in the chosen storage, in their order there, for the two cards
    const lines = new Map(), mats = [];
    for (const x of inCab(st.cab)) {
      if (!lines.has(x.line)) lines.set(x.line, []);
      const h = (x.hex || "").slice(0, 7); if (h && lines.get(x.line).length < 7 && !lines.get(x.line).includes(h)) lines.get(x.line).push(h);
      const m = matOf(x.line); if (m && !mats.includes(m)) mats.push(m);
    }
    // in the order they get after tidying up (as on the server): known lines first, others by name; materials likewise
    const rank = (l) => { const i = lineOrder.indexOf(l); return i < 0 ? `${String(lineOrder.length).padStart(4, "0")}${l.toLowerCase()}` : String(i).padStart(4, "0"); };
    const matList = [...new Set(lineOrder.map(matOf))], mrank = (m) => { const i = matList.indexOf(m); return i < 0 ? `${String(matList.length).padStart(4, "0")}${m}` : String(i).padStart(4, "0"); };
    const byRank = (f) => (a, b) => (f(a) < f(b) ? -1 : f(a) > f(b) ? 1 : 0);
    return { lines: [...lines].sort(byRank((x) => rank(x[0]))).slice(0, 3), mats: mats.sort(byRank(mrank)).slice(0, 3), all: [...lines.keys()].sort(byRank(rank)) };
  };
  // "first all PLA Basic, then all PLA Matte" (examples when the storage is still empty)
  const TH_EG_LINES = ["PLA Basic", "PLA Matte"], TH_EG_MATS = ["PLA", "PETG"];
  const firstThen = (xs) => xs.map((x, i) => i ? L("then all {0}", x) : L("first all {0}", x)).join(", ");
  const draw = () => {
    const lv = live();
    // the examples in the texts from the chosen storage: its materials (the ones it takes), the lines of its first material;
    // a storage with one material only: "all mixed" gives the same as "per material" there and is left out
    const exMat = (l) => tidyMat(l) || matOf(l), cabSel = st.cab ? CABS().find((c) => c.key === st.cab) : null;
    const takes = (cabSel?.mats || []).filter((m) => m !== "SUP" && m !== "OTHER");
    const here = [...new Set(lv.all.map(exMat))].filter((m) => !["OTHER", "SUP", "SUPPORT", "SONSTIGES"].includes(m));
    const single = !cabSel ? "" : cabSel.mats?.length === 1 ? cabSel.mats[0] : !cabSel.mats?.length && here.length === 1 ? here[0] : "";
    if (single && st.by === "mix") st.by = "color";
    const exMats = [...new Set([...here, ...takes])].slice(0, 3);
    for (const m of ["PLA", "PETG", "ABS"]) if (exMats.length < 2 && !exMats.includes(m)) exMats.push(m);
    const m0 = here[0] || single || "PLA", short = (l) => l.split(/\s+/).filter((w) => !tidyMat(w)).join(" ") || l;
    const lines0 = [...new Set(lv.all.filter((l) => exMat(l) === m0).map(short))].slice(0, 2);
    const tightNames = st.tight.join(", ");
    // the looks counted: what is in the storage, and what comes in from the reserve when that is switched on
    const spools = [...inCab(st.cab), ...(st.res ? allSpools().filter((x) => waitHome[x.id] && (!st.cab || waitHome[x.id] === st.cab)) : [])], looks = tidyLooks().map(([k, t]) => [k, t, spools.filter((x) => lookOf(x) === k).length]).filter((x) => x[2]);
    // blocks per storage (as the server forms them): with only one, "new level" and "free slot" change nothing
    const home = new Map(overview.slots.filter((x) => x.kind === "cabinet").flatMap((x) => x.spools.map((y) => [y.id, x.cabinet])));
    const blkOf = (x) => st.by === "line" ? x.line : `${st.by === "mix" ? "" : tidyMat(x.line) || x.line}|${st.groups.has(lookOf(x)) ? lookOf(x) : ""}`;
    const blks = {};
    for (const x of spools) (blks[home.get(x.id) || waitHome[x.id] || ""] ||= new Set()).add(blkOf(x));
    const oneBlk = spools.length > 0 && Object.values(blks).every((b) => b.size < 2);
    // locked slots (by you, not the storage option) stay as they are
    const nLocked = overview.slots.filter((x) => x.kind === "cabinet" && x.lock && !x.lock.auto && (!st.cab || x.cabinet === st.cab)).length;
    const pic = pics(spools);
    // "By Bambu number": spools of other brands have none (they go by color family, see the note under "Colors")
    const noNum = spools.filter((x) => !x.bambu_no).length;
    return `<div class="tidyset">${tidySteps(1)}
      <h4>${L("Order by")}</h4>
      <div class="thcards">
        <button type="button" class="thcard${st.by === "line" ? " on" : ""}" data-thby="line">${pic.left}
          <b>${L("Line by line")}</b><span class="sub">${esc(st.hue ? L("Each line stays on its own, one after the other: {0} … Within a line the colors stand as a rainbow.", firstThen(lv.lines.length ? lv.lines.map((x) => x[0]) : TH_EG_LINES))
            : L("Each line stays on its own, one after the other: {0} … Within a line the colors stand by Bambu number.", firstThen(lv.lines.length ? lv.lines.map((x) => x[0]) : TH_EG_LINES)))}</span></button>
        <button type="button" class="thcard${st.by === "color" ? " on" : ""}" data-thby="color">${pic.right}
          <b>${L("By color, per material")}</b><span class="sub">${esc(single
            ? (lines0.length > 1 ? L("Mixes the lines: {0} Red and {1} Red stand together. Only the color counts.", ...lines0) : L("Mixes the lines: the same colors of all lines stand together. Only the color counts."))
            : lines0.length > 1 ? L("Stays with the material but mixes the lines: {1} Red and {2} Red stand together. Materials are not mixed: {0} …", firstThen(lv.mats.length ? lv.mats : TH_EG_MATS), ...lines0)
            : L("Stays with the material but mixes the lines: Basic Red, Matte Red and Silk Red stand together. Materials are not mixed: {0} …", firstThen(lv.mats.length ? lv.mats : TH_EG_MATS)))}</span></button>
        ${single ? `<p class="thnote">${esc((cabSel.mats?.length === 1 ? L("{0} only takes {1}: “{2}” gives the same here as “{3}”.", cabName(st.cab), single, L("By color, all mixed"), L("By color, per material"))
          : L("Only {1} lies in {0}: “{2}” gives the same here as “{3}”.", cabName(st.cab), single, L("By color, all mixed"), L("By color, per material"))))}</p>`
        : `<button type="button" class="thcard wide${st.by === "mix" ? " on" : ""}" data-thby="mix">${pic.mix}
          <b>${L("By color, all mixed")}</b><span class="sub">${esc(exMats.length > 2 ? L("Mixes everything, lines and materials: {0} Red, {1} Red and {2} Red stand together. Only the color counts.", ...exMats)
            : L("Mixes everything, lines and materials: {0} Red and {1} Red stand together. Only the color counts.", ...exMats))}</span></button>`}
      </div>
      ${cabs.length > 1 ? `<h4>${L("Which storage?")}</h4><div class="seg on-always thcab" role="group">${[["", L("All storages")], ...cabs.map((c) => [c.key, cabName(c.key)])].map(([k, t]) =>
        `<button type="button" data-thcab="${esc(k)}" class="${st.cab === k ? "on" : ""}">${esc(t)}</button>`).join("")}</div>` : ""}
      ${(() => { const fxNames = (l) => l.map((c) => cabName(c.key)).join(" & "), fx = cabs.filter((c) => c.lock && (!st.cab || c.key === st.cab)); return fx.length   // "fixed slots": every spool there keeps its slot
        ? `<p class="sub">${esc(L("{0} has fixed slots: the spools there keep their slot, only free slots get filled.", fxNames(fx)))}</p>` : ""; })()}
      ${st.by !== "line" && looks.length ? `<h4>${withI(L("As a block of their own"), ihelp(st.by === "mix" ? L("Example with Translucent chosen: first all plain colors from white to purple, whatever the material, then all Translucent colors from white to purple. Not chosen: PLA Translucent Red stands with the reds, next to PLA Red and PETG Red. Choose the looks you look for as a group in the storage.")
        : L("Example with Translucent chosen: first all plain PLA colors from white to purple, then all PLA Translucent colors from white to purple. Not chosen: Translucent Red stands with the reds, next to Basic Red and Matte Red. Choose the looks you look for as a group in the storage.")))}</h4><p class="sub">${L("Chosen looks, e.g. Translucent, don't stand between the plain colors but together as a block of their own behind them, there too by color. Others stand with their color.")}</p>
        <div class="thlooks">${looks.map(([k, t, n]) => `<button type="button" class="chipbtn${st.groups.has(k) ? " on" : ""}" data-thlook="${k}" aria-pressed="${st.groups.has(k)}">${st.groups.has(k) ? "✓ " : ""}${esc(t)} <span class="sub">${n}</span></button>`).join("")}</div>` : ""}
      <h4>${L("Colors")}</h4><div class="seg on-always" role="group">
        <button type="button" data-thhue="1" class="${st.hue ? "on" : ""}">${L("By color family")}</button><button type="button" data-thhue="0" class="${st.hue ? "" : "on"}">${L("By Bambu number")}</button></div>
      ${!st.hue && noNum ? `<p class="sub">${esc(st.by === "line"
        ? Lp(noNum, "{0} spool without a Bambu number (other brand): in its line it stands by color family.", "{0} spools without a Bambu number (other brands): in their line they stand by color family.")
        : Lp(noNum, "{0} spool without a Bambu number (other brand): it stands behind the Bambu colors, there by color family.", "{0} spools without a Bambu number (other brands): they stand behind the Bambu colors, there by color family."))}</p>` : ""}
      <h4>${L("Room")}</h4>
      ${tgl("rows", st.rows, st.by !== "line" ? L("Each block starts on a new level") : L("Each line starts on a new level"),
        oneBlk ? (st.by === "line" ? L("Only one line here, nothing to separate.") : looks.length ? L("Only one block here. Choose a look above as a block of its own.") : L("Only one block here, nothing to separate."))
          : st.rows && st.tight.length ? "!!" + (st.by === "line" ? L("{0}: not enough levels for one line each, lines share levels there.", tightNames)
            : L("{0}: not enough levels for one block each, blocks share levels there.", tightNames))
          : st.rows !== rowsOf(st.cab) ? "!" + L("Differs from the storage's setting: only for this time.") : L("As set in the storage."), oneBlk,
        st.by !== "line" ? L("Each block starts at the left of a new level; the rest of the level before stays empty. Blocks are easier to find, but it needs more slots.")
          : L("Each line starts at the left of a new level; the rest of the level before stays empty. Lines are easier to find, but it needs more slots."))}
      ${waitN() ? tgl("res", st.res, Lp(waitN(), "Sort in {0} spool from the reserve", "Sort in {0} spools from the reserve"), L("Colors that have no place in the storage yet."), false,
        L("Spools from the reserve get a slot in the storage, in their place by color. Off: they stay in the reserve and only the storage is sorted.")) : ""}
      ${onOrder ? tgl("orders", st.orders, Lp(onOrder, "Keep a slot for {0} ordered color", "Keep slots for {0} ordered colors"), L("Colors on the way that have no place yet: their slot stays free."), false,
        L("Ordered colors get their slot kept free now, so they go straight in when they arrive. Off: the suggestion leaves them out.")) : ""}
      ${tgl("gap", st.gap > 0, st.by !== "line" ? L("Free slots after each block") : L("Free slots after each line"), L("Room for the next new color."), oneBlk,
        st.by !== "line" ? L("After each block, this many slots stay empty. New colors then fit in right there, without moving the spools behind it.")
          : L("After each line, this many slots stay empty. New colors of that line then fit in right there, without moving the spools behind it."),
        st.gap > 0 && !oneBlk ? `<span class="tglnum"><button type="button" class="small" data-thgap="-1" aria-label="${esc(L("Fewer"))}"${st.gap <= 1 ? " disabled" : ""}>−</button><b>${st.gap}</b><button type="button" class="small" data-thgap="1" aria-label="${esc(L("More"))}"${st.gap >= 5 ? " disabled" : ""}>+</button></span>` : "")}
      ${nLocked ? `<p class="sub">${withI(esc(Lp(nLocked, "{0} locked slot stays as it is.", "{0} locked slots stay as they are.")), ihelp(L("Should a spool keep its slot when tidying up? Lock its slot: tap the spool, then “…” › Lock slot. In the preview you can also select it and tap “Lock slot”.")))}</p>` : ""}
    </div>`;
  };
  const on = (e) => {
    const box = e.target.closest(".tidyset"); if (!box) return;
    const b = e.target.closest("[data-thcab],[data-thby],[data-thlook],[data-thhue],[data-thgap],[data-th]"); if (!b) return;
    if (b.dataset.thgap) { e.preventDefault(); st.gap = st.gapN = Math.max(1, Math.min(5, st.gap + +b.dataset.thgap)); }
    else if (b.dataset.thcab != null) { st.cab = b.dataset.thcab; if (!st.rowsSet) st.rows = rowsOf(st.cab); }
    else if (b.dataset.thby) st.by = b.dataset.thby;
    else if (b.dataset.thlook) st.groups.has(b.dataset.thlook) ? st.groups.delete(b.dataset.thlook) : st.groups.add(b.dataset.thlook);
    else if (b.dataset.thhue) st.hue = b.dataset.thhue === "1";
    else if (e.type === "change") { const k = b.dataset.th; st[k] = k === "gap" ? (b.checked ? st.gapN : 0) : b.checked; if (k === "rows") st.rowsSet = true; else if (k !== "res" && k !== "gap") return; }
    else return;
    box.outerHTML = draw(); checkTight();
  };
  // with "each line on a new level": does every storage have enough levels? (asks the server as for the preview)
  let tightReq = 0;
  const checkTight = async () => {
    const n = ++tightReq;
    let t = [];
    if (st.rows) try { t = (await api(tidyQuery(st.cab, { by: st.by, groups: [...st.groups], gap: st.gap, rows: true, hue: st.hue, res: st.res, orders: st.orders && onOrder > 0 }, true))).tight || []; } catch (e) { return; }
    if (n !== tightReq || t.join() === st.tight.join()) return;
    st.tight = t; const box = document.querySelector(".tidyset"); if (box) box.outerHTML = draw();
  };
  document.addEventListener("click", on); document.addEventListener("change", on);
  checkTight();
  const ok = await ask(draw(), { block: true, cls: "tidydlg", title: L("Suggest order"), ok: L("Show preview") });
  document.removeEventListener("click", on); document.removeEventListener("change", on);
  if (!ok) return false;
  TIDY_HOW = { by: st.by, groups: [...st.groups], gap: st.gap, gapN: st.gapN, orders: st.orders }; setPref("tidyHow", JSON.stringify(TIDY_HOW));
  SORT.noRes = !st.res; SORT.pin = {}; SORT.hold = []; SORT.sel = null; SORT.step1 = true;
  if (SORT.batch) SORT.batch.custom = true;     // storing many spools: no longer the order the storage has now
  if (!SORT.on) { SORT.on = true; SORT.start = new Map(overview.slots.flatMap((sl) => sl.spools.map((x) => [x.id, sl.id]))); }
  if (view !== "storage") showView("storage");
  await tidySuggest(st.cab, { by: st.by, groups: [...st.groups], gap: st.gap, rows: st.rowsSet ? st.rows : null, hue: st.hue, keep: false, res: st.res, orders: st.orders && onOrder > 0 });
  return true;
}
// step 2, the preview: tap a spool, then the slot where it should go (a spool there swaps); "Keep here" holds it
async function tidyPinTo(id, slot) {
  const here = overview.slots.find((x) => x.spools.some((s) => s.id === id)), to = overview.slots.find((x) => x.id === slot);
  if (!here || !to || here === to || to.kind !== "cabinet") return;
  const other = to.spools[0], o = slotOpt(CABS().find((c) => c.key === to.cabinet) || {}, to.row, to.pos) || {};
  const ho = here.kind === "cabinet" ? slotOpt(CABS().find((c) => c.key === here.cabinet) || {}, here.row, here.pos) || {} : {};
  if (here.lock || ho.dry || ho.mats?.length) { toast(L("{0} stays as it is: a dry box or a kept slot.", here.id)); SORT.sel = null; drawStorage(); drawSortBar(); return; }
  const cabTo = CABS().find((c) => c.key === to.cabinet) || {}, sp = here.spools.find((x) => x.id === id);
  if (SORT.cab && to.cabinet !== SORT.cab || (cabTo.mats?.length && sp && !cabTo.mats.includes(matOf(sp.line)))) {
    toast(L("{0} does not go there: this storage is not part of it or does not take this material.", cname(sp || {}))); SORT.sel = null; drawStorage(); drawSortBar(); return;
  }
  if (to.lock || o.dry || o.mats?.length || (other && (SORT.hold || []).includes(other.id))) {
    toast(L("{0} stays as it is: a dry box or a kept slot.", slot)); SORT.sel = null; drawStorage(); drawSortBar(); return;
  }
  // storing many spools, only into free slots: only a scanned spool moves, and only onto a free slot
  const scanned = SORT.batch?.mode === "gaps" ? manyScanned() : null;
  if (scanned && (!scanned.includes(id) || (other && !scanned.includes(other.id)))) {
    toast(!scanned.includes(id) ? L("Only into free slots: the spools of the storage stay where they are.") : L("{0} is taken. Only into free slots: choose a free slot.", slot));
    SORT.sel = null; drawStorage(); drawSortBar(); return;
  }
  SORT.pin = Object.fromEntries(Object.entries(SORT.pin || {}).filter(([k, v]) => v !== slot && v !== here.id && +k !== id && +k !== other?.id));
  SORT.pin[id] = slot;
  if (other) SORT.pin[other.id] = here.kind === "cabinet" ? here.id : SORT.start.get(other.id);
  SORT.hold = (SORT.hold || []).filter((x) => x !== id && x !== other?.id);
  SORT.sel = null; await tidySuggest(SORT.cab || "");
}
// the button for the spool selected in the preview: placed by you -> let it move again; on a storage slot -> lock that
// slot (a locked slot stays as it is, also next time); from the reserve -> leave it there this time
function tidySelBtn(sp) {
  const from = SORT.start?.get(sp.id), fromSl = from && slotById(from);
  if (SORT.pin?.[sp.id] || (SORT.hold || []).includes(sp.id)) return `<button class="small" data-thhold>${L("Let it move again")}</button>`;
  if (fromSl?.kind === "cabinet") return fromSl.lock ? "" : `<button class="small" data-thlock>${LOCK_ICO}${L("Lock slot")}</button>`;
  return `<button class="small" data-thhold>${L("Leave it in the reserve")}</button>`;
}
async function tidyLockSel() {
  const id = SORT.sel, from = id != null && SORT.start?.get(id); if (!from) return;
  try { await api("api/slots/lock", { method: "POST", body: { slots: [from], for: "color" } }); } catch (e) { return toast(tr(e.message)); }
  const sp = allSpools().find((x) => x.id === id);
  toast(L("{0} is now locked for {1}: the spool stays there.", from, sp ? `${sp.line} ${cname(sp)}` : ""));
  SORT.sel = null; await refresh(); await tidySuggest(SORT.cab || "");
}
async function tidyHoldSel() {
  const id = SORT.sel; if (id == null) return;
  const has = (SORT.hold || []).includes(id) || SORT.pin?.[id];
  SORT.hold = (SORT.hold || []).filter((x) => x !== id); if (SORT.pin) delete SORT.pin[id];
  if (!has) SORT.hold.push(id);
  SORT.sel = null; await tidySuggest(SORT.cab || "");
}
document.addEventListener("click", (e) => {
  if (!SORT.on || SORT.before) return;
  const t = e.target.closest(SORT.target ? "#storage .slot[data-slot], #storage .shelf .chip[data-spool]" : "#storage .slot[data-slot], #storage .shelf .chip[data-spool], #storage .shelf[data-slot]"); if (!t) return;
  const id = t.dataset.spool ? +t.dataset.spool : null;
  // preview: in the reserve only a spool you left there can be picked (to let it move again)
  if (SORT.target && t.classList.contains("chip") && !(SORT.hold || []).includes(id)) return;
  if (SORT.target && t.classList.contains("chip") && SORT.sel != null && SORT.sel !== id) return;
  if (!SORT.target && SORT.sel == null && id == null) return;
  e.stopPropagation(); e.preventDefault();
  if (SORT.sel != null && SORT.sel !== id) {
    const sel = SORT.sel; SORT.sel = null;
    if (SORT.target) tidyPinTo(sel, t.dataset.slot);
    else sortDropOn(t.classList.contains("chip") ? t.closest(".shelf[data-slot]") : t, sel);
    return;
  }
  SORT.sel = SORT.sel === id ? null : id; drawStorage(); drawSortBar();
}, true);
// the steps of the server's plan as the page keeps them
const tidySp = (s) => ({ id: s.id, line: s.line, color_name: s.color_name, name_en: s.name_en, name_de: s.name_de, hex: s.hex, colors: s.colors, swatch: s.swatch, kind: s.kind, bambu_no: s.bambu_no });
const tidyStepsOf = (plan) => (plan || []).map((st) => ({ id: st.spool.id, from: st.from, to: st.to, hold: !!st.hold, park: st.park || null, ams: !!st.ams, sp: tidySp(st.spool) }));
// done: the message, and for a run that took the spools back another one
function tidyFinished() {
  const back = TIDY?.undo, bulk = TIDY?.batch; TIDY = null; TIDY_OPEN = TIDY_LIST = false;
  if (bulk) { setTimeout(() => manyDone(bulk)); return; }      // after the caller has saved
  toast(back ? L("Everything is back where it was.") : L("Storage tidied up."));
}
// the slots the plan keeps free for colors on the way stay kept in the storage until the spool comes (not when only filling gaps)
async function keepOrdered() {
  if (!SORT.target || SORT.how?.gaps) return;
  try { await api("api/slots/keep", { method: "POST", body: { slots: Object.fromEntries(Object.entries(SORT.ordered || {}).map(([k, p]) => [k, p.id])) } }); }
  catch (e) { toast(tr(e.message)); }
}
async function tidyGo() {
  const steps = tidyStepsOf(SORT.plan);
  // how to work: in the filled storage (along the list, spools in each other's way held in the hand) or first take out
  // all spools that move and put them back one by one (on the reader PixxelSpool shows the slot); recommended when many move
  const ids = [...new Set(steps.map((s) => s.id))], bulk = SORT.batch;
  let mode = "live";
  // storing many spools and only new ones move (from the reserve): the pile is out already, scanning shows each slot
  if (bulk && ids.length && ids.every((id) => slotById(SORT.start.get(id))?.kind !== "cabinet")) mode = "empty";
  else if (ids.length && !overview.slots.some((x) => x.kind === "overflow")) mode = "live";      // no reserve to empty into
  else if (ids.length) {
    const all = overview.slots.filter((x) => x.kind === "cabinet" && (!SORT.cab || x.cabinet === SORT.cab)).reduce((n, x) => n + x.spools.length, 0);
    const many = ids.length > 30 || ids.length * 3 > all;
    const v = await ask(Lp(ids.length, "{0} spool moves.", "{0} spools move."), { title: L("How do you want to tidy up?"), cls: "stack", choices: [
      { label: L("In the filled storage"), value: "live", rec: !many,
        sub: L("You work through the list from the top. Spools that are in each other's way you hold in your hand for a moment. Good for few changes.") },
      { label: L("Empty first, then scan"), value: "empty", rec: many,
        sub: L("You take out all spools that move. Then you hold one after the other to the reader and PixxelSpool shows its slot. The order does not matter. Good for many changes.") }] });
    if (!v) return;
    mode = v;
  }
  TIDY = steps.length ? { steps, done: [] } : null;
  // where each spool was before (its first step starts there): to take them back if tidying up is stopped
  if (TIDY) { TIDY.orig = {}; for (const st of steps) if (!(st.id in TIDY.orig)) TIDY.orig[st.id] = st.from; }
  // spools put into their storage by hand: that stays so while they only move within it (Reorganize leaves them there)
  if (TIDY) { TIDY.man = {}; for (const id of ids) { const sp = allSpools().find((x) => x.id === id), sl = slotOf(id); if (sp?.manual_place && sl?.kind === "cabinet") TIDY.man[id] = sl.cabinet; } }
  if (TIDY && mode === "empty") {
    // per spool: its slot at the end (its last move), whether it comes out of the storage first (out), in the AMS (ams)
    const fin = ids.map((id) => {
      const mine = steps.filter((s) => s.id === id), last = [...mine].reverse().find((s) => !s.hold), ams = mine.some((s) => s.ams);
      return last && { id, to: last.to, sp: last.sp, ams, park: mine.find((s) => s.hold)?.park || null,
        out: !ams && overview.slots.find((x) => x.id === mine[0].from)?.kind === "cabinet" };
    }).filter(Boolean);
    Object.assign(TIDY, { mode: "empty", phase: "out", fin, placed: [] });
    // new spools that stay in the reserve are in the pile too: scanned, they show the reserve
    if (bulk) for (const id of bulk.ids) {
      const sl = slotOf(id), sp = allSpools().find((x) => x.id === id);
      if (sl && sp && !fin.some((x) => x.id === id)) fin.push({ id, to: sl.id, sp: tidySp(sp), ams: false, park: null, out: false });
    }
  }
  if (TIDY && bulk) TIDY.batch = { items: bulk.items, ids: bulk.ids, from: bulk.from };
  // spools in the AMS are out of the storage already: their first step ("take it out") is done by itself
  if (TIDY && TIDY.mode !== "empty") steps.forEach((st, i) => { if (st.ams && st.hold) { TIDY.done.push(i); TIDY.held = [...(TIDY.held || []), st.id]; } });
  await keepOrdered();
  tidySave();
  SORT.on = false; SORT.ops = []; SORT.target = null; SORT.how = null; SORT.pin = {}; SORT.hold = []; SORT.sel = null; SORT.batch = null; drawSortBar();
  if (bulk) manyForget();
  if (!TIDY && bulk) return manyDone(bulk);
  TIDY_OPEN = !!TIDY; TIDY_LIST = false; await refresh(); if (TIDY) { drawStorage(); drawSortBar(); tidyShow(); }
  if (TIDY?.mode === "empty" && !TIDY.fin.some((x) => x.out)) await tidyOut();      // nothing to take out (from the reserve, the AMS)
}
const slotOf = (id) => overview?.slots.find((sl) => sl.spools.some((x) => x.id === id));
// a move of tidying up: "put there by hand" kept when the spool stays in its storage (see TIDY.man)
const tidyMv = (id, slot, back = !!TIDY?.undo) => { const sl = slotById(slot), c = TIDY?.man?.[id]; return { slot_id: slot, ...(c && sl?.kind === "cabinet" && sl.cabinet === c ? { manual: true } : {}), ...(back ? { back: true } : {}) }; };
// the next open step of a spool, and whether it can be done now (spool where the step starts, target free)
function tidyStepOf(id) {
  if (!TIDY || TIDY.mode === "empty") return -1;
  return TIDY.steps.findIndex((st, i) => st.id === id && !TIDY.done.includes(i));
}
// a ring (each spool waits for the next one's slot): one spool comes out and is held in the hand ("hold" step);
// in the data it stays on its slot until a spool goes there, then it is parked in the reserve (st.park)
const tidyHeld = () => TIDY?.held || [];
function tidyReady(i) {
  const st = TIDY.steps[i]; if (!st || TIDY.done.includes(i) || tidyStepOf(st.id) !== i) return false;
  if (st.hold) return slotOf(st.id)?.id === st.from;
  const to = overview.slots.find((x) => x.id === st.to);
  const here = st.from === "hand" ? tidyHeld().includes(st.id) : slotOf(st.id)?.id === st.from;
  return here && (!to || to.kind !== "cabinet" || to.spools.every((x) => tidyHeld().includes(x.id)));
}
const tidyPlace = (x, st) => (x === "hand" ? (st?.ams ? L("in the AMS") : L("in the hand")) : x);
async function tidyDo(i) {
  const st = TIDY?.steps[i]; if (!st) return;
  if (st.hold) {
    TIDY.held = [...tidyHeld(), st.id]; TIDY.done.push(i); tidySave();
    if (TIDY.focus === st.id) TIDY.focus = null;
    toast(L("Hold it for a moment, it comes back shortly.")); drawStorage(); drawSortBar(); tidyShow(); return;
  }
  try {
    const to = overview.slots.find((x) => x.id === st.to), lift = [];
    for (const h of to?.kind === "cabinet" ? to.spools.filter((x) => tidyHeld().includes(x.id)) : []) {
      const park = TIDY.steps.find((x) => x.hold && x.id === h.id)?.park;     // in the data the held spool leaves its slot now
      if (park) await api(`api/spools/${h.id}/move`, { method: "POST", body: { slot_id: park } });
      else lift.push({ id: h.id, hold: true });       // no reserve or free slot: in the hand, without a slot in the data
    }
    if (lift.length) await api("api/spools/moves", { method: "POST", body: { moves: [...lift, { id: st.id, ...tidyMv(st.id, st.to) }] } });
    else await api(`api/spools/${st.id}/move`, { method: "POST", body: tidyMv(st.id, st.to) });
  } catch (err) { toast(tr(err.message)); return; }
  TIDY.held = tidyHeld().filter((x) => x !== st.id);
  TIDY.done.push(i); if (TIDY.focus === st.id) TIDY.focus = null;
  if (TIDY.done.length >= TIDY.steps.length) { tidyFinished(); if (panel?.kind === "spool") panel = null; }
  else toast(T("movedTo", st.to));
  tidySave(); await refresh(); if (TIDY_OPEN) tidyShow();
  if (panel?.kind === "spool" && panel.spool.id === st.id) { panel.spool = { ...panel.spool, slot_id: st.to }; render(); }
}
async function tidyEnd() {
  const emptied = TIDY?.mode === "empty" && TIDY.phase === "in", busy = TIDY && (TIDY.mode === "empty" ? emptied : TIDY.done.length < TIDY.steps.length);
  if (busy) {
    // not done yet: stop and keep what is done, or take the spools back to where they were (step by step, as before)
    const keep = emptied ? L("The spools already put away stay where they are, the others stay in the reserve.") : L("The spools already moved stay where they are, the rest stays as it is.");
    const undo = TIDY.orig && !TIDY.undo;
    const v = await ask("", { title: L("Stop tidying?"), cls: "stack", cancel: L("Go on"), choices: [
      ...(undo ? [{ label: L("Undo the changes"), value: "undo", sub: emptied
        ? L("In PixxelSpool everything goes back to its old slot at once. Put the spools you took out back there.")
        : L("PixxelSpool shows you step by step where the spools moved so far go back.") }] : []),
      { label: L("Stop, keep as it is"), value: "stop", sub: keep }] });
    if (!v) return;
    if (v === "undo") return tidyBack();
    const hand = tidyHeld();
    for (const id of hand) {      // held without a slot in the data: back to where it was, else its new slot, else a free one
      const h = TIDY.steps.find((x) => x.hold && x.id === id);
      const parked = h?.park && slotOf(id)?.id === h.park;     // parked in the reserve: there, unless its slot is free
      if (!h || !(parked || (overview.loose || []).some((x) => x.id === id))) continue;
      const free = overview.slots.filter((x) => x.kind === "cabinet" && !x.spools.length).map((x) => x.id);
      const to = [...TIDY.steps].reverse().find((x) => x.id === id && !x.hold)?.to;
      let err = null;
      for (const slot of [...new Set([h.from, to, ...(parked ? [] : free)].filter((x) => x && free.includes(x)))]) {
        try { await api(`api/spools/${id}/move`, { method: "POST", body: { slot_id: slot } }); err = null; await refresh(); break; } catch (e) { err = e; }
      }
      if (err) toast(tr(err.message));
    }
    // the spools still in the hand: where they belong now
    const rows = hand.map((id) => { const sp = allSpools().find((x) => x.id === id), sl = slotOf(id);
      return sp && `<li>${sw(sp)}<span>${title(sp)}</span><span class="where2">${esc(sl ? tidyTo(sl.id) : "–")}</span></li>`; }).filter(Boolean);
    if (rows.length) await ask(`<p>${esc(Lp(rows.length, "Put the spool in your hand here:", "Put the spools in your hand here:"))}</p><ul class="batchlist">${rows.join("")}</ul>`,
      { title: Lp(rows.length, "Spool in your hand", "Spools in your hand"), block: true, cls: "stack", noCancel: true, ok: L("OK") });
  }
  TIDY = null; TIDY_OPEN = false; TIDY_LIST = false; tidySave(); drawStorage(); drawSortBar(); refresh();
}
// take the spools moved so far back to their old slots: a new run of steps, worked through like tidying up
async function tidyBack() {
  const orig = TIDY.orig;
  if (TIDY.mode === "empty") return tidyBackEmpty(orig);
  let r; try { r = await api("api/tidy/back", { method: "POST", body: { target: orig } }); } catch (err) { toast(tr(err.message)); return; }
  const steps = tidyStepsOf(r.steps);
  TIDY = steps.length ? { steps, done: [], undo: true, orig, man: TIDY.man } : null;
  if (TIDY) steps.forEach((st, i) => { if (st.ams && st.hold) { TIDY.done.push(i); TIDY.held = [...(TIDY.held || []), st.id]; } });
  TIDY_OPEN = !!TIDY; TIDY_LIST = false; tidySave(); await refresh(); drawStorage(); drawSortBar();
  if (TIDY) tidyShow(); else toast(L("Everything is back where it was."));
}
// emptied first: nothing has to happen in order, so the data goes back at once, every spool on the slot it had before
// (also those already put away on their new slot, and those in the AMS); spools taken out by hand simply go back there
async function tidyBackEmpty(orig) {
  const back = Object.entries(orig || {}).map(([k, to]) => [+k, to])
    .filter(([id, to]) => to && allSpools().some((x) => x.id === id) && slotOf(id)?.id !== to);
  if (back.length) {
    // the ones on a slot leave it first, so no spool waits for another one's slot (the server makes all or none)
    const moves = [...back.filter(([id]) => slotOf(id)?.kind === "cabinet").map(([id]) => ({ id, hold: true })),
      ...back.map(([id, to]) => ({ id, ...tidyMv(id, to, true) }))];
    try { await api("api/spools/moves", { method: "POST", body: { moves } }); } catch (err) { toast(tr(err.message)); return; }
  }
  const out = TIDY.phase === "in";
  TIDY = null; TIDY_OPEN = TIDY_LIST = false; tidySave(); await refresh(); drawStorage(); drawSortBar();
  toast(out ? L("Everything is back on its old slot. Spools you took out go back there.") : L("Everything is back where it was."));
}
// step 3 in the storage: one step at a time in the card at the bottom, its spool and target marked in the grid
function tidyOpenSteps() { return TIDY ? TIDY.steps.map((st, i) => i).filter((i) => !TIDY.done.includes(i)) : []; }
function tidyCur() {
  const open = tidyOpenSteps(); if (!open.length) return -1;
  const f = TIDY.focus != null ? tidyStepOf(TIDY.focus) : -1; if (f >= 0) return f;
  if (TIDY.cur != null && open.includes(TIDY.cur)) return TIDY.cur;
  return open.find((i) => tidyReady(i)) ?? open[0];
}
function tidyNav(d) {
  const open = tidyOpenSteps(), k = open.indexOf(tidyCur()); if (!open.length) return;
  TIDY.cur = open[(k + d + open.length) % open.length]; TIDY.focus = null; tidySave(); drawStorage(); drawSortBar(); tidyShow();
}
function tidyOpen() { TIDY_OPEN = true; TIDY_LIST = false; panel = null; render(); if (view !== "storage") showView("storage"); drawStorage(); drawSortBar(); tidyShow(); }
function markTidy() {
  document.querySelectorAll("#storage .tfrom, #storage .tto, #storage .tout, #storage .tstay").forEach((t) => t.classList.remove("tfrom", "tto", "tout", "tstay"));
  if (tidyMode() !== 3) return;
  const at = (x) => x && x !== "hand" ? document.querySelector(`#storage .slot[data-slot="${CSS.escape(x)}"]`) : null;
  // spools that are where they belong already (they stay, or are done) are grey
  const left = TIDY.mode === "empty" ? new Set(TIDY.fin.filter((x) => !TIDY.placed.includes(x.id)).map((x) => x.id)) : null;
  document.querySelectorAll("#storage .slot[data-spool]").forEach((t) => { if (left ? !left.has(+t.dataset.spool) : tidyStepOf(+t.dataset.spool) < 0) t.classList.add("tstay"); });
  if (TIDY.mode === "empty") {
    if (TIDY.phase === "out") TIDY.fin.forEach((x) => x.out && at(slotOf(x.id)?.id)?.classList.add("tout"));
    else at(TIDY.fin.find((x) => x.id === TIDY.focus && left.has(x.id))?.to)?.classList.add("tto");
    return;
  }
  const st = TIDY.steps[tidyCur()]; if (!st) return;
  at(slotOf(st.id)?.id)?.classList.add("tfrom");
  if (!st.hold) at(st.to)?.classList.add("tto");
}
function tidyShow() {       // the spool to take, in view above the card
  const t = $("#storage .slot.tfrom") || $("#storage .slot.tto") || $("#storage .slot.tout"); if (!t) return;
  const r = t.getBoundingClientRect(), bottom = innerHeight - ($("#sortbar")?.offsetHeight || 0) - 30;
  const top = Math.max(parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--headh")) || 64, $("#modebar")?.offsetHeight || 0) + 10;   // the head bar may be in two lines
  // into the middle of the room above the card (the card with the list of places is tall)
  if (r.top < top || r.bottom > bottom) scrollBy({ top: r.top + r.height / 2 - (top + Math.max(top, bottom)) / 2, behavior: CALM.matches ? "auto" : "smooth" });
}
// a reserve by its name, a storage slot by its code
const tidyTo = (id) => { const sl = slotById(id); return sl && sl.kind !== "cabinet" ? T("shelf", sl.cabinet, sl.row) : id; };
// emptied first: take out the marked spools ("Emptied"), then put them back one by one; a scanned spool shows its slot
function tidyCardEmpty() {
  const f = TIDY.fin, left = f.filter((x) => !TIDY.placed.includes(x.id)), d = f.length - left.length;
  if (TIDY.phase === "out") {
    const n = f.filter((x) => x.out).length;
    return `<div class="tcard"><span class="tname"><b>${esc(Lp(n, "Take out {0} spool", "Take out {0} spools"))}</b><span class="sub">${esc(L("They are marked in the storage. The grey ones stay where they are."))}</span></span>
      <button class="primary" data-tidyout>${L("Emptied")}</button></div>`;
  }
  const cur = left.find((x) => x.id === TIDY.focus);
  const prog = `<div class="tnav"><span class="tprog"><span class="dbar"><i style="width:${Math.round(d / f.length * 100)}%"></i></span><span class="sub">${esc(L("{0} of {1} put away", d, f.length))}</span></span>`;
  const row = (x) => `<li data-tfocus="${x.id}" class="${x.id === TIDY.focus ? "cur" : ""}">${sw(x.sp)}<span>${title(x.sp)}<br><span class="sub">${esc(x.sp.bambu_no ?? "")}${x.out || TIDY.batch ? "" : " · " + esc(L("from the reserve"))}</span></span>
        <span class="path">→ ${esc(tidyTo(x.to))}</span><button class="primary small" data-tidyput="${x.id}" aria-label="${esc(L("Put away"))}"><span class="bl">${L("Put away")}</span><span class="bk" aria-hidden="true">✓</span></button></li>`;
  // storing many spools: the list of places right away, the reader only when it is not clear which spool is which
  // (a spool held to the reader or tapped: on top, large, with its slot)
  if (TIDY.batch) return `${cur ? `<div class="tcard">${sw(cur.sp)}<span class="tname"><b>${title(cur.sp)}</b><span class="sub">${esc(cur.sp.bambu_no ?? "")}</span></span>
      <span class="tpath"><span class="arr">→</span><b>${esc(tidyTo(cur.to))}</b></span><button class="primary" data-tidyput="${cur.id}">${L("Put away")}</button></div>`
    : `<div class="tcard"><span class="tname"><b>${esc(Lp(left.length, "{0} spool to put away", "{0} spools to put away"))}</b>
      <span class="sub">${esc(L("Or hold a spool to the reader, then PixxelSpool shows its slot."))}</span></span></div>`}
    ${left.length > (cur ? 1 : 0) ? `<div class="tlist bulkin"><ol class="reorg tidylist">${left.filter((x) => x !== cur).map(row).join("")}</ol></div>` : ""}
    ${prog}<button type="button" class="small" data-tidyall>${L("All done")}</button></div>`;
  const card = cur ? `<div class="tcard">${sw(cur.sp)}<span class="tname"><b>${title(cur.sp)}</b><span class="sub">${esc(cur.sp.bambu_no ?? "")}</span></span>
      <span class="tpath"><span class="arr">→</span><b>${esc(tidyTo(cur.to))}</b></span><button class="primary" data-tidyput="${cur.id}">${L("Put away")}</button></div>`
    : `<div class="tcard"><span class="tname"><span class="sub">${esc(L("Hold a spool to the reader or pick it in the list."))}</span></span></div>`;
  const list = TIDY_LIST ? `<div class="tlist"><p class="sub">${esc(L("Still out: tap one to see its slot."))}</p>
      <div class="actions"><button class="small" data-tidyall>${L("All done")}</button></div>
      <ol class="reorg tidylist">${left.map(row).join("")}</ol></div>` : "";
  return `${list}${card}
    ${prog}<button type="button" class="small${TIDY_LIST ? " on" : ""}" data-tlist aria-expanded="${TIDY_LIST}">${L("List")}</button></div>`;
}
// the marked spools are out: in the data they go to the reserve in one go; spools in the AMS get their new slot right away
async function tidyOut() {
  const f = TIDY.fin, moves = [...f.filter((x) => x.out).map((x) => ({ id: x.id, reserve: true })),
    ...f.filter((x) => x.ams && x.park && slotOf(x.id)?.kind === "cabinet").map((x) => ({ id: x.id, slot_id: x.park })),
    ...f.filter((x) => x.ams).map((x) => ({ id: x.id, ...tidyMv(x.id, x.to) }))];
  try { if (moves.length) await api("api/spools/moves", { method: "POST", body: { moves } }); } catch (err) { toast(tr(err.message)); return; }
  TIDY.phase = "in"; TIDY.placed = f.filter((x) => x.ams).map((x) => x.id); TIDY.focus = null;
  if (TIDY.placed.length >= f.length) { tidyFinished(); }
  tidySave(); await refresh(); drawStorage(); drawSortBar();
}
// one spool is in its slot (quiet: when the next one is scanned)
async function tidyPut(id, quiet = false) {
  const f = TIDY?.fin?.find((x) => x.id === id); if (!f || TIDY.placed.includes(id)) return;
  if (slotOf(id)?.id !== f.to) try { await api(`api/spools/${id}/move`, { method: "POST", body: tidyMv(id, f.to) }); } catch (err) { toast(tr(err.message)); return; }
  TIDY.placed.push(id); if (TIDY.focus === id) TIDY.focus = null;
  if (TIDY.placed.length >= TIDY.fin.length) { tidyFinished(); }
  else if (!quiet) toast(T("movedTo", f.to));
  tidySave();
}
// a spool on the reader: the one shown before is in its slot by now, this one shows where it goes
async function tidyScanEmpty(sp) {
  if (view !== "storage") showView("storage");
  if (TIDY.phase === "out") { toast(L("First take out the marked spools, then press “Emptied”.")); return; }
  if (!TIDY.fin.some((x) => x.id === sp.id && !TIDY.placed.includes(x.id))) { toast(L("{0} stays where it is.", cname(sp))); return; }
  if (TIDY.focus != null && TIDY.focus !== sp.id) await tidyPut(TIDY.focus, true);
  if (TIDY) { TIDY.focus = sp.id; tidySave(); }
  await refresh(); drawStorage(); drawSortBar(); tidyShow(); tidyRowShow();
}
const tidyRowShow = () => { const l = $("#sortbar .tlist.bulkin"); if (l) l.scrollTop = 0; };      // the list from the top again after a scan
document.addEventListener("click", async (e) => {
  if (!TIDY || TIDY.mode !== "empty") return;
  if (e.target.closest("[data-tidyout]")) { e.target.closest("button").disabled = true; tidyOut(); return; }
  const b = e.target.closest("[data-tidyput]");
  if (b) { b.disabled = true; await tidyPut(+b.dataset.tidyput); await refresh(); drawStorage(); drawSortBar(); return; }
  const li = e.target.closest("[data-tfocus]");
  if (li) { const top = $("#sortbar .tlist.bulkin")?.scrollTop; TIDY.focus = +li.dataset.tfocus; TIDY_LIST = false; tidySave(); drawStorage(); drawSortBar(); tidyShow();
    const l = $("#sortbar .tlist.bulkin"); if (l && top != null) l.scrollTop = top; }     // the list stays where it was
});
function tidyCard() {
  if (TIDY.mode === "empty") return tidyCardEmpty();
  const n = TIDY.steps.length, d = TIDY.done.length, open = tidyOpenSteps(), ci = tidyCur(), st = TIDY.steps[ci];
  const lost = open.length && !open.some((i) => tidyReady(i));
  const card = st ? `<div class="tcard">${sw(st.sp)}<span class="tname"><b>${title(st.sp)}</b><span class="sub">${esc(st.sp.bambu_no ?? "")}</span></span>
      <span class="tpath">${st.hold ? `<span class="sub">${esc(L("take it out and hold it for a moment"))}</span>`
        : `<span>${esc(tidyPlace(st.from, st))}</span><span class="arr">→</span><b>${esc(tidyPlace(st.to, st))}</b>`}</span>
      ${tidyReady(ci) ? `<button class="primary" data-tidystep="${ci}">${T("done")}</button>` : `<span class="sub twait">${esc(L("First the step before it in the list."))}</span>`}</div>` : "";
  const list = TIDY_LIST ? `<div class="tlist">
      <p class="sub">${esc(L("Take a spool out and hold it to the reader: PixxelSpool shows where it goes. Or work through the list from the top."))}</p>
      <div class="actions"><button class="small" data-tidyall>${L("All done")}</button><button class="small${lost ? " primary" : ""}" data-tidyredo>${L("Work out again")}</button></div>
      <ol class="reorg tidylist">${open.map((i) => { const x = TIDY.steps[i]; return `<li data-tpick="${i}" class="${tidyReady(i) ? "" : "wait"}${i === ci ? " cur" : ""}">
        ${sw(x.sp)}<span>${title(x.sp)}<br><span class="sub">${esc(x.sp.bambu_no ?? "")}${x.hold ? " · " + esc(L("take it out and hold it for a moment")) : ""}</span></span>
        <span class="path">${esc(tidyPlace(x.from, x))} → ${esc(tidyPlace(x.to, x))}</span>
        ${tidyReady(i) ? `<button class="primary small" data-tidystep="${i}">${T("done")}</button>` : ""}</li>`; }).join("")}</ol></div>` : "";
  return `${list}${lost ? `<div class="msg">${esc(L("Something was moved in between. Let PixxelSpool work out the rest again."))} <button class="small primary" data-tidyredo>${L("Work out again")}</button></div>` : ""}
    ${card}
    <div class="tnav"><button type="button" class="small iconbtn" data-tnav="-1" aria-label="${esc(L("Back"))}">‹</button>
      <span class="tprog"><span class="dbar"><i style="width:${Math.round(d / n * 100)}%"></i></span><span class="sub">${esc(L("{0} of {1} done", d, n))}</span></span>
      <button type="button" class="small iconbtn" data-tnav="1" aria-label="${esc(L("Next"))}">›</button>
      <button type="button" class="small${TIDY_LIST ? " on" : ""}" data-tlist aria-expanded="${TIDY_LIST}">${L("List")}</button></div>`;
}
// everything was put away in one go (a big clean-up: all spools out, then filled along the list): all steps at once
async function tidyAll() {
  if (TIDY.mode === "empty") {
    const left = TIDY.fin.filter((x) => !TIDY.placed.includes(x.id));
    if (TIDY.phase !== "in" || !left.length || !await ask(L("Have you put all spools where the list says? PixxelSpool then notes the new places."),
      { title: L("Everything done?"), ok: L("Yes, all done"), cancel: L("Not yet") })) return;
    const moves = left.filter((x) => slotOf(x.id)?.id !== x.to).map((x) => ({ id: x.id, ...tidyMv(x.id, x.to) })), bad = [];
    try { if (moves.length) await api("api/spools/moves", { method: "POST", body: { moves } }); }
    catch (err) {
      // one could not be noted (its slot taken meanwhile on another device, say): the others one by one, it stays in the reserve
      for (const m of moves) {
        try { await api(`api/spools/${m.id}/move`, { method: "POST", body: { slot_id: m.slot_id, manual: !!m.manual } }); } catch (e) { bad.push([left.find((x) => x.id === m.id), tr(e.message)]); }
      }
    }
    if (bad.length) await ask(`<p>${esc(Lp(bad.length, "This spool could not be noted on its slot, in the data it stays in the reserve:", "These spools could not be noted on their slots, in the data they stay in the reserve:"))}</p>
      <ul class="batchlist">${bad.map(([x, why]) => `<li>${sw(x.sp)}<span>${title(x.sp)}<br><span class="sub">${esc(why)}</span></span></li>`).join("")}</ul>
      <p class="sub">${esc(Lp(bad.length, "Put it into the reserve, or move it to a free slot afterwards.", "Put them into the reserve, or move them to a free slot afterwards."))}</p>`, { block: true, noCancel: true, title: L("Not everything noted"), ok: L("OK") });
    tidyFinished();
    tidySave(); await refresh(); return;
  }
  const open = TIDY.steps.map((st, i) => [st, i]).filter(([, i]) => !TIDY.done.includes(i));
  if (!open.length || !await ask(L("Have you put all spools where the list says? PixxelSpool then notes the new places."),
    { title: L("Everything done?"), ok: L("Yes, all done"), cancel: L("Not yet") })) return;
  // all moves in one request, in the order of the list (the server makes all or none)
  const moves = [];
  for (const id of new Set(tidyHeld())) {        // held in the hand, in the data still on its old slot
    const h = TIDY.steps.find((x) => x.hold && x.id === id); if (h && slotOf(id)?.id === h.from) moves.push(h.park ? { id, slot_id: h.park } : { id, hold: true });
  }
  for (const [st] of open) { if (!st.hold) moves.push({ id: st.id, ...tidyMv(st.id, st.to) }); else moves.push(st.park ? { id: st.id, slot_id: st.park } : { id: st.id, hold: true }); }
  try {
    const r = moves.length ? await api("api/spools/moves", { method: "POST", body: { moves } }) : null;
    tidyFinished();
    if (r?.skipped) toast(Lp(r.skipped, "{0} spool was used up or removed meanwhile, it stays out.", "{0} spools were used up or removed meanwhile, they stay out."));
  } catch (err) { toast(tr(err.message)); }
  tidySave(); await refresh();
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-tidyall]") && TIDY) tidyAll(); });
document.addEventListener("dragstart", (e) => {
  // #137: spools in the reserve can be dragged onto a storage slot too
  const el = e.target.closest?.(".slot[data-spool][draggable], .shelf .chip[data-spool][draggable]"); if (!el || !SORT.on || SORT.target) return;
  dragId = +el.dataset.spool; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(dragId));
  el.classList.add("dragging"); document.body.classList.add("dnd");
});
document.addEventListener("dragend", () => { dragId = null; document.body.classList.remove("dnd");
  document.querySelectorAll(".dragging, .dropok").forEach((x) => x.classList.remove("dragging", "dropok")); });
document.addEventListener("dragover", (e) => {
  if (dragId == null) return;
  const t = e.target.closest?.(".slot[data-slot], .shelf[data-slot]"); document.querySelectorAll(".dropok").forEach((x) => x !== t && x.classList.remove("dropok"));
  if (!t || +t.dataset.spool === dragId) return;
  if (t.classList.contains("shelf") && overview.slots.find((x) => x.id === t.dataset.slot)?.spools.some((s) => s.id === dragId)) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "move"; t.classList.add("dropok");
});
document.addEventListener("drop", (e) => {
  const t = e.target.closest?.(".slot[data-slot], .shelf[data-slot]"); if (dragId == null || !t || !SORT.on) return;
  e.preventDefault(); sortDropOn(t, dragId);
});
// touch screens: hold a spool for a moment, then drag it onto its new slot (tapping spool, then slot works as well)
{
  let tid = null, timer = null, x0 = 0, y0 = 0, ghost = null, src = null, eatClick = 0;
  const target = (x, y) => document.elementFromPoint(x, y)?.closest?.(".slot[data-slot], .shelf[data-slot]");
  const stop = () => { clearTimeout(timer); timer = null; ghost?.remove(); ghost = null; src?.classList.remove("dragging"); src = null; tid = null;
    document.body.classList.remove("dnd"); document.querySelectorAll(".dropok").forEach((x) => x.classList.remove("dropok")); };
  document.addEventListener("touchstart", (e) => {
    if (DRAG.matches || !SORT.on || SORT.target || SORT.before || e.touches.length !== 1) return;
    const el = e.target.closest?.(".slot[data-spool], .shelf .chip[data-spool]"); if (!el) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; src = el; tid = +el.dataset.spool;
    timer = setTimeout(() => {     // held long enough: the spool lifts off and follows the finger
      timer = null; const r = el.getBoundingClientRect();
      ghost = el.cloneNode(true); ghost.classList.add("tghost"); ghost.removeAttribute("data-slot"); ghost.removeAttribute("data-spool");
      Object.assign(ghost.style, { width: r.width + "px", height: r.height + "px", left: x0 - r.width / 2 + "px", top: y0 - r.height / 2 + "px" });
      el.parentElement.append(ghost); el.classList.add("dragging");      // in its grid, so the tile looks the same
      document.body.classList.add("dnd"); navigator.vibrate?.(10);
    }, 350);
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (tid == null) return;
    const t0 = e.touches[0];
    if (!ghost) { if (Math.hypot(t0.clientX - x0, t0.clientY - y0) > 10) stop(); return; }     // moved early: it is a scroll
    e.preventDefault();
    ghost.style.left = t0.clientX - ghost.offsetWidth / 2 + "px"; ghost.style.top = t0.clientY - ghost.offsetHeight / 2 + "px";
    const t = target(t0.clientX, t0.clientY);
    document.querySelectorAll(".dropok").forEach((x) => x !== t && x.classList.remove("dropok"));
    if (t && +t.dataset.spool !== tid) t.classList.add("dropok");
  }, { passive: false });
  document.addEventListener("touchend", (e) => {
    if (tid == null) return;
    if (!ghost) { stop(); return; }           // a short tap: the tap flow (select, then slot) takes it
    const t1 = e.changedTouches[0], t = target(t1.clientX, t1.clientY), id = tid;
    stop(); eatClick = Date.now();
    if (t && +t.dataset.spool !== id) sortDropOn(t, id);
  });
  document.addEventListener("touchcancel", () => tid != null && stop());
  // the click that follows a drag must not also select the spool
  document.addEventListener("click", (e) => { if (Date.now() - eatClick < 500) { e.stopPropagation(); e.preventDefault(); eatClick = 0; } }, true);
}
// "Move": a spool dragged (mouse) or tapped and then its new slot tapped (touch) goes there; a spool there swaps
async function sortDropOn(t, id) {
  const other = t.dataset.spool ? +t.dataset.spool : null, slot = t.dataset.slot;
  if (other === id) return;
  const fromSl = overview.slots.find((x) => x.spools.some((s) => s.id === id)), from = fromSl?.id;
  const ops = [{ kind: other ? "swap" : "move", id, other, slot, from }];
  // #128: only one spool per color in the storage: a second one from the reserve asks what to do instead of failing later
  const toSl = overview.slots.find((x) => x.id === slot), sp = fromSl?.spools.find((s) => s.id === id);
  const otherSp = other ? toSl?.spools.find((s) => s.id === other) : null;
  // between storages: a storage with one spool per color takes it only while no other spool of it lies in a storage
  // (the server refuses it at "Apply", see color_blocks) – said right away
  if (fromSl?.kind === "cabinet") {
    const dup = (x, to) => x && to?.kind === "cabinet" && !multiSlot(to)
      && overview.slots.find((y) => y.kind === "cabinet" && !multiSlot(y) && y.spools.some((s) => s.product_id === x.product_id && s.id !== id && s.id !== other));
    const hit = dup(sp, toSl) || dup(otherSp, fromSl);
    if (hit) { toast(tr(`This filament is already in the cabinet (${hit.id}). Further spools belong on the shelves.`)); return; }
  }
  // a spool on a slot locked for its color stays there; the way out is to unlock the slot (locked means locked)
  const un = [];       // locks to lift, only with "Apply"
  const kept = [[fromSl, sp], [toSl, otherSp]].filter(([sl, x]) => x && sl?.kind === "cabinet" && !sl.lock?.auto && sl.lock?.product?.id === x.product_id);
  if (kept.length) {
    const nm = ([, x]) => `${x.line} ${cname(x)}`, two = kept.length === 2;
    const v = await ask(two ? L("{0} and {1} are locked: for {2} and {3}. The spools stay where they are.", kept[0][0].id, kept[1][0].id, nm(kept[0]), nm(kept[1]))
        : L("{0} is locked for {1}. The spool stays where it is.", kept[0][0].id, nm(kept[0])),
      { title: L(two ? "Slots are locked" : "Slot is locked"), ok: L(two ? "Unlock both and swap" : "Unlock and move"), cls: "stack" });
    if (!v) return;
    kept.forEach(([sl]) => { un.push(sl.id); delete sl.lock; });
  }
  // swapped: the other spool lands on the slot this one leaves, which may be locked for something else
  if (otherSp && fromSl?.kind === "cabinet" && fromSl.lock && !kept.some(([sl]) => sl === fromSl) && !lockFits(fromSl.lock, otherSp)) {
    const f = await askLock(fromSl, otherSp, true); if (f === null) return;
    un.push(fromSl.id);
  }
  if (toSl?.lock && sp && !kept.some(([sl]) => sl === toSl)) {
    const f = await lockOk(slot, { ...sp, in_cabinet: fromSl.kind === "cabinet" }, other ? toSl.spools.find((s) => s.id === other) : null, un);
    if (f === null) return;
    ops[0].force = ops[0].force || f;
  }
  if (sp && toSl?.kind === "cabinet" && fromSl.kind !== "cabinet" && !multiSlot(toSl)) {
    const hs = overview.slots.filter((x) => x.kind === "cabinet").find((x) => x.spools.some((s) => s.product_id === sp.product_id && s.id !== id && s.id !== other));
    const holder = hs?.spools.find((s) => s.product_id === sp.product_id);
    if (holder) {
      const name = `${sp.line} ${cname(sp)}`;
      const v = await ask(L("A spool of {0} is already on {1}. Each color has one place in the storage, more spools go in the reserve.", name, hs.id), {
        title: L("Color already in the storage"), ok: L("Put it here, {0} goes to the reserve", hs.id),
        extra: hs.id === slot ? [] : [{ label: L("Swap with {0}", hs.id), value: "swap" }] });
      if (!v) return;
      ops.length = 0;
      if (v === "swap") ops.push({ kind: "swap", id, other: holder.id, slot: hs.id, from });
      else {
        ops.push({ kind: "move", id: holder.id, other: null, slot: from, from: hs.id });
        ops.push({ kind: other ? "swap" : "move", id, other, slot, from });
      }
    }
  }
  if (un.length) ops[0].unlock = un;
  ops.forEach((op) => { SORT.ops.push(op); sortApplyOp(op); });
  if (!sortMoved().length) SORT.ops = [];   // everything is back where it was
  drawStorage(); drawSortBar();
}
