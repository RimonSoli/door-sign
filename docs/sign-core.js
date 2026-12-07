// Shared by the door sign (index.html), the editor (edit.html) and the desk touchscreen (strip.html).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig } from "./config.js";

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

/* Each person has their own private sign at users/{their id}/sign/current and .../settings.
   These two are set when someone signs in (pages that import them see the new values). */
export let statusRef = null;
export let settingsRef = null;
let uidNow = null;
function useAccount(uid) {
  uidNow = uid;
  statusRef = doc(db, "users", uid, "sign", "current");
  settingsRef = doc(db, "users", uid, "sign", "settings");
}

/* ---------- Pictures: backgrounds and logos, each person's own ----------
   Everything lives in the person's account at users/{id}/images/{picture id}:
     logoWhite, logoBlack   their logo for dark and for light backgrounds
     fav1, fav2             their two saved background pictures (Settings)
     img…                   one-off pictures uploaded for a single status
   Statuses refer to pictures by id, so a status (and the door) stays small, and changing
   a saved picture or logo updates every status that uses it. Each status picks the white
   logo, the black logo or none. Pages call onPictures(redraw) to redraw when one changes. */
export const OWNER_EMAIL = "rimon.prop@gmail.com";
const pictures = {};           // picture id -> data URL
let picUnsubs = [];
const picListeners = new Set();
const picturesChanged = () => picListeners.forEach(f => { try { f(); } catch (e) {} });
export const onPictures = f => { picListeners.add(f); return () => picListeners.delete(f); };
export const pictureUrl = id => (id && pictures[id]) || null;
const LOGO_ID = { white: "logoWhite", black: "logoBlack" };
/** The logo in that color, or the other one if only one was uploaded. */
export const logoUrl = (which = "white") => logoOf(which) || logoOf(which === "white" ? "black" : "white");
export const logoOf = which => pictures[LOGO_ID[which] || "logoWhite"] || null;
export const pictureIds = () => Object.keys(pictures);
/** Ids that are always kept (never cleaned up as unused). */
export const KEEP_PICTURES = ["logoWhite", "logoBlack", "fav1", "fav2"];
function watchPictures(user) {
  picUnsubs.forEach(u => u()); picUnsubs = [];
  for (const k in pictures) delete pictures[k];
  picsLoaded = false; mirror.current = mirror.settings = undefined; lastShared = "";
  if (!user) { picturesChanged(); return; }
  let first = true;
  picUnsubs.push(onSnapshot(collection(db, "users", user.uid, "images"), snap => {
    for (const k in pictures) delete pictures[k];
    snap.forEach(d => { const u = safePicture(d.data().data); if (u) pictures[d.id] = u; });
    picsLoaded = true;
    picturesChanged();
    queueShare();
    if (first) { first = false; moveOfficeLogos(user); }
  }, () => {}));
}
/* ---------- Office: everyone can see everyone's door ----------
   Each person's door is copied to board/{their id}, which anyone signed in can read: the status
   last sent to the door, the statuses their schedules use (so viewers can work out what's showing
   right now), their name and position, and small copies of the pictures and logos involved.
   Any page that has the person's door and settings open keeps it up to date. */
