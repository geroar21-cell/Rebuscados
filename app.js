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
const JUNK = new Set(["cosarara", "cosararas", "cosa", "cosas", "algo", "nose", "nolose", "nidea", "niidea", "nada", "loquesea", "cualquiera", "cualquiercosa", "nosenada", "pasapalabra", "paso", "nosequeponer", "nolosequeponer", "xd", "jaja", "jajaja", "jajajaja", "asdf", "aaa", "nosequedecir", "nolosabemos", "otro", "otra", "etc"]);
function check(q, raw) {
  raw = String(raw || "").trim();
  if (!raw) return { st: "blank" };
  const k = key(raw);
  // respuestas de relleno: siempre erróneas, nunca dudosas
  if (JUNK.has(k) || /^(cosa|algo)(rar[ao]s?|asi|cualquiera)?$/.test(k)) return { st: "bad", c: k, junk: true };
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
// ---------------- iconos de jugador: 8 monstruos ----------------
const INK = "#111";
let MOOD = "";
// ojo de monstruo según el ánimo: normal, contento (ok), triste (sad) o eliminado (out)
const me = (x, y, r) => {
  const w = Math.max(3, r * .45);
  if (MOOD === "ok") return `<path d="M${x - r} ${y + r * .3}q${r} ${-r * 1.6} ${2 * r} 0" stroke="${INK}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  if (MOOD === "out") { const d = r * .7; return `<path d="M${x - d} ${y - d}l${2 * d} ${2 * d}M${x + d} ${y - d}l${-2 * d} ${2 * d}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>` }
  const o = `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="4"/>`;
  if (MOOD === "sad") return o + `<circle cx="${x}" cy="${y + r * .35}" r="${r * .5}" fill="${INK}"/><path d="M${x - r} ${y - r - (x < 50 ? 2 : 7)}L${x + r} ${y - r - (x < 50 ? 7 : 2)}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;
  return o + `<circle cx="${x + r * .2}" cy="${y + r * .15}" r="${r * .5}" fill="${INK}"/><circle cx="${x + r * .35}" cy="${y - r * .2}" r="${r * .17}" fill="#fff"/>`;
};
const mouth = (d, f = "none") => MOOD === "sad" || MOOD === "out" ? "" : `<path d="${d}" fill="${f}"/>`;
const sadM = (x, y, w = 12) => MOOD === "sad" || MOOD === "out" ? `<path d="M${x - w / 2} ${y + 4}q${w / 2} -7 ${w} 0" fill="none"/>` : "";
const AV = [
  { n: "Cíclope", c: "#d3f9d8", g: () => `<path d="M30 34l-8-20 18 12M70 34l8-20-18 12" fill="#fff4e6"/><path d="M50 22c22 0 34 18 34 40v38H16V62c0-22 12-40 34-40z" fill="#51cf66"/>${me(50, 50, 14)}${mouth("M36 74q14 10 28 0z", "#c92a2a")}${sadM(50, 74, 16)}` },
  { n: "Fantasmín", c: "#e5dbff", g: () => `<path d="M40 22l-6-12M60 22l6-12"/><circle cx="33" cy="9" r="4" fill="#ffd43b"/><circle cx="67" cy="9" r="4" fill="#ffd43b"/><path d="M50 20c18 0 30 14 30 32v40l-8-6-8 6-7-6-7 6-7-6-8 6-8-6V52c0-18 12-32 30-32z" fill="#9775fa"/>${me(41, 48, 8)}${me(59, 48, 8)}${mouth("M44 66q6 6 12 0")}${sadM(50, 66)}` },
  { n: "Peludo", c: "#ffe8cc", g: () => `<path d="M16 100V50l6-14 6 8 6-14 8 10 8-14 8 14 8-10 6 14 6-8 6 14v50z" fill="#ff922b"/>${me(36, 56, 7)}${me(50, 50, 8)}${me(64, 56, 7)}${mouth("M38 74q12 8 24 0")}${sadM(50, 74, 18)}` },
  { n: "Bocazas", c: "#d0ebff", g: () => `<circle cx="20" cy="40" r="9" fill="#339af0"/><circle cx="80" cy="40" r="9" fill="#339af0"/><circle cx="50" cy="56" r="34" fill="#4dabf7"/>${me(39, 44, 8)}${me(61, 44, 8)}${MOOD === "sad" || MOOD === "out" ? `<path d="M34 76q16-12 32 0z" fill="#862e9c"/>` : `<path d="M28 62h44q-4 20-22 20T28 62z" fill="#862e9c"/><path d="M33 62l4 7 4-7M59 62l4 7 4-7" fill="#fff" stroke-width="2.5"/>`}` },
  { n: "Unicornio", c: "#ffdeeb", g: () => `<path d="M50 4l7 22H43z" fill="#ffd43b"/><path d="M47 12l6 3M45 19l8 3" stroke-width="2"/><path d="M50 24c20 0 34 16 34 36 0 18-14 32-34 32S16 78 16 60c0-20 14-36 34-36z" fill="#f783ac"/><path d="M22 44c4-14 14-20 22-20-8 8-6 16-2 20" fill="#9775fa"/>${me(40, 58, 7)}${me(60, 58, 7)}${mouth("M44 74q6 5 12 0")}${sadM(50, 74)}` },
  { n: "Rayas", c: "#fff3bf", g: () => `<path d="M36 16l-6-10 12 6M64 16l6-10-12 6" fill="#fcc419"/><path d="M20 100V46c0-20 14-32 30-32s30 12 30 32v54z" fill="#fcc419"/><path d="M21 40h12M67 40h12M20 56h10M70 56h10M20 72h10M70 72h10" stroke-width="5"/>${me(42, 46, 8)}${me(58, 46, 8)}${mouth("M40 64q10 8 20 0")}${sadM(50, 64, 16)}` },
  { n: "Diablillo", c: "#ffe3e3", g: () => `<path d="M26 34q-6-18 6-26 0 12 10 16M74 34q6-18-6-26 0 12-10 16" fill="#fff"/><circle cx="50" cy="56" r="32" fill="#ff6b6b"/>${me(39, 50, 8)}${me(61, 50, 8)}${MOOD ? "" : `<path d="M32 40l12 5M68 40l-12 5" stroke-width="4"/>`}${mouth("M38 68q12 10 24 0")}${MOOD === "sad" || MOOD === "out" ? "" : `<path d="M42 70l3 6 3-5M54 71l3 5 3-6" fill="#fff" stroke-width="2"/>`}${sadM(50, 70, 16)}` },
  { n: "Gota", c: "#c3fae8", g: () => `<path d="M50 8C40 30 20 46 20 64a30 30 0 0 0 60 0C80 46 60 30 50 8z" fill="#20c997"/><path d="M32 58a10 10 0 0 1 6-10" stroke="#fff" fill="none"/>${me(41, 64, 8)}${me(59, 64, 8)}${mouth("M44 80q6 5 12 0")}${sadM(50, 80)}` },
];

// frutas con cara (para que cada jugador tenga un icono distinto)
const fc = (x, y, k = 1) => `<g stroke="none"><ellipse cx="${x - 9 * k}" cy="${y}" rx="${3.4 * k}" ry="${4.4 * k}" fill="${INK}"/><ellipse cx="${x + 9 * k}" cy="${y}" rx="${3.4 * k}" ry="${4.4 * k}" fill="${INK}"/><circle cx="${x - 8 * k}" cy="${y - 1.6 * k}" r="${1.5 * k}" fill="#fff"/><circle cx="${x + 10 * k}" cy="${y - 1.6 * k}" r="${1.5 * k}" fill="#fff"/><ellipse cx="${x - 16 * k}" cy="${y + 7 * k}" rx="${4.5 * k}" ry="${2.8 * k}" fill="#ff8fab" opacity=".85"/><ellipse cx="${x + 16 * k}" cy="${y + 7 * k}" rx="${4.5 * k}" ry="${2.8 * k}" fill="#ff8fab" opacity=".85"/></g><path d="M${x - 5 * k} ${y + 5 * k}q${5 * k} ${6 * k} ${10 * k} 0" fill="none" stroke-width="${3 * k}"/>`;
AV.push(
  { n: "Aguacate", c: "#d3f9d8", g: () => `<path d="M50 10c18 0 30 22 30 46 0 20-13 34-30 34S20 76 20 56c0-24 12-46 30-46z" fill="#2b8a3e"/><path d="M50 20c13 0 22 18 22 37 0 15-9 26-22 26s-22-11-22-26c0-19 9-37 22-37z" fill="#c0eb75" stroke="none"/><circle cx="50" cy="66" r="11" fill="#8d5524"/>${fc(50, 44, .8)}` },
  { n: "Sandía", c: "#ffe3e3", g: () => `<path d="M10 38a40 40 0 0 0 80 0z" fill="#2f9e44"/><path d="M17 38a33 33 0 0 0 66 0z" fill="#ff6b6b" stroke="none"/><g stroke="none" fill="${INK}"><ellipse cx="32" cy="62" rx="2" ry="3"/><ellipse cx="50" cy="68" rx="2" ry="3"/><ellipse cx="68" cy="62" rx="2" ry="3"/></g><path d="M10 38h80"/>${fc(50, 46, .75)}` },
  { n: "Fresa", c: "#e6fcf5", g: () => `<path d="M50 90C30 80 14 62 16 44c1-10 9-16 18-15 6 0 11 3 16 3s10-3 16-3c9-1 17 5 18 15 2 18-14 36-34 46z" fill="#fa5252"/><path d="M50 32l-14-14 10 2 4-10 4 10 10-2z" fill="#40c057"/><g stroke="none" fill="#ffe066"><ellipse cx="28" cy="50" rx="1.6" ry="2.4"/><ellipse cx="72" cy="50" rx="1.6" ry="2.4"/><ellipse cx="36" cy="70" rx="1.6" ry="2.4"/><ellipse cx="64" cy="70" rx="1.6" ry="2.4"/><ellipse cx="50" cy="80" rx="1.6" ry="2.4"/></g>${fc(50, 52, .75)}` },
  { n: "Piña", c: "#fff9db", g: () => `<path d="M50 30l-12-20 10 8 2-14 2 14 10-8z" fill="#40c057"/><ellipse cx="50" cy="62" rx="26" ry="31" fill="#fcc419"/><path d="M30 46l40 34M30 66l30 24M38 36l36 30M70 46L30 80M70 66L42 90M62 36L26 66" stroke-width="2" opacity=".35"/>${fc(50, 60, .75)}` },
  { n: "Naranja", c: "#d0ebff", g: () => `<circle cx="50" cy="56" r="32" fill="#ff922b"/><path d="M50 24q-2-10 4-14" fill="none"/><path d="M52 22q14-12 26-4-12 10-26 4z" fill="#40c057"/><g stroke="none" fill="#fff" opacity=".5"><circle cx="34" cy="40" r="3"/><circle cx="40" cy="34" r="1.8"/></g>${fc(50, 58, .85)}` },
  { n: "Cereza", c: "#fff0f6", g: () => `<path d="M34 54q6-26 26-44M66 58Q62 34 60 10" fill="none" stroke-width="3.5"/><path d="M60 10q14-6 20 6-12 4-20-6z" fill="#40c057"/><circle cx="32" cy="66" r="20" fill="#e03131"/><circle cx="68" cy="70" r="18" fill="#c92a2a"/>${fc(32, 66, .55)}${fc(68, 70, .5)}` },
  { n: "Limón", c: "#e7f5ff", g: () => `<path d="M14 54c0-18 16-30 36-30s36 12 36 30-16 30-36 30-36-12-36-30z" fill="#ffe066"/><path d="M14 54l-6-4M86 54l6-4" stroke-width="5"/><path d="M48 24q4-10 16-10-2 12-16 10z" fill="#40c057"/>${fc(50, 54, .85)}` },
  { n: "Manzana", c: "#ebfbee", g: () => `<path d="M50 30c-8-6-34-6-34 22 0 22 16 40 28 40 3 0 4-2 6-2s3 2 6 2c12 0 28-18 28-40 0-28-26-28-34-22z" fill="#ff6b6b"/><path d="M50 30q-2-12 4-20" fill="none"/><path d="M54 22q12-14 24-6-12 12-24 6z" fill="#40c057"/><g stroke="none" fill="#fff" opacity=".55"><ellipse cx="30" cy="46" rx="4" ry="7" transform="rotate(20 30 46)"/></g>${fc(50, 60, .85)}` }
);
const TEAR = `<path d="M30 60q-4 7 0 10q4-3 0-10z" fill="#4dabf7" stroke="${INK}" stroke-width="1.8"/>`;
const av = (i, s = 30, mood = "") => {
  const a = AV[(+i || 0) % AV.length]; MOOD = ""; const g = a.g();
  const b = Math.max(2, Math.round(s / 15));
  return `<span class="av" style="width:${s}px;height:${s}px;background:${a.c};--b:${b}px"><svg viewBox="0 0 100 100" aria-hidden="true"><g stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${g}</g></svg></span>`;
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
    const isSmall = q => !q.open && !q.rule && q.size > n && q.size <= n * 3 + 3;
    let small = pool.filter(isSmall);
    // si ya han salido todas, se repiten antes que pasar a preguntas genéricas
    if (!small.length) { const all = BANK[G.theme].filter(isSmall); all.forEach(q => H.used.delete(q.id)); small = all }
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
  if (teach) ids().forEach(id => { if (res[id].st === "bad" && !res[id].junk && known(res[id].a, H.q)) res[id].st = "doubt" });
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
// el tiempo baja 2 s cada 2 preguntas (en la final, 2 s cada pregunta), hasta 5 s
const qK = (r, f, fin) => fin ? Math.floor(Math.max(0, r - f) / 2) + f : Math.floor(Math.max(0, r - 1) / 2);
const qSecs = (s, back = 0) => { const t = (s && s.tans) || 20, r = (s?.round || 1) - back, f = Math.max(0, (s?.fround || 0) - back); return Math.max(5, t - 2 * qK(r, f, s?.final && f > 0)) };
const tAns = s => qSecs(s) * 1000 * SP;
// aviso en la pantalla de resultados: la siguiente pregunta tendrá menos tiempo
function nextCutHTML(s) {
  if (!s || s.final) return "";
  const n = { ...s, round: (s.round || 0) + 1 }, d = qSecs(s) - qSecs(n);
  return d > 0 ? `<div class="cut nextcut">Siguiente pregunta: <b>−${d} segundos</b> (${qSecs(n)} s)</div>` : "";
}
const CUTSEEN = {};
const cutFresh = s => { const k = (s.gid || "") + ":" + s.round; CUTSEEN[k] = CUTSEEN[k] || Date.now(); return Date.now() - CUTSEEN[k] < 400 };
function cutHTML(s) {
  if (!s || (s.round || 0) < 2) return "";
  const now = qSecs(s), prev = qSecs(s, 1), d = prev - now;
  if (d > 0) return `<div class="cut"><b>−${d} segundo${d > 1 ? "s" : ""}</b> · ahora tenéis ${now} s</div>${cutFresh(s) ? "" : "<!--"}<div class="cutbig" aria-hidden="true"><div><b>−${d} s</b><span>Ahora tenéis ${now} segundos</span></div></div>${cutFresh(s) ? "" : "-->"}`;
  return s.final && now === 5 ? `<div class="cut">Tiempo mínimo: 5 s</div>` : "";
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
const rulesTxt = G => `${G.lives} vidas · ${G.tans} s por pregunta (2 s menos cada 2 preguntas) · coincidir o fallar quita una vida · los dos últimos juegan la FINAL con las vidas que les queden.`;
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
      <div class="cards">${cards}</div>${G.msg ? `<div class="msg late" style="--d:${after}s">${esc(G.msg)}</div>` : ""}${outs}<div class="late" style="--d:${after}s">${ghosts}<h3 class="btitle">Vidas</h3>${boardHTML(roster(), lm(G), G.res, G.wins)}${ghostRankHTML(G, null, 6)}</div><div class="foot"><span id="live"></span>${nextCutHTML(G)}<span>Siguiente en <span id="tnum">17</span> s</span></div>`;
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
  document.body.classList.toggle("night", !!(G.phase === "final" || G.phase === "end" || (G.final && G.phase !== "lobby"))); document.body.classList.toggle("end", G.phase === "end");
  if (full || H.renderedSeq !== G.seq) {
    H.renderedSeq = G.seq;
    if (H.lastPh !== G.phase) { H.lastPh = G.phase; window.scrollTo(0, 0) }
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
const P = { av: (ls.get("nc.av", 0) | 0) % 16, code: null, pid: null, name: "", s: null, seqShown: -1, recv: 0, sent: {}, voted: {}, ready: {}, lastSec: -1, sounded: {} };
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
  // cada jugador con un icono distinto: si el elegido ya está cogido, se asigna uno libre
  { const used = Object.entries(ps).filter(([k]) => k !== pid).map(([, p]) => +p.a || 0); if (used.includes(P.av)) { const f = AV.findIndex((_, i) => !used.includes(i)); if (f >= 0) { P.av = f; ls.set("nc.av", f) } } }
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
  P.seqShown = key; P.lastSec = -1; if (P.lastPh !== s.phase) { P.lastPh = s.phase; window.scrollTo(0, 0) }
  const me = s.roster?.[P.pid], ghost = me && me.l <= 0;
  document.body.classList.toggle("night", !!s.final && s.phase !== "lobby"); document.body.classList.toggle("end", s.phase === "end"); document.body.classList.add("phone");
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
    h += mine.map(d => { const v = P.voted[rk(s) + ":" + d.pid]; return `<div style="margin-top:16px"><div style="font:800 26px 'Luckiest Guy'">«${esc(d.a)}»</div>${v != null ? `<p class="muted" style="margin:6px 0 0">Has votado ${v ? "sí" : "no"}.</p>` : `<div class="vbtn"><button class="yes" data-v="1" data-p="${d.pid}">Sí vale</button><button class="no" data-v="0" data-p="${d.pid}">No vale</button></div>`}</div>` }).join("");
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
      ${nextCutHTML(s)}<p class="muted center tiny" style="color:#fff;opacity:.8">Sigue cuando todos estéis listos o en <span id="tnum">17</span> s.</p>${ghostRankHTML(s, P.pid)}</div>`;
  },
  end: (s, me) => { const w = s.roster?.[s.winner] || {}, mine = s.winner === P.pid;
    return `<div class="win pwin">${TROPHY}<div class="winav">${av(w.a, 96, "ok")}</div><h1>${mine ? "¡Has ganado!" : esc(w.n || "")}</h1><p class="quote">«${esc(s.quote || "")}»</p>${awards(s)}${tally(s)}${ghostRankHTML(s, P.pid)}
      ${P.againGid === s.gid ? `<button class="go" disabled style="width:100%;margin-top:18px">Esperando a los demás…</button>` : `<button class="go" id="pagain" style="width:100%;margin-top:18px">Jugar otra vez</button>`}</div>` }
};

// ================= INICIO =================
async function markTaken(code) {
  code = (code || "").toUpperCase().replace(/[^A-Z]/g, ""); if (code.length !== 4) return;
  const ps = await net.get(`rooms/${code}/players`) || {}, mine = ls.get("nc.pid." + code, null);
  const used = Object.entries(ps).filter(([k]) => k !== mine).map(([, p]) => +p.a || 0);
  document.querySelectorAll(".avpick button").forEach(x => { const t = used.includes(+x.dataset.av); x.disabled = t; x.classList.toggle("taken", t) });
  if (used.includes(P.av)) { const f = AV.findIndex((_, i) => !used.includes(i)); if (f >= 0) { P.av = f; document.querySelectorAll(".avpick button").forEach(x => x.setAttribute("aria-checked", +x.dataset.av === f)) } }
}
function home(msg) {
  const code = (params.get("sala") || "").toUpperCase();
  barR.innerHTML = "";
  app.innerHTML = `<div class="hero"><h1 class="lw" aria-label="Rebuscados">${[..."Rebuscados"].map((c, i) => `<i style="--r:${[-4, 3, -2, 4, -3, 2, -4, 3, -2, 4][i]}deg;--y:${[0, -3, 1, -2, 2, -1, 0, -3, 1, -2][i]}px">${c}</i>`).join("")}</h1><p>Responde algo que encaje… y que nadie más diga.</p></div>
  <div class="home">
    <form class="panel" id="jf"><h2>Unirme a una partida</h2>
      <label for="jc" style="font-weight:800">Código de la sala</label><input id="jc" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code)}" placeholder="ABCD" style="text-transform:uppercase;letter-spacing:.2em;font-weight:800">
      <label for="jn" style="font-weight:800">Tu nombre</label><input id="jn" type="text" maxlength="16" autocomplete="off" value="${esc(ls.get("nc.name", ""))}" placeholder="Cómo te verán los demás">
      <div style="font-weight:800">Tu icono</div><div class="avpick" role="radiogroup" aria-label="Tu icono">${AV.map((_, i) => `<button type="button" role="radio" aria-checked="${i === P.av}" aria-label="${AV[i].n}" data-av="${i}">${av(i, 44)}</button>`).join("")}</div><p class="muted tiny" style="margin:-6px 0 0">Los iconos tachados ya los tiene otro jugador.</p>
      <p class="err" id="jerr">${esc(msg || "")}</p><button class="go">Entrar</button><button type="button" class="ghost" id="watch" style="margin-top:8px">Ver en pantalla grande</button></form>
    ${code ? "" : `<div class="panel"><h2>Crear sala</h2><p class="err" id="cerr"></p><button class="go" id="createplay" style="width:100%">Crear y jugar</button><button class="ghost" id="create" style="width:100%;margin-top:10px">Crear sin jugar (pantalla grande)</button></div>`}
  </div>`;
  if (code) $("#jn").focus();
  markTaken(code); $("#jc").addEventListener("input", e => markTaken(e.target.value));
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
