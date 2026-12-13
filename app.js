// Rebuscados — juego multijugador.
// La PANTALLA (ordenador/TV) es el motor de la partida: lee respuestas, decide y publica el estado.
// Los MÓVILES solo escriben su nombre, su respuesta, sus votos y "listo".
const $ = s => document.querySelector(s);
const app = $("#app"), barR = $("#barR");
const params = new URLSearchParams(location.search);
const MOCK = params.has("mock");
const SP = params.has("fast") ? .3 : 1;
const T_ANSWER = 20000 * SP, T_VOTE = 10000 * SP, T_TEACH = 30000 * SP, T_REVEAL = 17000 * SP, T_SPIN = 5600, T_CD = 2600, T_FINAL = 5500 * SP, LIVES = 3, FINAL_LIVES = 3;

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
const THEMES = {}; [...QD.themes, ...(window.QDATA_CLASE?.themes || [])].forEach(t => THEMES[t.k] = t);
THEMES.fin = { k: "fin", n: "FINAL", c: "#d4a017" };
function parseLine(line, theme, final, pre = theme) {
  const i1 = line.indexOf("|"), i2 = line.indexOf("|", i1 + 1);
  const ps = line.slice(0, i1), p = parseInt(ps), t = line.slice(i1 + 1, i2).trim(), a = line.slice(i2 + 1).trim();
  const q = { id: pre + ":" + t, t, p, lvl: final ? p : 0, theme, open: !final && ps.includes("*"), exact: ps.includes("=") };
  if (a.startsWith("~")) q.rule = a.slice(1);
  else q.groups = a.split(";").map(g => g.split("/").map(x => x.trim()).filter(Boolean)).filter(g => g.length)
    .map(g => ({ c: key(g[0]), alts: g.map(x => ({ r: x, k: key(x), s: " " + words(x).join(" ") + " " })) }));
  return q;
}
// dos bancos: el normal y el del modo clase. En el de clase, "p" (respuestas típicas) marca el tamaño real de la pregunta
const lines = txt => txt.trim().split("\n").map(l => l.trim()).filter(Boolean);
function buildBank(D, clase) {
  const BANK = {}; D.themes.forEach(t => BANK[t.k] = lines(t.q).map(l => parseLine(l, t.k)));
  const FINALQ = lines(D.final).map(l => parseLine(l, "fin", true, clase ? "cfin" : "fin"));
  const size = q => clase ? q.p : q.groups.length;
  [...Object.values(BANK).flat(), ...FINALQ].forEach(q => { if (q.groups) q.size = size(q) });
  // la final solo usa sus propias preguntas (más difíciles y con pocas respuestas)
  const FINAL_POOL = FINALQ.filter(q => q.rule || q.size <= 12);
  return { themes: D.themes, BANK, FINALQ, FINAL_POOL };
}
const MODES = { normal: buildBank(QD), clase: window.QDATA_CLASE ? buildBank(window.QDATA_CLASE, true) : buildBank(QD) };
const MD = m => MODES[m] || MODES.normal;
// diccionario con todas las respuestas del juego: sirve para distinguir una respuesta dudosa (palabra real) de una incorrecta
const KNOWN = new Set(), KTH = {};
Object.values(QBYID_SRC()).forEach(q => (q.groups || []).forEach(g => g.alts.forEach(a => { KNOWN.add(a.k); (KTH[q.theme] = KTH[q.theme] || new Set()).add(a.k) })));
const KTHL = {}; Object.entries(KTH).forEach(([k, v]) => KTHL[k] = [...v]); const KNOWNL = [...KNOWN];
function QBYID_SRC() { const o = {}; Object.values(MODES).forEach(M => [...Object.values(M.BANK).flat(), ...M.FINALQ].forEach(q => o[q.id] = q)); return o }
// dudosa = palabra real del mismo tema (en la final, de cualquier tema). Las preguntas cerradas (=) nunca tienen dudosas
const known = (raw, q) => {
  if (!q || q.exact) return false;
  const k = key(raw), set = q.theme === "fin" ? KNOWN : KTH[q.theme], list = q.theme === "fin" ? KNOWNL : KTHL[q.theme];
  return !!set && (set.has(k) || (k.length >= 7 && list.some(x => x.length >= 7 && lev(k, x) <= 1)));
};
const QBYID = {}; Object.values(MODES).forEach(M => [...Object.values(M.BANK).flat(), ...M.FINALQ].forEach(q => QBYID[q.id] = q));
function check(q, raw) {
  raw = String(raw || "").trim();
  if (!raw) return { st: "blank" };
  const k = key(raw);
  if (q.rule) return ruleOk(q.rule, raw) ? { st: "ok", c: k } : { st: "bad", c: k };
  const sp = " " + words(raw).join(" ") + " ";
  // primero coincidencia exacta; después parecida (faltas de ortografía) o contenida en la respuesta
  const hit = t => { for (const g of q.groups) for (const a of g.alts) if (t(a)) return { st: "ok", c: g.c, gi: q.groups.indexOf(g) } };
  const r = hit(a => a.k === k) || hit(a => same(k, a.k)) || hit(a => a.k.length >= 4 && sp.includes(a.s));
  if (r) return r;
  return q.open ? { st: "doubt", c: k } : { st: "bad", c: k };
}

