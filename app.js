// No Coincidas — juego multijugador.
// La PANTALLA (ordenador/TV) es el motor de la partida: lee respuestas, decide y publica el estado.
// Los MÓVILES solo escriben su nombre, su respuesta, sus votos y "listo".
const $ = s => document.querySelector(s);
const app = $("#app"), barR = $("#barR");
const params = new URLSearchParams(location.search);
const MOCK = params.has("mock");
const SP = params.has("fast") ? .3 : 1;
const T_ANSWER = 20000 * SP, T_VOTE = 10000 * SP, T_REVEAL = 12000 * SP, T_SPIN = 5600, T_FINAL = 5500 * SP, LIVES = 3, FINAL_LIVES = 2;

// ---------------- utilidades ----------------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]] } return a };
const vals = o => o ? Object.values(o) : [];
const store = MOCK ? sessionStorage : localStorage;
const ls = { get(k, d) { try { const v = store.getItem(k); return v == null ? d : JSON.parse(v) } catch (e) { return d } }, set(k, v) { try { store.setItem(k, JSON.stringify(v)) } catch (e) { } } };
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------------- normalizar y comparar respuestas ----------------
const ARTS = new Set(["el", "la", "los", "las", "un", "una", "unos", "unas", "lo"]);
const NUMW = { cero: 0, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintitres: 23, veintinueve: 29 };
const norm0 = s => String(s || "").toLowerCase().replace(/ñ/g, "\u0001").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\u0001/g, "ñ");
const sing = x => /\d/.test(x) ? x : x.length > 4 && x.endsWith("ces") ? x.slice(0, -3) + "z" : x.length > 4 && x.endsWith("es") ? x.slice(0, -2) : x.length > 3 && x.endsWith("s") ? x.slice(0, -1) : x;
function words(s) {
  let w = norm0(s).replace(/[^a-z0-9ñ ]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (w.length > 1 && ARTS.has(w[0])) w.shift();
  if (w.length === 1 && w[0] in NUMW) w = [String(NUMW[w[0]])];
  return w.map(sing);
}
const key = s => words(s).join("");
function lev(a, b) { if (Math.abs(a.length - b.length) > 2) return 9; let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++)c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c } return p[b.length] }
function same(a, b) { if (!a || !b) return false; if (a === b) return true; if (/\d/.test(a + b)) return false; const m = Math.min(a.length, b.length); return m >= 9 ? lev(a, b) <= 2 : m >= 5 ? lev(a, b) <= 1 : false }
function ruleOk(rule, raw) {
  const w = norm0(raw).replace(/[^a-zñ ]/g, "").trim();
  if (!w || w.includes(" ")) return false;
  return rule.split("+").every(r => {
    const [k, v = ""] = r.split(":"), alts = v.split(",");
    if (k === "end") return alts.some(x => w.length > x.length && w.endsWith(x));
    if (k === "start") return alts.some(x => w.length > x.length && w.startsWith(x));
    if (k === "has") return alts.some(x => w.includes(x));
    if (k === "len") return w.length === +v;
    if (k === "palin") return w.length >= 3 && w === [...w].reverse().join("");
    if (k === "allv") return [..."aeiou"].every(x => w.includes(x));
    if (k === "same") return w.length >= 3 && w[0] === w[w.length - 1];
    return false;
  });
}

// ---------------- banco de preguntas ----------------
const QD = window.QDATA;
const THEMES = {}; QD.themes.forEach(t => THEMES[t.k] = t);
THEMES.fin = { k: "fin", n: "FINAL", c: "#d4a017" };
function parseLine(line, theme, final) {
  const i1 = line.indexOf("|"), i2 = line.indexOf("|", i1 + 1);
  const p = +line.slice(0, i1), t = line.slice(i1 + 1, i2).trim(), a = line.slice(i2 + 1).trim();
  const q = { id: theme + ":" + t, t, p, lvl: final ? p : 0, theme };
  if (a.startsWith("~")) q.rule = a.slice(1);
  else q.groups = a.split(";").map(g => g.split("/").map(x => x.trim()).filter(Boolean)).filter(g => g.length)
    .map(g => ({ c: key(g[0]), alts: g.map(x => ({ k: key(x), s: " " + words(x).join(" ") + " " })) }));
  return q;
}
const BANK = {}; QD.themes.forEach(t => BANK[t.k] = t.q.trim().split("\n").map(l => l.trim()).filter(Boolean).map(l => parseLine(l, t.k)));
const FINALQ = QD.final.trim().split("\n").map(l => l.trim()).filter(Boolean).map(l => parseLine(l, "fin", true));
const QBYID = {}; [...Object.values(BANK).flat(), ...FINALQ].forEach(q => QBYID[q.id] = q);
function check(q, raw) {
  raw = String(raw || "").trim();
  if (!raw) return { st: "blank" };
  const k = key(raw);
  if (q.rule) return ruleOk(q.rule, raw) ? { st: "ok", c: k } : { st: "bad", c: k };
  const sp = " " + words(raw).join(" ") + " ";
  for (const g of q.groups) for (const a of g.alts)
    if (same(k, a.k) || (a.k.length >= 4 && sp.includes(a.s))) return { st: "ok", c: g.c };
  return { st: "doubt", c: k };
}

// ---------------- iconos de temática ----------------
const GLYPH = {
  nat: '<path d="M17 45c2-17 13-27 31-28-1 18-11 29-28 30" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M16 49c8-10 16-17 26-24" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>',
  dep: '<circle cx="32" cy="32" r="16" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4"/><path d="M16.5 28c9 1 22 8 26 18M26 16.8c1 9 7 22 20 25M24 47c3-7 10-12 23-12" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>',
  geo: '<circle cx="32" cy="32" r="16" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4"/><ellipse cx="32" cy="32" rx="7" ry="16" stroke="#fff" stroke-width="3" fill="none"/><path d="M16 32h32M18.5 24h27M18.5 40h27" stroke="#fff" stroke-width="3"/>',
  cie: '<path d="M26 14h12M28 15v13L17 46a3 3 0 0 0 3 4h24a3 3 0 0 0 3-4L36 28V15" stroke="#fff" stroke-width="4" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path d="M21.5 40h21l3 6.5a2 2 0 0 1-2 2.5H20.5a2 2 0 0 1-2-2.5z" fill="#fff" fill-opacity=".5"/><circle cx="31" cy="35" r="2.5" fill="#fff"/>',
  ocio: '<path d="M26 44V18l20-5v26" stroke="#fff" stroke-width="4" fill="none" stroke-linejoin="round"/><ellipse cx="21" cy="44" rx="6" ry="5" fill="#fff"/><ellipse cx="41" cy="39" rx="6" ry="5" fill="#fff"/><path d="M26 25l20-5" stroke="#fff" stroke-width="4"/>',
  len: '<path d="M14 20a6 6 0 0 1 6-6h24a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6H28l-9 8v-8a6 6 0 0 1-5-6z" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M22 24h20M22 32h13" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  fin: '<path d="M14 44l-3-22 11 9 10-15 10 15 11-9-3 22z" fill="#fff" fill-opacity=".35" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M15 50h34" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
};
const tile = (k, s = 56) => `<span class="tile" style="width:${s}px;height:${s}px;background:${THEMES[k].c}"><svg viewBox="0 0 64 64" aria-hidden="true">${GLYPH[k]}</svg></span>`;
const HP = '<path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.5 1.2 5.3 3.1 1.8-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/>';
const hearts = (l, max, lose) => `<span class="hearts" aria-label="${l} vidas">${Array.from({ length: max }, (_, i) => `<svg viewBox="0 0 24 24" class="${lose && i === l ? "lose" : i >= l ? "off" : ""}">${HP}</svg>`).join("")}</span>`;
const GC = ["#1f6feb", "#7048e8", "#0f9d9a", "#e8590c", "#c2185b", "#2f9e5b", "#6d4c41", "#5c6bc0"];

