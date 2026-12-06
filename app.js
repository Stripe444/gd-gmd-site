/* GD → .gmd exporter. Everything runs client-side. */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  /* ---------- tabs ---------- */
  document.querySelectorAll(".tab").forEach((t) =>
    t.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
      document.querySelectorAll(".panel").forEach((p) =>
        p.classList.toggle("active", p.id === "tab-" + t.dataset.tab));
    })
  );

  /* ---------- helpers ---------- */
  const xmlEsc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function b64ToBytes(b64) {
    b64 = b64.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "");
    while (b64.length % 4) b64 += "=";
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64url(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_");
  }
  const textToB64url = (t) => bytesToB64url(enc.encode(t));

  /** GD wants k4 as base64url(gzip(levelData)). Accept either compressed or raw. */
  function normalizeLevelString(s) {
    s = (s || "").trim();
    if (!s) throw new Error("Level has no data");
    if (/^(H4sI|eJ)/.test(s)) {
      // already compressed — verify it actually decodes
      pako.inflate(b64ToBytes(s));
      return s.replace(/\+/g, "-").replace(/\//g, "_");
    }
    if (/^k[A-Z]|kS\d+|;/.test(s)) return bytesToB64url(pako.gzip(enc.encode(s)));
    throw new Error("Unrecognized level string format");
  }

  function buildGmd(lv) {
    const p = [];
    const add = (k, tag, v) => p.push(`<k>${k}</k>` + (tag === "t" ? "<t />" : `<${tag}>${xmlEsc(v)}</${tag}>`));
    add("kCEK", "i", 4);
    add("k2", "s", lv.name || "Unnamed");
    if (lv.descB64) add("k3", "s", lv.descB64);
    add("k4", "s", lv.levelString);
    if (lv.author) add("k5", "s", lv.author);
    if (lv.customSong && +lv.customSong > 0) add("k45", "i", lv.customSong);
    else if (lv.officialSong) add("k8", "i", lv.officialSong);
    add("k13", "t");
    add("k21", "i", 2);
    add("k16", "i", lv.version || 1);
    add("k50", "i", 35);
    return `<?xml version="1.0"?><plist version="1.0" gjver="2.0"><dict>${p.join("")}</dict></plist>`;
  }

  const safeName = (n) => (n || "level").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim().slice(0, 80) || "level";

  function download(name, content, type = "application/xml") {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function card(container, { name, meta, err, onDownload }) {
    const el = document.createElement("div");
    el.className = "card" + (err ? " err" : "");
    el.innerHTML = `<div class="info"><div class="name"></div><div class="meta"></div></div>`;
    el.querySelector(".name").textContent = name;
    el.querySelector(".meta").textContent = meta;
    if (onDownload) {
      const b = document.createElement("button");
      b.textContent = "Download .gmd";
      b.onclick = onDownload;
      el.appendChild(b);
    }
    container.appendChild(el);
    return el;
  }

  /* ---------- 1. ONLINE BY ID ---------- */
  const proxyInput = $("#proxy");
  try { proxyInput.value = localStorage.getItem("gmdProxy") || ""; } catch {}
  proxyInput.addEventListener("change", () => { try { localStorage.setItem("gmdProxy", proxyInput.value.trim()); } catch {} });

  function parseServerResponse(text) {
    // RobTop format: key:value:key:value#hash#...
    const seg = text.split("#")[0].split(":");
    const o = {};
    for (let i = 0; i + 1 < seg.length; i += 2) o[seg[i]] = seg[i + 1];
    return o;
  }

  async function fetchLevel(id) {
    const proxy = proxyInput.value.trim().replace(/\/+$/, "");
    if (proxy) {
      const r = await fetch(`${proxy}/?id=${encodeURIComponent(id)}`);
      const t = (await r.text()).trim();
      if (!r.ok || t === "-1" || !t.includes(":")) throw new Error(t === "-1" ? "Level not found" : `Proxy error (${r.status})`);
      const o = parseServerResponse(t);
      return {
        id: o["1"], name: o["2"], descB64: o["3"] || "", levelString: o["4"],
        version: o["5"], officialSong: o["12"], customSong: o["35"], author: "",
      };
    }
    const r = await fetch(`https://gdbrowser.com/api/level/${encodeURIComponent(id)}?download`);
    const t = await r.text();
    let j;
    try { j = JSON.parse(t); } catch { throw new Error(t.trim() === "-1" ? "Level not found" : "GDBrowser returned an unexpected response"); }
    if (!j || j === -1 || j.error || !j.data) throw new Error(j && j.error ? String(j.error) : "Level not found (or GDBrowser couldn't download it)");
    return {
      id: j.id, name: j.name, descB64: j.description && j.description !== "(No description provided)" ? textToB64url(j.description) : "",
      levelString: j.data, version: j.version, officialSong: j.officialSong, customSong: j.customSong, author: j.author,
    };
  }

  async function runOnline() {
    const ids = [...new Set(($("#ids").value.match(/\d+/g) || []))];
    const out = $("#onlineResults");
    out.innerHTML = "";
    if (!ids.length) { out.innerHTML = `<p class="status">Enter at least one level ID.</p>`; return; }
    const btn = $("#fetchBtn"); btn.disabled = true;
    const ok = [];
    for (const id of ids) {
      const c = card(out, { name: `Level ${id}`, meta: "Downloading…" });
      try {
        const lv = await fetchLevel(id);
        lv.levelString = normalizeLevelString(lv.levelString);
        const gmd = buildGmd(lv);
        const file = `${safeName(lv.name)}.gmd`;
        ok.push([file, gmd]);
        const nc = card(document.createElement("div"), {
          name: lv.name || `Level ${id}`,
          meta: `ID ${id}${lv.author ? " · by " + lv.author : ""} · ${(gmd.length / 1024).toFixed(1)} KB`,
          onDownload: () => download(file, gmd),
        });
        c.replaceWith(nc);
        if (ids.length === 1) download(file, gmd);
      } catch (e) {
        c.classList.add("err");
        c.querySelector(".meta").textContent = `ID ${id}: ${e.message}` +
          (proxyInput.value ? "" : " — if this keeps happening, try the proxy option above.");
      }
    }
    if (ok.length > 1) {
      const b = document.createElement("button");
      b.className = "primary"; b.textContent = `Download all ${ok.length} as .zip`;
      b.onclick = () => zipAndDownload(ok, "gd-levels.zip");
      out.appendChild(b);
    }
    btn.disabled = false;
  }
  $("#fetchBtn").addEventListener("click", runOnline);
  $("#ids").addEventListener("keydown", (e) => { if (e.key === "Enter") runOnline(); });

  function zipAndDownload(entries, zipName) {
    const files = {}, used = new Set();
    for (let [name, content] of entries) {
      let n = name, i = 2;
      while (used.has(n.toLowerCase())) n = name.replace(/\.gmd$/, ` (${i++}).gmd`);
      used.add(n.toLowerCase());
      files[n] = fflate.strToU8(content);
    }
    download(zipName, fflate.zipSync(files, { level: 6 }), "application/zip");
  }

  /* ---------- 2. SAVE FILE ---------- */
  function decodeSave(bytes) {
    const head = dec.decode(bytes.subarray(0, 64)).trimStart();
    if (head.startsWith("<?xml") || head.startsWith("<plist")) return dec.decode(bytes);
    const x = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) x[i] = bytes[i] ^ 11;
    let b64 = dec.decode(x).replace(/\0+$/, "");
    let raw;
    try { raw = pako.inflate(b64ToBytes(b64)); }
    catch { throw new Error("Couldn't decode this file. Is it a Windows/Android CCLocalLevels.dat? (macOS saves use different encryption.)"); }
    return dec.decode(raw);
  }

  /** Walk a GD plist <d>/<dict> into [key, element] pairs. */
  function pairs(dictEl) {
    const kids = [...dictEl.children], res = [];
    for (let i = 0; i < kids.length; i++) if (kids[i].tagName === "k") res.push([kids[i].textContent, kids[i + 1]]);
    return res;
  }

  let saveLevels = [];
  function handleSaveFile(file) {
    const out = $("#saveResults");
    out.innerHTML = `<p class="status">Reading ${file.name}…</p>`;
    file.arrayBuffer().then((buf) => {
      const xml = decodeSave(new Uint8Array(buf));
      const doc = new DOMParser().parseFromString(xml, "text/xml");
      if (doc.querySelector("parsererror")) throw new Error("The save file's XML couldn't be parsed.");
      const root = doc.querySelector("plist > dict, plist > d");
      const llm = pairs(root).find(([k]) => k === "LLM_01");
      if (!llm) throw new Error("No levels found in this save (LLM_01 missing). Make sure it's CCLocalLevels.dat, not CCGameManager.dat.");
      const ser = new XMLSerializer();
      saveLevels = pairs(llm[1])
        .filter(([k, el]) => /^k_\d+$/.test(k) && el && el.tagName === "d")
        .map(([, el]) => {
          const m = Object.fromEntries(pairs(el).map(([k, v]) => [k, v]));
          const inner = [...el.childNodes].map((n) => ser.serializeToString(n)).join("");
          return {
            name: m.k2?.textContent || "Unnamed",
            objects: m.k48?.textContent,
            hasData: !!m.k4?.textContent,
            gmd: `<?xml version="1.0"?><plist version="1.0" gjver="2.0"><dict>${inner}</dict></plist>`,
          };
        });
      renderSave();
    }).catch((e) => { out.innerHTML = ""; card(out, { name: "Couldn't read save file", meta: e.message, err: true }); });
  }

  function renderSave() {
    const out = $("#saveResults"), q = $("#filter").value.toLowerCase();
    out.innerHTML = "";
    $("#saveToolbar").hidden = !saveLevels.length;
    if (!saveLevels.length) { out.innerHTML = `<p class="status">No levels in this save.</p>`; return; }
    const shown = saveLevels.filter((l) => l.name.toLowerCase().includes(q));
    out.insertAdjacentHTML("beforeend", `<p class="status">${shown.length} of ${saveLevels.length} levels</p>`);
    for (const l of shown) {
      card(out, {
        name: l.name,
        meta: (l.objects ? `${l.objects} objects · ` : "") + (l.hasData ? `${(l.gmd.length / 1024).toFixed(1)} KB` : "empty level"),
        onDownload: () => download(`${safeName(l.name)}.gmd`, l.gmd),
      });
    }
  }

  const drop = $("#drop"), fileInput = $("#saveFile");
  drop.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => fileInput.files[0] && handleSaveFile(fileInput.files[0]));
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => e.dataTransfer.files[0] && handleSaveFile(e.dataTransfer.files[0]));
  $("#filter").addEventListener("input", renderSave);
  $("#dlAll").addEventListener("click", () => {
    const q = $("#filter").value.toLowerCase();
    zipAndDownload(saveLevels.filter((l) => l.name.toLowerCase().includes(q)).map((l) => [`${safeName(l.name)}.gmd`, l.gmd]), "my-gd-levels.zip");
  });

  /* ---------- 3. RAW STRING ---------- */
  $("#strBtn").addEventListener("click", () => {
    const out = $("#strResults"); out.innerHTML = "";
    try {
      const name = $("#lname").value.trim() || "My Level";
      const gmd = buildGmd({ name, levelString: normalizeLevelString($("#lstring").value) });
      download(`${safeName(name)}.gmd`, gmd);
      card(out, { name, meta: `${(gmd.length / 1024).toFixed(1)} KB`, onDownload: () => download(`${safeName(name)}.gmd`, gmd) });
    } catch (e) { card(out, { name: "Couldn't make .gmd", meta: e.message, err: true }); }
  });
})();
