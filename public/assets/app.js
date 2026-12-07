// Fonctions communes aux pages de la plateforme : navigation, session, thème, avatars, appels API.

export const $ = (s, root = document) => root.querySelector(s);

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// ── Thème clair / sombre (partagé avec /outils) ──
export function initTheme() {
  const saved = store.get("vt-theme");
  if (saved) document.documentElement.dataset.theme = saved;
}
function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  store.set("vt-theme", root.dataset.theme);
}

// ── Appels API ──
export async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const data = withoutExternalMedia(await res.json().catch(() => ({})));
  if (!res.ok) {
    const err = new Error(data.reason || data.error || `HTTP ${res.status}`);
    Object.assign(err, { status: res.status, field: data.field, code: data.error });
    throw err;
  }
  return data;
}

// Sans accord pour « Icônes et images externes », les images servies par GitHub (aperçus, avatars)
// ne sont pas chargées : on retire leurs adresses des réponses de l'API (voir /assets/consentement.js).
export const mediaAllowed = () => !!window.VTConsent?.allowed("images");
export function mediaUrl(url) {
  if (!url) return "";
  return url.startsWith("/") || mediaAllowed() ? url : "";
}
function withoutExternalMedia(value) {
  if (mediaAllowed() || !value || typeof value !== "object") return value;
  if (Array.isArray(value)) { value.forEach(withoutExternalMedia); return value; }
  for (const [k, v] of Object.entries(value)) {
    if ((k === "thumbnail" || k === "avatar") && typeof v === "string") value[k] = mediaUrl(v) || null;
    else if (v && typeof v === "object") withoutExternalMedia(v);
  }
  return value;
}

let mePromise;
export function loadMe() {
  mePromise ||= api("/api/me").catch(() => ({ user: null, options: {} }));
  return mePromise;
}

export function loginUrl(next = location.pathname) {
  return `/auth/login?next=${encodeURIComponent(next)}`;
}