// ---------------- sonido (sutil, sin música) ----------------
const SND = { ctx: null, on: ls.get("nc.snd", true) };
function unlock() { try { if (!SND.ctx) SND.ctx = new (window.AudioContext || window.webkitAudioContext)(); SND.ctx.resume?.() } catch (e) { } }
function tone(f, d, { type = "sine", v = .05, at = 0, to } = {}) {
  const c = SND.ctx; if (!c || !SND.on) return;
  const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + .05);
}
const sfx = {
  tick: () => tone(1250, .035, { v: .025 }),
  send: () => { tone(540, .07, { v: .04 }); tone(810, .09, { v: .035, at: .05 }) },
  join: () => { tone(660, .08, { v: .03 }); tone(880, .1, { v: .03, at: .07 }) },
  flip: () => tone(880, .03, { v: .02 }),
  ok: () => { tone(660, .12, { v: .04 }); tone(990, .2, { v: .035, at: .09 }) },
  lose: () => tone(330, .35, { type: "triangle", v: .06, to: 165 }),
  out: () => { tone(280, .3, { type: "triangle", v: .06, to: 140 }); tone(190, .5, { type: "triangle", v: .05, at: .22, to: 95 }) },
  spin: () => { for (let i = 0; i < 16; i++) tone(1000, .02, { v: .02, at: (i * i) * .017 }) },
  vote: () => { tone(740, .07, { v: .035 }); tone(740, .07, { v: .035, at: .12 }) },
  q: () => tone(520, .18, { v: .035, to: 780 }),
  final: () => { tone(196, 1.2, { v: .05 }); tone(294, 1.2, { v: .03, at: .18 }) },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .55, { v: .045, at: i * .12 }))
};
const SPK = on => on ? '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>' : '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
function soundBtn() { return `<button class="ghost sm snd" id="snd" style="color:#fff" aria-label="${SND.on ? "Quitar sonido" : "Poner sonido"}" aria-pressed="${SND.on}">${SPK(SND.on)}</button>` }
// ---------------- iconos de jugador (15) ----------------
const AV = [
  { c: "#f59f00", g: '<circle cx="24" cy="24" r="8" fill="#fff"/><path d="M24 7v5M24 36v5M7 24h5M36 24h5M12 12l3.5 3.5M32.5 32.5L36 36M36 12l-3.5 3.5M15.5 32.5L12 36" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>' },
  { c: "#5f3dc4", g: '<path d="M30 9a15 15 0 1 0 9 23A12 12 0 0 1 30 9z" fill="#fff"/>' },
  { c: "#e8590c", g: '<path d="M24 7l5 10.6 11.6 1.3-8.7 7.8 2.4 11.5L24 32.4l-10.3 5.8 2.4-11.5-8.7-7.8 11.6-1.3z" fill="#fff"/>' },
  { c: "#212529", g: '<path d="M28 5L12 27h10l-4 16 17-23H25z" fill="#ffd23f"/>' },
  { c: "#d6336c", g: '<path d="M24 40s-12-7-15-14.5C6.8 20 10 13.5 16 13.5c3.4 0 5.6 2 8 5 2.4-3 4.6-5 8-5 6 0 9.2 6.5 7 12C36 33 24 40 24 40z" fill="#fff"/>' },
  { c: "#1864ab", g: '<path d="M24 6c6 5 8 12 8 20l-3 6H19l-3-6c0-8 2-15 8-20z" fill="#fff"/><circle cx="24" cy="20" r="3.5" fill="currentColor"/><path d="M16 25l-5 8 7-1zM32 25l5 8-7-1zM21 35l3 7 3-7z" fill="#ffd23f"/>' },
  { c: "#74b816", g: '<g fill="#fff"><circle cx="24" cy="14" r="6"/><circle cx="33.5" cy="21" r="6"/><circle cx="30" cy="32" r="6"/><circle cx="18" cy="32" r="6"/><circle cx="14.5" cy="21" r="6"/></g><circle cx="24" cy="24" r="5" fill="#ffd23f"/>' },
  { c: "#2b8a3e", g: '<rect x="20" y="9" width="8" height="31" rx="4" fill="#fff"/><path d="M20 28h-3a3 3 0 0 1-3-3v-7M28 23h3a3 3 0 0 0 3-3v-5" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M13 41h22" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' },
  { c: "#c92a2a", g: '<path d="M24 41L9 13c10-5 20-5 30 0z" fill="#fff"/><path d="M9 13c10-5 20-5 30 0" stroke="#ffd23f" stroke-width="4" fill="none" stroke-linecap="round"/><g fill="currentColor"><circle cx="20" cy="20" r="2.6"/><circle cx="28" cy="23" r="2.6"/><circle cx="24" cy="31" r="2.4"/></g>' },
  { c: "#8d5524", g: '<circle cx="24" cy="24" r="15" fill="#fff"/><path d="M24 17l6 4.5-2.3 7h-7.4L18 21.5z" fill="currentColor"/><path d="M24 17V9.5M30 21.5l7-2.5M27.7 28.5l4.3 6M20.3 28.5L16 34.5M18 21.5L11 19" stroke="currentColor" stroke-width="2"/>' },
  { c: "#9c36b5", g: '<path d="M20 34V13l16-4v21" stroke="#fff" stroke-width="3.5" fill="none" stroke-linejoin="round"/><ellipse cx="15.5" cy="34" rx="5.5" ry="4.5" fill="#fff"/><ellipse cx="31.5" cy="30" rx="5.5" ry="4.5" fill="#fff"/>' },
  { c: "#0ca678", g: '<path d="M14 12h20l7 9-17 20L7 21z" fill="#fff"/><path d="M7 21h34M18 12l-3 9 9 20 9-20-3-9" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>' },
  { c: "#339af0", g: '<path d="M7 24c6-9 18-11 26-2l7-6v16l-7-6c-8 9-20 7-26-2z" fill="#fff"/><circle cx="15" cy="22" r="2.2" fill="currentColor"/>' },
  { c: "#b08900", g: '<path d="M10 34l-2-18 9 7 7-11 7 11 9-7-2 18z" fill="#fff"/><path d="M10 39h28" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>' },
  { c: "#868e96", g: '<path d="M12 40V22a12 12 0 0 1 24 0v18l-4-3-4 3-4-3-4 3-4-3z" fill="#fff"/><circle cx="19.5" cy="22" r="2.6" fill="currentColor"/><circle cx="28.5" cy="22" r="2.6" fill="currentColor"/>' }
];
const av = (i, s = 30) => { const a = AV[(+i || 0) % AV.length]; return `<span class="av" style="width:${s}px;height:${s}px;background:${a.c};color:${a.c}"><svg viewBox="0 0 48 48" aria-hidden="true">${a.g}</svg></span>` };
const avOf = id => (H.G?.roster?.[id]?.a) ?? H.room.players?.[id]?.a ?? 0;


