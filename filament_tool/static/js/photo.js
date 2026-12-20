// Color from a photo
// ------------------------------------------------------------ color from photo
let imgOpen = pref("imgFold", "0") === "1", imgMat = pref("imgMat", "all");
let imgEl = null, imgPts = [], imgSel = -1;      // imgSel: the point open in the list
function hex2rgb(h) { h = (h || "").replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function rgb2lab([r, g, b]) {
  const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  x = t(x); y = t(y); z = t(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function dE00(l1, l2) { // CIEDE2000
  const [L1, a1, b1] = l1, [L2, a2, b2] = l2, rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G), C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b, a) => { const v = Math.atan2(b, a) / rad; return v < 0 ? v + 360 : v; };
  const h1p = h(b1, a1p), h2p = h(b2, a2p), dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = C1p * C2p === 0 ? 0 : h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360;
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2;
  let hm = h1p + h2p; if (C1p * C2p !== 0) hm = Math.abs(h1p - h2p) > 180 ? (h1p + h2p + (h1p + h2p < 360 ? 360 : -360)) / 2 : (h1p + h2p) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), Sc = 1 + 0.045 * Cmp, Sh = 1 + 0.015 * Cmp * T;
  const Rt = -2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}
const matOf = (line) => {
  const m = ((line || "").match(/(?:^|\s)(Support|TPU|PETG|PET|ABS|ASA|PLA)(?![a-z])/i) || [])[1]?.toUpperCase();
  return m === "SUPPORT" ? "SUP" : m === "PET" ? "PETG" : m === "ASA" ? "ABS" : m || "OTHER";
};
function bestMatches(rgb, n = 4) {
  const lab = rgb2lab(rgb), owned = $("#imgowned").checked;
  return (products || []).filter((p) => p.hex && /^#?[0-9a-f]{6}/i.test(p.hex) && matOf(p.line) !== "SUP" && !colsOf(p).length      // a spool with several colors is no match for one color
      && (imgMat === "all" || matOf(p.line) === imgMat) && (!owned || spoolsOf(p.id).length))
    .map((p) => ({ p, d: dE00(lab, rgb2lab(hex2rgb(p.hex))) })).sort((a, b) => a.d - b.d).slice(0, n);
}
const dEText = (d) => L(d < 2 ? "almost identical" : d < 5 ? "very similar" : d < 10 ? "similar" : "rough");
function drawImgPick() {
  $("#imgpick").classList.toggle("open", imgOpen);
  $("#imgmat").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.mat === imgMat));
  $("#imgsum").textContent = imgPts.length ? Lp(imgPts.length, "{0} point", "{0} points") : "";
  drawPrintBtns();
  $("#imgclear").hidden = !imgPts.length;
  $("#imghead").hidden = !imgPts.length; $("#imgcount").textContent = $("#imgsum").textContent;
  $("#imgctl").hidden = $("#imgwrap").hidden = !imgEl;
  const none = $("#imgempty"); none.hidden = !!imgEl;
  if (!imgEl && none._lang !== LANG) {      // nothing loaded yet: a place to drop the picture, as "Check 3MF"
    none._lang = LANG;
    none.innerHTML = `<label class="tmfdrop">${icon("download")}<b>${esc(L("Drop a photo here"))}</b><span class="sub">${esc(L("or"))}</span>
        <button type="button" class="primary small">${esc(L("Choose picture"))}</button></label>
      <div class="tmfkinds"><div class="tmfkind best"><h4>${esc(L("How it works"))}</h4><p class="sub">${esc(L("Load a picture and tap the spots whose color you are looking for. For each point PixxelSpool shows the closest Bambu filaments."))}</p></div>
        <div class="tmfkind"><h4>${esc(L("Good to know"))}</h4><p class="sub">${esc(L("Only the color is compared: a picture can't tell whether e.g. a translucent, metal or silk filament fits better. The results are only a guide."))}</p></div></div>`;
    const z = none.querySelector(".tmfdrop");
    z.onclick = (e) => { e.preventDefault(); $("#imgfile").click(); };
    z.ondragover = () => z.classList.add("dropping");
    z.ondragleave = (e) => { if (!z.contains(e.relatedTarget)) z.classList.remove("dropping"); };
    z.ondrop = () => z.classList.remove("dropping");      // taken by the window (ARC-7)
  }
  const cv = $("#imgcv");
  if (imgEl) {
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);   // pictures with a transparent background would keep old markers otherwise
    ctx.drawImage(imgEl, 0, 0, cv.width, cv.height);
    const s = cv.width / 400;
    imgPts.forEach((pt, i) => {
      const x = pt.x * cv.width, y = pt.y * cv.height;
      if (i === imgSel) { ctx.lineWidth = 4 * s; ctx.strokeStyle = "#3b82f6"; ctx.beginPath(); ctx.arc(x, y, 15.5 * s, 0, 7); ctx.stroke(); }
      ctx.lineWidth = 3 * s; ctx.strokeStyle = "#fff"; ctx.fillStyle = `rgb(${pt.rgb})`;
      ctx.beginPath(); ctx.arc(x, y, 11 * s, 0, 7); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1.2 * s; ctx.strokeStyle = "#000"; ctx.beginPath(); ctx.arc(x, y, 12.5 * s, 0, 7); ctx.stroke();
      ctx.font = `700 ${12 * s}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const lum = pt.rgb[0] * 0.3 + pt.rgb[1] * 0.59 + pt.rgb[2] * 0.11; ctx.fillStyle = lum > 140 ? "#000" : "#fff";
      ctx.fillText(String(i + 1), x, y + 0.5);
    });
  }
  // one line per point with its closest filament; the chosen one (the last set) is open with all its matches: the list
  // stays short with many points. The picked color lies beside each filament, so that the difference shows
  const pair = (hx, p) => `<span class="imgpair" aria-hidden="true"><i style="background:${hx}"></i>${sw(p)}</span>`;
  const place = (p) => { const sps = spoolsOf(p.id), sp = sps.find((s) => s.in_cabinet) || sps[0];
    return { sp, txt: sp ? L("in storage: <b>{0}</b>", esc(amsWhere(sp) || sp.slot_id || "–")) + refillHtml(refillInfo(sps)) : esc(L("not in storage")) }; };
  setHtml($("#imgpoints"), imgPts.map((pt, i) => {
    const hx = "#" + pt.rgb.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase(), on = i === imgSel;
    const m = bestMatches(pt.rgb), top = m[0]?.p;
    return `<li class="${on ? "on" : ""}" data-imgpt="${i}"><div class="imghead" data-imgopen="${i}" role="button" tabindex="0" aria-expanded="${on}"><span class="imgno" style="background:${hx};color:${pt.rgb[0] * 0.3 + pt.rgb[1] * 0.59 + pt.rgb[2] * 0.11 > 140 ? "#000" : "#fff"}">${i + 1}</span>
        <span class="grow">${on || !top ? `<b>${hx}</b>` : `<b>${esc(top.line)} ${esc(cname(top))}</b><span class="sub">${place(top).txt}</span>`}</span>${on || !top ? "" : pair(hx, top)}
        <button type="button" class="projdel" data-imgdel="${i}" aria-label="${esc(L("Remove point"))}">×</button></div>
      ${on || !top ? `<ul class="imghits">${m.map(({ p, d }) => { const { sp, txt } = place(p);
        return `<li ${sp ? `data-spool="${sp.id}" tabindex="0" role="button"` : ""}>${pair(hx, p)}<span class="grow"><span class="prnname"><b>${esc(p.line)} ${esc(cname(p))}</b> <span class="sub">${esc(p.bambu_no ?? "")}</span></span>
          <span class="sub"><span class="${d < 5 ? "okc" : ""}" title="ΔE ${d.toFixed(1)}">${dEText(d)}</span> · ${txt}</span></span>
          ${sp ? "" : `<a class="btn small" href="${shopUrl(p)}" target="_blank" rel="noopener">${L("Shop")}</a>`}</li>`; }).join("") || `<li class="sub">${L("No matching color with this filter.")}</li>`}</ul>` : ""}</li>`;
  }).join("") || `<li class="jobempty">${icon("drop")}<b>${esc(L("Tap a spot in the picture"))}</b><span class="sub">${esc(L("For each point you see the closest filaments here."))}</span></li>`);
}
// opens a point in the list (-1: none) and brings it into view, only inside the list
function imgChoose(i) {
  imgSel = i; drawImgPick();
  const li = $(`#imgpoints [data-imgpt="${i}"]`), box = $("#imgpoints"), behavior = CALM.matches ? "auto" : "smooth";
  if (!li) return;
  const a = li.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (getComputedStyle(box).overflowY === "visible") {      // phone: the open point comes first, right below the picture
    const under = a.top - $("#imgcv").getBoundingClientRect().bottom - 50;
    if (under < 0) li.closest(".dlg")?.scrollBy({ top: under, behavior });
    return;
  }
  const by = a.top < b.top ? a.top - b.top - 8 : a.bottom > b.bottom ? Math.min(a.bottom - b.bottom + 8, a.top - b.top) : 0;
  if (by) box.scrollBy({ top: by, behavior });
}
$("#imgpoints").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-imgdel]"), open = e.target.closest("[data-imgopen]"), li = e.target.closest("[data-spool]");
  if (del) { const i = +del.dataset.imgdel; imgPts.splice(i, 1); if (i < imgSel || imgSel >= imgPts.length) imgSel--; return drawImgPick(); }
  if (open) { const i = +open.dataset.imgopen; imgChoose(i === imgSel ? -1 : i); return $(`#imgpoints [data-imgopen="${i}"]`)?.focus({ preventScroll: true }); }
  if (li && !e.target.closest("a")) spoolFromDlg(li.dataset.spool);
});
$("#imgpoints").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-spool], [data-imgopen]")) { e.preventDefault(); e.target.click(); } });
$("#imgfold").onclick = () => { imgOpen = !imgOpen; setPref("imgFold", imgOpen ? "1" : "0"); drawImgPick(); };
$("#imgmat").querySelectorAll("button").forEach((b) => (b.onclick = () => { imgMat = b.dataset.mat; setPref("imgMat", imgMat); drawImgPick(); }));
$("#imgowned").onchange = drawImgPick;
$("#imgclear").onclick = () => { imgPts = []; drawImgPick(); };
$("#imgremove").onclick = () => {
  imgEl = null; imgPts = []; $("#imgfile").value = "";
  const cv = $("#imgcv"); cv.width = cv.height = 0; drawImgPick();
};
$("#imgfile").onchange = () => { const f = $("#imgfile").files[0]; $("#imgfile").value = ""; if (f) imgLoad(f); };    // ARC-8: the same file again works too
let imgUrl = null;
function imgLoad(f) {
  if (!/^image\//.test(f.type || "")) return toast(L("Please choose a picture."));
  const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => {
    const max = 1600, k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
    const cv = $("#imgcv"); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
    if (imgUrl) URL.revokeObjectURL(imgUrl);
    imgUrl = url; imgEl = im; imgPts = []; drawImgPick();
  };
  // ARC-8: a picture the browser cannot open (HEIC outside Safari, a damaged file) says so instead of nothing
  im.onerror = () => { URL.revokeObjectURL(url); toast(L("This picture cannot be opened here. Please use a JPG or PNG."), null, 6000); };
  im.src = url;
}
// ARC-7: a file dropped into the open window of "Check 3MF" or "Color from picture" is taken there as well
[["#tmf", (f) => tmfOpen(f)], ["#imgpick", (f) => imgLoad(f)]].forEach(([sel, take]) => {
  const el = $(sel); if (!el) return;
  el.addEventListener("dragover", (e) => { if (![...(e.dataTransfer?.types || [])].includes("Files")) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
  el.addEventListener("drop", (e) => { const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); take(f); });
});
// a file dropped anywhere else does nothing: the browser would leave the app to show or download it
document.addEventListener("dragover", (e) => {
  if (e.defaultPrevented || dragId != null || ![...(e.dataTransfer?.types || [])].includes("Files") || e.target.closest?.("input[type=file]")) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "none";
});
document.addEventListener("drop", (e) => { if (!e.defaultPrevented && dragId == null && e.dataTransfer?.files?.length && !e.target.closest?.("input[type=file]")) e.preventDefault(); });
$("#imgcv").onclick = (e) => {
  if (!imgEl) return;
  const cv = $("#imgcv"), r = cv.getBoundingClientRect();
  // the canvas is scaled with object-fit: contain: a tall picture sits centered with empty bands beside it,
  // so the click is measured against the drawn picture, not the whole element
  const k = Math.min(r.width / cv.width, r.height / cv.height), cw = cv.width * k, ch = cv.height * k;
  const x = (e.clientX - r.left - (r.width - cw) / 2) / cw, y = (e.clientY - r.top - (r.height - ch) / 2) / ch;
  if (x < 0 || x > 1 || y < 0 || y > 1) return;
  // on a point already set: that one opens in the list
  const near = imgPts.findLastIndex((p) => Math.hypot((p.x - x) * cv.width, (p.y - y) * cv.height) < 15 * cv.width / 400);
  if (near >= 0) return imgChoose(near);
  // average over a small area of the original image (without markers)
  const tmp = document.createElement("canvas"); tmp.width = cv.width; tmp.height = cv.height;
  const tc = tmp.getContext("2d"); tc.drawImage(imgEl, 0, 0, cv.width, cv.height);
  const rad = Math.max(2, Math.round(cv.width / 200)), px = Math.round(x * cv.width), py = Math.round(y * cv.height);
  const d = tc.getImageData(Math.max(0, px - rad), Math.max(0, py - rad), rad * 2 + 1, rad * 2 + 1).data;
  const sum = [0, 0, 0]; let n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; n++; }
  if (!n) return;
  imgPts.push({ x, y, rgb: sum.map((v) => Math.round(v / n)) }); imgChoose(imgPts.length - 1);
};

