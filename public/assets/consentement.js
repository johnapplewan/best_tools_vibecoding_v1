/* Panneau « Paramétrer vos choix » : recueil du consentement, sans outil externe.
   Chargé en premier sur chaque page (script classique dans <head>), avant les scripts de la page.

   - Rien de ce qui demande un accord n'est chargé avant le « oui » pour son usage :
     polices Google Fonts, icônes et images externes (Google, GitHub), vidéos de plateformes externes.
   - Le choix est gardé dans le localStorage (clé « vt-consent ») avec la version du texte, la date
     et une date limite à 6 mois. Version différente ou date dépassée : le panneau est réaffiché.
   - Clavier : le focus reste dans le panneau ; la touche Échap vaut « Tout refuser ».
   - API pour les autres scripts : window.VTConsent.allowed("images"), .open(), .refreshVideos(), événement « vt-consent ».

   Vidéos : placer dans la page
     <div class="vt-video" data-video-src="https://…/embed/…" data-video-title="Titre" data-video-host="Nom du service"></div>
   Sans accord, un bouton « Afficher la vidéo » la remplace. Penser à autoriser le domaine du lecteur
   dans « frame-src » de la politique de sécurité (public/_headers), qui bloque aujourd'hui toute vidéo externe. */
(function () {
  "use strict";

  var VERSION = "2026-12-07";
  var KEY = "vt-consent";
  var MONTHS = 6;
  var FONTS_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@500&display=swap";

  var USAGES = [
    {
      id: "polices",
      label: "Polices d'écriture",
      text: "Charger les polices Inter, Instrument Serif et JetBrains Mono depuis Google Fonts (fonts.googleapis.com, fonts.gstatic.com). Google reçoit alors votre adresse IP. Si vous refusez, le site utilise les polices de votre appareil."
    },
    {
      id: "images",
      label: "Icônes et images externes",
      text: "Afficher les icônes des outils (servies par Google), les aperçus de projets et les avatars GitHub (opengraph.githubassets.com, avatars.githubusercontent.com). Ces services reçoivent alors votre adresse IP. Si vous refusez, une initiale ou une image générée les remplace."
    },
    {
      id: "videos",
      label: "Vidéos",
      text: "Lire directement dans la page les vidéos hébergées par une plateforme externe. Si vous refusez, chaque vidéo est remplacée par un bouton « Afficher la vidéo »."
    }
  ];

  // ── Lecture et enregistrement du choix ──
  function read() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!c || c.version !== VERSION || !c.choices) return null;
      if (!(Date.now() < Date.parse(c.expires))) return null;
      return c;
    } catch (e) { return null; }
  }

  function save(choices) {
    var now = new Date();
    var expires = new Date(now.getTime());
    expires.setMonth(expires.getMonth() + MONTHS);
    var clean = {};
    USAGES.forEach(function (u) { clean[u.id] = choices[u.id] === true; });
    var record = { version: VERSION, date: now.toISOString(), expires: expires.toISOString(), choices: clean };
    try { localStorage.setItem(KEY, JSON.stringify(record)); } catch (e) { /* navigation privée : le choix vaut pour cette page */ }
    current = record;
    return record;
  }

  var current = read();
  function allowed(id) { return !!(current && current.choices[id] === true); }

  // ── Application des choix ──
  function applyFonts() {
    var link = document.getElementById("vtc-fonts");
    if (allowed("polices") && !link) {
      link = document.createElement("link");
      link.id = "vtc-fonts";
      link.rel = "stylesheet";
      link.href = FONTS_URL;
      document.head.appendChild(link);
    } else if (!allowed("polices") && link) {
      link.remove();
    }
  }

  function loadVideo(box) {
    var src = box.getAttribute("data-video-src") || "";
    if (!/^https:\/\//.test(src)) return;
    var frame = document.createElement("iframe");
    frame.src = src;
    frame.title = box.getAttribute("data-video-title") || "Vidéo";
    frame.loading = "lazy";
    frame.allowFullscreen = true;
    frame.setAttribute("allow", "fullscreen; picture-in-picture");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    box.innerHTML = "";
    box.appendChild(frame);
    box.setAttribute("data-video-ready", "1");
  }

  function applyVideos(root) {
    var boxes = (root || document).querySelectorAll(".vt-video:not([data-video-ready])");
    Array.prototype.forEach.call(boxes, function (box) {
      if (allowed("videos")) return loadVideo(box);
      if (box.querySelector(".vt-video-ph")) return;
      var host = box.getAttribute("data-video-host") || "une plateforme externe";
      var title = box.getAttribute("data-video-title") || "";
      var ph = document.createElement("div");
      ph.className = "vt-video-ph";
      ph.innerHTML = "<p></p><div class=\"vt-video-actions\"><button type=\"button\" class=\"vtc-btn\">Afficher la vidéo</button> " +
        "<a href=\"/cookies#parametrer\">Paramétrer vos choix</a></div>";
      ph.querySelector("p").textContent = (title ? "« " + title + " » : c" : "C") + "ette vidéo est hébergée par " + host +
        ". L'afficher transmet votre adresse IP à ce service.";
      ph.querySelector("button").setAttribute("aria-label", "Afficher la vidéo" + (title ? " « " + title + " »" : ""));
      ph.querySelector("button").addEventListener("click", function () { loadVideo(box); });
      box.appendChild(ph);
    });
  }

  function applyAll() {
    applyFonts();
    applyVideos();
    try { document.dispatchEvent(new CustomEvent("vt-consent", { detail: current ? current.choices : null })); } catch (e) {}
  }

  // Les polices sont ajoutées tout de suite, avant l'affichage de la page.
  applyFonts();

  // ── Panneau ──
  var panel, backdrop, lastFocus, draft = {};

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]; });
  }

  // Détail des cookies et traceurs, déplié dans le panneau (même contenu que la page /cookies).
  var ALWAYS = [
    ["vt_session", "Cookie", "Garder votre session de membre ouverte", "30 jours"],
    ["vt_oauth_state", "Cookie", "Sécuriser la connexion avec GitHub", "10 minutes"],
    ["vt-consent", "Stockage local", "Mémoriser vos choix sur ce panneau", "6 mois"],
    ["vt-theme", "Stockage local", "Mémoriser le thème clair ou sombre", "Jusqu'à effacement"],
    ["vt-device", "Stockage local", "Éviter qu'un appareil note deux fois un outil", "Jusqu'à effacement"],
    ["cf2-…", "Stockage local", "Progression sur « Comment faire ? »", "Jusqu'à effacement"]
  ];
  var WITH_CONSENT = {
    polices: { who: "Google Fonts", domains: "fonts.googleapis.com, fonts.gstatic.com", refuse: "polices de votre appareil" },
    images: { who: "Google et GitHub", domains: "www.google.com, gstatic.com, opengraph.githubassets.com, avatars.githubusercontent.com", refuse: "initiale ou image générée" },
    videos: { who: "Plateforme vidéo externe", domains: "aucune vidéo externe intégrée pour le moment", refuse: "bouton « Afficher la vidéo »" }
  };

  function details() {
    var always = ALWAYS.map(function (r) {
      return "<li><code>" + esc(r[0]) + "</code><span>" + esc(r[2]) + "</span><small>" + esc(r[1]) + " · " + esc(r[3]) + "</small></li>";
    }).join("");
    var consent = USAGES.map(function (u) {
      var d = WITH_CONSENT[u.id];
      return "<li><b>" + esc(u.label) + "</b><span>" + esc(d.who) + " : " + esc(d.domains) + "</span><small>Si vous refusez : " + esc(d.refuse) + "</small></li>";
    }).join("");
    return "<div class=\"vtc-details\" id=\"vtc-details\" hidden>" +
      "<h3>Toujours actifs <span>nécessaires au fonctionnement</span></h3><ul class=\"vtc-dl\">" + always + "</ul>" +
      "<h3>Avec votre accord <span>rien n'est chargé avant</span></h3><ul class=\"vtc-dl\">" + consent + "</ul>" +
      "<p class=\"vtc-note\">Aucune mesure d'audience, aucune publicité, aucun bouton de réseau social. Votre choix est conservé 6 mois. " +
      "<a href=\"/cookies\">Page complète</a></p></div>";
  }

  function head(sub) {
    return "<div class=\"vtc-head\"><span class=\"vtc-pill\"><b>Cookies</b> " + esc(sub) + "</span></div>" +
      "<h2 id=\"vtc-title\">Paramétrer vos <em class=\"vtc-grad\">choix</em></h2>";
  }

  function more(label) {
    return "<button type=\"button\" class=\"vtc-more\" aria-expanded=\"false\" aria-controls=\"vtc-details\">" +
      "<span>" + esc(label) + "</span><span class=\"vtc-chev\" aria-hidden=\"true\">›</span></button>" + details();
  }

  function screenFirst() {
    return head("Vos choix, en un clic") +
      "<p id=\"vtc-desc\">Avec votre accord, ce site charge des polices, des images et des vidéos depuis des services externes. Rien n'est chargé avant votre réponse.</p>" +
      more("En savoir plus sur les cookies et traceurs") +
      "<div class=\"vtc-actions\">" +
      "<button type=\"button\" class=\"vtc-btn\" data-vtc=\"refuse\">Tout refuser</button>" +
      "<button type=\"button\" class=\"vtc-btn\" data-vtc=\"custom\">Personnaliser</button>" +
      "<button type=\"button\" class=\"vtc-btn\" data-vtc=\"accept\">Tout accepter</button>" +
      "</div>";
  }

  function screenCustom() {
    var rows = USAGES.map(function (u) {
      var on = draft[u.id] === true;
      return "<li class=\"vtc-row\"><div class=\"vtc-row-text\"><h3 id=\"vtc-l-" + u.id + "\">" + esc(u.label) + "</h3>" +
        "<p id=\"vtc-d-" + u.id + "\">" + esc(u.text) + "</p></div>" +
        "<button type=\"button\" class=\"vtc-switch\" role=\"switch\" aria-checked=\"" + on + "\" data-usage=\"" + u.id + "\" " +
        "aria-labelledby=\"vtc-l-" + u.id + "\" aria-describedby=\"vtc-d-" + u.id + "\">" +
        "<span class=\"vtc-track\" aria-hidden=\"true\"><span class=\"vtc-thumb\"></span></span>" +
        "<span class=\"vtc-state\" aria-hidden=\"true\">" + (on ? "Oui" : "Non") + "</span></button></li>";
    }).join("");
    return head("Usage par usage") +
      "<p id=\"vtc-desc\">Choisissez usage par usage. Les éléments nécessaires au fonctionnement du site (connexion, thème, " +
      "mémorisation de ce choix) sont toujours actifs.</p>" +
      more("Détail des cookies et traceurs") +
      "<ul class=\"vtc-list\">" + rows + "</ul>" +
      "<div class=\"vtc-actions\"><button type=\"button\" class=\"vtc-btn\" data-vtc=\"save\">Enregistrer mes choix</button></div>";
  }

  function build() {
    backdrop = document.createElement("div");
    backdrop.className = "vtc-backdrop";
    backdrop.hidden = true;
    panel = document.createElement("div");
    panel.className = "vtc";
    panel.id = "vtc";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "vtc-title");
    panel.setAttribute("aria-describedby", "vtc-desc");
    panel.tabIndex = -1;
    panel.hidden = true;
    document.body.appendChild(backdrop);
    document.body.appendChild(panel);

    panel.addEventListener("click", function (e) {
      var moreBtn = e.target.closest(".vtc-more");
      if (moreBtn) {
        var box = panel.querySelector("#vtc-details");
        var open = moreBtn.getAttribute("aria-expanded") !== "true";
        moreBtn.setAttribute("aria-expanded", String(open));
        box.hidden = !open;
        if (open) box.scrollIntoView({ block: "nearest" });
        return;
      }
      var sw = e.target.closest(".vtc-switch");
      if (sw) {
        var id = sw.getAttribute("data-usage");
        draft[id] = !(draft[id] === true);
        sw.setAttribute("aria-checked", String(draft[id]));
        sw.querySelector(".vtc-state").textContent = draft[id] ? "Oui" : "Non";
        return;
      }
      var b = e.target.closest("[data-vtc]");
      if (!b) return;
      var action = b.getAttribute("data-vtc");
      if (action === "custom") return show("custom");
      if (action === "refuse") return decide(all(false));
      if (action === "accept") return decide(all(true));
      if (action === "save") return decide(draft);
    });
    panel.addEventListener("keydown", trapTab);
  }

  function all(value) {
    var c = {};
    USAGES.forEach(function (u) { c[u.id] = value; });
    return c;
  }

  function focusables() {
    return Array.prototype.filter.call(panel.querySelectorAll("a[href], button:not([disabled])"), function (el) { return el.offsetParent !== null; });
  }

  function trapTab(e) {
    if (e.key !== "Tab") return;
    var f = focusables();
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function onEscape(e) {
    if (e.key === "Escape" && panel && !panel.hidden) { e.preventDefault(); decide(all(false)); }
  }

  function show(screen) {
    if (!panel) build();
    if (panel.hidden) lastFocus = document.activeElement;
    panel.className = "vtc vtc-" + screen;
    panel.innerHTML = screen === "custom" ? screenCustom() : screenFirst();
    panel.hidden = false;
    backdrop.hidden = false;
    document.addEventListener("keydown", onEscape);
    var target = screen === "custom" ? panel.querySelector(".vtc-switch") : panel.querySelector("[data-vtc]");
    (target || panel).focus();
  }

  function hide() {
    panel.hidden = true;
    backdrop.hidden = true;
    document.removeEventListener("keydown", onEscape);
    if (lastFocus && document.contains(lastFocus) && lastFocus !== document.body) lastFocus.focus();
  }

  function decide(choices) {
    var before = current ? current.choices : null;
    save(choices);
    hide();
    // Les images et les vidéos déjà affichées ne peuvent pas être retirées ou ajoutées proprement sans recharger.
    var reload = before && ["images", "videos"].some(function (id) { return before[id] !== current.choices[id]; });
    if (!before && current.choices.images) reload = true;
    if (reload) return location.reload();
    applyAll();
  }

  // « Paramétrer vos choix » : tout lien vers #parametrer ouvre le panneau sur l'écran de personnalisation.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href$=\"#parametrer\"], [data-consent-open]");
    if (!a) return;
    e.preventDefault();
    open();
  });

  function open() {
    draft = current ? Object.assign({}, current.choices) : all(false);
    show("custom");
  }

  // refreshVideos() : à appeler après avoir ajouté des vidéos dans une page déjà affichée.
  window.VTConsent = { version: VERSION, usages: USAGES, allowed: allowed, open: open, read: read, refreshVideos: applyVideos };

  function start() {
    applyAll();
    if (!current) { draft = all(false); show("first"); }
    else if (location.hash === "#parametrer") open();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