let picsLoaded = false, lastShared = "", shareTimer = null;
const mirror = { current: undefined, settings: undefined };
const smallCopies = {};   // "size|url tail" -> small data URL
/** Pages call this with { current } and/or { settings } whenever either changes. */
export function shareDoor(part) { Object.assign(mirror, part); queueShare(); }
function queueShare() { clearTimeout(shareTimer); shareTimer = setTimeout(() => publishShare().catch(() => {}), 1200); }
function smallCopy(url, fit, type) {
  const key = fit.join("x") + type + tail(url);
  if (smallCopies[key]) return Promise.resolve(smallCopies[key]);
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, fit[0] / img.naturalWidth, fit[1] / img.naturalHeight);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(smallCopies[key] = c.toDataURL(type, 0.72));
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
async function publishShare() {
  if (!uidNow || !picsLoaded || mirror.current === undefined || mirror.settings === undefined) return;
  const st = mirror.settings || {}, list = Array.isArray(st.statuses) ? st.statuses : [];
  const schedules = (Array.isArray(st.schedules) ? st.schedules : []).filter(sc => sc && list.some(p => p.id === sc.statusId));
  const scheduled = list.filter(p => schedules.some(sc => sc.statusId === p.id)).map(p => ({ id: p.id, ...lookOf(p) }));
  const door = mirror.current ? { ...lookOf(mirror.current), updatedAt: mirror.current.updatedAt || null } : null;
  const looks = [door, ...scheduled].filter(Boolean);
  const pics = {}, logos = {};
  for (const id of [...new Set(looks.map(p => p.bgImg).filter(Boolean))].slice(0, 12)) {
    const u = pictureUrl(id); if (u) { const c = await smallCopy(u, [480, 300], "image/jpeg"); if (c) pics[id] = c; }
  }
  if (looks.some(p => p.logo)) for (const w of ["white", "black"]) {
    const u = logoOf(w); if (u) { const c = await smallCopy(u, [320, 160], "image/png"); if (c) logos[w] = c; }
  }
  const body = { name: String(st.nameTag || ""), position: String(st.position || ""), door, statuses: scheduled, schedules, pics, logos };
  const key = JSON.stringify(body);
  if (key === lastShared) return;
  lastShared = key;
  try { await setDoc(doc(db, "board", uidNow), { ...body, updatedAt: new Date().toISOString() }); }
  catch (e) { lastShared = ""; clearTimeout(shareTimer); shareTimer = setTimeout(() => publishShare().catch(() => {}), 60000); }   // try again in a minute
}
/** Everyone's doors, live: calls back with [{ id, name, position, door, statuses, schedules, pics, logos }]. */
export function watchOffice(cb, onError) {
  return onSnapshot(collection(db, "board"), snap => {
    const out = []; snap.forEach(d => out.push({ id: d.id, ...d.data() })); cb(out);
  }, err => onError && onError(err));
}
/** What a colleague's door shows right now (their schedules included), or null if it isn't set up. */
export function officeShown(entry, now = new Date()) {
  if (!entry || !entry.door) return null;
  return effectiveStatus({ ...DEFAULT_STATUS, ...entry.door }, { statuses: entry.statuses || [], schedules: entry.schedules || [] }, now);
}
export const myId = () => uidNow;

/** Logos and pictures uploaded while they were shared by the office move into the owner's own account, once. */
async function moveOfficeLogos(user) {
  if (String(user.email || "").toLowerCase() !== OWNER_EMAIL) return;
  try {
    const want = [];
    const br = await getDoc(doc(db, "company", "branding")).catch(() => null);
    if (br && br.exists()) {
      const d = br.data();
      want.push(["logoWhite", safePicture(d.logoWhite) || safePicture(d.logo)], ["logoBlack", safePicture(d.logoBlack)]);
    }
    for (const n of [1, 2]) {
      const g = await getDoc(doc(db, "company", "bg" + n)).catch(() => null);
      if (g && g.exists()) want.push(["fav" + n, safePicture(g.data().data)]);
    }
    for (const [id, url] of want) if (url && !pictures[id]) await savePictureAs(id, url);
  } catch (e) { /* nothing to move */ }
}
/** Saves a one-off background picture (a data URL already shrunk) and returns its id. */
export async function savePicture(dataUrl) {
  const id = "img" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await savePictureAs(id, dataUrl);
  return id;
}
async function savePictureAs(id, dataUrl) {
  await setDoc(doc(db, "users", uidNow, "images", id), { data: dataUrl, updatedAt: new Date().toISOString() });
  pictures[id] = dataUrl;
}
export const deletePicture = id => deleteDoc(doc(db, "users", uidNow, "images", id));
/** The two saved background pictures. Statuses use them as "fav1"/"fav2". */
export const FAVORITE_PICTURES = ["fav1", "fav2"];
export const saveFavorite = (n, dataUrl) => dataUrl ? savePictureAs("fav" + n, dataUrl) : deletePicture("fav" + n);
export const favoritePicture = n => pictures["fav" + n] || null;
/** Sets (or with null removes) the person's white or black logo. */
export const saveLogo = (which, dataUrl) => dataUrl ? savePictureAs(LOGO_ID[which], dataUrl) : deletePicture(LOGO_ID[which]);

/** The original single sign (from before accounts) moves to the owner's account the first time they sign in.
    For everyone else the old sign can't be read, so nothing is copied. */
async function moveOldSign() {
  try {
    const [mineS, mineC] = await Promise.all([getDoc(settingsRef), getDoc(statusRef)]);
    if (mineS.exists() || mineC.exists()) return;
    const [oldS, oldC] = await Promise.all([getDoc(doc(db, "sign", "settings")), getDoc(doc(db, "sign", "current"))]);
    if (oldS.exists()) await setDoc(settingsRef, oldS.data());
    if (oldC.exists()) await setDoc(statusRef, oldC.data());
  } catch (e) { /* not the owner of the old sign, or offline: start fresh */ }
}