// ── Avatar : généré à partir de l'identifiant (aucune photo par défaut) ──
function hash(str) {
  let h = 2166136261;
  for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function avatarHTML(member, size = "") {
  const cls = `avatar ${size}`;
  if (mediaUrl(member.avatar)) return `<span class="${cls}"><img src="${esc(member.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  const h = hash(member.code || member.pseudo);
  const a = h % 360, b = (a + 60 + (h >> 9) % 80) % 360;
  const letter = esc((member.pseudo || "?")[0].toUpperCase());
  return `<span class="${cls}" style="background:linear-gradient(135deg,hsl(${a} 75% 58%),hsl(${b} 80% 55%))">${letter}</span>`;
}

// ── Navigation commune ──
const GH_ICON = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
export { GH_ICON };

// Menu « trois traits » : sur mobile et tablette, les liens de navigation passent dans un panneau.
function setupMenu(nav) {
  const btn = nav.querySelector(".menu-btn"), menu = nav.querySelector(".nav-menu");
  const close = () => { menu.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); btn.textContent = "☰"; };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.classList.contains("open")) return close();
    menu.innerHTML = nav.querySelector(".nav-links").innerHTML;
    menu.classList.add("open"); btn.setAttribute("aria-expanded", "true"); btn.textContent = "✕";
  });
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
  document.addEventListener("click", (e) => { if (!nav.contains(e.target)) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}

export async function renderNav(active) {
  initTheme();
  const nav = document.createElement("nav");
  nav.className = "top";
  const links = [["/outils", "Outils"], ["/comment-faire", "Comment faire ?"], ["/actualites", "Actualités"], ["/showroom", "Showroom"], ["/atelier", "Créer ici"]];
  nav.innerHTML = `<div class="wrap">
    <button class="icon-btn menu-btn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="nav-menu">☰</button>
    <a class="logo" href="/outils"><span class="logo-mark">✦</span><span class="label">Vibe Tools</span></a>
    <div class="nav-links">${links.map(([h, l]) => `<a href="${h}"${h === active ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</div>
    <div class="spacer"></div>
    <button class="icon-btn" type="button" data-theme-toggle aria-label="Changer de thème">◐</button>
    <span data-me-slot></span>
  </div>
  <div class="nav-menu" id="nav-menu"></div>`;
  document.body.prepend(nav);
  nav.querySelector("[data-theme-toggle]").addEventListener("click", toggleTheme);
  setupMenu(nav);
  const { user } = await loadMe();
  if (user?.unread) {
    const a = nav.querySelector('a[href="/atelier"]');
    a.insertAdjacentHTML("beforeend", ` <span class="badge" aria-label="${user.unread} notification(s) non lue(s)">${user.unread > 9 ? "9+" : user.unread}</span>`);
  }
  if (user?.pseudo && !user.needsOnboarding) {
    nav.querySelector(".nav-links").insertAdjacentHTML("beforeend", `<a href="/checkup"${active === "/checkup" ? ' aria-current="page"' : ""}>Check-up</a>`);
  }
  if (user?.isAdmin) {
    nav.querySelector(".nav-links").insertAdjacentHTML("beforeend", `<a href="/admin"${active === "/admin" ? ' aria-current="page"' : ""}>🛡️ Veille</a>`);
  }
  const slot = nav.querySelector("[data-me-slot]");
  if (user?.pseudo && !user.needsOnboarding) {
    slot.innerHTML = `<a class="me-chip" href="/moi">${avatarHTML({ code: user.code, pseudo: user.pseudo, avatar: user.avatarMode === "github" ? user.githubAvatar : null }, "avatar-sm")}<span class="label">${esc(user.pseudo)}</span></a>`;
  } else if (user) {
    slot.innerHTML = `<a class="btn btn-sm btn-primary" href="/moi">Terminer l'inscription</a>`;
  } else {
    slot.innerHTML = `<a class="btn btn-sm btn-dark" href="${loginUrl()}">${GH_ICON}<span class="label-long">Se connecter</span></a>`;
  }
}

// ── Pied de page commun : identique sur toutes les pages (y compris /outils, qui l'importe d'ici) ──
// [À COMPLÉTER] Adresse du site de John Apple. Tant qu'elle est vide, le lien mène à la section prévue dans « Info site ».
export const ORGANISME_URL = "";
export const FOOTER_LINKS = [
  ["/contact", "Contact"],
  ["/aide", "Aide"],
  ["/info-site", "Info site"],
  ["/accessibilite", "Accessibilité : non conforme"],
  [ORGANISME_URL || "/info-site#site-de-john-apple", "Site de John Apple"],
  ["/confidentialite", "Cookies / Données personnelles"],
  ["/mentions-legales", "Mentions légales"],
  ["/cookies#parametrer", "Paramétrer vos choix"],
];

export function footerHTML(current = location.pathname) {
  const items = FOOTER_LINKS.map(([href, label]) => {
    const external = /^https?:\/\//.test(href);
    const opener = href.endsWith("#parametrer") ? " data-consent-open" : "";
    return `<li><a href="${esc(href)}"${href === current ? ' aria-current="page"' : ""}${external ? ' rel="noopener"' : ""}${opener}>${esc(label)}</a></li>`;
  }).join("");
  return `<footer><div class="wrap">
    <nav aria-label="Pied de page"><ul class="footer-links">${items}</ul></nav>
    <p class="footer-note">Vibe Tools · communauté de vibe-devs · pseudonymes uniquement</p>
  </div></footer>`;
}

export function renderFooter() {
  document.body.insertAdjacentHTML("beforeend", footerHTML());
}

export function toast(msg) {
  let t = $("#toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite");
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2800);
}

export const NETWORKS = {
  telegram: { label: "Telegram", icon: "✈️" },
  signal: { label: "Signal", icon: "🔵" },
  whatsapp: { label: "WhatsApp", icon: "🟢" },
  x: { label: "X", icon: "𝕏" },
  instagram: { label: "Instagram", icon: "📸" },
  linkedin: { label: "LinkedIn", icon: "💼" },
  website: { label: "Site web", icon: "🌐" },
};

// Image paysage 2:1 : recadrage au centre, 1280×640 max, WebP (ou JPEG) de moins de 400 Ko.
export async function toLandscape(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error("Format d'image non pris en charge"); }
  const ratio = 2;
  let sw = bmp.width, sh = Math.round(bmp.width / ratio);
  if (sh > bmp.height) { sh = bmp.height; sw = Math.round(sh * ratio); }
  const sx = Math.round((bmp.width - sw) / 2), sy = Math.round((bmp.height - sh) / 2);
  const W = Math.min(1280, sw), H = Math.round(W / ratio);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, W, H);
  const encode = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    let blob = await encode("image/webp", q);
    if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg", q);
    if (blob && blob.size <= 400 * 1024) return blob;
  }
  throw new Error("Image trop lourde même compressée");
}

// Envoie une image (déjà recadrée) et renvoie { id, url }.
export async function uploadLandscape(file) {
  const blob = await toLandscape(file);
  const res = await fetch("/api/me/images", { method: "POST", headers: { "content-type": blob.type }, body: blob, credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.reason || "Envoi impossible");
  return data;
}
