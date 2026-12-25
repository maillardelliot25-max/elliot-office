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
    if (applyGlobal(op)) return;
    var el = find(op.p); if (!el) return;
    if (op.t === "html") el.innerHTML = op.v;
    else if (op.t === "src") el.setAttribute("src", op.v);
    else if (op.t === "href") el.setAttribute("href", op.v);
    else if (op.t === "del") el.style.display = "none";
    else if (op.t === "dup") { var c = el.cloneNode(true); c.removeAttribute("id"); el.after(c); }
    else if (op.t === "style") { for (var k in op.v) el.style.setProperty(k, op.v[k], "important"); }
  }
  // page-wide changes that are not tied to one element
  function applyGlobal(op) {
    var r = document.documentElement;
    if (op.t === "vars") { for (var k in op.v) r.style.setProperty(k, op.v[k]); return true; }
    if (op.t === "font") {
      if (op.v.url && !document.querySelector('link[data-ea-font]')) { var l = h("link", { rel: "stylesheet", href: op.v.url, "data-ea-font": "1" }); document.head.appendChild(l); }
      var st = document.getElementById("ea-font-style") || document.head.appendChild(h("style", { id: "ea-font-style" }));
      st.textContent = (op.v.body ? "body,p,li,a,button,input,textarea,select{font-family:" + op.v.body + "!important}" : "") + (op.v.head ? "h1,h2,h3,h4,h5,h6{font-family:" + op.v.head + "!important}" : "");
      return true;
    }
    if (op.t === "title") {
      if (op.v.title) document.title = op.v.title;
      if (op.v.icon) { document.querySelectorAll('link[rel~="icon"]').forEach(function (x) { x.remove(); }); document.head.appendChild(h("link", { rel: "icon", href: op.v.icon })); }
      return true;
    }
    return false;
  }
  function record(op) {
    // keep only the latest html/src/href op per element
    if (op.t === "html" || op.t === "src" || op.t === "href" || op.t === "style") ops = ops.filter(function (o) { return !(o.p === op.p && o.t === op.t); });
    if (op.t === "vars" || op.t === "font" || op.t === "title") ops = ops.filter(function (o) { return o.t !== op.t; });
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
    b("✏️ Edit text", editText); b("🖼 Image", replaceImage); b("🔗 Link", editLink); b("➕ Duplicate", dup); b("🗑 Delete", del); b("🖌 Style", styleEl); b("🎨 Colours", colours); b("🔤 Fonts", fonts); b("🏷 Title & icon", titleIcon); b("🤖 Ask AI", askAI);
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

  // ---------- Full customisation: element style, site colours, fonts, title and icon ----------
  function panel(title, build, onSave) {
    var m = h("div", { id: "ea-modal" }), f = h("form"); f.style.width = "min(380px,92vw)"; f.style.maxHeight = "86vh"; f.style.overflow = "auto";
    f.appendChild(h("b", {}, title)); var get = build(f);
    var row = h("div"); row.style.display = "flex"; row.style.gap = "8px";
    var ok = h("button", { type: "submit" }, "Apply"); var no = h("button", { type: "button" }, "Cancel"); no.style.background = "#666";
    row.appendChild(ok); row.appendChild(no); f.appendChild(row); m.appendChild(f); document.body.appendChild(m);
    no.onclick = function () { m.remove(); }; f.onsubmit = function (e) { e.preventDefault(); onSave(get()); m.remove(); };
  }
  function field(f, labelText, type, val) {
    var l = h("label", {}, labelText); l.style.display = "flex"; l.style.justifyContent = "space-between"; l.style.alignItems = "center"; l.style.gap = "8px";
    var i = h("input", { type: type }); if (val != null) i.value = val; if (type === "color") { i.style.width = "56px"; i.style.height = "36px"; i.style.padding = "2px"; }
    l.appendChild(i); f.appendChild(l); return i;
  }
  function toHex(c) {
    var m = String(c).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); if (m) return "#" + [m[1], m[2], m[3]].map(function (x) { return (+x).toString(16).padStart(2, "0"); }).join("");
    if (/^#[0-9a-f]{6}$/i.test(c.trim())) return c.trim(); if (/^#[0-9a-f]{3}$/i.test(c.trim())) return "#" + c.trim().slice(1).split("").map(function (x) { return x + x; }).join(""); return null;
  }
  function readFile(cb, max) {
    var inp = h("input", { type: "file", accept: "image/*" });
    inp.onchange = async function () {
      var file = inp.files[0]; if (!file) return;
      var bmp = await createImageBitmap(file), sc = Math.min(1, (max || 1400) / Math.max(bmp.width, bmp.height));
      var c = h("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); cb(c.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.82));
    };
    inp.click();
  }
  function styleEl() {
    if (!need()) return;
    var el = current, cs = getComputedStyle(el), bgImg = null;
    panel("Style of the selected item", function (f) {
      var tc = field(f, "Text colour", "color", toHex(cs.color) || "#000000");
      var bc = field(f, "Background colour", "color", toHex(cs.backgroundColor) || "#ffffff");
      var clr = field(f, "No background colour", "checkbox"); clr.checked = cs.backgroundColor === "rgba(0, 0, 0, 0)";
      var fs = field(f, "Text size (px)", "number", parseInt(cs.fontSize, 10));
      var fw = field(f, "Bold", "checkbox"); fw.checked = +cs.fontWeight >= 600;
      var rad = field(f, "Rounded corners (px)", "number", parseInt(cs.borderTopLeftRadius, 10) || 0);
      var bi = h("button", { type: "button" }, "Background picture…"); bi.style.background = "#333";
      bi.onclick = function () { readFile(function (u) { bgImg = u; bi.textContent = "Picture chosen ✓"; }); }; f.appendChild(bi);
      return function () {
        var v = { color: tc.value, "font-size": (+fs.value || parseInt(cs.fontSize, 10)) + "px", "font-weight": fw.checked ? "700" : "400", "border-radius": (+rad.value || 0) + "px" };
        v["background-color"] = clr.checked ? "transparent" : bc.value;
        if (bgImg) { v["background-image"] = "url(" + bgImg + ")"; v["background-size"] = "cover"; v["background-position"] = "center"; }
        return v;
      };
    }, function (v) { var op = { t: "style", p: pathOf(el), v: v }; apply(op); record(op); say("Style changed — Save to keep it"); });
  }
  function colourVars() {
    var out = {}, root = getComputedStyle(document.documentElement);
    for (var i = 0; i < document.styleSheets.length; i++) {
      var rules; try { rules = document.styleSheets[i].cssRules; } catch (e) { continue; }
      for (var j = 0; rules && j < rules.length; j++) {
        var r = rules[j]; if (!r.style || !/(^|,)\s*(:root|html)\b/.test(r.selectorText || "")) continue;
        for (var k = 0; k < r.style.length; k++) { var n = r.style[k]; if (n.indexOf("--") === 0) { var hx = toHex(root.getPropertyValue(n)); if (hx) out[n] = hx; } }
      }
    }
    return out;
  }
  function colours() {
    var vars = colourVars(), names = Object.keys(vars), inputs = {};
    var b = getComputedStyle(document.body);
    panel("Site colours", function (f) {
      if (!names.length) f.appendChild(h("small", {}, "This page has no colour settings, so these change the page background and text."));
      names.forEach(function (n) { inputs[n] = field(f, n.replace(/^--/, "").replace(/-/g, " "), "color", vars[n]); });
      inputs["--ea-bg"] = field(f, "Page background", "color", toHex(b.backgroundColor) || "#ffffff");
      inputs["--ea-ink"] = field(f, "Page text", "color", toHex(b.color) || "#111111");
      var start = {}; for (var n0 in inputs) start[n0] = inputs[n0].value;
      return function () { var v = {}; for (var n in inputs) if (n.indexOf("--ea-") !== 0 || inputs[n].value !== start[n]) v[n] = inputs[n].value; return v; };
    }, function (v) {
      var st = document.getElementById("ea-base") || document.head.appendChild(h("style", { id: "ea-base" }));
      st.textContent = (v["--ea-bg"] ? "body{background-color:var(--ea-bg)!important}" : "") + (v["--ea-ink"] ? "body{color:var(--ea-ink)!important}" : "");
      var op = { t: "vars", v: v }; apply(op); record(op); say("Colours changed — Save to keep them");
    });
  }
  var FONTS = ["Inter", "Montserrat", "Poppins", "Playfair Display", "Lora", "DM Sans", "Raleway", "Oswald", "Bebas Neue", "Nunito Sans", "Baloo 2", "Cormorant Garamond"];
  function fonts() {
    panel("Fonts", function (f) {
      function sel(lbl) { var l = h("label", {}, lbl); l.style.display = "flex"; l.style.flexDirection = "column"; var s = h("select"); s.appendChild(h("option", { value: "" }, "Keep current")); FONTS.forEach(function (n) { s.appendChild(h("option", { value: n }, n)); }); l.appendChild(s); f.appendChild(l); return s; }
      var hd = sel("Headings font"), bd = sel("Body text font");
      return function () { return { head: hd.value, body: bd.value }; };
    }, function (v) {
      var fam = [v.head, v.body].filter(Boolean); if (!fam.length) return;
      var url = "https://fonts.googleapis.com/css2?" + fam.map(function (n) { return "family=" + n.replace(/ /g, "+") + ":wght@400;600;700;800"; }).join("&") + "&display=swap";
      var op = { t: "font", v: { url: url, head: v.head ? "'" + v.head + "',sans-serif" : "", body: v.body ? "'" + v.body + "',sans-serif" : "" } };
      var old = document.querySelector('link[data-ea-font]'); if (old) old.remove();
      apply(op); record(op); say("Fonts changed — Save to keep them");
    });
  }
  function titleIcon() {
    var icon = null;
    panel("Page title and browser icon", function (f) {
      var t = field(f, "Page title", "text", document.title); t.style.flex = "1";
      var bi = h("button", { type: "button" }, "Upload icon / logo…"); bi.style.background = "#333";
      bi.onclick = function () { readFile(function (u) { icon = u; bi.textContent = "Icon chosen ✓"; }, 256); }; f.appendChild(bi);
      f.appendChild(h("small", {}, "To change a logo shown on the page, tap it and use 🖼 Image (pictures) or ✏️ Edit text (text logos)."));
      return function () { return { title: t.value, icon: icon }; };
    }, function (v) { var op = { t: "title", v: v }; apply(op); record(op); say("Title and icon changed — Save to keep them"); });
  }

  // ---------- AI editor: describe a change in plain words, Claude makes it ----------
  function outline() {
    var out = [], seen = 0;
    document.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,a,button,span,label,small,strong,em,td,th,figcaption,blockquote,img,section,header,footer,nav").forEach(function (el) {
      if (seen > 260 || isUI(el)) return;
      var r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      var t = el.tagName === "IMG" ? "[image: " + (el.getAttribute("alt") || "") + "]" : Array.from(el.childNodes).filter(function (n) { return n.nodeType === 3; }).map(function (n) { return n.textContent; }).join(" ").replace(/\s+/g, " ").trim();
      if (!t && !/^(SECTION|HEADER|FOOTER|NAV)$/.test(el.tagName)) return;
      out.push(pathOf(el) + " | " + el.tagName.toLowerCase() + " | " + t.slice(0, 120)); seen++;
    });
    return out.join("\n");
  }
  async function askAI() {
    var sample = window.claude && window.claude.use ? await window.claude.use("sample") : null;
    if (!sample) { say("AI editing isn't available on this page yet."); return; }
    var req = null;
    panel("Ask AI to change this page", function (f) {
      var t = h("textarea"); t.rows = 5; t.placeholder = "e.g. Make the headline say 'Book your bar for Carnival', change the main colour to gold and make the buttons rounder"; t.style.font = "inherit"; t.style.padding = "9px"; t.style.border = "1px solid #ccc"; t.style.borderRadius = "8px";
      f.appendChild(t); f.appendChild(h("small", {}, "Changes appear right away. Review them, then 💾 Save, or ↩ Undo."));
      return function () { return t.value; };
    }, async function (v) {
      req = String(v || "").trim(); if (!req) return;
      say("🤖 Working on it…");
      var vars = colourVars();
      var prompt = "You edit a live website for its owner. Make exactly the change they ask for, nothing else.\n\nOWNER'S REQUEST:\n" + req +
        "\n\nPAGE OUTLINE (one element per line: path | tag | its own text):\n" + outline() +
        "\n\nCOLOUR SETTINGS (CSS variables):\n" + JSON.stringify(vars) +
        "\n\nReturn ONLY JSON: {\"summary\": \"one short sentence of what you changed\", \"ops\": [ ... ]}. Allowed ops:\n" +
        "{\"t\":\"html\",\"p\":PATH,\"v\":\"new plain text\"}  (replace an element's text; plain text only)\n" +
        "{\"t\":\"style\",\"p\":PATH,\"v\":{\"css-property\":\"value\"}}  (colours, font-size, font-weight, border-radius, background-color, padding, text-align)\n" +
        "{\"t\":\"vars\",\"v\":{\"--name\":\"#rrggbb\"}}  (change site colour settings; only names listed above)\n" +
        "{\"t\":\"font\",\"v\":{\"head\":FONT,\"body\":FONT}}  (FONT one of: " + FONTS.join(", ") + ", or \"\")\n" +
        "{\"t\":\"del\",\"p\":PATH}  (hide an element)   {\"t\":\"dup\",\"p\":PATH}  (copy an element below itself)\n" +
        "Use only paths from the outline. If the request can't be done with these ops, return no ops and explain in summary.";
      try {
        var res = await sample.json(prompt, { modelTier: "default" });
        var list = (res && res.ops) || [];
        list.forEach(function (op) {
          if (!op || !op.t) return;
          if (op.t === "html") op.v = esc(op.v);
          if (op.t === "vars") { var prev = {}; ops.forEach(function (o) { if (o.t === "vars") prev = o.v; }); op.v = Object.assign({}, prev, op.v); }
          if (op.t === "font") {
            var fam = [op.v.head, op.v.body].filter(function (n) { return FONTS.indexOf(n) > -1; }); if (!fam.length) return;
            op.v = { url: "https://fonts.googleapis.com/css2?" + fam.map(function (n) { return "family=" + n.replace(/ /g, "+") + ":wght@400;600;700;800"; }).join("&") + "&display=swap", head: FONTS.indexOf(op.v.head) > -1 ? "'" + op.v.head + "',sans-serif" : "", body: FONTS.indexOf(op.v.body) > -1 ? "'" + op.v.body + "',sans-serif" : "" };
            var old = document.querySelector('link[data-ea-font]'); if (old) old.remove();
          }
          if (["html", "style", "del", "dup"].indexOf(op.t) > -1 && !find(op.p)) return;
          if (["html", "style", "vars", "font", "del", "dup"].indexOf(op.t) < 0) return;
          apply(op); record(op);
        });
        say("🤖 " + ((res && res.summary) || "Done") + (list.length ? " — review, then 💾 Save" : ""));
      } catch (e) {
        say(e && e.code === "rate_limited" ? "AI is busy, try again in a minute." : "AI couldn't do that: " + (e && e.message ? e.message : e));
      }
    });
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
      ops.forEach(function (o) { if (o.t === "vars" && (o.v["--ea-bg"] || o.v["--ea-ink"])) { var bs = h("style", { id: "ea-base" }); bs.textContent = (o.v["--ea-bg"] ? "body{background-color:var(--ea-bg)!important}" : "") + (o.v["--ea-ink"] ? "body{color:var(--ea-ink)!important}" : ""); document.head.appendChild(bs); } });
      ops.forEach(apply);
      if (pend && sessionStorage.getItem("ea-ok")) { startEdit(); dirty(true); }
      if (false) {
      }
    } catch (e) { /* page still works without saved edits */ }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