// ---------------- iconos de temática ----------------
const GLYPH = {
  nat: '<path d="M17 45c2-17 13-27 31-28-1 18-11 29-28 30" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M16 49c8-10 16-17 26-24" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>',
  dep: '<circle cx="32" cy="32" r="16" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4"/><path d="M16.5 28c9 1 22 8 26 18M26 16.8c1 9 7 22 20 25M24 47c3-7 10-12 23-12" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>',
  geo: '<circle cx="32" cy="32" r="16" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4"/><ellipse cx="32" cy="32" rx="7" ry="16" stroke="#fff" stroke-width="3" fill="none"/><path d="M16 32h32M18.5 24h27M18.5 40h27" stroke="#fff" stroke-width="3"/>',
  cie: '<path d="M26 14h12M28 15v13L17 46a3 3 0 0 0 3 4h24a3 3 0 0 0 3-4L36 28V15" stroke="#fff" stroke-width="4" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path d="M21.5 40h21l3 6.5a2 2 0 0 1-2 2.5H20.5a2 2 0 0 1-2-2.5z" fill="#fff" fill-opacity=".5"/><circle cx="31" cy="35" r="2.5" fill="#fff"/>',
  ocio: '<path d="M26 44V18l20-5v26" stroke="#fff" stroke-width="4" fill="none" stroke-linejoin="round"/><ellipse cx="21" cy="44" rx="6" ry="5" fill="#fff"/><ellipse cx="41" cy="39" rx="6" ry="5" fill="#fff"/><path d="M26 25l20-5" stroke="#fff" stroke-width="4"/>',
  len: '<path d="M14 20a6 6 0 0 1 6-6h24a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6H28l-9 8v-8a6 6 0 0 1-5-6z" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M22 24h20M22 32h13" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  anim: '<ellipse cx="32" cy="41" rx="11" ry="9" fill="#fff"/><circle cx="18" cy="29" r="5" fill="#fff"/><circle cx="26" cy="20" r="5" fill="#fff"/><circle cx="38" cy="20" r="5" fill="#fff"/><circle cx="46" cy="29" r="5" fill="#fff"/>',
  cuer: '<circle cx="32" cy="15" r="6" fill="#fff"/><path d="M32 24v16M20 30h24M32 40l-8 12M32 40l8 12" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/>',
  com: '<path d="M32 22c-8-6-18-2-18 10 0 11 8 20 13 20 2 0 3-1 5-1s3 1 5 1c5 0 13-9 13-20 0-12-10-16-18-10z" fill="#fff" fill-opacity=".9"/><path d="M32 22c0-5 2-9 6-11" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>',
  casa: '<path d="M12 32L32 14l20 18" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M18 30v20h28V30" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><rect x="28" y="38" width="8" height="12" fill="#fff"/>',
  natu: '<circle cx="32" cy="32" r="9" fill="#fff"/><path d="M32 10v7M32 47v7M10 32h7M47 32h7M16.5 16.5l5 5M42.5 42.5l5 5M16.5 47.5l5-5M42.5 21.5l5-5" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  num: '<text x="32" y="42" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="26" fill="#fff">123</text>',
  fin: '<path d="M14 44l-3-22 11 9 10-15 10 15 11-9-3 22z" fill="#fff" fill-opacity=".35" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M15 50h34" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
};
const tile = (k, s = 56) => `<span class="tile" style="width:${s}px;height:${s}px;background:${THEMES[k].c}"><svg viewBox="0 0 64 64" aria-hidden="true">${GLYPH[k]}</svg></span>`;
const HP = '<path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.5 1.2 5.3 3.1 1.8-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/>';
// solo se ven las vidas que quedan; la que se acaba de perder sale con una animación y desaparece
const hearts = (l, max, lose) => { l = Math.max(0, l); return `<span class="hearts" aria-label="${l} vidas">${Array.from({ length: l + (lose ? 1 : 0) }, (_, i) => `<svg viewBox="0 0 24 24" class="${lose && i === l ? "lose" : ""}">${HP}</svg>`).join("")}</span>` };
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
  tick: () => tone(660, .12, { v: .05 }),
  go: () => { tone(880, .25, { v: .05 }); tone(1320, .3, { v: .03, at: .08 }) },
  spin: () => { for (let i = 0; i < 16; i++) tone(1000, .02, { v: .02, at: (i * i) * .017 }) },
  vote: () => { tone(740, .07, { v: .035 }); tone(740, .07, { v: .035, at: .12 }) },
  q: () => tone(520, .18, { v: .035, to: 780 }),
  final: () => { tone(196, 1.2, { v: .05 }); tone(294, 1.2, { v: .03, at: .18 }) },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .55, { v: .045, at: i * .12 }))
};
const SPK = on => on ? '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>' : '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
function soundBtn() { return `<button class="ghost sm snd" id="snd" style="color:#fff" aria-label="${SND.on ? "Quitar sonido" : "Poner sonido"}" aria-pressed="${SND.on}">${SPK(SND.on)}</button>` }
// ---------------- iconos de jugador (15) ----------------
const INK = "#1d1412";
let MOOD = "";
// ojos según el ánimo: normal, contento (ok), triste (sad) o eliminado (out)
const eye = (x, y, r = 4, px = .8, py = .5) => {
  const w = Math.max(1.8, r * .5);
  if (MOOD === "ok") return `<path d="M${x - r} ${y + r * .35}q${r} ${-r * 1.7} ${2 * r} 0" stroke="${INK}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  if (MOOD === "out") { const d = r * .75; return `<path d="M${x - d} ${y - d}l${2 * d} ${2 * d}M${x + d} ${y - d}l${-2 * d} ${2 * d}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>` }
  const o = `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="1.6"/>`;
  if (MOOD === "sad") { const s = x < 24 ? 1 : -1; return o + `<circle cx="${x}" cy="${y + r * .4}" r="${(r * .5).toFixed(1)}" fill="${INK}"/><path d="M${x - r * s} ${y - r - .5}L${x + r * s} ${y - r - 2.8}" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>` }
  return o + `<circle cx="${x + px}" cy="${y + py}" r="${(r * .5).toFixed(1)}" fill="${INK}"/><circle cx="${x + px - r * .25}" cy="${y + py - r * .3}" r="${(r * .17).toFixed(1)}" fill="#fff"/>`;
};
const eyes = (y, d = 6, r, px, py) => eye(24 - d, y, r, px, py) + eye(24 + d, y, r, px, py);
const ln = (d, w = 1.5, c = INK) => `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const mane = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<circle cx="${(24 + 16 * Math.cos(a)).toFixed(1)}" cy="${(25 + 16 * Math.sin(a)).toFixed(1)}" r="5.5" fill="#d9480f"/>` }).join("");
const AV = [
  { n: "Gato", c: "#ffe3c2", g: () => `<path d="M10 24L11 7l11 9zM38 24L37 7l-11 9z" fill="#f08c00"/><path d="M13 19l.6-8 6 5zM35 19l-.6-8-6 5z" fill="#ffa8a8"/><ellipse cx="24" cy="29" rx="15" ry="13" fill="#f08c00"/>${ln("M24 16.5v4M20 17.5l1 3.5M28 17.5l-1 3.5", 2, "#d9480f")}${eyes(26, 6.5, 4.4, 1.3, .3)}<path d="M22 31.5h4l-2 2.4z" fill="#e64980"/>${ln("M20 35.5q2 2 4 0q2 2 4 0")}${ln("M8 31l7 1M8 35l7-1M40 31l-7 1M40 35l-7-1", 1.1)}` },
  { n: "Perro", c: "#cfe8ff", g: () => `<ellipse cx="11" cy="25" rx="5" ry="10.5" transform="rotate(18 11 25)" fill="#7c4a24"/><ellipse cx="37" cy="25" rx="5" ry="10.5" transform="rotate(-18 37 25)" fill="#7c4a24"/><circle cx="24" cy="25" r="13" fill="#c8874f"/><ellipse cx="30" cy="21.5" rx="5" ry="5.5" fill="#7c4a24"/><ellipse cx="24" cy="33" rx="8" ry="6" fill="#f3d9b5"/>${eyes(22, 6, 3.8, -.9, .5)}<ellipse cx="24" cy="30.5" rx="3.2" ry="2.3" fill="${INK}"/><path d="M21.5 35h5v3.5a2.5 2.5 0 0 1-5 0z" fill="#ff6b81"/>${ln("M19.5 34.5q4.5 2.5 9 0", 1.4)}` },
  { n: "Zorro", c: "#fff0c2", g: () => `<path d="M8 10l9 9h14l9-9-2 18-14 14-14-14z" fill="#f76707"/><path d="M11 13l5 6-4 3zM37 13l-5 6 4 3z" fill="${INK}" opacity=".7"/><path d="M10 26l14 16 14-16-7 2-7 4-7-4z" fill="#fff"/>${eyes(24.5, 6, 3.6, 1, -.4)}<circle cx="24" cy="37" r="2.5" fill="${INK}"/>` },
  { n: "Oso", c: "#ead8c3", g: () => `<circle cx="12.5" cy="14" r="6" fill="#8d5524"/><circle cx="35.5" cy="14" r="6" fill="#8d5524"/><circle cx="12.5" cy="14" r="3" fill="#c08552"/><circle cx="35.5" cy="14" r="3" fill="#c08552"/><circle cx="24" cy="27" r="14" fill="#8d5524"/><ellipse cx="24" cy="33" rx="7.5" ry="5.8" fill="#e0b98a"/>${eyes(24, 6, 3.4, 0, 1.1)}<ellipse cx="24" cy="30.5" rx="3" ry="2.2" fill="${INK}"/>${ln("M24 32.5v2.5M21 35.5q3 2 6 0", 1.4)}` },
  { n: "Panda", c: "#c5f6fa", g: () => `<circle cx="12.5" cy="14" r="6" fill="${INK}"/><circle cx="35.5" cy="14" r="6" fill="${INK}"/><circle cx="24" cy="27" r="14.5" fill="#fff"/><ellipse cx="17.5" cy="25" rx="5" ry="6.5" transform="rotate(28 17.5 25)" fill="${INK}"/><ellipse cx="30.5" cy="25" rx="5" ry="6.5" transform="rotate(-28 30.5 25)" fill="${INK}"/>${eye(17.8, 24.5, 2.8, .9, .3)}${eye(30.2, 24.5, 2.8, -.9, .3)}<ellipse cx="24" cy="31.5" rx="2.6" ry="1.8" fill="${INK}"/>${ln("M21 34.5q3 2.5 6 0", 1.4)}` },
  { n: "Cerdo", c: "#ffe0ea", g: () => `<path d="M11 20L8 8l11 6zM37 20l3-12-11 6z" fill="#f783ac"/><circle cx="24" cy="26" r="14" fill="#faa2c1"/>${eyes(21.5, 6.5, 3.6, .3, .9)}<ellipse cx="24" cy="30.5" rx="6.5" ry="4.8" fill="#f783ac"/><ellipse cx="21.6" cy="30.5" rx="1.3" ry="2" fill="#a61e4d"/><ellipse cx="26.4" cy="30.5" rx="1.3" ry="2" fill="#a61e4d"/>${ln("M21 37q3 1.6 6 0", 1.4, "#a61e4d")}` },
  { n: "Rana", c: "#d3f9d8", g: () => `<circle cx="15" cy="17" r="7.5" fill="#40c057"/><circle cx="33" cy="17" r="7.5" fill="#40c057"/><ellipse cx="24" cy="30" rx="17" ry="12" fill="#40c057"/>${eye(15, 17, 4.8, 1.6, 0)}${eye(33, 17, 4.8, -1.6, 0)}${ln("M12 30q12 10 24 0", 1.8)}<circle cx="11.5" cy="34" r="2.4" fill="#ff8787" opacity=".6"/><circle cx="36.5" cy="34" r="2.4" fill="#ff8787" opacity=".6"/>` },
  { n: "Conejo", c: "#e5dbff", g: () => `<ellipse cx="17" cy="12" rx="4.5" ry="11" transform="rotate(-8 17 12)" fill="#f1f3f5"/><ellipse cx="31" cy="12" rx="4.5" ry="11" transform="rotate(14 31 12)" fill="#f1f3f5"/><ellipse cx="17" cy="12" rx="2" ry="7" transform="rotate(-8 17 12)" fill="#fcc2d7"/><ellipse cx="31" cy="12" rx="2" ry="7" transform="rotate(14 31 12)" fill="#fcc2d7"/><circle cx="24" cy="30" r="13" fill="#f1f3f5"/>${eyes(27.5, 5.5, 3.4, .6, .6)}<path d="M22.3 32.5h3.4l-1.7 2z" fill="#f06595"/>${ln("M20 35q4 2 8 0", 1.3)}<rect x="21.8" y="35.6" width="4.4" height="4.6" rx="1" fill="#fff" stroke="${INK}" stroke-width="1"/>${ln("M24 35.6v4.6", 1)}` },
  { n: "Búho", c: "#ffe8cc", g: () => `<path d="M9 12l7 5h16l7-5-1 19a14 14 0 0 1-28 0z" fill="#a0522d"/><circle cx="17.5" cy="25" r="7.5" fill="#ffd8a8"/><circle cx="30.5" cy="25" r="7.5" fill="#ffd8a8"/>${eye(17.5, 25, 5.2, 0, 0)}${eye(30.5, 25, 5.2, 0, 0)}<path d="M22 30h4l-2 5z" fill="#f59f00"/>${ln("M18 38l2 1.5 2-1.5M26 38l2 1.5 2-1.5", 1.2, "#ffd8a8")}` },
  { n: "Mono", c: "#fff4e6", g: () => `<circle cx="9.5" cy="26" r="5.5" fill="#8d5524"/><circle cx="38.5" cy="26" r="5.5" fill="#8d5524"/><circle cx="9.5" cy="26" r="3" fill="#f3c99a"/><circle cx="38.5" cy="26" r="3" fill="#f3c99a"/><circle cx="24" cy="25" r="14" fill="#8d5524"/><path d="M24 18.5c-3-3.5-10.5-3-10.5 3.5 0 2.5 1 4 2 5-2 2-3 3.5-3 5.5 0 5 5 7.5 11.5 7.5s11.5-2.5 11.5-7.5c0-2-1-3.5-3-5.5 1-1 2-2.5 2-5 0-6.5-7.5-7-10.5-3.5z" fill="#f3c99a"/>${eyes(23.5, 5, 3.4, .7, -.6)}<circle cx="22.5" cy="29.5" r=".9" fill="${INK}"/><circle cx="25.5" cy="29.5" r=".9" fill="${INK}"/><path d="M18 32.5q6 6 12 0z" fill="#fff" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` },
  { n: "León", c: "#fff3bf", g: () => `${mane}<circle cx="24" cy="25" r="16" fill="#d9480f"/><circle cx="15" cy="15.5" r="3.6" fill="#fcc419"/><circle cx="33" cy="15.5" r="3.6" fill="#fcc419"/><circle cx="24" cy="26" r="12.5" fill="#fcc419"/>${eyes(23.5, 5, 3.2, .7, .4)}<ellipse cx="24" cy="31" rx="5.8" ry="4.2" fill="#fff3bf"/><path d="M21.5 28.3h5l-2.5 2.6z" fill="#7c4a24"/>${ln("M21.5 33q2.5 2 5 0", 1.3)}` },
  { n: "Vaca", c: "#d8f5a2", g: () => `<path d="M13 13q-4-6 1-8 0 5 3 7zM35 13q4-6-1-8 0 5-3 7z" fill="#fff" stroke="#adb5bd" stroke-width="1"/><ellipse cx="9" cy="21" rx="5.5" ry="3" fill="#fff" stroke="#adb5bd" stroke-width="1"/><ellipse cx="39" cy="21" rx="5.5" ry="3" fill="#fff" stroke="#adb5bd" stroke-width="1"/><rect x="12" y="11" width="24" height="29" rx="12" fill="#fff"/><path d="M27 11.5c6 .5 9 4.5 9 9.5-4.5-.5-8-3.5-9-9.5z" fill="${INK}"/>${eyes(21, 5.5, 3.4, .9, .5)}<ellipse cx="24" cy="33.5" rx="10.5" ry="6.5" fill="#fcc2d7"/><ellipse cx="20" cy="33.5" rx="1.6" ry="2.3" fill="#a61e4d"/><ellipse cx="28" cy="33.5" rx="1.6" ry="2.3" fill="#a61e4d"/>` },
  { n: "Ratón", c: "#e7f5ff", g: () => `<circle cx="11" cy="15" r="8.5" fill="#adb5bd"/><circle cx="37" cy="15" r="8.5" fill="#adb5bd"/><circle cx="11" cy="15" r="5.2" fill="#ffc9c9"/><circle cx="37" cy="15" r="5.2" fill="#ffc9c9"/><ellipse cx="24" cy="29" rx="12" ry="12" fill="#adb5bd"/>${eyes(26.5, 4.6, 3.1, .5, .6)}<circle cx="24" cy="33.5" r="2.1" fill="#f06595"/>${ln("M10 31l9 2M10 36l9-1M38 31l-9 2M38 36l-9-1", 1.1)}` },
  { n: "Pingüino", c: "#a5d8ff", g: () => `<circle cx="24" cy="26" r="15.5" fill="#212529"/><path d="M24 19.5c-3-5-12.5-4-12.5 4.5 0 7 5 12.5 12.5 12.5s12.5-5.5 12.5-12.5c0-8.5-9.5-9.5-12.5-4.5z" fill="#fff"/>${eyes(25, 5, 3.4, -.4, .6)}<path d="M20.5 30h7l-3.5 4.2z" fill="#fd7e14"/><circle cx="15" cy="31" r="2" fill="#ff8787" opacity=".6"/><circle cx="33" cy="31" r="2" fill="#ff8787" opacity=".6"/>` },
  { n: "Pollito", c: "#fff9db", g: () => `${ln("M23 14q-2-6 1-8M25 14q2-6 6-5", 2.6, "#fab005")}<circle cx="24" cy="27" r="14" fill="#ffd43b"/>${eyes(24, 5.5, 3.6, .9, 0)}<path d="M19.5 30l4.5-2.2 4.5 2.2-4.5 3.4z" fill="#fd7e14"/>${ln("M19.5 30h9", 1, "#c2410c")}<circle cx="14.5" cy="31" r="2.3" fill="#ff8787" opacity=".7"/><circle cx="33.5" cy="31" r="2.3" fill="#ff8787" opacity=".7"/>` }
];
// solo 8 personajes, con más detalle: camiseta, sombreado y brillo
const KEEP = { Gato: "#ff6b9d", Perro: "#4dabf7", Zorro: "#4cd964", Panda: "#ff922b", Rana: "#845ef7", "Búho": "#ff2d55", "León": "#20c997", "Pingüino": "#ffd23f" };
AV.splice(0, AV.length, ...AV.filter(x => KEEP[x.n]).map(x => ({ ...x, sh: KEEP[x.n] })));
const MOODX = { sad: `<path d="M15.5 29q-1.8 3 0 4.2q1.8-1.2 0-4.2z" fill="#4dabf7" stroke="${INK}" stroke-width=".8"/>` };
// iconos estilo cómic: silueta con contorno negro grueso y cara que cambia con el ánimo
const av = (i, s = 30, mood = "") => {
  const a = AV[(+i || 0) % AV.length]; MOOD = mood; const g = a.g(); MOOD = "";
  const b = Math.max(2, Math.round(s / 15));
  const body = `<path d="M4 54c1-11 9-15 20-15s19 4 20 15z" fill="${a.sh}"/><path d="M17 40.5l7 6 7-6" fill="#fff" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
  const head = `<g transform="translate(3.6 -1.4) scale(.85)"><g stroke="${INK}" stroke-width="4.6" stroke-linejoin="round">${g}</g><g filter="url(#avcel)">${g}</g>${MOODX[mood] || ""}</g>`;
  return `<span class="av${mood === "out" ? " out" : ""}" style="width:${s}px;height:${s}px;background:${a.c};--b:${b}px"><svg viewBox="-2 -2 52 52" aria-hidden="true"><circle cx="13" cy="8" r="14" fill="#fff" opacity=".35"/><g stroke="${INK}" stroke-width="3.2" stroke-linejoin="round">${body}</g>${body}<path d="M30 42c6 1 11 5 13 12h-6c-1-6-4-10-7-12z" fill="#000" opacity=".15"/>${head}</svg></span>`;
};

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
const H = { headless: false, viewer: false, code: null, room: {}, G: null, q: null, closing: false, used: new Set(ls.get("nc.used", [])), bag: [], lastSec: -1, renderedSeq: -1 };
const R = p => `rooms/${H.code}/${p}`;
const hs = new Proxy({}, { get: (_, k) => (...a) => H.headless ? 0 : sfx[k](...a) });
const roster = () => H.G.roster || {};
const ids = () => Object.keys(roster());
const aliveIds = () => ids().filter(id => roster()[id].l > 0);
const nameOf = id => roster()[id]?.n || H.room.players?.[id]?.n || "?";

async function createRoom(play) {
  unlock();
  let name = "";
  if (play) { name = ($("#jn")?.value || "").trim(); if (!name) { const e = $("#cerr"); if (e) e.textContent = "Escribe tu nombre arriba."; return } }
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code;
  for (let i = 0; i < 6; i++) { code = Array.from({ length: 4 }, () => L[Math.random() * L.length | 0]).join(""); const m = await net.get(`rooms/${code}/meta`); if (!m || Date.now() - m.created > 6 * 3600e3) break }
  H.code = code;
  H.G = { phase: "lobby", seq: 1, perTheme: ls.get("nc.per", 3), roster: {}, round: 0, lives: 3, tans: 20, wins: {}, mode: params.has("clase") ? "clase" : ls.get("nc.mode", "normal") };
  await net.set(`rooms/${code}`, { meta: { created: Date.now() } });
  await publish();
  net.on(`rooms/${code}`, r => { H.room = r || {}; onRoom() });
  setInterval(tick, 200);
  ls.set("nc.host", { code, play: !!play, name, t: Date.now() });
  if (play) { H.headless = true; P.host = true; keepAwake(); return join(code, name) }
  renderScreen(true);
}
// si se recarga la página, el motor retoma la partida desde la base de datos
async function resumeRoom(saved) {
  const { code, play, name } = saved;
  const st = await net.get(`rooms/${code}/state`);
  if (!st) { ls.set("nc.host", null); return home() }
  H.code = code;
  H.G = { ...st, roster: st.roster || {}, doubts: st.doubts || [], dl: st.t ? Date.now() + st.t : 0 }; delete H.G.t;
  H.q = H.G.q ? QBYID[H.G.q.id] : null;
  const room = await net.get(`rooms/${code}`) || {};
  H.room = room; H.againSeen = room.cmd?.again || 0;
  net.on(`rooms/${code}`, r => { H.room = r || {}; onRoom() });
  setInterval(tick, 200);
  await publish();
  if (play) { H.headless = true; P.host = true; keepAwake(); home(); return join(code, name) }
  renderScreen(true);
}
function leave() {
  if (!confirm(H.code && !H.viewer ? "Si sales, la partida se detiene para todos. ¿Salir?" : "¿Salir de la partida?")) return;
  ls.set("nc.host", null); ls.set("nc.cur", null);
  location.href = location.pathname + (MOCK ? "?mock" : "");
}
// el móvil del anfitrión no debe apagarse: dirige la partida
let WL = null;
async function keepAwake() { try { WL = await navigator.wakeLock?.request("screen") } catch (e) { } }
document.addEventListener("visibilitychange", () => { if (H.headless && document.visibilityState === "visible") keepAwake() });
// pantalla grande opcional: solo mira la partida
function watch(code) {
  code = (code || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  if (code.length !== 4) { const e = $("#jerr"); if (e) e.textContent = "Escribe el código de la sala."; return }
  unlock();
  H.code = code; H.viewer = true;
  net.on(`rooms/${code}`, r => {
    H.room = r || {}; const s = H.room.state; if (!s) { app.innerHTML = `<div class="panel center"><div class="state">No existe esa sala</div></div>`; return }
    const old = H.G;
    if (!old || old.seq !== s.seq) {
      H.G = { ...s, dl: s.t ? Date.now() + s.t : 0 };
      if (old && old.phase !== s.phase) ({ q: () => sfx.q(), vote: () => s.doubts?.length && sfx.vote(), final: () => sfx.final(), end: () => sfx.win(), })[s.phase]?.();
    } else H.G = { ...s, dl: old.dl };
    renderScreen(false);
  });
  setInterval(tick, 200);
}
async function publish() {
  const G = H.G, s = { ...G, t: G.dl ? Math.max(0, G.dl - Date.now()) : 0 };
  delete s.dl;
  await net.set(R("state"), s);
}
function phase(ph, ms) { const G = H.G; G.phase = ph; G.seq++; G.dl = ms ? Date.now() + ms : 0; H.closing = false; H.lastSec = -1; publish(); renderScreen(true); setTimeout(botsAct, 50) }
function close(fn, delay = 600) { if (H.closing) return; H.closing = true; setTimeout(fn, delay) }

function onRoom() {
  const G = H.G; if (!G) return;
  const players = H.room.players || {};
  // jugar otra vez: solo cuando lo han pulsado todos
  if (G.phase === "end") {
    const ag = H.room.again || {}, all = Object.keys(players), rd = all.filter(id => ag[id] === G.gid);
    if (all.length >= 2 && rd.length === all.length) return startGame();
    if (JSON.stringify(rd) !== JSON.stringify(G.againOk || [])) { G.againOk = rd; publish() }
  }
  if (G.phase === "lobby") {
    // la lista de la sala también va en el estado, para que todos los móviles la vean
    const pl = {}; Object.entries(players).forEach(([id, p]) => pl[id] = { n: p.n, a: p.a || 0, ...(p.b ? { b: 1 } : {}) });
    if (JSON.stringify(pl) !== JSON.stringify(G.pl || {})) { G.pl = pl; publish() }
  } else {
    let added = false;
    for (const [id, p] of Object.entries(players)) if (!roster()[id]) { G.roster[id] = { n: p.n, a: p.a || 0, l: 0, late: true, gs: 0 }; added = true }
    if (added) publish();
  }
  const rnd = G.round, all = ids();
  const al = aliveIds();
  if (G.phase === "q") { const a0 = H.room.ans?.[rnd] || {}, el = tAns(G) - (G.dl - Date.now()); G.at = G.at || {}; Object.keys(a0).forEach(id => { if (G.at[id] == null) G.at[id] = Math.max(0, el) }) }
  if (G.phase === "q") { const a = H.room.ans?.[rnd] || {}; if (al.length && al.every(id => a[id] != null)) close(judge) }
  if (G.phase === "vote" && G.teacher) { const v = H.room.votes?.[rnd] || {}; if (G.doubts.every(d => v[d.pid]?.teacher != null)) close(resolve, 400) }
  else if (G.phase === "vote") { const v = H.room.votes?.[rnd] || {}; if (G.doubts.every(d => { const need = d.v.filter(id => al.includes(id)); return (need.length ? need : d.v).every(id => v[d.pid]?.[id] != null) })) close(resolve, 400) }
  if (G.phase === "reveal") earlyNext();
  botsAct();
  if (H.headless && G.phase === "lobby" && P.s) renderPhone(true);
  renderScreen(false);
}

// ---------- bots de prueba: los maneja el motor (pantalla o móvil anfitrión) ----------
const BOTN = ["Robi", "Chispa", "Tuerca", "Píxel", "Nube", "Coco", "Bolt", "Lupe", "Fideo", "Kiwi", "Momo", "Zas"];
const botIds = () => Object.entries(H.room.players || {}).filter(([, p]) => p.b).map(([id]) => id);
const botDone = new Set();
const freeAv = () => { const u = vals(H.room.players).map(p => +p.a || 0), f = AV.map((_, i) => i).filter(i => !u.includes(i)); const l = f.length ? f : AV.map((_, i) => i); return l[Math.floor(Math.random() * l.length)] };
function addBot(d) {
  const bs = botIds();
  if (d < 0) { if (bs.length) net.remove(R(`players/${bs[bs.length - 1]}`)); return setTimeout(() => H.headless ? renderPhone(true) : renderScreen(true), 200) }
  if (Object.keys(H.room.players || {}).length >= 16) return;
  const used = vals(H.room.players).map(p => p.n), n = BOTN.find(x => !used.includes("Bot " + x)) || "Bot" + bs.length;
  net.set(R(`players/bot${uid().slice(0, 5)}`), { n: "Bot " + n, a: freeAv(), t: Date.now(), b: 1, u: [] });
  setTimeout(() => H.headless ? renderPhone(true) : renderScreen(true), 200);
}
function botAnswer(q, G) {
  if (!q) return "";
  const r = Math.random(), fail = G.final ? .3 : .14;
  if (r < fail * .4) return "";
  if (r < fail || !q.groups) return ["cosa rara", "no sé", "patata"][Math.floor(Math.random() * 3)];
  // los bots tiran sobre todo de las respuestas más típicas: así a veces repiten
  const top = Math.min(q.groups.length, Math.max(3, Math.round(q.groups.length * .5)));
  const g = q.groups[Math.floor(Math.random() * top)];
  return g.alts[0].r;
}
function botsAct() {
  const G = H.G; if (!G || H.viewer) return;
  const bots = botIds().filter(id => roster()[id] || G.phase === "end"); if (!bots.length) return;
  const once = (k, ms, fn) => { if (botDone.has(k)) return; botDone.add(k); setTimeout(fn, ms) };
  const rnd = G.round, gid = G.gid;
  if (G.phase === "q") bots.forEach(id => once(`q${gid}${rnd}${id}`, 1500 + Math.random() * Math.max(1000, tAns(G) * .6), () => { if (H.G.phase === "q" && H.G.round === rnd) net.set(R(`ans/${rnd}/${id}`), botAnswer(H.q, H.G)) }));
  if (G.phase === "vote" && !G.teacher) G.doubts.forEach(d => d.v.filter(id => bots.includes(id)).forEach(id => once(`v${gid}${rnd}${d.pid}${id}`, 1200 + Math.random() * 3000, () => { if (H.G.phase === "vote") net.set(R(`votes/${rnd}/${d.pid}/${id}`), Math.random() < .5 ? 1 : 0) })));
  if (G.phase === "reveal") bots.forEach(id => once(`r${gid}${rnd}${id}`, 1500, () => net.set(R(`ready/${rnd}/${id}`), 1)));
  if (G.phase === "end") bots.forEach(id => once(`e${gid}${id}`, 2500, () => net.set(R(`again/${id}`), gid)));
}
function earlyNext() {
  const G = H.G, r = H.room.ready?.[G.round] || {}, al = aliveIds();
  if (G.phase === "reveal" && al.length && al.every(id => r[id]) && Date.now() > (H.revealMin || 0)) close(next, 300);
}
function tick() {
  const G = H.G; if (!G || !G.dl) return;
  const left = G.dl - Date.now(), sec = Math.ceil(left / 1000);
  if (!H.viewer) earlyNext();
  if (H.headless) { if (left <= 0 && !H.closing) { H.closing = true; ({ spin: ask, q: judge, vote: resolve, reveal: next, final: ask })[G.phase]?.() } return }
  const bar = $("#tbar"), num = $("#tnum");
  if (bar) bar.style.transform = `scaleX(${Math.min(1, Math.max(0, left / (G.phase === "vote" ? (G.teacher ? T_TEACH : T_VOTE) : G.phase === "reveal" ? T_REVEAL : tAns(G))))})`;
  if (num) num.textContent = Math.max(0, sec);
  if (G.phase === "q" && sec <= 5 && sec > 0 && sec !== H.lastSec) { H.lastSec = sec; hs.tick() }
  if (!H.viewer && left <= 0 && !H.closing) {
    H.closing = true;
    ({ spin: ask, q: judge, vote: resolve, reveal: next, final: ask })[G.phase]?.();
  }
}

function startGame() {
  const players = H.room.players || {}, G = H.G;
  const list = Object.entries(players);
  if (list.length < 2) return;
  unlock(); hs.q();
  G.roster = {}; list.forEach(([id, p]) => { G.roster[id] = { n: p.n, a: p.a || 0, l: lm(G), gs: 0, st: 0, bs: 0 }; vals(p.u).forEach(q => QBYID[q] && H.used.add(q)) });
  G.gid = uid();
  Object.assign(G, { round: 0, final: false, fround: 0, winner: null, pending: false, msg: "", res: null, doubts: [], block: 0, best: null, outs: [] });
  net.remove(R("ans")); net.remove(R("votes")); net.remove(R("ready")); net.remove(R("again")); G.againOk = [];
  if (list.length === 2) startFinal(); else spin();
}
function spin() {
  const G = H.G;
  const M = MD(G.mode);
  if (!H.bag.length || !M.BANK[H.bag[H.bag.length - 1]]) H.bag = shuffle(Object.keys(M.BANK));
  const th = H.bag.pop(), idx = M.themes.findIndex(t => t.k === th);
  G.theme = th; G.block = 0;
  G.spinTo = 360 * 6 - (idx * 60 + 30) + (Math.random() * 30 - 15);
  phase("spin", T_CD + T_SPIN);
}
function pickQ() {
  const G = H.G, { BANK, FINAL_POOL } = MD(G.mode);
  if (G.final) {
    // final: al azar, de las preguntas propias y de las cerradas con pocas respuestas
    let pool = FINAL_POOL.filter(q => !H.used.has(q.id));
    if (!pool.length) { FINAL_POOL.forEach(q => H.used.delete(q.id)); pool = FINAL_POOL.slice() }
    return pool[Math.random() * pool.length | 0];
  }
  const n = aliveIds().length, lo = n + 1, hi = n * 2 + 1, mid = (lo + hi) / 2;
  let pool = BANK[G.theme].filter(q => !H.used.has(q.id));
  if (!pool.length) { BANK[G.theme].forEach(q => H.used.delete(q.id)); pool = BANK[G.theme].slice() }
  // pocos jugadores: preguntas cerradas con pocas respuestas posibles (más coincidencias)
  if (n <= 4) {
    const small = pool.filter(q => !q.open && !q.rule && q.size > n && q.size <= n * 3 + 3);
    if (small.length) return small[Math.random() * small.length | 0];
  }
  let ok = pool.filter(q => q.p >= lo && q.p <= hi);
  // cuantos menos jugadores, más preguntas cerradas
  const closedShare = n <= 3 ? 1 : n <= 4 ? .8 : n <= 6 ? .5 : .3;
  const cl = ok.filter(q => !q.open), op = ok.filter(q => q.open);
  if (cl.length && op.length) ok = Math.random() < closedShare ? cl : op;
  return ok.length ? ok[Math.random() * ok.length | 0] : pool.sort((a, b) => Math.abs(a.p - mid) - Math.abs(b.p - mid))[0];
}
function ask() {
  const G = H.G, q = pickQ();
  H.q = q; H.used.add(q.id); ls.set("nc.used", [...H.used]);
  G.round++; if (G.final) G.fround++;
  G.q = { id: q.id, t: q.t, p: q.p, theme: G.final ? "fin" : G.theme, lvl: q.lvl };
  G.res = null; G.doubts = []; G.msg = ""; G.at = {};
  hs.q();
  phase("q", tAns(G));
}
function judge() {
  const G = H.G, a = H.room.ans?.[G.round] || {};
  const res = {};
  ids().forEach(id => { const raw = String(a[id] ?? "").slice(0, 60); res[id] = { a: raw, ...check(H.q, raw) } });
  G.res = res;
  const alive = aliveIds();
  // modo clase: las respuestas que no están en la lista las decide el profe
  const teach = G.mode === "clase";
  if (teach) ids().forEach(id => { if (res[id].st === "bad" && known(res[id].a, H.q)) res[id].st = "doubt" });
  // respuestas dudosas iguales se votan juntas
  const groups = [];
  alive.filter(id => res[id].st === "doubt").forEach(id => {
    let g = groups.find(d => same(d.c, res[id].c));
    if (!g) groups.push(g = { c: res[id].c, a: res[id].a, pids: [] });
    g.pids.push(id);
  });
  const doubts = groups.map((d, i) => {
    let v = teach ? [] : ids().filter(x => !d.pids.includes(x));
    if (G.final) { const juror = v.filter(x => roster()[x].l <= 0); v = juror.length ? juror : v }
    return { pid: "d" + i, pids: d.pids, a: d.a, c: d.c, v };
  });
  ids().filter(id => !alive.includes(id) && res[id].st === "doubt").forEach(id => res[id].st = "unk");
  G.doubts = doubts; G.teacher = teach && doubts.length > 0;
  if (G.teacher) { hs.vote(); phase("vote", T_TEACH) }
  else if (doubts.some(d => d.v.length)) { hs.vote(); phase("vote", T_VOTE) }
  else { settle(doubts.map(d => [d, "bad"])); reveal() }
}
function settle(list) {
  const res = H.G.res;
  list.forEach(([d, st]) => {
    d.pids.forEach(id => { res[id].st = st; if (st === "ok") res[id].voted = true });
    ids().filter(id => res[id].st === "unk" && same(res[id].c, d.c)).forEach(id => res[id].st = st);
  });
}
function resolve() {
  const G = H.G, v = H.room.votes?.[G.round] || {};
  settle(G.doubts.map(d => {
    if (G.teacher) return [d, v[d.pid]?.teacher === 1 ? "ok" : "bad"];
    const vs = vals(v[d.pid]); d.yes = vs.filter(x => x === 1).length; d.no = vs.filter(x => x === 0).length;
    return [d, d.yes > d.no ? "ok" : "bad"];
  }));
  reveal();
}
function reveal() {
  const G = H.G, res = G.res, alive = aliveIds(), before = {};
  ids().forEach(id => before[id] = roster()[id].l);
  // grupos de coincidencia (solo vivos y solo fuera de la final)
  const okA = alive.filter(id => res[id].st === "ok");
  let g = 0; const seen = new Set();
  okA.forEach((id, i) => {
    if (seen.has(id)) return;
    const grp = [id, ...okA.slice(i + 1).filter(j => !seen.has(j) && same(res[id].c, res[j].c))];
    if (grp.length > 1) { grp.forEach(j => { seen.add(j); res[j].dup = grp.filter(x => x !== j); res[j].grp = g }); g++ }
  });
  // eliminados: ¿habrían acertado/coincidido?
  ids().filter(id => !alive.includes(id)).forEach(id => {
    const r = res[id];
    if (r.st === "ok") { const w = ids().filter(j => j !== id && res[j].st === "ok" && same(r.c, res[j].c)); if (w.length) r.dup = w }
    r.ghost = true; r.would = r.st === "ok" && !r.dup;
    if (r.would) roster()[id].gs = (roster()[id].gs || 0) + 1;
  });
  alive.forEach(id => { const r = res[id]; r.lost = r.st !== "ok" || !!r.dup; if (r.lost) roster()[id].l-- });
  // rapidez: no se muestra, pero desempata la clasificación (fracción del tiempo usada; en blanco = todo el tiempo)
  ids().forEach(id => { const p = roster()[id], t = res[id].st === "blank" ? 1 : Math.min(1, (G.at?.[id] ?? tAns(G)) / tAns(G)); p.tt = (p.tt || 0) + t; p.tn = (p.tn || 0) + 1 });
  // respuestas originales
  const q = H.q;
  alive.forEach(id => {
    const r = res[id]; if (r.st !== "ok" || r.dup || !q) return;
    let sc = 0;
    if (r.voted) sc = 1;
    else if (r.gi != null && q.groups) { const n = q.groups.length, thr = q.theme === "fin" ? Math.max(3, Math.ceil(n / 2)) : Math.max(4, Math.ceil(q.p * 1.5)); if (r.gi >= thr && n > thr) sc = r.gi / n }
    if (sc > 0) { r.orig = true; if (!G.best || sc > G.best.s) G.best = { id, n: nameOf(id), a: r.a, q: G.q.t, s: sc } }
  });
  let after = aliveIds(); const msgs = [];
  const lost = alive.filter(id => res[id].lost);
  if (!after.length) {
    alive.forEach(id => roster()[id].l = before[id] > 0 && res[id].lost ? before[id] : roster()[id].l);
    alive.forEach(id => res[id].saved = true);
    G.outs = [];
    msgs.push(G.final ? "¡Los dos fallan a la vez! Recuperáis la vida y se repite." : "¡Todos caíais a la vez! Nadie queda eliminado.");
    after = aliveIds();
  } else {
    const out = alive.filter(id => roster()[id].l <= 0);
    if (out.length) msgs.push(`Eliminado${out.length > 1 ? "s" : ""}: ${out.map(nameOf).join(", ")}.`);
    G.outs = out;
    if (!lost.length) msgs.push(G.final ? "¡Los dos aciertan!" : "Ronda limpia: nadie pierde vida.");
  }
  if (after.length === 1) G.winner = after[0];
  else if (!G.final && after.length === 2) G.pending = true;
  // rachas
  alive.forEach(id => { const p = roster()[id], r = res[id]; p.st = r.lost ? 0 : (p.st || 0) + 1; p.bs = Math.max(p.bs || 0, p.st) });
  G.msg = msgs.join(" ");
  G.block++;
  const D = revealDur(ids().length, G.outs.length);
  H.revealMin = Date.now() + D;
  phase("reveal", Math.max(T_REVEAL, D + 6000 * SP));
}
const STEP = .66;
const revealDur = (n, outs) => (n * STEP + .6 + (outs ? 2.4 : 0)) * 1000;
function next() {
  const G = H.G;
  if (G.winner) return endGame();
  if (G.pending) return startFinal();
  if (G.final || G.block < G.perTheme) return ask();
  spin();
}
function startFinal() {
  const G = H.G; G.final = true; G.pending = false; G.fround = 0;
  hs.final(); phase("final", T_FINAL);
}
const QUOTES = ["El esfuerzo trae su recompensa a los más tenaces.", "Los grandes no siguen el camino: lo abren.", "Donde todos ven lo mismo, el campeón ve otra cosa.", "La gloria es de quien se atreve a pensar distinto.", "Ni la presión ni la duda pudieron contigo.", "Hoy la mente más afilada se lleva la corona.", "Las leyendas no se rinden: se rebuscan.", "Solo uno resiste hasta el final. Hoy, ese eres tú.", "La victoria pertenece a quien nunca deja de buscar."];
function endGame() { const G = H.G; G.quote = QUOTES[Math.floor(Math.random() * QUOTES.length)]; G.wins = G.wins || {}; G.wins[G.winner] = (G.wins[G.winner] || 0) + 1; hs.win(); phase("end", 0) }

// ---------- ruleta (pantalla y móvil) ----------
function wheelHTML(mode) {
  const TH = MD(mode).themes, n = TH.length, cx = 200, r = 190;
  const sl = TH.map((t, i) => {
    const a0 = (i * 360 / n - 90) * Math.PI / 180, a1 = ((i + 1) * 360 / n - 90) * Math.PI / 180, am = (a0 + a1) / 2;
    const x0 = cx + r * Math.cos(a0), y0 = cx + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cx + r * Math.sin(a1);
    const ix = cx + 120 * Math.cos(am) - 36, iy = cx + 120 * Math.sin(am) - 36;
    return `<path d="M${cx} ${cx}L${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}z" fill="${t.c}" stroke="#fff6e8" stroke-width="6"/><svg x="${ix}" y="${iy}" width="72" height="72" viewBox="0 0 64 64">${GLYPH[t.k]}</svg>`;
  }).join("");
  return `<div class="wheelwrap"><svg id="wheel" viewBox="0 0 400 400">${sl}<circle cx="200" cy="200" r="34" fill="#fff6e8"/><circle cx="200" cy="200" r="14" fill="#1d1412"/></svg><div class="pointer"></div></div>`;
}
// cuenta atrás 3, 2, 1, ¡A girar! antes de la ruleta (el = segundos ya pasados)
const cdHTML = el => el >= T_CD / 1000 ? "" : `<div class="cd" style="--o:${(-el).toFixed(2)}s"><span style="--i:0">3</span><span style="--i:1">2</span><span style="--i:2">1</span><span class="cgo" style="--i:3">¡A girar!</span></div>`;
function cdSounds(el, snd) {
  if (!snd) return;
  [0, .6, 1.2].forEach(t => t >= el && setTimeout(sfx.tick, (t - el) * 1000));
  if (1.8 >= el) setTimeout(sfx.go, (1.8 - el) * 1000);
  setTimeout(sfx.spin, Math.max(0, T_CD / 1000 - el) * 1000);
}
function spinWheel(deg, nameDelay, start = 0) {
  setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => { const w = $("#wheel"); if (w) w.style.transform = `rotate(${deg}deg)` })), start);
  setTimeout(() => $("#tname")?.classList.remove("hide"), nameDelay);
}
// ---------- detalles: vidas máximas, victorias, racha ----------
const lm = s => (s && s.lives) || 3;
// en la final, cada pregunta tiene 2 segundos menos (mínimo 5)
const qSecs = (s, k) => { const t = (s && s.tans) || 20; k = k ?? (s?.fround || 0); return s?.final ? Math.max(5, t - 2 * k) : t };
const tAns = s => qSecs(s) * 1000 * SP;
function cutHTML(s) {
  if (!s?.final) return "";
  const now = qSecs(s), prev = qSecs(s, (s.fround || 1) - 1), d = prev - now;
  return `<div class="cut">${d > 0 ? `<b>−${d} segundo${d > 1 ? "s" : ""}</b> · ahora tenéis ${now} s` : `Tiempo mínimo: ${now} s`}</div>`;
}
const CUP = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v4a6 6 0 0 1-12 0z" fill="#ffd23f"/><path d="M6 5H3c0 3 1.5 4.5 4 5M18 5h3c0 3-1.5 4.5-4 5" stroke="#ffd23f" stroke-width="2" fill="none"/><rect x="10.5" y="12" width="3" height="5" fill="#e0a800"/><rect x="7" y="17" width="10" height="4" rx="1.5" fill="#b8860b"/></svg>`;
const cup = n => n ? `<span class="cupb" title="Victorias">${CUP}<b>${n}</b></span>` : "";
const FLAME = `<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M16 1c2 7 10 11 10 22a10 10 0 0 1-20 0c0-6 3-9 5-12 0 4 2 6 4 6-2-6 0-11 1-16z" fill="#ff6a00"/><path d="M16 15c1 4 6 7 6 13a6 6 0 0 1-12 0c0-3 1.5-5 3-7 0 2 1 3 2 3-1-3 0-6 1-9z" fill="#ffc400"/></svg>`;
const flame = n => n >= 3 ? `<span class="flame" title="Racha de ${n}">${FLAME}<b>${n}</b></span>` : "";
const ORIG = `<span class="ogp">Respuesta original</span>`;
// ---------- marcador de vidas (todos los jugadores) ----------
function boardHTML(roster, max, res, wins, anim) {
  // los que han repetido respuesta van juntos
  const gk = id => res?.[id]?.grp ?? 999, out = p => (p.l > 0 ? 0 : 1);
  const list = Object.entries(roster || {}).sort((a, b) => out(a[1]) - out(b[1]) || gk(a[0]) - gk(b[0]) || (b[1].l || 0) - (a[1].l || 0));
  const ans = id => { const r = res?.[id]; if (!r) return ""; const good = r.ghost ? r.would : (!r.lost || r.saved); return `<span class="ba ${good ? "ok" : "ko"}">${r.a ? esc(r.a) : "sin respuesta"}${r.dup && !r.ghost ? ` <b class="rep">REPETIDA</b>` : ""}${r.orig ? ORIG : ""}</span>` };
  return `<div class="board">${list.map(([id, p], i) => { const out = !(p.l > 0); return `<div class="brow ${out ? "out" : ""}${anim ? " rv" : ""}"${anim ? ` style="--d:${(i * STEP).toFixed(2)}s"` : ""}>${av(p.a, 38, out ? "out" : res?.[id] ? (res[id].lost && !res[id].saved ? "sad" : res[id].st === "ok" ? "ok" : "") : "")}<span class="bn">${esc(p.n)}${cup(wins?.[id])}${ans(id)}</span>${out ? `<span class="bx">Eliminado</span>` : flame(p.st) + hearts(p.l, max)}</div>` }).join("")}</div>`;
}
// botones del profe (modo clase): en la pantalla o en el móvil del anfitrión si juega
function teachHTML(doubts, v, canDecide) {
  return `<div class="vote">${doubts.map(d => { const t = v?.[d.pid]?.teacher; return `<div class="v"><div>«${esc(d.a)}»<small>${esc(d.pids.map(id => (P.s?.roster || roster())[id]?.n || "?").join(", "))}</small></div>${t != null ? `<b style="color:${t ? "var(--ok)" : "var(--heart)"}">${t ? "Vale" : "No vale"}</b>` : canDecide ? `<div class="vbtn tb"><button class="yes" data-tv="1" data-p="${d.pid}">Vale</button><button class="no" data-tv="0" data-p="${d.pid}">No vale</button></div>` : `<span class="muted">Decidiendo…</span>`}</div>` }).join("")}</div>`;
}
// ---------- vistas de la pantalla ----------
function screenBar() {
  const G = H.G, n = G ? aliveIds().length : 0;
  barR.innerHTML = `${G && G.phase !== "lobby" ? `<span class="pill">Sala ${esc(H.code)}</span><span class="pill">${n} en juego</span>` : ""}<button class="ghost" id="exit" style="color:#fff;padding:8px 14px">Salir</button>${soundBtn()}`;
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
  const sub = G.final ? `Ronda ${G.fround}` : `Pregunta ${G.block + (G.phase === "reveal" ? 0 : 1)} de ${G.perTheme}`;
  return `<div class="qhead">${tile(th)}<b>${esc(THEMES[th].n)}</b><span class="muted">${sub}</span></div>`;
}
const TANS = [15, 20, 30];
function settingsHTML() {
  const G = H.G;
  return `<div class="modes"><div class="sl">Preguntas</div><div class="seg"><button class="${G.mode !== "clase" ? "on" : ""}" data-mode="normal">Normal</button><button class="${G.mode === "clase" ? "on" : ""}" data-mode="clase">Modo clase</button></div></div><div class="sets"><div><div class="sl">Vidas</div><div class="step"><button class="sm" data-lives="-1" aria-label="Menos vidas">−</button><b>${G.lives}</b><button class="sm" data-lives="1" aria-label="Más vidas">+</button></div></div>
    <div><div class="sl">Segundos</div><div class="step"><button class="sm" data-tans="-1" aria-label="Menos tiempo">−</button><b>${G.tans}</b><button class="sm" data-tans="1" aria-label="Más tiempo">+</button></div></div></div>
    <div class="botsbar"><div class="sl">Bots de prueba</div><div class="step"><button class="sm" data-bot="-1" aria-label="Quitar un bot">−</button><b>${botIds().length}</b><button class="sm" data-bot="1" aria-label="Añadir un bot">+</button></div></div>`;
}
const rulesTxt = G => `${G.lives} vidas · ${G.tans} s por pregunta · coincidir o fallar quita una vida · los dos últimos juegan la FINAL con las vidas que les queden.`;
const SV = {
  lobby() {
    const url = location.origin + location.pathname + "?sala=" + H.code + (MOCK ? "&mock" : "");
    return `<div class="lobby"><div class="panel joinbox">
      <div class="muted" style="font-weight:800">Entra desde el móvil o el ordenador</div>
      <div id="qr"></div><div class="url">${esc(url.replace(/^https?:\/\//, ""))}</div>
      <div class="muted" style="font-weight:800">o escribe el código</div><div class="code">${esc(H.code)}</div></div>
      <div class="panel"><h2 style="font-size:34px;margin-bottom:14px">Jugadores</h2><div id="live"></div>
      ${H.viewer ? `<p class="muted" style="margin-top:22px;font-weight:800">La partida empieza cuando el anfitrión pulse «Empezar».</p>` : `<div class="row" style="margin-top:26px;justify-content:space-between">
        ${settingsHTML()}<div><div style="font-weight:800;margin-bottom:6px">Preguntas por temática</div><div class="step"><button class="sm" data-per="-1" aria-label="Menos">−</button><b>${H.G.perTheme}</b><button class="sm" data-per="1" aria-label="Más">+</button></div></div>
        <button class="go" id="start">Empezar partida</button></div>`}
      <p class="muted tiny" style="margin:14px 0 0">${rulesTxt(H.G)}</p></div></div>`;
  },
  lobbyLive() {
    const ps = vals(H.room.players);
    const pe = Object.entries(H.room.players || {});
    return ps.length ? `<div class="chips">${pe.map(([id, p]) => `<span class="chip">${av(p.a, 44)}${esc(p.n)}${p.b ? `<span class="bot">BOT</span>` : ""}${cup(H.G.wins?.[id])}</span>`).join("")}</div><p class="muted" style="margin:10px 0 0">${ps.length} jugador${ps.length > 1 ? "es" : ""}${ps.length < 2 ? " · hacen falta al menos 2" : ""}</p>` : `<p class="muted">Esperando a que entren los jugadores…</p>`;
  },
  spin() {
    return `<div class="center"><div class="cdwrap">${wheelHTML(H.G.mode)}${cdHTML(Math.max(0, (T_CD + T_SPIN - (H.G.dl - Date.now())) / 1000))}</div><h1 id="tname" class="themename hide">${esc(THEMES[H.G.theme].n)}</h1></div>`;
  },
  q() {
    const G = H.G, n = aliveIds().length, rk = Math.min(1, n / G.q.p);
    const risk = G.final ? "" : `<div class="meter">≈${G.q.p} respuestas típicas para ${n} jugadores · riesgo ${rk >= .75 ? "alto" : rk >= .45 ? "medio" : "bajo"}</div>`;
    return `<div class="panel">${qHead()}${cutHTML(G)}<h1 class="bigq">${esc(G.q.t)}</h1>
      <div class="timer"><i id="tbar"></i></div><div class="row" style="justify-content:space-between"><span class="tnum" id="tnum">20</span>${risk}</div>
      <div class="sub" id="live"></div></div>`;
  },
  vote() {
    const G = H.G;
    if (G.teacher) return `<div class="panel">${qHead()}<h1 class="bigq" style="font-size:clamp(30px,4vw,52px)">${esc(G.q.t)}</h1>
      <p style="font-size:22px;font-weight:800;margin:18px 0 12px">Respuestas nuevas: decide el profe</p><p class="muted" style="margin:-6px 0 10px">No están en la lista. Si no se decide a tiempo, no valen.</p><div id="live"></div>
      <div class="timer"><i id="tbar"></i></div></div>`;
    return `<div class="panel">${qHead()}<h1 class="bigq" style="font-size:clamp(30px,4vw,52px)">${esc(G.q.t)}</h1>
      <p style="font-size:22px;font-weight:800;margin:18px 0 12px">¿Valen estas respuestas?</p><p class="muted" style="margin:-6px 0 10px">Solo vale si gana el Sí.</p><div id="live"></div>
      <div class="timer"><i id="tbar"></i></div></div>`;
  },
  voteLive() {
    const v = H.room.votes?.[H.G.round] || {};
    if (H.G.teacher) return teachHTML(H.G.doubts, v, !H.viewer && !H.headless);
    return `<div class="vote">${H.G.doubts.map(d => { const vs = vals(v[d.pid]); return `<div class="v"><div>«${esc(d.a)}»<small>${esc(d.pids.map(nameOf).join(", "))}</small></div><div class="vcount"><span style="color:var(--ok)">Sí ${vs.filter(x => x === 1).length}</span><span style="color:var(--heart)">No ${vs.filter(x => x === 0).length}</span></div></div>` }).join("")}</div>`;
  },
  reveal() {
    const G = H.G, res = G.res, al = ids().filter(id => !res[id]?.ghost);
    const gh = ids().filter(id => res[id]?.ghost);
    const label = r => r.saved ? "" : r.st === "blank" ? "Sin respuesta" : r.st === "bad" ? "No vale" : r.dup ? "Coincide" : "";
    // los que repiten la misma respuesta salen juntos en una sola tarjeta
    const units = []; al.forEach(id => { const r = res[id]; if (r.grp != null && !r.saved) { const u = units.find(x => x.grp === r.grp); if (u) return u.ids.push(id); units.push({ grp: r.grp, ids: [id] }) } else units.push({ ids: [id] }) });
    const cards = units.map((u, i) => {
      if (u.ids.length > 1) {
        const r0 = res[u.ids[0]], g = GC[u.grp % GC.length];
        return `<div class="ans hit dupc" style="animation-delay:${i * STEP}s;--d:${i * STEP}s;--g:${g};grid-column:span ${Math.min(u.ids.length, 3)}"><span class="tag">REPETIDA · −1 vida cada uno</span><span class="a">${esc(r0.a)}</span><div class="dupl">${u.ids.map(id => { const p = roster()[id]; return `<span class="dp">${av(p.a, 40, "sad")} <b>${esc(p.n)}</b>${hearts(p.l, lm(G), true)}</span>` }).join("")}</div></div>`;
      }
      const id = u.ids[0];
      const r = res[id], p = roster()[id], g = r.grp != null ? GC[r.grp % GC.length] : r.lost && !r.saved ? "#a3172b" : "";
      const max = lm(G);
      return `<div class="ans ${r.lost && !r.saved ? "hit" : ""}" style="animation-delay:${i * STEP}s;--d:${i * STEP}s;${g ? `--g:${g}` : ""}">${label(r) ? `<span class="tag">${label(r)}</span>` : r.orig ? `<span class="tag og">Respuesta original</span>` : ""}<span class="n">${av(p.a, 46, r.lost && !r.saved ? "sad" : "ok")} ${esc(p.n)}</span><span class="a ${r.a ? "" : "blank"}">${r.a ? esc(r.a) : "en blanco"}</span>${hearts(p.l, max, r.lost && !r.saved)}</div>`;
    }).join("");
    const ghosts = gh.length ? `<div class="ghosts"><span class="tiny" style="font-weight:800">En segundo plano:</span>${gh.map(id => { const r = res[id]; return `<span class="gh">${av(avOf(id), 20, "out")} ${esc(nameOf(id))}: ${r.a ? esc(r.a) : "—"} ${r.would ? "✓" : "✗"}</span>` }).join("")}</div>` : "";
    const after = units.length * STEP + .2;
    const outs = (G.outs || []).length ? `<div class="elim" style="--d:${after}s">${G.outs.map(id => `<div class="eo"><span class="x">${av(avOf(id), 150, "out")}</span><b>${esc(nameOf(id))}</b><span class="et">Eliminado</span></div>`).join("")}</div>` : "";
    return `<div class="panel" style="margin-bottom:16px;padding:18px 24px">${qHead()}<h2 style="font-size:clamp(24px,3vw,38px)">${esc(G.q.t)}</h2></div>
      <div class="cards">${cards}</div>${G.msg ? `<div class="msg late" style="--d:${after}s">${esc(G.msg)}</div>` : ""}${outs}<div class="late" style="--d:${after}s">${ghosts}<h3 class="btitle">Vidas</h3>${boardHTML(roster(), lm(G), G.res, G.wins)}${ghostRankHTML(G, null, 6)}</div><div class="foot"><span id="live"></span><span>Siguiente en <span id="tnum">17</span> s</span></div>`;
  },
  revealLive() {
    const r = H.room.ready?.[H.G.round] || {}, al = aliveIds(); return `Listos ${al.filter(id => r[id]).length} de ${al.length}`;
  },
  final() {
    const G = H.G, al = aliveIds();
    return `<div class="final"><h1>FINAL</h1><div class="vs"><span class="vsp">${av(avOf(al[0]), 96)}${esc(nameOf(al[0]))}${hearts(roster()[al[0]].l, lm(G))}</span><i>contra</i><span class="vsp">${av(avOf(al[1]), 96)}${esc(nameOf(al[1]))}${hearts(roster()[al[1]].l, lm(G))}</span></div>
      <p style="font-size:22px;margin-top:22px">Cada uno sigue con sus vidas. Fallar o coincidir quita una vida.<br>Preguntas más difíciles y <b>cada pregunta, 2 segundos menos</b> (hasta 5).</p></div>`;
  },
  end() {
    const G = H.G, w = G.winner, best = ids().filter(id => id !== w).sort((a, b) => (roster()[b].gs || 0) - (roster()[a].gs || 0))[0];
    const bs = best && roster()[best].gs ? `<p class="tiny" style="font-size:17px;margin-top:6px">Mejor en segundo plano: ${esc(nameOf(best))} (${roster()[best].gs} rondas superadas)</p>` : "";
    return `<div class="spot"></div><div class="win">${TROPHY}<div class="winav">${av(avOf(w), 120, "ok")}</div><h1>${esc(nameOf(w))}</h1><p class="quote">«${esc(G.quote || QUOTES[0])}»</p>${awards(G)}${tally(G)}${ghostRankHTML(G)}
      <div id="live" style="margin-top:22px"></div>${H.viewer ? "" : `<div class="row" style="justify-content:center;margin-top:14px"><button class="ghost" id="again" style="color:#fff">Empezar sin esperar</button><button class="ghost" id="lobby" style="color:#fff">Volver a la sala</button></div>`}</div>`;
  }
};
// ranking de eliminados: rondas superadas en segundo plano (para que sigan jugando)
function ghostRank(s) {
  // más rondas superadas primero; a igualdad, quien respondió más rápido
  const sp = p => p.tn ? p.tt / p.tn : 1;
  const e = Object.entries(s.roster || {}).filter(([, p]) => !(p.l > 0)).sort((a, b) => (b[1].gs || 0) - (a[1].gs || 0) || sp(a[1]) - sp(b[1]));
  return e.map(([id, p], i) => ({ id, p, pos: i + 1 }));
}
const MEDAL = ["", "🥇", "🥈", "🥉"];
function ghostRankHTML(s, me, limit = 99) {
  const r = ghostRank(s); if (!r.length) return "";
  return `<div class="grank"><h3>Ranking de eliminados</h3><p class="gsub">Rondas superadas después de ser eliminado</p>${r.slice(0, limit).map(({ id, p, pos }) => `<div class="grow ${id === me ? "me" : ""}"><span class="gpos">${p.gs ? MEDAL[pos] || pos + "º" : "–"}</span>${av(p.a, 26)}<span class="gn">${esc(p.n)}</span><b>${p.gs || 0}</b></div>`).join("")}</div>`;
}
function tally(s) {
  const e = Object.entries(s.roster || {}).map(([id, p]) => [id, p, (s.wins || {})[id] || 0]).sort((a, b) => b[2] - a[2]);
  if (!e.length) return "";
  return `<div class="tally"><h3>Victorias de la noche</h3>${e.map(([id, p, w]) => `<div class="trow ${id === s.winner ? "me" : ""}">${av(p.a, 28)}<span class="tn">${esc(p.n)}</span><b>${CUP}${w}</b></div>`).join("")}</div>`;
}
function awards(s) {
  const r = Object.values(s.roster || {}).sort((a, b) => (b.bs || 0) - (a.bs || 0))[0];
  const out = [];
  if (r && r.bs >= 2) out.push(`<div class="aw">${flame(Math.max(3, r.bs)).replace(/<b>\d+<\/b>/, `<b>${r.bs}</b>`)}<span><small>Mejor racha</small>${esc(r.n)} · ${r.bs} seguidas</span></div>`);
  if (s.best) out.push(`<div class="aw"><span class="ogp">Original</span><span><small>Respuesta más original</small>«${esc(s.best.a)}» · ${esc(s.best.n)}</span></div>`);
  return out.length ? `<div class="awards">${out.join("")}</div>` : "";
}
const TROPHY = `<svg class="trophy" viewBox="0 0 200 220" aria-hidden="true"><defs><linearGradient id="gold" x1="0" x2="1"><stop offset="0" stop-color="#b8860b"/><stop offset=".45" stop-color="#ffe27a"/><stop offset=".6" stop-color="#ffd23f"/><stop offset="1" stop-color="#a86f00"/></linearGradient></defs>
<g class="cup"><path d="M52 20h96v40c0 34-22 58-48 58S52 94 52 60z" fill="url(#gold)"/><path d="M52 34H28c0 30 14 44 34 46M148 34h24c0 30-14 44-34 46" stroke="url(#gold)" stroke-width="10" fill="none"/><path d="M70 30h12v36c0 12 4 22 10 28-14-4-22-16-22-30z" fill="#fff" fill-opacity=".35"/></g>
<rect x="88" y="116" width="24" height="34" fill="url(#gold)"/><path d="M60 150h80l10 30H50z" fill="url(#gold)"/><rect x="40" y="180" width="120" height="22" rx="6" fill="#3a2a1a"/></svg>`;

function renderScreen(full) {
  const G = H.G; if (!G || H.headless) return;
  document.body.classList.toggle("night", !!(G.phase === "final" || G.phase === "end" || (G.final && G.phase !== "lobby")));
  if (full || H.renderedSeq !== G.seq) {
    H.renderedSeq = G.seq;
    screenBar();
    app.innerHTML = SV[G.phase]();
    if (G.phase === "lobby") { const el = $("#qr"); if (el && window.QRCode) new QRCode(el, { text: location.origin + location.pathname + "?sala=" + H.code + (MOCK ? "&mock" : ""), width: 220, height: 220 }); else if (el) el.remove() }
    if (G.phase === "spin") { const el = Math.max(0, (T_CD + T_SPIN - (G.dl - Date.now())) / 1000); cdSounds(el, true); spinWheel(G.spinTo, T_CD + 4800 - el * 1000, Math.max(0, T_CD - el * 1000)) }
    if (G.phase === "reveal") {
      const al = ids().filter(id => !G.res?.[id]?.ghost), lost = al.some(id => G.res[id].lost && !G.res[id].saved);
      al.forEach((_, i) => setTimeout(sfx.flip, i * STEP * 1000));
      setTimeout(() => lost ? sfx.lose() : sfx.ok(), (al.length * STEP + .2) * 1000);
      if ((G.outs || []).length) setTimeout(sfx.out, (al.length * STEP + .8) * 1000);
    }
    if (G.phase === "end") confetti(true); else confetti(false);
  }
  const live = $("#live"); if (!live) return;
  live.innerHTML = G.phase === "end" ? againHTML(G, H.room.players) : G.phase === "lobby" ? SV.lobbyLive() : G.phase === "vote" ? SV.voteLive() : G.phase === "reveal" ? SV.revealLive() : liveChips();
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
const P = { av: (ls.get("nc.av", 0) | 0) % 8, code: null, pid: null, name: "", s: null, seqShown: -1, recv: 0, sent: {}, voted: {}, ready: {}, lastSec: -1, sounded: {} };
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
  } else { name = ps[pid].n; if (ps[pid].a != null) { P.av = ps[pid].a; ls.set("nc.av", P.av) } }
  ls.set("nc.pid." + code, pid); ls.set("nc.name", name); ls.set("nc.cur", { code, name, t: Date.now() });
  Object.assign(P, { code, pid, name });
  await net.set(`rooms/${code}/players/${pid}`, { n: name, a: P.av, t: Date.now(), u: ls.get("nc.seen", []).slice(-400) });
  sfx.join();
  net.on(`rooms/${code}/players`, pl => { P.players = pl || {}; if (P.s?.phase === "lobby" && !P.host) renderPhone() });
  net.on(`rooms/${code}/state`, s => { P.s = s; P.recv = Date.now(); if (s?.q?.id) { const seen = ls.get("nc.seen", []); if (!seen.includes(s.q.id)) { seen.push(s.q.id); ls.set("nc.seen", seen.slice(-400)) } } renderPhone() });
  setInterval(phoneTick, 200);
}
const PR = p => `rooms/${P.code}/${p}`;
const rk = s => s.gid + ":" + s.round;
function phoneTick() {
  const s = P.s; if (!s || !s.t) return;
  const left = P.recv + s.t - Date.now(), sec = Math.ceil(left / 1000);
  const total = s.phase === "vote" ? (s.teacher ? T_TEACH : T_VOTE) : s.phase === "reveal" ? T_REVEAL : tAns(s);
  const bar = $("#tbar"); if (bar) bar.style.transform = `scaleX(${Math.min(1, Math.max(0, left / total))})`;
  const num = $("#tnum"); if (num) num.textContent = Math.max(0, sec);
  if (s.phase === "q" && sec <= 3 && sec > 0 && sec !== P.lastSec && P.sent[rk(s)] == null) { P.lastSec = sec; sfx.tick() }
  if (s.phase === "q" && left <= 0) { const f = $("#af"); if (f) { f.querySelector("button").disabled = true } }
}
function phoneHead() {
  const s = P.s, me = s?.roster?.[P.pid];
  const max = lm(s);
  barR.innerHTML = `<button class="ghost" id="exit" style="color:#fff;padding:8px 14px;margin-right:8px">Salir</button>${soundBtn()}`;
  return `<div class="me"><span class="row" style="gap:8px">${av(P.av, 44, me && me.l <= 0 && !me.late ? "out" : "")}${esc(P.name)}</span>${me && !me.late && (me.l > 0) ? hearts(me.l, max) : me ? `<span class="pill">Eliminado</span>` : ""}</div>`;
}
function renderPhone(force) {
  const s = P.s; if (!s) return;
  const key = s.seq + ":" + s.phase;
  const live = $("#plive");
  if (!force && P.seqShown === key && live) { live.innerHTML = phoneLive(); return }
  const input = $("#ai"), keep = input ? input.value : null;
  P.seqShown = key; P.lastSec = -1;
  const me = s.roster?.[P.pid], ghost = me && me.l <= 0;
  document.body.classList.toggle("night", !!s.final && s.phase !== "lobby"); document.body.classList.add("phone");
  let h = phoneHead();
  if (ghost && !["lobby", "end"].includes(s.phase)) h += `<div class="ghostbar">${me.late ? "Has llegado con la partida empezada: juegas" : "Estás eliminado, pero sigues jugando"} en segundo plano. Tus respuestas no afectan a nadie.</div>`;
  h += PV[s.phase] ? PV[s.phase](s, me) : "";
  app.innerHTML = `<div class="ph">${h}<div id="plive"></div></div>`;
  $("#plive").innerHTML = phoneLive();
  if (keep != null && $("#ai")) $("#ai").value = keep;
  if ($("#ai") && document.activeElement !== $("#ai")) $("#ai").focus();
  const snd = P.sounded[key] ? null : (P.sounded[key] = 1, s.phase);
  if (s.phase === "spin") { const left = P.recv + s.t - Date.now(), el = Math.max(0, (T_CD + T_SPIN - left) / 1000); cdSounds(el, !!snd); spinWheel(s.spinTo, Math.max(0, left - 800), Math.max(0, T_CD - el * 1000)) }
  if (snd === "q") sfx.q(); if (snd === "final") sfx.final(); if (snd === "vote" && s.doubts?.some(d => d.v.includes(P.pid))) sfx.vote();
  if (snd === "reveal" && me) { const r = s.res?.[P.pid], nr = Object.keys(s.roster || {}).length; for (let i = 0; i < nr; i++) setTimeout(sfx.flip, i * STEP * 1000); setTimeout(() => r?.ghost ? (r.would ? sfx.ok() : sfx.lose()) : r?.lost && !r.saved ? (me.l <= 0 ? sfx.out() : sfx.lose()) : sfx.ok(), (nr * STEP + .3) * 1000) }
  if (s.phase === "end") { if (snd) sfx.win(); confetti(true) } else confetti(false);
  const qr = $("#qr"); if (qr && s.phase === "lobby") { if (window.QRCode) new QRCode(qr, { text: location.origin + location.pathname + "?sala=" + H.code + (MOCK ? "&mock" : ""), width: 170, height: 170 }); else qr.remove() }
}
function againHTML(s, players) {
  const all = Object.entries(players || {}), ok = new Set(s.againOk || []);
  if (!all.length) return "";
  return `<div class="again"><p><b>Jugar otra vez:</b> ${ok.size} de ${all.length} listos</p><div class="chips">${all.map(([id, p]) => `<span class="chip ${ok.has(id) ? "on" : ""}">${av(p.a, 24)}${esc(p.n)}${ok.has(id) ? " ✓" : ""}</span>`).join("")}</div></div>`;
}
function phoneLive() {
  const s = P.s;
  if (s?.phase === "end") return againHTML(s, { ...(s.roster || {}), ...(P.players || {}) });
  if (s?.phase === "lobby" && !P.host) return `<div class="panel"><h2>Jugadores</h2>${playersChips({ ...(s.pl || {}), ...(P.players || {}) }, s.wins)}</div>`;
  return "";
}
const playersChips = (pl, wins) => { const e = Object.entries(pl || {}); return e.length ? `<div class="chips">${e.map(([id, p]) => `<span class="chip">${av(p.a, 42)}${esc(p.n)}${p.b ? `<span class="bot">BOT</span>` : ""}${cup(wins?.[id])}</span>`).join("")}</div><p class="muted tiny" style="margin:8px 0 0">${e.length} jugador${e.length > 1 ? "es" : ""}</p>` : "" };
function hostLobby() {
  const base = location.origin + location.pathname, mk = MOCK ? "&mock" : "";
  const ps = vals(H.room.players);
  return `<div class="panel center"><div class="muted" style="font-weight:800">Código de la sala</div><div class="code" style="font-size:56px">${esc(H.code)}</div>
    <div id="qr" style="display:flex;justify-content:center;margin:8px 0"></div><div class="url tiny">${esc((base + "?sala=" + H.code).replace(/^https?:\/\//, ""))}</div></div>
    <div class="panel"><h2>Jugadores</h2>${playersChips(H.room.players, H.G.wins)}
    ${settingsHTML()}
    <button class="go" id="start" style="width:100%;margin-top:16px" ${ps.length < 2 ? "disabled" : ""}>${ps.length < 2 ? "Hacen falta 2 jugadores" : "Empezar partida"}</button>
    <p class="muted tiny" style="margin:12px 0 0">Deja esta pantalla abierta: tu móvil dirige la partida.</p>
    <p class="muted tiny" style="margin:6px 0 0">¿Tele u ordenador? Abre <b>${esc((base + "?ver=" + H.code).replace(/^https?:\/\//, ""))}</b>${mk ? "&amp;mock" : ""}</p></div>`;
}
const PV = {
  lobby: () => P.host ? hostLobby() : `<div class="panel center"><div class="state">¡Estás dentro!</div><p class="muted">Esperando a que empiece la partida.</p></div>`,
  spin: s => `<div class="center pwheel"><div class="cdwrap">${wheelHTML(s.mode)}${cdHTML(Math.max(0, (T_CD + T_SPIN - (P.recv + s.t - Date.now())) / 1000))}</div><div id="tname" class="state hide" style="margin-top:16px;color:#fff">${esc(THEMES[s.theme].n)}</div></div>`,
  final: (s, me) => `<div class="final" style="padding:4vh 0"><h1 style="font-size:96px">FINAL</h1><p style="font-size:19px">${me && me.l > 0 ? "¡Estás en la final! Sigues con tus vidas. Fallar o coincidir quita una vida. Cada pregunta, 2 segundos menos." : "Sigues jugando en segundo plano."}</p></div>`,
  q: (s, me) => {
    const mine = P.sent[rk(s)];
    const head = `<div class="panel"><div class="row" style="gap:10px;margin-bottom:10px">${tile(s.q.theme, 40)}<b>${esc(THEMES[s.q.theme].n)}</b></div>${cutHTML(s)}<h1 class="phq">${esc(s.q.t)}</h1><div class="timer"><i id="tbar"></i></div>`;
    if (mine != null) return head + `<div class="state" style="margin-top:14px">Enviada</div><p class="center" style="font-size:22px;font-weight:800;margin:0">«${esc(mine || "en blanco")}»</p><p class="muted center">Espera a que respondan los demás.</p></div>`;
    return head + `<form id="af"><input id="ai" type="text" maxlength="40" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="Algo que nadie más diga"><button class="go" style="width:100%;margin-top:12px">Enviar</button></form></div>`;
  },
  vote: (s, me) => {
    if (s.teacher) {
      const own = s.doubts.find(d => (d.pids || []).includes(P.pid));
      let h = `<div class="panel"><p class="muted" style="margin:0 0 4px;font-weight:800">${esc(s.q.t)}</p><div class="state" style="text-align:left">Decide el profe</div>`;
      if (P.host) h += `<p class="muted" style="margin:0">Estas respuestas no están en la lista. ¿Valen?</p><div id="tvote">${teachHTML(s.doubts, H.room.votes?.[s.round], true)}</div>`;
      else h += own ? `<p style="font-weight:800">Tu respuesta «${esc(own.a)}» no está en la lista. El profe está decidiendo si vale.</p>` : `<p class="muted">El profe está revisando algunas respuestas.</p>`;
      return h + `<div class="timer"><i id="tbar"></i></div></div>`;
    }
    const mine = s.doubts.filter(d => d.v.includes(P.pid));
    const own = s.doubts.find(d => (d.pids || []).includes(P.pid));
    let h = `<div class="panel"><p class="muted" style="margin:0 0 4px;font-weight:800">${esc(s.q.t)}</p><div class="state" style="text-align:left">¿Es válida?</div><p class="muted" style="margin:0">Solo vale si gana el Sí.</p>`;
    if (own) h += `<p style="font-weight:800">Tu respuesta «${esc(own.a)}» no está en la lista: la están votando los demás.${own.pids.length > 1 ? " (También la dijo alguien más.)" : ""}</p>`;
    h += mine.map(d => { const v = P.voted[rk(s) + ":" + d.pid]; return `<div style="margin-top:16px"><div style="font:800 26px 'Baloo 2'">«${esc(d.a)}»</div>${v != null ? `<p class="muted" style="margin:6px 0 0">Has votado ${v ? "sí" : "no"}.</p>` : `<div class="vbtn"><button class="yes" data-v="1" data-p="${d.pid}">Sí vale</button><button class="no" data-v="0" data-p="${d.pid}">No vale</button></div>`}</div>` }).join("");
    if (!mine.length && !own) h += `<p class="muted">Los demás están votando unas respuestas dudosas.</p>`;
    return h + `<div class="timer"><i id="tbar"></i></div></div>`;
  },
  reveal: (s, me) => {
    const r = s.res?.[P.pid]; if (!r || !me) return `<div class="panel center"><div class="state">Mira la pantalla</div></div>`;
    const names = l => (l || []).map(id => s.roster[id]?.n).filter(Boolean).join(", ");
    let cls, title, txt;
    if (r.ghost) { cls = "ghost"; title = r.would ? "Habrías superado la ronda" : "Habrías caído"; txt = r.st === "blank" ? "No respondiste a tiempo." : r.st === "bad" ? "Tu respuesta no habría valido." : r.st === "unk" ? "Tu respuesta no está en la lista (no se votó)." : r.dup ? `Habrías coincidido con ${esc(names(r.dup))}.` : "Tu respuesta habría valido."; const gr = ghostRank(s), mine = gr.find(x => x.id === P.pid); txt += mine ? `<br><b>Vas ${mine.pos}º de ${gr.length} en el ranking de eliminados</b> (${me.gs || 0} rondas).` : "" }
    else if (r.saved) { cls = "good"; title = "¡Salvado!"; txt = esc(s.msg) }
    else if (!r.lost) { cls = "good"; title = "¡Superada!"; txt = "Conservas tus vidas." }
    else { cls = "bad"; title = me.l <= 0 ? "Sin vidas" : "−1 vida"; txt = r.st === "blank" ? "No respondiste a tiempo." : r.st === "bad" ? "Tu respuesta no es válida." : `Coincidiste con ${esc(names(r.dup))}.`; if (me.l <= 0) txt += " Sigues jugando en segundo plano." }
    const rd = P.ready[rk(s)];
    if (r.orig && !r.ghost) txt += `<br><span class="ogp big">Respuesta original</span>`;
    const first = !P.rvShown?.[rk(s)]; P.rvShown = { [rk(s)]: 1 };
    const after = first ? (Object.keys(s.roster || {}).length * STEP + .2).toFixed(2) : 0;
    return `<div class="panel" style="padding:14px 16px;margin-bottom:12px"><p class="tiny" style="margin:0 0 8px;font-weight:800">${esc(s.q?.t || "")}</p>${boardHTML(s.roster, lm(s), s.res, s.wins, first)}</div>
      <div class="late" style="--d:${after}s"><div class="res ${cls}"><div class="disp">${title}</div><p>${txt}</p></div>
      <button class="go" id="ready" style="width:100%;margin-top:16px" ${rd ? "disabled" : ""}>${rd ? "Esperando a los demás…" : "Listo"}</button>
      <p class="muted center tiny" style="color:#fff;opacity:.8">Sigue cuando todos estéis listos o en <span id="tnum">17</span> s.</p>${ghostRankHTML(s, P.pid)}</div>`;
  },
  end: (s, me) => { const w = s.roster?.[s.winner] || {}, mine = s.winner === P.pid;
    return `<div class="win pwin">${TROPHY}<div class="winav">${av(w.a, 96, "ok")}</div><h1>${mine ? "¡Has ganado!" : esc(w.n || "")}</h1><p class="quote">«${esc(s.quote || "")}»</p>${awards(s)}${tally(s)}${ghostRankHTML(s, P.pid)}
      ${P.againGid === s.gid ? `<button class="go" disabled style="width:100%;margin-top:18px">Esperando a los demás…</button>` : `<button class="go" id="pagain" style="width:100%;margin-top:18px">Jugar otra vez</button>`}</div>` }
};