// ---------------- red: Firebase o simulación local ----------------
async function makeNet() {
  if (MOCK) return mockNet();
  const cfg = window.FIREBASE_CONFIG || {};
  if (!cfg.apiKey || cfg.apiKey.startsWith("PEGA")) return null;
  const V = "10.12.2";
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const D = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
  const db = D.getDatabase(initializeApp(cfg));
  const clean = v => v === undefined ? null : JSON.parse(JSON.stringify(v));
  return {
    set: (p, v) => D.set(D.ref(db, p), clean(v)),
    update: (p, v) => D.update(D.ref(db, p), clean(v)),
    on: (p, cb) => D.onValue(D.ref(db, p), s => cb(s.val())),
    get: async p => (await D.get(D.ref(db, p))).val(),
    remove: p => D.remove(D.ref(db, p))
  };
}
function mockNet() {
  let tree = {}; const subs = []; const bc = new BroadcastChannel("nc-mock");
  const parts = p => p.split("/").filter(Boolean);
  const getP = p => parts(p).reduce((o, k) => o == null ? undefined : o[k], tree);
  function setP(p, v) { const ps = parts(p); let o = tree; ps.slice(0, -1).forEach(k => { if (typeof o[k] !== "object" || o[k] == null) o[k] = {}; o = o[k] }); const last = ps[ps.length - 1]; if (v == null) delete o[last]; else o[last] = JSON.parse(JSON.stringify(v)) }
  const emit = () => subs.forEach(s => s.cb(JSON.parse(JSON.stringify(getP(s.p) ?? null))));
  function apply(m) { if (m.op === "set") setP(m.p, m.v); if (m.op === "update") Object.entries(m.v).forEach(([k, v]) => setP(m.p + "/" + k, v)); if (m.op === "remove") setP(m.p, null); if (m.op === "sync" && !Object.keys(tree).length) tree = m.tree; emit() }
  bc.onmessage = e => { const m = e.data; if (m.op === "hello") { if (Object.keys(tree).length) bc.postMessage({ op: "sync", tree }) } else apply(m) };
  bc.postMessage({ op: "hello" });
  const send = m => { apply(m); bc.postMessage(m) };
  return {
    set: async (p, v) => send({ op: "set", p, v }), update: async (p, v) => send({ op: "update", p, v }), remove: async p => send({ op: "remove", p }),
    on: (p, cb) => { subs.push({ p, cb }); setTimeout(() => cb(JSON.parse(JSON.stringify(getP(p) ?? null))), 0) },
    get: async p => { await new Promise(r => setTimeout(r, 150)); return JSON.parse(JSON.stringify(getP(p) ?? null)) }
  };
}
let net = null;

// ================= PANTALLA (motor) =================
const H = { code: null, room: {}, G: null, q: null, closing: false, used: new Set(ls.get("nc.used", [])), bag: [], lastSec: -1, renderedSeq: -1 };
const R = p => `rooms/${H.code}/${p}`;
const roster = () => H.G.roster || {};
const ids = () => Object.keys(roster());
const aliveIds = () => ids().filter(id => roster()[id].l > 0);
const nameOf = id => roster()[id]?.n || H.room.players?.[id]?.n || "?";

async function createRoom() {
  unlock();
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code;
  for (let i = 0; i < 6; i++) { code = Array.from({ length: 4 }, () => L[Math.random() * L.length | 0]).join(""); const m = await net.get(`rooms/${code}/meta`); if (!m || Date.now() - m.created > 6 * 3600e3) break }
  H.code = code;
  H.G = { phase: "lobby", seq: 1, perTheme: ls.get("nc.per", 3), roster: {}, round: 0 };
  await net.set(`rooms/${code}`, { meta: { created: Date.now() } });
  await publish();
  net.on(`rooms/${code}`, r => { H.room = r || {}; onRoom() });
  setInterval(tick, 200);
  renderScreen(true);
}
async function publish() {
  const G = H.G, s = { ...G, t: G.dl ? Math.max(0, G.dl - Date.now()) : 0 };
  delete s.dl;
  await net.set(R("state"), s);
}
function phase(ph, ms) { const G = H.G; G.phase = ph; G.seq++; G.dl = ms ? Date.now() + ms : 0; H.closing = false; H.lastSec = -1; publish(); renderScreen(true) }
function close(fn, delay = 600) { if (H.closing) return; H.closing = true; setTimeout(fn, delay) }

function onRoom() {
  const G = H.G; if (!G) return;
  const players = H.room.players || {};
  if (G.phase !== "lobby") {
    let added = false;
    for (const [id, p] of Object.entries(players)) if (!roster()[id]) { G.roster[id] = { n: p.n, a: p.a || 0, l: 0, late: true, gs: 0 }; added = true }
    if (added) publish();
  }
  const rnd = G.round, all = ids();
  if (G.phase === "q") { const a = H.room.ans?.[rnd] || {}; if (all.length && all.every(id => a[id] != null)) close(judge) }
  if (G.phase === "vote") { const v = H.room.votes?.[rnd] || {}; if (G.doubts.every(d => d.v.every(id => v[d.pid]?.[id] != null))) close(resolve, 400) }
  if (G.phase === "reveal") { const r = H.room.ready?.[rnd] || {}; if (all.length && all.every(id => r[id])) close(next, 300) }
  renderScreen(false);
}
function tick() {
  const G = H.G; if (!G || !G.dl) return;
  const left = G.dl - Date.now(), sec = Math.ceil(left / 1000);
  const bar = $("#tbar"), num = $("#tnum");
  if (bar) bar.style.transform = `scaleX(${Math.max(0, left / (G.phase === "vote" ? T_VOTE : G.phase === "reveal" ? T_REVEAL : T_ANSWER))})`;
  if (num) num.textContent = Math.max(0, sec);
  if (G.phase === "q" && sec <= 5 && sec > 0 && sec !== H.lastSec) { H.lastSec = sec; sfx.tick() }
  if (left <= 0 && !H.closing) {
    H.closing = true;
    ({ spin: ask, q: judge, vote: resolve, reveal: next, final: ask })[G.phase]?.();
  }
}