/** Calls onChange(user) whenever someone signs in (after their sign is ready) or out (null). */
export function watchAccount(onChange) {
  return onAuthStateChanged(auth, async user => {
    if (user) { useAccount(user.uid); await moveOldSign(); }
    else { statusRef = null; settingsRef = null; uidNow = null; }
    watchPictures(user);
    onChange(user);
  });
}
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const signOutNow = () => signOut(auth);
export function signInMessage(err) {
  const c = err && err.code;
  if (c === "auth/too-many-requests") return "Too many attempts. Wait a few minutes and try again.";
  if (c === "auth/network-request-failed") return "No internet connection. Check the Wi-Fi and try again.";
  return "That email and password don't match. Try again.";
}

/** The statuses everyone starts with. */
export const PRESETS = [
  { text: "Available", sub: "Come on in", emoji: "👋", font: "bricolage", bg: "#2f6b4f", fg: "#ffffff" },
  { text: "In a meeting", sub: "Please don't knock", emoji: "🤝", font: "bebas", bg: "#b23a2e", fg: "#ffffff" },
  { text: "Out for lunch", sub: "Back soon", emoji: "🥪", font: "caveat", bg: "#f2b544", fg: "#2a1d05" },
  { text: "Be right back", sub: "Bathroom break", emoji: "🚻", font: "bricolage", bg: "#2b4f8f", fg: "#ffffff" },
  { text: "On vacation", sub: "Back next week", emoji: "🏖️", font: "pacifico", bg: "#1fa3a8", fg: "#ffffff" },
  { text: "On a call", sub: "Knock if urgent", emoji: "📞", font: "archivo", bg: "#5b3d8a", fg: "#ffffff" },
  { text: "Do not disturb", sub: "Focus time", emoji: "🎧", font: "archivo", bg: "#1d1d1f", fg: "#f5f5f2" },
  { text: "Gone for the day", sub: "See you tomorrow", emoji: "🌙", font: "fraunces", bg: "#24324a", fg: "#f3e6c4" }
];

export const FONTS = {
  bricolage: { name: "Bold Sans", css: '"Bricolage Grotesque", system-ui, sans-serif', w: 800 },
  bebas: { name: "Tall Caps", css: '"Bebas Neue", Impact, sans-serif', w: 400 },
  archivo: { name: "Heavy", css: '"Archivo Black", "Arial Black", sans-serif', w: 400 },
  fraunces: { name: "Classic Serif", css: '"Fraunces", Georgia, serif', w: 600 },
  caveat: { name: "Handwritten", css: '"Caveat", "Comic Sans MS", cursive', w: 700 },
  pacifico: { name: "Script", css: '"Pacifico", "Brush Script MT", cursive', w: 400 },
  mono: { name: "Typewriter", css: '"Space Mono", ui-monospace, monospace', w: 700 },
  // A bold Times-style serif (Tinos is the free web version of Times New Roman).
  // Kept under the id "cinzel" so statuses that picked the earlier font switch over to this one.
  cinzel: { name: "Bold Serif", css: '"Tinos", "Times New Roman", Times, serif', w: 700 }
};

export const DEFAULT_STATUS = {
  text: "Available", sub: "Come on in", emoji: "👋", font: "bricolage",
  bg: "#2f6b4f", bg2: "", fg: "#ffffff", bgImg: "", shadow: false, logo: "white", showName: true, updatedAt: null
};

/** The parts of a status that make up how it looks (everything except its id and time). */
export const LOOK = ["text", "sub", "emoji", "font", "bg", "bg2", "fg", "bgImg", "shadow", "logo", "showName"];
export function lookOf(s) {
  s = s || {};
  return {
    text: typeof s.text === "string" ? s.text.trim() : "Available", sub: String(s.sub || "").trim(), emoji: s.emoji || "",
    font: FONTS[s.font] ? s.font : "bricolage", bg: safeColor(s.bg) || "#2f6b4f", bg2: safeColor(s.bg2) || "",
    fg: safeColor(s.fg) || "#ffffff", bgImg: typeof s.bgImg === "string" ? s.bgImg : "",
    shadow: !!s.shadow, logo: logoChoice(s.logo), showName: s.showName !== false
  };
}
/** A status's logo setting: "white", "black" or "" (none). Older statuses said true or false. */
export function logoChoice(v) { return v === "black" ? "black" : (v === false || v === "" || v === "none") ? "" : "white"; }
/** A short name for a status in lists and messages, even when it has no main text. */
export const nameOf = p => (p && (p.text || p.sub || p.emoji)) || "Picture only";
export function sameLook(a, b) { const x = lookOf(a), y = lookOf(b); return LOOK.every(k => x[k] === y[k]); }
export const newStatusId = () => "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** A new account's first list of statuses. */
export const starterStatuses = () => PRESETS.map((p, i) => ({ id: "s0" + i + Math.random().toString(36).slice(2, 6), ...lookOf(p) }));

