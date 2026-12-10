/* Elliot Admin Kit — drop-in owner editor for Claude artifact pages.
 * Login: username + password (checked by SHA-256 here); saving is enforced server-side by the
 * artifact database rules (only the owner can write "admin/*").
 * Edits are stored as a list of operations keyed by element path and re-applied on every load. */
(function () {
  "use strict";
  var CREDS = { u: "elliot", h: "ef797c8118f02dfb649607dd5d3f8c7623048c9c063d532cc95c5ed7a898a64f" }; // sha256("12345678")
  var SEL = "h1,h2,h3,h4,h5,h6,p,li,a,button,span,td,th,img,figcaption,blockquote,label,small,strong,em,b,i,dt,dd,section,article,header,footer,nav,div";
  var ops = []; var db = null; var editing = false; var current = null;

  function pathOf(el) {
    var parts = [];
    while (el && el !== document.body && el.parentElement) {
      if (el.id && !/^ea-/.test(el.id)) { parts.unshift("#" + el.id); break; }
      var i = 1, s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName) i++;
      parts.unshift(el.tagName.toLowerCase() + ":" + i);
      el = el.parentElement;
    }
    return parts.join(">");
  }
  function find(path) {
    var parts = path.split(">"), el = document.body;
    for (var k = 0; k < parts.length && el; k++) {
      var p = parts[k];
      if (p[0] === "#") { el = document.getElementById(p.slice(1)); continue; }
      var t = p.split(":"), n = +t[1], c = 0, next = null;
      for (var j = 0; j < el.children.length; j++) {
        if (el.children[j].tagName.toLowerCase() === t[0] && ++c === n) { next = el.children[j]; break; }
      }
      el = next;
    }
    return el;
  }
  function apply(op) {
    var el = find(op.p); if (!el) return;
    if (op.t === "html") el.innerHTML = op.v;
    else if (op.t === "src") el.setAttribute("src", op.v);
    else if (op.t === "href") el.setAttribute("href", op.v);
    else if (op.t === "del") el.style.display = "none";
    else if (op.t === "dup") { var c = el.cloneNode(true); c.removeAttribute("id"); el.after(c); }
  }
  function record(op) {
    // keep only the latest html/src/href op per element
    if (op.t === "html" || op.t === "src" || op.t === "href") ops = ops.filter(function (o) { return !(o.p === op.p && o.t === op.t); });
    ops.push(op); dirty(true);
  }

  // ---------- UI ----------
  var css = "#ea-lock{position:fixed;right:12px;bottom:12px;z-index:2147483000;width:38px;height:38px;border-radius:50%;border:0;background:#111c;color:#fff;font-size:17px;cursor:pointer;box-shadow:0 2px 10px #0005}" +
    "#ea-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:2147483001;background:#111;color:#fff;font:13px system-ui,sans-serif;border-radius:12px;padding:8px;display:none;gap:6px;flex-wrap:wrap;max-width:96vw;box-shadow:0 4px 20px #0007}" +
    "#ea-bar button{background:#333;color:#fff;border:0;border-radius:8px;padding:7px 10px;cursor:pointer;font:inherit}#ea-bar button.ea-p{background:#e11d48}#ea-bar span{align-self:center;padding:0 6px;opacity:.8}" +
    ".ea-hover{outline:2px dashed #e11d48!important;outline-offset:2px;cursor:pointer}.ea-sel{outline:3px solid #e11d48!important;outline-offset:2px}" +
    "#ea-modal{position:fixed;inset:0;background:#0008;z-index:2147483002;display:flex;align-items:center;justify-content:center;font:14px system-ui,sans-serif}" +
    "#ea-modal form{background:#fff;color:#111;border-radius:14px;padding:20px;width:min(320px,90vw);display:flex;flex-direction:column;gap:10px}#ea-modal input{padding:9px;border:1px solid #ccc;border-radius:8px;font:inherit}#ea-modal button{padding:9px;border:0;border-radius:8px;background:#e11d48;color:#fff;font:inherit;cursor:pointer}";
  function h(tag, attrs, text) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; }

  var lock, bar, label, saveBtn;
  function buildUI() {
    var st = h("style"); st.textContent = css; document.head.appendChild(st);
    lock = h("button", { id: "ea-lock", title: "Admin", "aria-label": "Admin login" }, "🔒");
    lock.onclick = function () { editing ? stopEdit() : (sessionStorage.getItem("ea-ok") ? startEdit() : login()); };
    bar = h("div", { id: "ea-bar" });
    label = h("span", {}, "Tap anything to select it");
    var b = function (t, fn, cls) { var x = h("button", cls ? { class: cls } : {}, t); x.onclick = fn; bar.appendChild(x); return x; };
    bar.appendChild(label);
    b("✏️ Edit text", editText); b("🖼 Image", replaceImage); b("🔗 Link", editLink); b("➕ Duplicate", dup); b("🗑 Delete", del);
    b("📥 Inbox", inbox); b("↩ Undo", undo); saveBtn = b("💾 Save", save, "ea-p"); b("✖ Close", stopEdit);
    document.body.appendChild(lock); document.body.appendChild(bar);
  }
  function dirty(d) { if (saveBtn) saveBtn.textContent = d ? "💾 Save*" : "💾 Save"; }

  async function sha(s) { var b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join(""); }
  function login() {
    var m = h("div", { id: "ea-modal" }), f = h("form");
    f.appendChild(h("strong", {}, "Admin sign in"));
    var u = h("input", { placeholder: "Username", autocomplete: "username" }), p = h("input", { type: "password", placeholder: "Password", autocomplete: "current-password" });
    var msg = h("small", { style: "color:#b91c1c" });
    f.appendChild(u); f.appendChild(p); f.appendChild(msg); f.appendChild(h("button", { type: "submit" }, "Sign in"));
    f.onsubmit = async function (e) {
      e.preventDefault();
      if (u.value.trim().toLowerCase() === CREDS.u && (await sha(p.value)) === CREDS.h) { sessionStorage.setItem("ea-ok", "1"); m.remove(); startEdit(); }
      else msg.textContent = "Wrong username or password";
    };
    m.onclick = function (e) { if (e.target === m) m.remove(); };
    m.appendChild(f); document.body.appendChild(m); u.focus();
  }

  function isUI(el) { return el.closest && el.closest("#ea-bar,#ea-lock,#ea-modal"); }
  function onOver(e) { if (!isUI(e.target)) e.target.classList.add("ea-hover"); }
  function onOut(e) { e.target.classList.remove("ea-hover"); }
  function onClick(e) {
    if (isUI(e.target)) return;
    if (current && current.isContentEditable) return; // let typing happen
    e.preventDefault(); e.stopPropagation();
    if (current) current.classList.remove("ea-sel");
    current = e.target.closest(SEL) || e.target; current.classList.add("ea-sel");
    label.textContent = "<" + current.tagName.toLowerCase() + "> selected";
  }
  function startEdit() {
    editing = true; bar.style.display = "flex"; lock.textContent = "🔓";
    document.addEventListener("mouseover", onOver, true); document.addEventListener("mouseout", onOut, true); document.addEventListener("click", onClick, true);
  }
  function stopEdit() {
    finishText(); editing = false; bar.style.display = "none"; lock.textContent = "🔒";
    document.removeEventListener("mouseover", onOver, true); document.removeEventListener("mouseout", onOut, true); document.removeEventListener("click", onClick, true);
    if (current) current.classList.remove("ea-sel"); current = null;
  }
  function say(t) { label.textContent = t; }
  function need() { if (!current) { say("Tap something on the page first."); return false; } return true; }
  function ask(title, val, done) {
    var m = h("div", { id: "ea-modal" }), f = h("form"), i = h("input", { value: val || "" });
    f.appendChild(h("strong", {}, title)); f.appendChild(i);
    var row = h("div", { style: "display:flex;gap:8px" }), ok = h("button", { type: "submit" }, "OK"), no = h("button", { type: "button", style: "background:#666" }, "Cancel");
    row.appendChild(ok); row.appendChild(no); f.appendChild(row);
    no.onclick = function () { m.remove(); }; f.onsubmit = function (e) { e.preventDefault(); m.remove(); done(i.value); };
    m.appendChild(f); document.body.appendChild(m); i.focus();
  }
  function finishText() {
    if (current && current.isContentEditable) {
      current.contentEditable = "false"; current.classList.remove("ea-sel");
      record({ t: "html", p: current.dataset.eaPath, v: current.innerHTML }); current.classList.add("ea-sel");
    }
  }
  function editText() {
    if (!need()) return;
    if (current.isContentEditable) { finishText(); label.textContent = "Text updated — tap Save"; return; }
    current.dataset.eaPath = pathOf(current); current.contentEditable = "true"; current.focus();
    label.textContent = "Typing… tap ✏️ again when done";
  }
  function replaceImage() {
    if (!need()) return;
    var img = current.tagName === "IMG" ? current : current.querySelector("img");
    if (!img) { say("That isn't an image. Select the picture itself."); return; }
    var inp = h("input", { type: "file", accept: "image/*" });
    inp.onchange = async function () {
      var file = inp.files[0]; if (!file) return;
      var bmp = await createImageBitmap(file), sc = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      var c = h("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      var url = c.toDataURL("image/jpeg", 0.8); img.src = url; record({ t: "src", p: pathOf(img), v: url });
    };
    inp.click();
  }
  function editLink() {
    if (!need()) return;
    var a = current.closest("a"); if (!a) { say("That isn't a link."); return; }
    ask("Link address (https://, mailto:, tel: or #section)", a.getAttribute("href") || "", function (v) {
      if (!/^(https:\/\/|mailto:|tel:|#)/.test(v)) { say("Use https://, mailto:, tel: or #"); return; }
      a.setAttribute("href", v); record({ t: "href", p: pathOf(a), v: v }); say("Link updated — tap Save");
    });
  }
  function dup() { if (!need()) return; var p = pathOf(current); apply({ t: "dup", p: p }); record({ t: "dup", p: p }); label.textContent = "Copy added below — edit it, then Save"; }
  function del() {
    if (!need()) return;
    if (current.dataset.eaDel !== "1") { current.dataset.eaDel = "1"; say("Tap 🗑 Delete again to confirm"); return; }
    var p = pathOf(current); current.style.display = "none"; current.classList.remove("ea-sel"); current = null; record({ t: "del", p: p });
  }
  function undo() {
    if (!ops.length) { say("Nothing to undo"); return; }
    ops.pop(); say("Undone — reloading page view…"); dirty(true);
    try { sessionStorage.setItem("ea-pending", JSON.stringify(ops)); } catch (e) {}
    location.reload();
  }
  async function save() {
    finishText();
    if (!db) { say("Can't save here: open the page signed in to your Claude account."); return; }
    try {
      await db.doc("admin/edits").set({ ops: ops, savedAt: new Date().toISOString() });
      dirty(false); label.textContent = "Saved ✓ — everyone now sees this version";
    } catch (e) { say("Couldn't save (only the page owner can save): " + (e && e.message ? e.message : e)); }
  }

  // ---------- Form inbox: every form on the page saves to the database ----------
  var uid = null;
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  async function onSubmit(e) {
    var form = e.target; if (!form || form.tagName !== "FORM" || form.closest("#ea-modal") || form.hasAttribute("data-ea-skip")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var fields = {}; new FormData(form).forEach(function (v, k) { if (typeof v === "string") fields[k] = v.slice(0, 2000); });
    form.querySelectorAll("input,select,textarea").forEach(function (el, i) {
      if (!el.name && el.type !== "submit" && el.value) { var lab = (el.labels && el.labels[0] && el.labels[0].textContent.trim()) || el.placeholder || el.id || ("field " + (i + 1)); fields[lab.slice(0, 60)] = String(el.value).slice(0, 2000); }
    });
    var note = form.querySelector(".ea-note") || h("p", { class: "ea-note", style: "margin-top:12px;font-weight:600" });
    form.appendChild(note);
    if (!db || !uid) { note.textContent = "Please sign in to Claude to send this request."; return; }
    try {
      var ref = db.doc("inbox/" + uid), snap = await ref.get(), list = snap.exists ? (snap.data().items || []).slice() : [];
      list.push({ page: document.title, at: new Date().toISOString(), fields: fields, status: "new" });
      await ref.set({ items: list.slice(-50) });
      note.textContent = "Thank you! Your request was sent. We'll be in touch soon.";
      form.reset();
    } catch (err) { note.textContent = "Sorry, that didn't send. Please try again."; }
  }
  async function inbox() {
    if (!db) { say("Inbox needs the page opened signed in to Claude."); return; }
    var m = h("div", { id: "ea-modal" }), box = h("form", { style: "max-height:80vh;overflow:auto;width:min(560px,92vw)" });
    box.appendChild(h("strong", {}, "Inbox")); m.appendChild(box); document.body.appendChild(m);
    m.onclick = function (e) { if (e.target === m) m.remove(); };
    try {
      var qs = await db.collection("inbox").get(), rows = [];
      qs.docs.forEach(function (d) { (d.data().items || []).forEach(function (it) { rows.push(it); }); });
      rows.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
      if (!rows.length) box.appendChild(h("p", {}, "No requests yet."));
      rows.forEach(function (it) {
        var card = h("div", { style: "border:1px solid #ddd;border-radius:10px;padding:10px" });
        card.appendChild(h("small", {}, new Date(it.at).toLocaleString() + " · " + (it.page || "")));
        Object.keys(it.fields || {}).forEach(function (k) { var p = h("div"); p.innerHTML = "<b>" + esc(k) + ":</b> " + esc(it.fields[k]); card.appendChild(p); });
        box.appendChild(card);
      });
    } catch (e) { box.appendChild(h("p", {}, "Couldn't load the inbox: " + (e && e.message ? e.message : e))); }
    var close = h("button", { type: "button" }, "Close"); close.onclick = function () { m.remove(); }; box.appendChild(close);
  }

  async function init() {
    buildUI();
    document.addEventListener("submit", onSubmit, true);
    try {
      db = window.claude && window.claude.use ? await window.claude.use("db") : null;
      try { var us = window.claude && window.claude.use ? await window.claude.use("user") : null; uid = us ? await us.id() : null; } catch (e) {}
      if (db) {
        var snap = await db.doc("admin/edits").get();
        if (snap.exists) ops = (snap.data().ops || []).slice();
      }
      var pend = null; try { pend = sessionStorage.getItem("ea-pending"); sessionStorage.removeItem("ea-pending"); } catch (e) {}
      if (pend) { ops = JSON.parse(pend); }
      ops.forEach(apply);
      if (pend && sessionStorage.getItem("ea-ok")) { startEdit(); dirty(true); }
      if (false) {
      }
    } catch (e) { /* page still works without saved edits */ }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