function startGame() {
  const players = H.room.players || {}, G = H.G;
  const list = Object.entries(players);
  if (list.length < 2) return;
  unlock(); sfx.q();
  G.roster = {}; list.forEach(([id, p]) => G.roster[id] = { n: p.n, a: p.a || 0, l: LIVES, gs: 0 });
  G.gid = uid();
  Object.assign(G, { round: 0, final: false, fround: 0, winner: null, pending: false, msg: "", res: null, doubts: [], block: 0 });
  net.remove(R("ans")); net.remove(R("votes")); net.remove(R("ready"));
  if (list.length === 2) startFinal(); else spin();
}
function spin() {
  const G = H.G;
  if (!H.bag.length) H.bag = shuffle(Object.keys(BANK));
  const th = H.bag.pop(), idx = QD.themes.findIndex(t => t.k === th);
  G.theme = th; G.block = 0;
  G.spinTo = 360 * 6 - (idx * 60 + 30) + (Math.random() * 30 - 15);
  phase("spin", T_SPIN);
}
function pickQ() {
  const G = H.G;
  if (G.final) {
    const lvl = Math.min(3, 1 + Math.floor(G.fround / 2));
    let pool = FINALQ.filter(q => !H.used.has(q.id));
    if (!pool.length) { FINALQ.forEach(q => H.used.delete(q.id)); pool = FINALQ.slice() }
    const byL = pool.filter(q => q.lvl === lvl);
    return shuffle(byL.length ? byL : pool)[0];
  }
  const n = aliveIds().length, lo = n + 1, hi = n * 2 + 1, mid = (lo + hi) / 2;
  let pool = BANK[G.theme].filter(q => !H.used.has(q.id));
  if (!pool.length) { BANK[G.theme].forEach(q => H.used.delete(q.id)); pool = BANK[G.theme].slice() }
  const ok = pool.filter(q => q.p >= lo && q.p <= hi);
  return ok.length ? shuffle(ok)[0] : pool.sort((a, b) => Math.abs(a.p - mid) - Math.abs(b.p - mid))[0];
}
function ask() {
  const G = H.G, q = pickQ();
  H.q = q; H.used.add(q.id); ls.set("nc.used", [...H.used]);
  G.round++; if (G.final) G.fround++;
  G.q = { id: q.id, t: q.t, p: q.p, theme: G.final ? "fin" : G.theme, lvl: q.lvl };
  G.res = null; G.doubts = []; G.msg = "";
  sfx.q();
  phase("q", T_ANSWER);
}
function judge() {
  const G = H.G, a = H.room.ans?.[G.round] || {};
  const res = {};
  ids().forEach(id => { const raw = String(a[id] ?? "").slice(0, 60); res[id] = { a: raw, ...check(H.q, raw) } });
  G.res = res;
  const alive = aliveIds();
  // respuestas dudosas iguales se votan juntas
  const groups = [];
  alive.filter(id => res[id].st === "doubt").forEach(id => {
    let g = groups.find(d => same(d.c, res[id].c));
    if (!g) groups.push(g = { c: res[id].c, a: res[id].a, pids: [] });
    g.pids.push(id);
  });
  const doubts = groups.map((d, i) => {
    let v = ids().filter(x => !d.pids.includes(x));
    if (G.final) { const juror = v.filter(x => roster()[x].l <= 0); v = juror.length ? juror : v }
    return { pid: "d" + i, pids: d.pids, a: d.a, c: d.c, v };
  });
  ids().filter(id => !alive.includes(id) && res[id].st === "doubt").forEach(id => res[id].st = "unk");
  G.doubts = doubts;
  if (doubts.some(d => d.v.length)) { sfx.vote(); phase("vote", T_VOTE) }
  else { settle(doubts.map(d => [d, "ok"])); reveal() }
}
function settle(list) {
  const res = H.G.res;
  list.forEach(([d, st]) => {
    d.pids.forEach(id => res[id].st = st);
    ids().filter(id => res[id].st === "unk" && same(res[id].c, d.c)).forEach(id => res[id].st = st);
  });
}
function resolve() {
  const G = H.G, v = H.room.votes?.[G.round] || {};
  settle(G.doubts.map(d => {
    const vs = vals(v[d.pid]); d.yes = vs.filter(x => x === 1).length; d.no = vs.filter(x => x === 0).length;
    return [d, d.no > d.yes ? "bad" : "ok"];
  }));
  reveal();
}
function reveal() {
  const G = H.G, res = G.res, alive = aliveIds(), before = {};
  ids().forEach(id => before[id] = roster()[id].l);
  // grupos de coincidencia (solo vivos y solo fuera de la final)
  const okA = alive.filter(id => res[id].st === "ok");
  let g = 0; const seen = new Set();
  if (!G.final) okA.forEach((id, i) => {
    if (seen.has(id)) return;
    const grp = [id, ...okA.slice(i + 1).filter(j => !seen.has(j) && same(res[id].c, res[j].c))];
    if (grp.length > 1) { grp.forEach(j => { seen.add(j); res[j].dup = grp.filter(x => x !== j); res[j].grp = g }); g++ }
  });
  // eliminados: ¿habrían acertado/coincidido?
  ids().filter(id => !alive.includes(id)).forEach(id => {
    const r = res[id];
    if (r.st === "ok" && !G.final) { const w = ids().filter(j => j !== id && res[j].st === "ok" && same(r.c, res[j].c)); if (w.length) r.dup = w }
    r.ghost = true; r.would = r.st === "ok" && !r.dup;
    if (r.would) roster()[id].gs = (roster()[id].gs || 0) + 1;
  });
  alive.forEach(id => { const r = res[id]; r.lost = r.st !== "ok" || !!r.dup; if (r.lost) roster()[id].l-- });
  let after = aliveIds(); const msgs = [];
  const lost = alive.filter(id => res[id].lost);
  if (!after.length) {
    alive.forEach(id => roster()[id].l = before[id] > 0 && res[id].lost ? before[id] : roster()[id].l);
    alive.forEach(id => res[id].saved = true);
    msgs.push(G.final ? "¡Los dos fallan a la vez! Recuperáis la vida y se repite." : "¡Todos caíais a la vez! Nadie queda eliminado.");
    after = aliveIds();
  } else {
    const out = alive.filter(id => roster()[id].l <= 0);
    if (out.length) msgs.push(`Eliminado${out.length > 1 ? "s" : ""}: ${out.map(nameOf).join(", ")}.`);
    if (!lost.length) msgs.push(G.final ? "¡Los dos aciertan!" : "¡Nadie ha coincidido! Todos conserváis las vidas.");
  }
  if (after.length === 1) G.winner = after[0];
  else if (!G.final && after.length === 2) G.pending = true;
  G.msg = msgs.join(" ");
  G.block++;
  phase("reveal", T_REVEAL);
  setTimeout(() => { lost.length ? (alive.some(id => roster()[id].l <= 0) ? sfx.out() : sfx.lose()) : sfx.ok() }, 900);
}
function next() {
  const G = H.G;
  if (G.winner) return endGame();
  if (G.pending) return startFinal();
  if (G.final || G.block < G.perTheme) return ask();
  spin();
}
function startFinal() {
  const G = H.G; G.final = true; G.pending = false; G.fround = 0;
  aliveIds().forEach(id => roster()[id].l = FINAL_LIVES);
  sfx.final(); phase("final", T_FINAL);
}
function endGame() { sfx.win(); phase("end", 0) }