/** The id of the status the door is showing right now (a scheduled one while its time runs), or null. */
export function doorStatusId(current, settings, now = new Date()) {
  const list = (settings && Array.isArray(settings.statuses)) ? settings.statuses : [];
  if (!current) return null;
  const eff = effectiveStatus(current, settings, now);
  if (eff.scheduled) return eff.scheduled.status.id;
  if (current.statusId && list.some(p => p.id === current.statusId && sameLook(p, current))) return current.statusId;
  const m = list.find(p => sameLook(p, current));
  return m ? m.id : null;
}
/** What gets written to the door when a status is sent to it. */
export const doorBody = p => ({ ...lookOf(p), statusId: p.id || "", updatedAt: new Date().toISOString() });

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const safeColor = c => (/^#[0-9a-f]{3,8}$/i.test(c || "") ? c : null);
const safePicture = p => (typeof p === "string" && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(p) ? p : null);
const tail = u => (u ? u.length + ":" + u.slice(-48) : "");

export function fmtUpdated(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const today = new Date().toDateString() === d.toDateString();
  return "Updated " + (today ? "" : d.toLocaleDateString([], { month: "short", day: "numeric" }) + ", ") +
    d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// Draws a status into a .sign element.
// The sign is rebuilt only when something visible changed. Otherwise just the small
// "Updated …" line is refreshed, so live updates and the once-a-minute refresh never
// make the sign flicker. With animate: true, a real change plays a short grow-in.
//   name: the person's name tag, shown top right; role: their position (e.g. CFO), in smaller text under it
//   meta: show the "Updated …" line
//   pics, logos: someone else's pictures and logos (the Office view); otherwise your own are used
export function paint(el, s, { meta = true, animate = true, name = "", role = "", pics = null, logos = null } = {}) {
  const f = FONTS[s.font] || FONTS.bricolage;
  const bg = safeColor(s.bg) || "#2f6b4f";
  const bg2 = safeColor(s.bg2) || "";
  const fg = safeColor(s.fg) || "#ffffff";
  const pic = pics ? safePicture(pics[s.bgImg]) : pictureUrl(s.bgImg);
  const lc = logoChoice(s.logo);
  const logo = !lc ? null : logos ? safePicture(logos[lc] || logos[lc === "white" ? "black" : "white"]) : logoUrl(lc);
  const shadow = !!s.shadow;
  name = s.showName === false ? "" : String(name || "").trim();   // each status can hide the name tag
  role = s.showName === false ? "" : String(role || "").trim();
  const key = JSON.stringify([s.text || "", s.sub || "", s.emoji || "", s.font || "", bg, bg2, fg,
    s.bgImg || "", tail(pic), tail(logo), shadow, name, role]);
  const metaText = meta && s.updatedAt ? fmtUpdated(s.updatedAt) : "";

  if (el.dataset.key === key) {
    const m = el.querySelector(".s-meta");
    if (m) { if (m.textContent !== metaText) m.textContent = metaText; }
    else if (metaText) el.insertAdjacentHTML("beforeend", `<div class="s-meta">${esc(metaText)}</div>`);
    return;
  }
  const first = !el.dataset.key;
  el.dataset.key = key;
  // A picture fills the whole sign (the color shows while it loads); a second color makes a top-to-bottom gradient.
  el.style.setProperty("--s-bg", pic ? `url("${pic}") center / cover no-repeat, ${bg}`
    : bg2 ? `linear-gradient(180deg, ${bg}, ${bg2})` : bg);
  el.style.setProperty("--s-fg", fg);
  el.style.setProperty("--s-font", f.css);
  el.classList.toggle("shadowed", shadow);
  el.innerHTML =
    // Logo (left) and name tag (right) share one row, so the name lines up with the middle of the logo.
    // The name and position sit together as one block, centered on the logo's middle.
    (logo || name || role ? `<div class="s-top">` + (logo ? `<img class="s-logo" src="${logo}" alt="">` : "")
      + (name || role ? `<div class="s-name">` + (name ? `<div class="s-nm">${esc(name)}</div>` : "")
        + (role ? `<div class="s-role">${esc(role)}</div>` : "") + `</div>` : "") + `</div>` : "") +
    (s.emoji ? `<div class="s-emoji">${esc(s.emoji)}</div>` : "") +
    (s.text ? `<div class="s-text" style="font-weight:${f.w}">${esc(s.text)}</div>` : "") +
    (s.sub ? `<div class="s-sub">${esc(s.sub)}</div>` : "") +
    (metaText ? `<div class="s-meta">${esc(metaText)}</div>` : "");
  if (animate && !first) {
    el.classList.remove("animate"); void el.offsetWidth; el.classList.add("animate");
    clearTimeout(el._animT); el._animT = setTimeout(() => el.classList.remove("animate"), 700);
  }
}

/** Shrinks a picture file in the browser. fit = [max width, max height]; returns a data URL under maxChars. */
export function shrinkPicture(file, { fit = [1920, 1200], type = "image/jpeg", maxChars = 850000 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("not a picture")); };
    img.onload = () => {
      URL.revokeObjectURL(url);
      let [w, h] = [img.naturalWidth, img.naturalHeight];
      let scale = Math.min(1, fit[0] / w, fit[1] / h);
      const c = document.createElement("canvas"), g = c.getContext("2d");
      for (let tries = 0; tries < 8; tries++) {
        c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
        g.clearRect(0, 0, c.width, c.height);
        if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(img, 0, 0, c.width, c.height);
        for (const q of type === "image/jpeg" ? [0.85, 0.75, 0.65] : [1]) {
          const out = c.toDataURL(type, q);
          if (out.length <= maxChars) { resolve(out); return; }
        }
        scale *= 0.8;
      }
      reject(new Error("too big"));
    };
    img.src = url;
  });
}

