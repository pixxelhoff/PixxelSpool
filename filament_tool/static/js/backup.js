// Backup, applying the storages
// credentials go into a backup file only together with a password (the server insists on it too): the password switch
// is then on and fixed
const bkLock = (on) => { $("#bklock").checked = on; $("#bkpwrow").hidden = !on; if (on) $("#bkpw").focus(); };
$("#bkha").onchange = () => { const on = $("#bkha").checked; $("#bklock").disabled = on; if (on && !$("#bklock").checked) bkLock(true); };
// Restore: pick one of the automatic backups on the Pi (nightly, before updates, before risky actions) or a file
const bkLabel = (b) => ({ nightly: () => L("Daily backup"), "before-update": () => L("Before the update to {0}", b.detail),
  "before-restore": () => L("Before restoring a backup"), "before-layout-change": () => L("Before changing the storage"),
  "before-delete": () => L("Before deleting a spool"), "before-audit": () => L("Before the stock check"), "before-batch": () => L("Before storing many spools"),
  "before-reset": () => L("Before resetting the storage"), "before-tidy": () => L("Before tidying up"),
  "before-import": () => L("Before the import"), "before-batch-discard": () => L("Before discarding the scans") }[b.kind] || (() => L("Automatic backup")))();   // OPT-12
const bkWhen = (t, sec) => { const d = new Date(t); return `${dateShort(t)} · ${sec ? d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: HOUR12() }) : fmtTime(d)}`; };
// after a restore: reload everything; started from the setup wizard, the wizard is done then
async function afterRestore(left = 0) {
  cabDraft = null; panel = null; render(); await refresh();     // OPT-2: an open card showed the state before
  if (wiz.open) { showView("storage"); closeWizard(true); } else drawCabEditor();
  toast(left ? Lp(left, "Backup restored, but {0} invoice is missing: damaged or no space left", "Backup restored, but {0} invoices are missing: damaged or no space left") : L("Backup restored"));
  keepCountry();        // a backup from before 1.2
}
async function restoreAuto(b) {
  if (!await askConfirm(L("Restore the backup from {0}? All spools and settings will be replaced by that state. The current state is backed up first.", bkWhen(b.time, b.sec)), { ok: L("Restore"), danger: true })) return;
  try { await api("api/backups/restore", { method: "POST", body: { name: b.name } }); await afterRestore(); }
  catch (e) { toast(tr(e.message)); }
}
$("#bkrestore").onclick = async () => {
  let list = [];
  try { list = await api("api/backups"); } catch (e) { /* only the file choice then */ }
  let chosen = null;
  const minute = (b) => String(b.time).slice(0, 16);      // several in one minute: told apart by the seconds
  list.forEach((b) => (b.sec = list.some((x) => x !== b && minute(x) === minute(b))));
  const items = list.map((b, i) => `<li><button class="bkitem" data-bk="${i}"><span class="bkico">${icon(b.kind === "nightly" ? "save" : b.kind === "before-update" ? "download" : "refresh")}</span>
      <span class="grow"><b>${esc(bkWhen(b.time, b.sec))}</b><span class="sub">${esc(bkLabel(b))}</span></span><span class="chev">›</span></button></li>`).join("");
  const p = ask(`<div class="cabhelp bkpick">
      <p class="sub">${L("Automatic backups made by PixxelSpool, newest first. Or choose a backup file you downloaded.")}</p>
      ${list.length ? `<ul class="bklist">${items}</ul>` : `<p class="sub">${L("No automatic backups yet.")}</p>`}
    </div>`, { title: L("Restore backup"), block: true, ok: L("Choose file …") });
  document.querySelectorAll(".bklist [data-bk]").forEach((btn) => (btn.onclick = () => { chosen = list[+btn.dataset.bk]; btn.closest(".dlgwrap").querySelector("[data-dc]").click(); }));
  const r = await p;
  if (chosen) restoreAuto(chosen); else if (r) $("#bkfile").click();
};
// password-protected backup file: the download is made by the server and saved from here
$("#bklock").onchange = () => bkLock($("#bklock").checked);
$("#bkdl").addEventListener("click", async (e) => {
  if (!$("#bklock").checked) return;
  e.preventDefault();
  try {
    const res = await fetch("api/backup/download", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ha: $("#bkha").checked, password: $("#bkpw").value }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(tr(d.error || res.statusText)); }
    const name = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || "PixxelSpool.pspbackup";
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(L("Backup saved. Without the password it can't be restored."));
  } catch (err) { toast(err.message); $("#bkpw").focus(); }
});
$("#bkfile").onchange = async () => {
  const f = $("#bkfile").files[0]; $("#bkfile").value = ""; if (!f) return;
  if (!await askConfirm(L("Restore “{0}”? All spools and settings will be replaced by the state from the backup. PixxelSpool backs up the current state first.", f.name), { ok: L("Restore"), danger: true })) return;
  try {
    const send = (pw) => fetch("api/backup/restore", { method: "POST", body: f,
      headers: { "Content-Type": "application/octet-stream", ...(pw ? { "X-Backup-Password": encodeURIComponent(pw) } : {}) } });
    let res = await send(""), data = await res.json().catch(() => ({}));
    if (data.need_password) {
      const pw = await ask(L("This backup is protected with a password. Please enter it."), { title: L("Password"), ok: L("Restore"), input: { value: "", type: "password" } });
      if (!pw) return;
      res = await send(pw); data = await res.json().catch(() => ({}));
    }
    if (!res.ok) throw new Error(tr(data.error || data.detail || res.statusText));
    await afterRestore(data.skipped_invoices || 0);
  } catch (e) { toast(e.message); }
};
$("#cabreset").onclick = () => { cabDraft = null; resDraft = null; drawCabEditor(); drawLetEdit(); $("#cabmsg").innerHTML = ""; };
// what saving the storage does beyond the obvious (the server's dry run): one question that lists it, none when nothing
async function cabChangeAsk(chk) {
  const li = [], ren = chk.renamed || [], sep = ", ";
  const d = cabEdits(), lost = CABS().filter((c) => c.key && !cabGone.has(c.key) && !d.some((x) => x.key === c.key));
  if (lost.length) li.push(L("Meanwhile added on another device and deleted by applying: {0}", lost.map((c) => c.name || c.code).join(sep)));
  if (ren.length && SET().setup_done) li.push(Lp(ren.length, "{0} slot code changes, e.g. {1}. Labels you have printed show the old code: print them again afterwards.",
    "{0} slot codes change, e.g. {1}. Labels you have printed show the old codes: print them again afterwards.", ren.slice(0, 2).map(([a, b]) => `${tr(a)} → ${tr(b)}`).join(sep)));
  if ((chk.kept || []).length) li.push(L("These slots kept free for a color go away: {0}", chk.kept.map((x) => `${tr(x.slot)} (${x.what})`).join(sep)));
  const dups = {};
  (chk.dups || []).forEach((x) => (dups[x.cab] ||= []).push(`${x.what} (${x.n}×)`));
  Object.entries(dups).forEach(([cab, w]) => li.push(L("“{0}” then takes one spool per color, but holds several of {1}. Tidying up puts the further ones into the reserve.", cab, w.join(sep))));
  (chk.mats || []).forEach((x) => li.push(Lp(x.n, "“{1}”: {0} spool is of a material it no longer takes. It stays there until you move it.",
    "“{1}”: {0} spools are of a material it no longer takes. They stay there until you move them.", x.cab)));
  if (TIDY && (ren.length || chk.removed)) li.push(L("Tidying up is not finished yet. Its plan still uses the old slots and is discarded."));
  if (!li.length) return true;
  return !!await ask(`<ul class="missinglist">${li.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`, { block: true, title: L("Apply changes?"), ok: L("Apply") });
}
async function applyCabs(quiet) {   // true when the layout was saved; quiet: in the setup wizard, no toast
  if (cabDraft && !cabDraft.every(cabFilled)) { await cabMissingAsk(); return false; }     // as in the setup wizard
  const b = $("#cabapply"); b.disabled = true; let ok = false;
  try {
    const body = { cabinets: cabEdits(), reserves: resEdits() };
    const chk = await api("api/layout", { method: "POST", body: { ...body, check: true } });
    if (chk.ok && !await cabChangeAsk(chk)) { b.disabled = !cabDraft && !resDraft; return false; }
    const res = chk.ok ? await api("api/layout", { method: "POST", body }) : chk;
    // a tidy-up plan made before keeps the old slot codes: it goes
    if (res.ok && TIDY && (res.renamed || res.removed)) { TIDY = null; TIDY_OPEN = TIDY_LIST = false; tidySave(); }
    if (!res.ok) {
      $("#cabmsg").innerHTML = `<div class="msg">${L("<b>Not possible yet:</b> these slots still hold spools and would be removed. Please move or remove these spools first:")}
        <ul>${res.blockers.sort((a, z) => a.slot.localeCompare(z.slot, undefined, { numeric: true })).map((x) => `<li><b>${esc(tr(x.slot))}</b> · ${esc(x.what)}</li>`).join("")}</ul></div>`;
      beep(false);
    } else {
      cabDraft = null; resDraft = null; await refresh(); drawCabEditor();
      // after "Next" in the setup assistant nobody has asked for this report, it would still stand in the options later
      const note = quiet ? "" : `<p class="sub">${L("Applied: {0} slots renamed, {1} new, {2} removed. Backup: {3}", res.renamed, res.added, res.removed, esc(res.backup))}</p>`;
      $("#cabmsg").innerHTML = note; if (note) { clearTimeout(applyCabs.t); const el = $("#cabmsg").firstChild; applyCabs.t = setTimeout(() => el.remove(), 20000); }
      if (!quiet) toast(L("Storage updated"));
      ok = true;
    }
  } catch (e) { toast(e.message); }
  b.disabled = !cabDraft && !resDraft;
  return ok;
}
$("#cabapply").onclick = () => applyCabs();
// Options › Alerts: every change counts right away
[["setLow", "low_remain_pct"], ["setTight", "tight_pct"], ["setAmsHum", "ams_hum_max"], ["setReturn", "return_min"], ["setReaderLow", "reader_low_pct"],
  ["setDryDry", "dry_weeks_dry"], ["setDryOther", "dry_weeks_other"]].forEach(([id, key]) => ($("#" + id).onchange = (e) => { if (e.target.value !== "") saveSettings({ [key]: e.target.value }).then(() => refresh()); }));
[["minnotice", "min_notice"], ["amshumon", "ams_hum_on"], ["roomnotice", "room_notice"]].forEach(([id, key]) => ($("#" + id).onchange = (e) => saveSettings({ [key]: e.target.checked })));
$("#setMinAll").onchange = () => saveSettings({ min_stock_all: $("#setMinAll").value }).then(() => refresh());   // #83: own card under Shopping
$("#setKeep").onchange = () => saveSettings({ backup_keep_days: $("#setKeep").value });
document.querySelectorAll("[data-spooldelta]").forEach((b) => (b.onclick = () => saveSettings({ empty_spools_delta: +b.dataset.spooldelta })));