// ---------- vistas de la pantalla ----------
function screenBar() {
  const G = H.G, n = G ? aliveIds().length : 0;
  barR.innerHTML = `${G && G.phase !== "lobby" ? `<span class="pill">Sala ${esc(H.code)}</span><span class="pill">${n} en juego</span>` : ""}${soundBtn()}`;
}
const pAns = () => H.room.ans?.[H.G.round] || {};
function liveChips() {
  const a = pAns(), r = H.room.ready?.[H.G.round] || {}, G = H.G, ph = G.phase;
  const al = aliveIds(), gh = ids().filter(id => !al.includes(id));
  const done = id => ph === "reveal" ? r[id] : a[id] != null;
  return `<div class="chips">${al.map(id => `<span class="chip ${done(id) ? "on" : ""}">${av(avOf(id), 30)}${esc(nameOf(id))}</span>`).join("")}${gh.map(id => `<span class="chip gh ${done(id) ? "on" : ""}">${av(avOf(id), 20)}${esc(nameOf(id))}</span>`).join("")}</div>`;
}
function qHead() {
  const G = H.G, th = G.final ? "fin" : G.theme;
  const sub = G.final ? `Ronda ${G.fround} · solo cuentan los fallos` : `Pregunta ${G.block + (G.phase === "reveal" ? 0 : 1)} de ${G.perTheme}`;
  return `<div class="qhead">${tile(th)}<b>${esc(THEMES[th].n)}</b><span class="muted">${sub}</span></div>`;
}
const SV = {
  lobby() {
    const url = location.origin + location.pathname + "?sala=" + H.code + (MOCK ? "&mock" : "");
    return `<div class="lobby"><div class="panel joinbox">
      <div class="muted" style="font-weight:800">Entra desde el móvil</div>
      <div id="qr"></div><div class="url">${esc(url.replace(/^https?:\/\//, ""))}</div>
      <div class="muted" style="font-weight:800">o escribe el código</div><div class="code">${esc(H.code)}</div></div>
      <div class="panel"><h2 style="font-size:34px;margin-bottom:14px">Jugadores</h2><div id="live"></div>
      <div class="row" style="margin-top:26px;justify-content:space-between">
        <div><div style="font-weight:800;margin-bottom:6px">Preguntas por temática</div><div class="step"><button class="sm" data-per="-1" aria-label="Menos">−</button><b>${H.G.perTheme}</b><button class="sm" data-per="1" aria-label="Más">+</button></div></div>
        <button class="go" id="start">Empezar partida</button></div>
      <p class="muted tiny" style="margin:14px 0 0">3 vidas · 20 s por pregunta · coincidir o fallar quita una vida · los dos últimos juegan la FINAL con 2 vidas.</p></div></div>`;
  },
  lobbyLive() {
    const ps = vals(H.room.players);
    return ps.length ? `<div class="chips">${ps.map(p => `<span class="chip">${av(p.a, 34)}${esc(p.n)}</span>`).join("")}</div><p class="muted" style="margin:10px 0 0">${ps.length} jugador${ps.length > 1 ? "es" : ""}${ps.length < 2 ? " · hacen falta al menos 2" : ""}</p>` : `<p class="muted">Esperando a que entren los jugadores…</p>`;
  },
  spin() {
    const n = QD.themes.length, cx = 200, r = 190;
    const sl = QD.themes.map((t, i) => {
      const a0 = (i * 360 / n - 90) * Math.PI / 180, a1 = ((i + 1) * 360 / n - 90) * Math.PI / 180, am = (a0 + a1) / 2;
      const x0 = cx + r * Math.cos(a0), y0 = cx + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cx + r * Math.sin(a1);
      const ix = cx + 120 * Math.cos(am) - 36, iy = cx + 120 * Math.sin(am) - 36;
      return `<path d="M${cx} ${cx}L${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}z" fill="${t.c}" stroke="#fff6e8" stroke-width="6"/><svg x="${ix}" y="${iy}" width="72" height="72" viewBox="0 0 64 64">${GLYPH[t.k]}</svg>`;
    }).join("");
    return `<div class="center"><div class="wheelwrap"><svg id="wheel" viewBox="0 0 400 400">${sl}<circle cx="200" cy="200" r="34" fill="#fff6e8"/><circle cx="200" cy="200" r="14" fill="#1d1412"/></svg><div class="pointer"></div></div>
      <h1 id="tname" class="themename hide">${esc(THEMES[H.G.theme].n)}</h1></div>`;
  },
  q() {
    const G = H.G, n = aliveIds().length, rk = Math.min(1, n / G.q.p);
    const risk = G.final ? "" : `<div class="meter">≈${G.q.p} respuestas típicas para ${n} jugadores · riesgo ${rk >= .75 ? "alto" : rk >= .45 ? "medio" : "bajo"}</div>`;
    return `<div class="panel">${qHead()}<h1 class="bigq">${esc(G.q.t)}</h1>
      <div class="timer"><i id="tbar"></i></div><div class="row" style="justify-content:space-between"><span class="tnum" id="tnum">20</span>${risk}</div>
      <div class="sub" id="live"></div></div>`;
  },
  vote() {
    const G = H.G;
    return `<div class="panel">${qHead()}<h1 class="bigq" style="font-size:clamp(30px,4vw,52px)">${esc(G.q.t)}</h1>
      <p style="font-size:22px;font-weight:800;margin:18px 0 12px">¿Valen estas respuestas? Votad en el móvil.</p><div id="live"></div>
      <div class="timer"><i id="tbar"></i></div></div>`;
  },
  voteLive() {
    const v = H.room.votes?.[H.G.round] || {};
    return `<div class="vote">${H.G.doubts.map(d => { const vs = vals(v[d.pid]); return `<div class="v"><div>«${esc(d.a)}»<small>${esc(d.pids.map(nameOf).join(", "))}</small></div><div class="vcount"><span style="color:var(--ok)">Sí ${vs.filter(x => x === 1).length}</span><span style="color:var(--heart)">No ${vs.filter(x => x === 0).length}</span></div></div>` }).join("")}</div>`;
  },
  reveal() {
    const G = H.G, res = G.res, al = ids().filter(id => !res[id]?.ghost);
    const gh = ids().filter(id => res[id]?.ghost);
    const label = r => r.saved ? "" : r.st === "blank" ? "Sin respuesta" : r.st === "bad" ? "No vale" : r.dup ? "Coincide" : "";
    const cards = al.map((id, i) => {
      const r = res[id], p = roster()[id], g = r.grp != null ? GC[r.grp % GC.length] : r.lost && !r.saved ? "#a3172b" : "";
      const max = G.final ? FINAL_LIVES : LIVES;
      return `<div class="ans ${r.lost && !r.saved ? "hit" : ""}" style="animation-delay:${i * .12}s;${g ? `--g:${g}` : ""}">${label(r) ? `<span class="tag">${label(r)}</span>` : ""}<span class="n">${av(p.a, 30)} ${esc(p.n)}</span><span class="a ${r.a ? "" : "blank"}">${r.a ? esc(r.a) : "en blanco"}</span>${hearts(p.l, max, r.lost && !r.saved)}</div>`;
    }).join("");
    const ghosts = gh.length ? `<div class="ghosts"><span class="tiny" style="font-weight:800">En segundo plano:</span>${gh.map(id => { const r = res[id]; return `<span class="gh">${av(avOf(id), 18)} ${esc(nameOf(id))}: ${r.a ? esc(r.a) : "—"} ${r.would ? "✓" : "✗"}</span>` }).join("")}</div>` : "";
    return `${G.msg ? `<div class="msg">${esc(G.msg)}</div>` : ""}<div class="panel" style="margin-bottom:16px;padding:18px 24px">${qHead()}<h2 style="font-size:clamp(24px,3vw,38px)">${esc(G.q.t)}</h2></div>
      <div class="cards">${cards}</div>${ghosts}<div class="foot"><span id="live"></span><span>Siguiente en <span id="tnum">12</span> s</span></div>`;
  },
  revealLive() {
    const r = H.room.ready?.[H.G.round] || {}; return `Listos ${ids().filter(id => r[id]).length} de ${ids().length}`;
  },
  final() {
    const al = aliveIds();
    return `<div class="final"><h1>FINAL</h1><div class="vs"><span class="vsp">${av(avOf(al[0]), 96)}${esc(nameOf(al[0]))}</span><i>contra</i><span class="vsp">${av(avOf(al[1]), 96)}${esc(nameOf(al[1]))}</span></div>
      <p style="font-size:22px;margin-top:22px">2 vidas cada uno. Ya no importa coincidir: solo pierde vida quien falle.<br>Las preguntas serán cada vez más difíciles.</p></div>`;
  },
  end() {
    const G = H.G, w = G.winner, best = ids().filter(id => id !== w).sort((a, b) => (roster()[b].gs || 0) - (roster()[a].gs || 0))[0];
    const bs = best && roster()[best].gs ? `<p class="tiny" style="font-size:17px;margin-top:6px">Mejor en segundo plano: ${esc(nameOf(best))} (${roster()[best].gs} rondas superadas)</p>` : "";
    return `<div class="spot"></div><div class="win">${TROPHY}<div class="winav">${av(avOf(w), 110)}</div><h1>${esc(nameOf(w))}</h1><p>¡Gana la partida pensando distinto a todos!</p>${bs}
      <div class="row" style="justify-content:center;margin-top:26px"><button class="go" id="again">Jugar otra vez</button><button class="ghost" id="lobby" style="color:#fff">Volver a la sala</button></div></div>`;
  }
};
const TROPHY = `<svg class="trophy" viewBox="0 0 200 220" aria-hidden="true"><defs><linearGradient id="gold" x1="0" x2="1"><stop offset="0" stop-color="#b8860b"/><stop offset=".45" stop-color="#ffe27a"/><stop offset=".6" stop-color="#ffd23f"/><stop offset="1" stop-color="#a86f00"/></linearGradient></defs>
<g class="cup"><path d="M52 20h96v40c0 34-22 58-48 58S52 94 52 60z" fill="url(#gold)"/><path d="M52 34H28c0 30 14 44 34 46M148 34h24c0 30-14 44-34 46" stroke="url(#gold)" stroke-width="10" fill="none"/><path d="M70 30h12v36c0 12 4 22 10 28-14-4-22-16-22-30z" fill="#fff" fill-opacity=".35"/></g>
<rect x="88" y="116" width="24" height="34" fill="url(#gold)"/><path d="M60 150h80l10 30H50z" fill="url(#gold)"/><rect x="40" y="180" width="120" height="22" rx="6" fill="#3a2a1a"/></svg>`;