// ================= INICIO =================
function home(msg) {
  const code = (params.get("sala") || "").toUpperCase();
  barR.innerHTML = "";
  app.innerHTML = `<div class="hero"><h1>Rebuscados</h1><p>Responde algo que encaje… y que nadie más diga.</p></div>
  <div class="home">
    <form class="panel" id="jf"><h2>Unirme a una partida</h2>
      <label for="jc" style="font-weight:800">Código de la sala</label><input id="jc" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code)}" placeholder="ABCD" style="text-transform:uppercase;letter-spacing:.2em;font-weight:800">
      <label for="jn" style="font-weight:800">Tu nombre</label><input id="jn" type="text" maxlength="16" autocomplete="off" value="${esc(ls.get("nc.name", ""))}" placeholder="Cómo te verán los demás">
      <div style="font-weight:800">Tu icono</div><div class="avpick" role="radiogroup" aria-label="Tu icono">${AV.map((_, i) => `<button type="button" role="radio" aria-checked="${i === P.av}" aria-label="${AV[i].n}" data-av="${i}">${av(i, 44)}</button>`).join("")}</div>
      <p class="err" id="jerr">${esc(msg || "")}</p><button class="go">Entrar</button><button type="button" class="ghost" id="watch" style="margin-top:8px">Ver en pantalla grande</button></form>
    ${code ? "" : `<div class="panel"><h2>Crear sala</h2><p class="err" id="cerr"></p><button class="go" id="createplay" style="width:100%">Crear y jugar</button><button class="ghost" id="create" style="width:100%;margin-top:10px">Crear sin jugar (pantalla grande)</button></div>`}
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
  if (b.id === "exit") return leave();
  if (b.id === "create") return createRoom(false);
  if (b.id === "createplay") return createRoom(true);
  if (b.id === "watch") return watch($("#jc").value);
  if (b.id === "start") return startGame();
  if ((b.dataset.lives || b.dataset.tans || b.dataset.mode) && H.G?.phase === "lobby" && !H.viewer) {
    if (b.dataset.mode) { H.G.mode = b.dataset.mode; ls.set("nc.mode", b.dataset.mode); H.bag = [] }
    const G = H.G;
    if (b.dataset.lives) G.lives = Math.max(2, Math.min(5, G.lives + +b.dataset.lives));
    if (b.dataset.tans) G.tans = TANS[Math.max(0, Math.min(TANS.length - 1, TANS.indexOf(G.tans) + +b.dataset.tans))];
    publish(); return H.headless ? renderPhone(true) : renderScreen(true);
  }
  if (b.dataset.bot && H.G?.phase === "lobby" && !H.viewer) return addBot(+b.dataset.bot);
  if (b.dataset.per) { H.G.perTheme = Math.max(1, Math.min(8, H.G.perTheme + +b.dataset.per)); ls.set("nc.per", H.G.perTheme); publish(); return renderScreen(true) }
  if (b.id === "again" && !H.viewer) return startGame();
  if (b.id === "pagain" && P.code && P.s) { P.againGid = P.s.gid; net.set(PR(`again/${P.pid}`), P.s.gid); return renderPhone(true) }
  if (b.id === "lobby") { H.G.phase = "lobby"; H.G.roster = {}; return phase("lobby", 0) }
  if (b.dataset.tv != null && b.dataset.tv !== undefined && b.dataset.p && H.G?.teacher && H.G.phase === "vote" && !H.viewer) { b.parentNode.querySelectorAll("button").forEach(x => x.disabled = true); return net.set(R(`votes/${H.G.round}/${b.dataset.p}/teacher`), +b.dataset.tv) }
  if (b.dataset.v && P.s) { const s = P.s; P.voted[rk(s) + ":" + b.dataset.p] = +b.dataset.v; net.set(PR(`votes/${s.round}/${b.dataset.p}/${P.pid}`), +b.dataset.v); return renderPhone(true) }
  if (b.id === "ready" && P.s) { P.ready[rk(P.s)] = 1; net.set(PR(`ready/${P.s.round}/${P.pid}`), 1); return renderPhone(true) }
});
(async () => {
  try { net = await makeNet() } catch (e) { net = null }
  if (!net) {
    app.innerHTML = `<div class="panel"><h2>Falta conectar la base de datos</h2><p>Pega la configuración de Firebase en <b>firebase-config.js</b>. Para probar sin Firebase en un mismo navegador, añade <b>?mock</b> a la dirección.</p></div>`;
    return;
  }
  const ver = params.get("ver"); if (ver) return watch(ver);
  const fresh = x => x && Date.now() - x.t < 8 * 3600e3;
  const hostS = ls.get("nc.host", null), cur = ls.get("nc.cur", null), sala = (params.get("sala") || "").toUpperCase();
  if (fresh(hostS) && (!sala || sala === hostS.code)) return resumeRoom(hostS);
  if (fresh(cur) && (!sala || sala === cur.code)) { home(); return join(cur.code, cur.name) }
  home();
})();
