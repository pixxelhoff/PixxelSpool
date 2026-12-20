// Spool card as a picture
// ------------------------------------------------------------ shareable spool card
const DEFAULTS = [  // typical values when the spool has no tag data yet
  [/^TPU/, { n: "220–240", b: 35, d: "70 °C · 8 h" }], [/^PETG|^PET/, { n: "230–260", b: 70, d: "65 °C · 8 h" }],
  [/^ABS|^ASA/, { n: "240–270", b: 90, d: "80 °C · 8 h" }], [/^Support/, { n: "190–220", b: 55, d: "55 °C · 8 h" }],
  [/^PLA/, { n: "190–230", b: 55, d: "55 °C · 8 h" }]];
function cardData(s) {
  let t = null; try { t = s.tag_json ? JSON.parse(s.tag_json) : null; } catch (e) {}
  const d = (DEFAULTS.find(([re]) => re.test(s.line)) || [null, null])[1];
  // many Bambu tags carry 0 for the bed temperature: then the usual value of the material instead of "0 °C"
  if (t) return { nozzle: `${fmtT(t.hotend_min_c, t.hotend_max_c)}`, bed: t.bed_temp_c ? `${fmtT(t.bed_temp_c)}` : d ? fmtT(d.b) : "–", dry: `${fmtT(t.drying_temp_c)} · ${esc(t.drying_time_h)} h`, approx: false };
  return d ? { nozzle: unitText(`${d.n} °C`), bed: fmtT(d.b), dry: unitText(d.d), approx: true } : { nozzle: "–", bed: "–", dry: "–", approx: true };
}
// the profile card of a spool as a picture (shown large from the colour dot, shared from "More")
function cardCanvas(s) {
  const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), dark = "#1d1d1b", quiet = "#6b6a65";
  g.fillStyle = "#f6f5f2"; g.fillRect(0, 0, W, H);
  let cols = []; try { cols = JSON.parse(s.colors || "[]"); } catch (e) {}
  if (!cols.length) cols = [s.hex || "#cccccc"];
  // color area at the top
  const top = 560;
  cols.forEach((col, i) => { g.fillStyle = col.slice(0, 7); g.fillRect(i * W / cols.length, 0, W / cols.length + 1, top); });
  g.fillStyle = "rgba(255,255,255,.92)"; g.beginPath(); g.arc(W / 2, top, 150, 0, Math.PI * 2); g.fill();
  g.fillStyle = dark; g.beginPath(); g.arc(W / 2, top, 46, 0, Math.PI * 2); g.fill();
  g.textAlign = "center"; g.fillStyle = dark;
  g.font = "600 44px -apple-system, Helvetica, sans-serif"; g.fillText(s.line, W / 2, top + 230);
  g.font = "700 84px -apple-system, Helvetica, sans-serif"; g.fillText(cname(s), W / 2, top + 330);
  g.font = "500 40px -apple-system, Helvetica, sans-serif"; g.fillStyle = quiet;
  g.fillText([s.bambu_no, (s.hex || "").toUpperCase()].filter(Boolean).join("  ·  "), W / 2, top + 395);
  const d = cardData(s), rows = [[L("Nozzle"), d.nozzle], [L("Bed"), d.bed], [L("Drying"), d.dry],
    [L("Remaining"), gramsLeft(s) != null ? fmtW(gramsLeft(s)) : "–"]];   // weight, not percent (OPT-14: oz/lb if set)
  rows.forEach(([k, v], i) => {
    const x = 90 + (i % 2) * 470, y = top + 490 + Math.floor(i / 2) * 110;
    g.textAlign = "left"; g.fillStyle = quiet; g.font = "500 34px -apple-system, Helvetica, sans-serif"; g.fillText(k, x, y);
    g.fillStyle = dark; g.font = "700 46px -apple-system, Helvetica, sans-serif"; g.fillText(v, x, y + 52);
  });
  g.textAlign = "center"; g.fillStyle = quiet; g.font = "400 28px -apple-system, Helvetica, sans-serif";
  g.fillText("PixxelSpool by pixxelhoff", W / 2, H - 40);
  return c;
}
function shareCard(s) {
  const c = cardCanvas(s), url = c.toDataURL("image/png"), bin = atob(url.split(",")[1]), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const name = `${s.line} ${cname(s)}`.replace(/[^\w\-äöüÄÖÜß ]+/g, "").trim().replace(/ +/g, "-") + ".png";
  const file = new File([arr], name, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: `${s.line} ${cname(s)}` }).catch(() => {});
  } else {
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
}