function renderScreen(full) {
  const G = H.G; if (!G) return;
  document.body.classList.toggle("night", G.phase === "final" || G.phase === "end" || (G.final && G.phase !== "lobby"));
  if (full || H.renderedSeq !== G.seq) {
    H.renderedSeq = G.seq;
    screenBar();
    app.innerHTML = SV[G.phase]();
    if (G.phase === "lobby") { const el = $("#qr"); if (el && window.QRCode) new QRCode(el, { text: location.origin + location.pathname + "?sala=" + H.code + (MOCK ? "&mock" : ""), width: 220, height: 220 }); else if (el) el.remove() }
    if (G.phase === "spin") { sfx.spin(); requestAnimationFrame(() => requestAnimationFrame(() => { const w = $("#wheel"); if (w) w.style.transform = `rotate(${G.spinTo}deg)` })); setTimeout(() => $("#tname")?.classList.remove("hide"), 4800) }
    if (G.phase === "reveal") ids().forEach((_, i) => setTimeout(sfx.flip, i * 120));
    if (G.phase === "end") confetti(true); else confetti(false);
  }
  const live = $("#live"); if (!live) return;
  live.innerHTML = G.phase === "lobby" ? SV.lobbyLive() : G.phase === "vote" ? SV.voteLive() : G.phase === "reveal" ? SV.revealLive() : liveChips();
}