export async function hashPin(p) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("office-door-sign:" + p));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

/* ---------- Scheduled statuses ----------
   settings.schedules = [{ id, statusId, type: "daily" | "dates", start, end, days }]
   daily: start/end "HH:MM", days = [0..6] (Sunday = 0); end at or before start runs past midnight.
   dates: start/end "YYYY-MM-DD", whole days, both included. */

function atTime(day, hhmm) {
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  const d = new Date(day); d.setHours(h || 0, m || 0, 0, 0); return d;
}
function atDate(ymd, addDays = 0) {
  const [y, mo, d] = String(ymd || "").split("-").map(Number);
  if (!y || !mo || !d) return null;
  return new Date(y, mo - 1, d + addDays, 0, 0, 0, 0);
}

/** The window of this schedule that contains `now`, as {start, end} Dates, or null. */
export function activeWindow(sc, now = new Date()) {
  if (!sc || !sc.start || !sc.end) return null;
  if (sc.type === "dates") {
    const start = atDate(sc.start), end = atDate(sc.end, 1);
    return start && end && now >= start && now < end ? { start, end } : null;
  }
  const days = Array.isArray(sc.days) && sc.days.length ? sc.days : [0, 1, 2, 3, 4, 5, 6];
  for (const back of [0, 1]) {          // today's window, or last night's if it runs past midnight
    const day = new Date(now); day.setDate(day.getDate() - back);
    if (!days.includes(day.getDay())) continue;
    const start = atTime(day, sc.start);
    let end = atTime(day, sc.end);
    if (end <= start) end.setDate(end.getDate() + 1);
    if (now >= start && now < end) return { start, end };
  }
  return null;
}

/** The scheduled status showing right now, if any: {schedule, status, start, end}.
    Date ranges beat daily times; otherwise the window that started last wins. */
export function activeSchedule(schedules, statuses, now = new Date()) {
  let best = null;
  for (const sc of Array.isArray(schedules) ? schedules : []) {
    const status = (statuses || []).find(p => p && p.id === sc.statusId);
    if (!status) continue;
    const w = activeWindow(sc, now);
    if (!w) continue;
    const rank = sc.type === "dates" ? 1 : 0;
    if (!best || rank > best.rank || (rank === best.rank && w.start > best.start)) best = { schedule: sc, status, rank, ...w };
  }
  return best;
}

/** What the sign should show: the manual status, unless a schedule window started after the last manual update. */
export function effectiveStatus(current, settings, now = new Date()) {
  const act = activeSchedule(settings && settings.schedules, settings && settings.statuses, now);
  if (!act) return { status: current, scheduled: null };
  const manualAt = current && current.updatedAt ? Date.parse(current.updatedAt) : 0;
  if (manualAt && manualAt >= act.start.getTime()) return { status: current, scheduled: null };
  const { id, ...look } = act.status;
  return { status: { ...DEFAULT_STATUS, ...look, updatedAt: null }, scheduled: act };
}
