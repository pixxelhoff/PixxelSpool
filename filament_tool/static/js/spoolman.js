// Import from Spoolman
// ------------------------------------------------------------ import from Spoolman: load, preview, take over
let smData = null;   // { token, source, rows } from /api/spoolman/fetch or /api/spoolman/file
const smPick = {};   // sid -> "product:<id>" | "custom" | "skip" (what the user chose in the preview)
try { $("#smUrl").value = localStorage.getItem("spoolmanUrl") || ""; } catch (e) {}
async function smLoaded(p, busy) {
  const out = $("#smout");
  out.innerHTML = `<p class="sub">${L("Reading spools …")}</p>`;
  busy.disabled = true;
  try {
    smData = await p;
    Object.keys(smPick).forEach((k) => delete smPick[k]);
    smData.rows.forEach((r) => { smPick[r.sid] = r.default_skip ? "skip" : r.choice; });
    drawSpoolman();
  } catch (e) { smData = null; out.innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
  busy.disabled = false;
}
$("#smLoad").onclick = () => {
  const url = $("#smUrl").value.trim();
  if (!url) return toast(L("Please enter the Spoolman address"));
  try { localStorage.setItem("spoolmanUrl", url); } catch (e) {}
  smLoaded(api("api/spoolman/fetch", { method: "POST", body: { url } }), $("#smLoad"));
};
$("#smBackup").onclick = () => openOpt("backuptool");      // a backup of PixxelSpool itself is restored, not imported
$("#smFile").onchange = (ev) => {
  const f = ev.target.files[0]; ev.target.value = "";
  if (!f) return;
  smLoaded(f.arrayBuffer().then(async (buf) => {
    const res = await fetch("api/spoolman/file", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: buf });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(tr(d.error || d.detail || res.statusText));
    return d;
  }), $("#smLoad"));
};
function smState(r) {   // what the row will do: ok | check | own | exists | skip
  const c = smPick[r.sid];
  if (r.exists) return "exists";
  if (c === "skip") return "skip";
  if (c === "custom") return "own";
  return r.conf === "sure" && c === r.choice ? "ok" : "check";
}
function drawSpoolman() {
  const out = $("#smout");
  if (!smData) { out.innerHTML = ""; return; }
  const rows = smData.rows, opt = (o) => `${esc(o.line)} · ${esc(cname(o))}${o.bambu_no ? ` (${esc(o.bambu_no)})` : ""}`;
  const count = { ok: 0, check: 0, own: 0, exists: 0, skip: 0 };
  rows.forEach((r) => count[smState(r)]++);
  const take = count.ok + count.check + count.own;
  const li = rows.map((r) => {
    const st = smState(r), c = smPick[r.sid];
    const badge = { ok: `<span class="okc">✓ ${L("catalog color")}</span>`, check: `<span class="warnc">⚠︎ ${L("please check")}</span>`,
      own: `<span class="badge info">${r.custom_new ? L("new own color") : L("own color")}</span>`,
      exists: `<span class="sub">${L("already in storage")}</span>`, skip: `<span class="sub">${L("not taken over")}</span>` }[st];
    const own = `${L("Own color:")} ${esc(r.custom.line)} · ${esc(r.custom.color)}`;
    const sel = r.exists ? "" : `<select class="smsel" data-sid="${r.sid}">
      ${r.options.map((o) => `<option value="product:${o.id}"${c === "product:" + o.id ? " selected" : ""}>${opt(o)}</option>`).join("")}
      <option value="custom"${c === "custom" ? " selected" : ""}>${own}</option>
      <option value="skip"${c === "skip" ? " selected" : ""}>${L("Don't take over")}</option></select>`;
    const facts = [r.remain_g != null ? `${L("{0} g left", r.remain_g)}${r.remain_pct != null ? ` (${r.remain_pct} %)` : ""}` : "",
      r.price != null ? money(r.price) : "", r.location ? `${L("Location")}: ${esc(r.location)}` : "",
      r.tag ? L("NFC tag") : "", r.archived ? L("archived") : ""].filter(Boolean).join(" · ");
    return `<li class="sm-${st}"><span title="${esc(r.hex || "")}">${sw(r.hex || "#cccccc")}</span><span class="grow">
      <span class="tmfname">${esc([r.vendor, (r.name || "").toLowerCase().startsWith((r.material || "").toLowerCase()) ? "" : r.material].filter(Boolean).join(" "))} <span class="tmfcol">${esc(r.name || "–")}</span> <span class="sub">#${r.sid}</span></span>
      <span class="sub tmfline">${badge}${facts ? " · " + facts : ""}</span>${sel}</span></li>`;
  }).join("");
  out.innerHTML = `<div class="tmfhead"><div class="tmfsum"><b>${Lp(rows.length, "{0} spool found", "{0} spools found")}</b></div>
      <div class="tmfsum sub">${esc(smData.source === "file" ? L("from the file") : smData.source)}</div>
      <div class="tmfsum sub"><span>${[count.ok && L("{0} ready", count.ok), count.check && `<span class="warnc">${L("{0} to check", count.check)}</span>`, count.own && L("{0} as own color", count.own),
        count.exists && L("{0} already in storage", count.exists), count.skip && L("{0} not taken over", count.skip)].filter(Boolean).join(" · ")}</span></div></div>
    <ul class="shop tmflist smlist">${li}</ul>
    <div class="optgrid manual"><span class="sub">${L("Where")}</span><select id="smWhere"><option value="auto">${L("Automatic (rod, if the color isn't hanging yet)")}</option><option value="reserve">${L("Reserve (shelf)")}</option></select></div>
    <p class="sub">${L("Archived spools are taken over as used up. The Spoolman location, lot number and extra fields go into the note. Bambu Lab spools get their tag when you scan them the first time.")}</p>
    <div class="actions"><button class="primary" id="smGo"${take ? "" : " disabled"}>${Lp(take, "Take over {0} spool", "Take over {0} spools")}</button><button id="smCancel">${L("Cancel")}</button></div>`;
  out.querySelectorAll(".smsel").forEach((s) => (s.onchange = () => { smPick[s.dataset.sid] = s.value; drawSpoolman(); }));
  $("#smCancel").onclick = () => { smData = null; drawSpoolman(); };
  $("#smGo").onclick = smCommit;
}
async function smCommit() {
  const choices = {};
  smData.rows.forEach((r) => { if (!r.exists) choices[r.sid] = smPick[r.sid]; });
  const n = Object.values(choices).filter((c) => c !== "skip").length;
  if (!n) return;
  if (!(await ask(Lp(n, "Take over {0} spool from Spoolman? A backup is made before.", "Take over {0} spools from Spoolman? A backup is made before."), { title: L("Import from Spoolman") }))) return;
  const b = $("#smGo"); b.disabled = true;
  try {
    const res = await api("api/spoolman/commit", { method: "POST", body: { token: smData.token, choices, where: $("#smWhere").value,
      labels: { location: L("Location"), lot: L("Lot") } } });
    smData = null;
    $("#smout").innerHTML = `<p class="okc">✓ ${Lp(res.added, "{0} spool taken over", "{0} spools taken over")}</p>${res.noplace ? `<p class="warnc">${Lp(res.noplace, "{0} spool found no free place: give it a slot in storage.", "{0} spools found no free place: give them a slot in storage.")}</p>` : ""}`;
    await refresh();
    toast(Lp(res.added, "{0} spool taken over", "{0} spools taken over"));
  } catch (e) { b.disabled = false; ask(e.message, { title: L("Import from Spoolman"), noCancel: true, warn: true }); }
}
loadProducts().catch(() => {});
$("#dryon").onchange = () => saveSettings({ dry_on: $("#dryon").checked }).then(() => refresh());