// ---------- confeti ----------
let CF = null;
function confetti(on) {
  const cv = $("#confetti");
  if (!on) { if (CF) { cancelAnimationFrame(CF.raf); CF = null } cv.classList.add("hide"); return }
  if (CF || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  cv.classList.remove("hide");
  const ctx = cv.getContext("2d"), cols = [...QD.themes.map(t => t.c), "#ffd23f", "#fff6e8"];
  const fit = () => { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio }; fit(); addEventListener("resize", fit);
  const mk = (burst) => ({ x: burst ? cv.width / 2 + (Math.random() - .5) * cv.width * .3 : Math.random() * cv.width, y: burst ? cv.height * .45 : -20, vx: burst ? (Math.random() - .5) * 26 : (Math.random() - .5) * 2, vy: burst ? -Math.random() * 26 - 8 : Math.random() * 3 + 2, s: (Math.random() * 8 + 6) * devicePixelRatio, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: cols[Math.random() * cols.length | 0] });
  CF = { p: [], t0: performance.now() };
  setTimeout(() => { if (CF) for (let i = 0; i < 220; i++) CF.p.push(mk(true)) }, 1300);
  const loop = t => {
    if (!CF) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (t - CF.t0 > 1300 && CF.p.length < 260) CF.p.push(mk(false));
    CF.p.forEach(p => { p.vy += .35 * devicePixelRatio * .5; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore() });
    CF.p = CF.p.filter(p => p.y < cv.height + 40);
    CF.raf = requestAnimationFrame(loop);
  };
  CF.raf = requestAnimationFrame(loop);
}

// ================= MÓVIL (jugador) =================
const P = { av: ls.get("nc.av", Math.random() * 15 | 0), code: null, pid: null, name: "", s: null, seqShown: -1, recv: 0, sent: {}, voted: {}, ready: {}, lastSec: -1, sounded: {} };
async function join(code, name) {
  unlock();
  code = code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); name = name.trim().slice(0, 16);
  const err = m => { const e = $("#jerr"); if (e) e.textContent = m };
  if (code.length !== 4) return err("El código tiene 4 letras.");
  if (!name) return err("Escribe tu nombre.");
  const meta = await net.get(`rooms/${code}/meta`);
  if (!meta) return err("No existe ninguna sala con ese código.");
  const ps = await net.get(`rooms/${code}/players`) || {};
  let pid = ls.get("nc.pid." + code, null);
  if (!pid || !ps[pid]) {
    pid = pid || uid();
    let n = name, i = 2; const taken = new Set(Object.entries(ps).filter(([k]) => k !== pid).map(([, p]) => p.n.toLowerCase()));
    while (taken.has(n.toLowerCase())) n = name + " " + i++;
    name = n;
  } else name = ps[pid].n;
  ls.set("nc.pid." + code, pid); ls.set("nc.name", name);
  Object.assign(P, { code, pid, name });
  await net.set(`rooms/${code}/players/${pid}`, { n: name, a: P.av, t: Date.now() });
  sfx.join();
  net.on(`rooms/${code}/state`, s => { P.s = s; P.recv = Date.now(); renderPhone() });
  setInterval(phoneTick, 200);
}
const PR = p => `rooms/${P.code}/${p}`;
const rk = s => s.gid + ":" + s.round;
function phoneTick() {
  const s = P.s; if (!s || !s.t) return;
  const left = P.recv + s.t - Date.now(), sec = Math.ceil(left / 1000);
  const total = s.phase === "vote" ? T_VOTE : s.phase === "reveal" ? T_REVEAL : T_ANSWER;
  const bar = $("#tbar"); if (bar) bar.style.transform = `scaleX(${Math.max(0, left / total)})`;
  const num = $("#tnum"); if (num) num.textContent = Math.max(0, sec);
  if (s.phase === "q" && sec <= 3 && sec > 0 && sec !== P.lastSec && P.sent[rk(s)] == null) { P.lastSec = sec; sfx.tick() }
  if (s.phase === "q" && left <= 0) { const f = $("#af"); if (f) { f.querySelector("button").disabled = true } }
}
function phoneHead() {
  const s = P.s, me = s?.roster?.[P.pid];
  const max = s?.final && me && me.l > 0 ? FINAL_LIVES : LIVES;
  barR.innerHTML = `${soundBtn()}`;
  return `<div class="me"><span class="row" style="gap:8px">${av(P.av, 34)}${esc(P.name)}</span>${me && !me.late && (me.l > 0) ? hearts(me.l, max) : me ? `<span class="pill">Eliminado</span>` : ""}</div>`;
}
function renderPhone(force) {
  const s = P.s; if (!s) return;
  const key = s.seq + ":" + s.phase;
  const live = $("#plive");
  if (!force && P.seqShown === key && live) { live.innerHTML = phoneLive(); return }
  const input = $("#ai"), keep = input ? input.value : null;
  P.seqShown = key; P.lastSec = -1;
  const me = s.roster?.[P.pid], ghost = me && me.l <= 0;
  document.body.classList.toggle("night", !!s.final && s.phase !== "lobby");
  let h = phoneHead();
  if (ghost && !["lobby", "end"].includes(s.phase)) h += `<div class="ghostbar">${me.late ? "Has llegado con la partida empezada: juegas" : "Estás eliminado, pero sigues jugando"} en segundo plano. Tus respuestas no afectan a nadie.</div>`;
  h += PV[s.phase] ? PV[s.phase](s, me) : "";
  app.innerHTML = `<div class="ph">${h}<div id="plive"></div></div>`;
  $("#plive").innerHTML = phoneLive();
  if (keep != null && $("#ai")) $("#ai").value = keep;
  if ($("#ai") && document.activeElement !== $("#ai")) $("#ai").focus();
  const snd = P.sounded[key] ? null : (P.sounded[key] = 1, s.phase);
  if (snd === "q") sfx.q(); if (snd === "final") sfx.final(); if (snd === "vote" && s.doubts?.some(d => d.v.includes(P.pid))) sfx.vote();
  if (snd === "reveal" && me) { const r = s.res?.[P.pid]; setTimeout(() => r?.ghost ? (r.would ? sfx.ok() : sfx.lose()) : r?.lost && !r.saved ? (me.l <= 0 ? sfx.out() : sfx.lose()) : sfx.ok(), 500) }
  if (snd === "end" && s.winner === P.pid) { sfx.win(); confetti(true) } else if (s.phase !== "end") confetti(false);
}
function phoneLive() { return "" }
const PV = {
  lobby: () => `<div class="panel center"><div class="state">¡Estás dentro!</div><p class="muted">Mira la pantalla grande. La partida empieza en cuanto alguien pulse «Empezar».</p></div>`,
  spin: s => `<div class="panel center"><p class="muted" style="font-weight:800;margin:0">La ruleta elige temática…</p><div style="margin:18px auto">${tile(s.theme, 110)}</div><div class="state">${esc(THEMES[s.theme].n)}</div></div>`,
  final: (s, me) => `<div class="final" style="padding:4vh 0"><h1 style="font-size:96px">FINAL</h1><p style="font-size:19px">${me && me.l > 0 ? "¡Estás en la final! 2 vidas. Ya no importa coincidir: solo pierdes vida si fallas." : "Eres jurado: votarás las respuestas dudosas de los finalistas."}</p></div>`,
  q: (s, me) => {
    const mine = P.sent[rk(s)];
    const head = `<div class="panel"><div class="row" style="gap:10px;margin-bottom:10px">${tile(s.q.theme, 40)}<b>${esc(THEMES[s.q.theme].n)}</b></div><h1 class="phq">${esc(s.q.t)}</h1><div class="timer"><i id="tbar"></i></div>`;
    if (mine != null) return head + `<div class="state" style="margin-top:14px">Enviada</div><p class="center" style="font-size:22px;font-weight:800;margin:0">«${esc(mine || "en blanco")}»</p><p class="muted center">Espera a que respondan los demás.</p></div>`;
    return head + `<form id="af"><input id="ai" type="text" maxlength="40" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="Algo que nadie más diga"><button class="go" style="width:100%;margin-top:12px">Enviar</button></form></div>`;
  },
  vote: (s, me) => {
    const mine = s.doubts.filter(d => d.v.includes(P.pid));
    const own = s.doubts.find(d => (d.pids || []).includes(P.pid));
    let h = `<div class="panel"><p class="muted" style="margin:0 0 4px;font-weight:800">${esc(s.q.t)}</p><div class="state" style="text-align:left">¿Es válida?</div>`;
    if (own) h += `<p style="font-weight:800">Tu respuesta «${esc(own.a)}» no está en la lista: la están votando los demás.${own.pids.length > 1 ? " (También la dijo alguien más.)" : ""}</p>`;
    h += mine.map(d => { const v = P.voted[rk(s) + ":" + d.pid]; return `<div style="margin-top:16px"><div style="font:800 26px 'Baloo 2'">«${esc(d.a)}»</div>${v != null ? `<p class="muted" style="margin:6px 0 0">Has votado ${v ? "sí" : "no"}.</p>` : `<div class="vbtn"><button class="yes" data-v="1" data-p="${d.pid}">Sí vale</button><button class="no" data-v="0" data-p="${d.pid}">No vale</button></div>`}</div>` }).join("");
    if (!mine.length && !own) h += `<p class="muted">Los demás están votando unas respuestas dudosas.</p>`;
    return h + `<div class="timer"><i id="tbar"></i></div></div>`;
  },
  reveal: (s, me) => {
    const r = s.res?.[P.pid]; if (!r || !me) return `<div class="panel center"><div class="state">Mira la pantalla</div></div>`;
    const names = l => (l || []).map(id => s.roster[id]?.n).filter(Boolean).join(", ");
    let cls, title, txt;
    if (r.ghost) { cls = "ghost"; title = r.would ? "Habrías superado la ronda" : "Habrías caído"; txt = r.st === "blank" ? "No respondiste a tiempo." : r.st === "bad" ? "Tu respuesta no habría valido." : r.st === "unk" ? "Tu respuesta no está en la lista (no se votó)." : r.dup ? `Habrías coincidido con ${esc(names(r.dup))}.` : "Nadie dijo lo mismo que tú."; txt += ` Rondas superadas en segundo plano: ${me.gs || 0}.` }
    else if (r.saved) { cls = "good"; title = "¡Salvado!"; txt = esc(s.msg) }
    else if (!r.lost) { cls = "good"; title = "¡Superada!"; txt = s.final ? "Respuesta correcta." : "Nadie dijo lo mismo que tú." }
    else { cls = "bad"; title = me.l <= 0 ? "Sin vidas" : "−1 vida"; txt = r.st === "blank" ? "No respondiste a tiempo." : r.st === "bad" ? "Tu respuesta no es válida." : `Coincidiste con ${esc(names(r.dup))}.`; if (me.l <= 0) txt += " Sigues jugando en segundo plano." }
    const rd = P.ready[rk(s)];
    return `<div class="res ${cls}"><div class="disp">${title}</div><p>${txt}</p></div>
      <button class="go" id="ready" style="width:100%;margin-top:16px" ${rd ? "disabled" : ""}>${rd ? "Esperando a los demás…" : "Listo"}</button>
      <p class="muted center tiny" style="color:#fff;opacity:.8">La siguiente pregunta sale cuando todos estéis listos o en <span id="tnum">12</span> s.</p>`;
  },
  end: (s, me) => s.winner === P.pid
    ? `<div class="win">${TROPHY}<div class="winav">${av(P.av, 90)}</div><h1 style="font-size:64px">¡Has ganado!</h1></div>`
    : `<div class="panel center"><div class="state">Gana ${esc(s.roster[s.winner]?.n || "")}</div><p class="muted">${me?.gs ? `Superaste ${me.gs} rondas en segundo plano.` : "¡La próxima es tuya!"}</p></div>`
};

// ================= INICIO =================
function home(msg) {
  const code = (params.get("sala") || "").toUpperCase();
  barR.innerHTML = "";
  app.innerHTML = `<div class="hero"><h1>No coincidas</h1><p>Responde algo que encaje… y que nadie más diga. Cada uno juega desde su móvil.</p></div>
  <div class="home">
    <form class="panel" id="jf"><h2>Unirme a una partida</h2>
      <label for="jc" style="font-weight:800">Código de la sala</label><input id="jc" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code)}" placeholder="ABCD" style="text-transform:uppercase;letter-spacing:.2em;font-weight:800">
      <label for="jn" style="font-weight:800">Tu nombre</label><input id="jn" type="text" maxlength="16" autocomplete="off" value="${esc(ls.get("nc.name", ""))}" placeholder="Cómo te verán los demás">
      <div style="font-weight:800">Tu icono</div><div class="avpick" role="radiogroup" aria-label="Tu icono">${AV.map((_, i) => `<button type="button" role="radio" aria-checked="${i === P.av}" aria-label="Icono ${i + 1}" data-av="${i}">${av(i, 44)}</button>`).join("")}</div>
      <p class="err" id="jerr">${esc(msg || "")}</p><button class="go">Entrar</button></form>
    ${code ? "" : `<div class="panel"><h2>Crear sala</h2><p class="muted" style="margin:0">Abre esto en el ordenador o la tele que hará de pantalla grande. Mostrará el código y un QR para que entren los demás.</p><div class="grow"></div><button class="go" id="create">Crear sala en esta pantalla</button></div>`}
  </div>`;
  if (code) $("#jn").focus();
}
document.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.id === "jf") join($("#jc").value, $("#jn").value);
  if (e.target.id === "af") {
    const s = P.s; if (!s || s.phase !== "q" || P.sent[rk(s)] != null) return;
    if (P.recv + s.t - Date.now() <= 0) return;
    const v = $("#ai").value.trim().slice(0, 40);
    P.sent[rk(s)] = v; net.set(PR(`ans/${s.round}/${P.pid}`), v); sfx.send(); renderPhone(true);
  }
});
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  unlock();
  if (b.id === "snd") { SND.on = !SND.on; ls.set("nc.snd", SND.on); b.outerHTML = soundBtn(); if (SND.on) sfx.ok(); return }
  if (b.dataset.av) { P.av = +b.dataset.av; ls.set("nc.av", P.av); document.querySelectorAll(".avpick button").forEach(x => x.setAttribute("aria-checked", x === b)); return }
  if (b.id === "create") return createRoom();
  if (b.id === "start") return startGame();
  if (b.dataset.per) { H.G.perTheme = Math.max(1, Math.min(8, H.G.perTheme + +b.dataset.per)); ls.set("nc.per", H.G.perTheme); publish(); return renderScreen(true) }
  if (b.id === "again") return startGame();
  if (b.id === "lobby") { H.G.phase = "lobby"; H.G.roster = {}; return phase("lobby", 0) }
  if (b.dataset.v && P.s) { const s = P.s; P.voted[rk(s) + ":" + b.dataset.p] = +b.dataset.v; net.set(PR(`votes/${s.round}/${b.dataset.p}/${P.pid}`), +b.dataset.v); return renderPhone(true) }
  if (b.id === "ready" && P.s) { P.ready[rk(P.s)] = 1; net.set(PR(`ready/${P.s.round}/${P.pid}`), 1); return renderPhone(true) }
});
(async () => {
  try { net = await makeNet() } catch (e) { net = null }
  if (!net) {
    app.innerHTML = `<div class="panel"><h2>Falta conectar la base de datos</h2><p>Pega la configuración de Firebase en <b>firebase-config.js</b>. Para probar sin Firebase en un mismo navegador, añade <b>?mock</b> a la dirección.</p></div>`;
    return;
  }
  home();
})();
