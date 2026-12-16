// Genera js/rosters.js: rosters reales de lmb.com.mx (tools/lmb-rosters.json) con estadísticas SIMULADAS de 60 juegos.
// Uso, desde la carpeta de la app: node tools/gen-rosters.cjs   (siempre da los mismos números: el azar tiene semilla fija)
// UL y MEX tienen perfiles hechos a mano; los demás clubes se perfilan solos según su porcentaje en js/posiciones.js.
const fs = require('fs');
let seed = 20260316; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const jit = (x, p) => x * (1 + (rnd() * 2 - 1) * p);
const R = Math.round;

// [nombre, #, pos, batea, lanza, juegos, PA/juego, AVG, ISO, BB%, K%, robos por 100 PA]
function hitter([n, num, pos, b, t, g, pag, avg, iso, bb, k, spd]) {
  const pa = R(g * jit(pag, .04));
  const BB = R(pa * jit(bb, .1)), hbp = R(pa * .012), sf = R(pa * .009), sh = pos === 'C' || pos === 'SS' ? R(rnd() * 2) : 0;
  const ab = pa - BB - hbp - sf - sh;
  const h = R(ab * jit(avg, .02)), xb = ab * jit(iso, .05);
  const hr = R(xb * .62 / 3), t3 = R(xb * .05 / 2 + (spd > 8 ? 1 : 0)), d = Math.max(0, R(xb - 3 * hr - 2 * t3));
  const so = R(pa * jit(k, .08)), sb = R(pa * spd / 100), cs = R(sb * .28);
  const rbi = R(hr * 1.6 + (h - hr) * .34 + sf * .9), r = R(hr + (h - hr + BB + hbp) * .31 + sb * .25);
  return { n, num, pos, g, ab, r, h, d, t: t3, hr, rbi, bb: BB, so, hbp, sf, sh, sb, cs, bats: b, thr: t };
}
// [nombre, #, batea, lanza, rol, G, GS, IP/juego, ERA, K/9, BB/9, W, L, SV]
function pitcher([n, num, b, t, role, g, gs, ipg, era, k9, bb9, w, l, sv]) {
  const outs = R(g * jit(ipg, .05) * 3), ip = outs / 3;
  const er = R(ip * era / 9), r = er + R(er * .09), bb = R(ip * bb9 / 9), so = R(ip * k9 / 9);
  const h = R(ip * (6.2 + era * .65) / 9), hr = R(ip * (.45 + era * .13) / 9), hbp = R(ip * .045);
  return { n, num, bats: b, thr: t, role, g, gs, w, l, sv, outs, h, r, er, hr, bb, so, hbp };
}

const UL = {
  src: 'https://lmb.com.mx/equipos/algodoneros/roster',
  bat: [
    ['Julián Escobedo', '3', 'CF', 'Z', 'Z', 60, 4.5, .292, .130, .09, .17, 9],
    ['Didi Gregorius', '18', 'SS', 'Z', 'D', 58, 4.3, .285, .150, .08, .13, 2],
    ['Edward Olivares', '53', 'RF', 'D', 'D', 59, 4.4, .310, .200, .07, .16, 6],
    ['Eguy Rosario', '13', '3B', 'D', 'D', 60, 4.3, .301, .170, .07, .18, 5],
    ['Mason Martin', '31', '1B', 'Z', 'D', 57, 4.2, .268, .310, .12, .30, 1],
    ['Adrián Tovalín', '99', 'BD', 'D', 'D', 55, 4.1, .295, .190, .09, .19, 1],
    ['Isan Díaz', '1', '2B', 'Z', 'D', 56, 4.0, .272, .200, .11, .24, 3],
    ['Edgar Robles', '66', 'LF', 'Z', 'Z', 52, 3.9, .280, .120, .10, .15, 6],
    ['Dean Nevarez', '5', 'C', 'D', 'D', 48, 3.7, .262, .150, .08, .22, 1],
    ["Je'Von Ward", '36', 'RF', 'Z', 'D', 40, 3.3, .288, .160, .09, .20, 4],
    ['Nick Torres', '10', 'OF', 'D', 'D', 30, 3.0, .270, .170, .08, .21, 2],
    ['Albert Lara', '62', 'IF', 'D', 'D', 28, 2.6, .255, .100, .07, .19, 3],
    ['Yadir Drake', '33', 'OF', 'D', 'D', 25, 2.8, .275, .140, .09, .18, 2],
    ['Francisco Arcia', '39', 'C', 'Z', 'D', 22, 3.0, .240, .110, .09, .20, 0],
    ['Valentín Hernández', '54', 'OF', 'D', 'D', 18, 2.4, .250, .110, .07, .24, 4],
    ['Jorge Ramírez', '64', 'C', 'D', 'D', 10, 2.2, .220, .080, .06, .27, 0],
  ],
  pit: [
    ['Touki Toussaint', '88', 'D', 'D', 'AB', 12, 12, 5.8, 3.10, 9.8, 3.6, 8, 2, 0],
    ['Roenis Elías', '55', 'Z', 'Z', 'AB', 12, 12, 5.9, 3.45, 7.6, 2.4, 7, 3, 0],
    ['Luke Albright', '32', 'D', 'D', 'AB', 12, 12, 5.5, 3.70, 8.9, 3.1, 6, 2, 0],
    ['Austin Pope', '40', 'D', 'D', 'AB', 12, 12, 5.4, 4.05, 8.1, 3.0, 5, 3, 0],
    ['Lupe Chávez', '98', 'D', 'D', 'AB', 12, 12, 5.3, 4.20, 7.2, 2.9, 5, 2, 0],
    ['Matt Foster', '80', 'D', 'D', 'CE', 28, 0, 1.0, 2.25, 10.5, 2.8, 2, 1, 22],
    ['Jacob Barnes', '67', 'D', 'D', 'RE', 26, 0, 1.0, 2.90, 9.2, 3.0, 2, 1, 3],
    ['Brandon Brennan', '65', 'D', 'D', 'RE', 24, 0, 1.1, 3.40, 9.6, 3.8, 2, 1, 0],
    ['Ryan Hendrix', '68', 'D', 'D', 'RE', 25, 0, 1.0, 3.15, 10.1, 3.5, 1, 1, 1],
    ['Thomas McIlraith', '95', 'D', 'D', 'RE', 22, 0, 1.1, 3.60, 8.8, 4.0, 1, 0, 0],
    ['Aldo Montes', '37', 'D', 'D', 'RE', 20, 0, 1.4, 4.10, 6.5, 2.6, 1, 1, 0],
    ['Héctor Pérez', '8', 'D', 'D', 'RE', 20, 0, 1.1, 3.95, 7.8, 3.4, 1, 1, 0],
    ['Eddy Demurias', '31', 'D', 'D', 'RE', 18, 0, 1.0, 4.50, 8.0, 4.2, 1, 0, 0],
    ['Miguel Vázquez', '56', 'D', 'D', 'RE', 15, 0, 1.2, 4.80, 7.0, 3.6, 0, 0, 0],
    ['Omar Araujo', '46', 'D', 'D', 'RE', 12, 0, 1.0, 5.10, 8.4, 4.5, 0, 0, 0],
  ],
};
const MEX = {
  src: 'https://lmb.com.mx/equipos/diablos-rojos/roster',
  bat: [
    ['Julián Ornelas', '31', 'CF', 'Z', 'D', 60, 4.6, .315, .170, .10, .16, 14],
    ['Ramón Flores', '23', 'RF', 'Z', 'Z', 57, 4.3, .300, .160, .12, .14, 3],
    ['Franklin Barreto', '27', '2B', 'D', 'D', 60, 4.4, .305, .220, .08, .20, 4],
    ['Jon Singleton', '24', '1B', 'Z', 'Z', 59, 4.4, .290, .330, .15, .25, 1],
    ['Robinson Canó', '22', 'BD', 'Z', 'D', 54, 4.1, .310, .150, .07, .11, 0],
    ['Francisco Mejía', '18', 'C', 'Z', 'D', 50, 3.9, .290, .170, .06, .13, 1],
    ['Luis Liberato', '0', 'LF', 'Z', 'Z', 55, 4.0, .285, .190, .10, .22, 6],
    ['Rio Ruiz', '6', '3B', 'Z', 'D', 53, 3.9, .278, .180, .10, .19, 2],
    ['Juan Carlos Gamboa', '47', 'SS', 'Z', 'D', 56, 3.7, .270, .090, .08, .14, 4],
    ['José Marmolejos', '46', '1B', 'Z', 'Z', 35, 3.0, .280, .200, .09, .21, 0],
    ['Carlos Sepúlveda', '8', '2B', 'Z', 'D', 30, 2.8, .275, .090, .08, .12, 3],
    ['Carlos Pérez', '36', 'C', 'D', 'D', 25, 3.0, .255, .130, .07, .17, 0],
    ['Roberto Valenzuela', '38', '2B', 'D', 'D', 22, 2.5, .265, .110, .07, .18, 2],
    ['Moisés Gutiérrez', '61', '2B', 'Z', 'D', 20, 2.4, .260, .080, .08, .16, 2],
    ['Gabriel Gutiérrez', '70', 'C', 'D', 'D', 10, 2.2, .230, .070, .06, .22, 0],
  ],
  pit: [
    ['Trevor Bauer', '96', 'D', 'D', 'AB', 12, 12, 6.3, 2.45, 10.8, 2.2, 10, 1, 0],
    ['Brooks Hall', '19', 'D', 'D', 'AB', 12, 12, 5.8, 3.20, 8.4, 2.5, 7, 3, 0],
    ['Tomohiro Anraku', '20', 'Z', 'D', 'AB', 12, 12, 5.6, 3.35, 9.0, 3.0, 7, 2, 0],
    ['Humberto Castellanos', '9', 'D', 'D', 'AB', 12, 12, 5.7, 3.60, 7.5, 2.4, 6, 3, 0],
    ['Justin Courtney', '13', 'D', 'D', 'AB', 12, 12, 5.4, 3.90, 8.2, 3.1, 5, 2, 0],
    ['Nick Vespi', '53', 'Z', 'Z', 'CE', 29, 0, 1.0, 1.95, 11.2, 3.0, 2, 1, 24],
    ['Gerardo Reyes', '51', 'D', 'D', 'RE', 26, 0, 1.0, 2.80, 9.0, 3.2, 2, 1, 2],
    ['J.C. Mejía', '54', 'D', 'D', 'RE', 24, 0, 1.1, 3.10, 8.5, 2.9, 1, 1, 2],
    ['Edwin Fierro', '58', 'D', 'D', 'RE', 22, 0, 1.1, 3.50, 8.0, 3.3, 1, 0, 0],
    ['Efraín Contreras', '57', 'D', 'D', 'RE', 21, 0, 1.3, 3.85, 7.9, 3.6, 1, 1, 0],
    ['Gerardo Gutiérrez', '48', 'D', 'D', 'RE', 20, 0, 1.1, 3.70, 8.6, 3.4, 1, 0, 0],
    ['Juan Pablo López', '93', 'Z', 'Z', 'RE', 19, 0, 1.0, 4.20, 9.1, 4.4, 1, 1, 0],
    ['Luis Ángel Rodríguez', '56', 'Z', 'Z', 'RE', 16, 0, 1.0, 4.40, 8.0, 4.0, 0, 0, 0],
    ['Ricardo Pinto', '77', 'D', 'D', 'RE', 14, 0, 1.5, 4.60, 6.8, 3.0, 0, 0, 0],
    ['Obed Balderas', '71', 'D', 'D', 'RE', 10, 0, 1.0, 5.20, 9.5, 5.0, 0, 0, 0],
  ],
};


const out = {};
for (const [ab, T] of Object.entries({ UL, MEX })) out[ab] = { src: T.src, bat: T.bat.map(hitter), pit: T.pit.map(pitcher) };

// ---------- Clubes con perfil automático ----------
const path = require('path'), vm = require('vm'), APP = path.join(__dirname, '..');
const SRC = JSON.parse(fs.readFileSync(path.join(__dirname, 'lmb-rosters.json'), 'utf8'));
const ctx = vm.createContext({}); vm.runInContext(fs.readFileSync(path.join(APP, 'js/posiciones.js'), 'utf8') + ';this.P = POS_DEMO', ctx);
const TEAMS = ctx.P.zones.flatMap(z => z.teams);
const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 2; // aprox. normal(0, 1)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
// Reparte un total entero según pesos (residuo mayor), para que los G-P y salvamentos sumen exacto
const split = (total, ws) => { const s = ws.reduce((a, b) => a + b, 0) || 1, raw = ws.map(w => total * w / s), out = raw.map(Math.floor); let left = total - out.reduce((a, b) => a + b, 0); raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } }); return out; };
const SLOTS = ['C', 'SS', 'CF', '2B', '3B', '1B', 'RF', 'LF', 'BD'];
const fits = (pos, slot) => pos === slot || (slot === 'BD' && pos !== 'C')
  || (['1B', '2B', '3B', 'SS'].includes(slot) && ['IF', 'UT', 'SS', '2B', '3B'].includes(pos))
  || (['LF', 'CF', 'RF'].includes(slot) && ['OF', 'LF', 'CF', 'RF', 'UT'].includes(pos));
function autoTeam(ab) {
  const T = TEAMS.find(t => t.ab === ab), q = T.w / (T.w + T.l) - .5, S = SRC[ab];
  const hit = shuffle(S.players.filter(p => p[2] !== 'P')), arms = shuffle(S.players.filter(p => p[2] === 'P'));
  // Titulares: primero la posición exacta, luego quien la puede cubrir; si faltan jardineros, entra un infielder
  const reg = new Map();
  for (const pass of [0, 1, 2]) SLOTS.forEach(slot => { if ([...reg.values()].includes(slot)) return; const p = hit.find(x => !reg.has(x) && (pass === 0 ? x[2] === slot : pass === 1 ? fits(x[2], slot) : x[2] !== 'C')); if (p) reg.set(p, slot); });
  let nC = 0;
  const bat = hit.map(p => {
    const slot = reg.get(p), starter = !!slot, i = starter ? SLOTS.indexOf(slot) : 0, isC = p[2] === 'C';
    if (isC && !starter) nC++;
    const g = starter ? R(52 + rnd() * 8) - (slot === 'C' ? 6 : 0) : isC && nC > 1 ? R(5 + rnd() * 7) : R(12 + rnd() * 26);
    const pag = starter ? 4.4 - i * .06 : 2.4 + rnd() * .7, fast = ['CF', 'SS'].includes(slot || p[2]);
    const avg = clamp(.272 + q * .08 + gauss() * .018 - (starter ? 0 : .015), .200, .345), iso = clamp(.150 + q * .06 + gauss() * .04 - (fast ? .02 : 0), .060, .300);
    const bb = clamp(.085 + gauss() * .018, .05, .14), k = clamp(.19 + gauss() * .035, .11, .30), spd = clamp((fast ? 8 : 3) + gauss() * 3, 0, 14);
    return hitter([p[0], p[1], slot || p[2], p[3], p[4], g, pag, avg, iso, bb, k, spd]);
  });
  // Rotación de 5 abridores, un cerrador y el bulpén; los que sobran casi no lanzan
  const pit = arms.map((p, i) => {
    const role = i < 5 ? 'AB' : i === 5 ? 'CE' : 'RE';
    const g = role === 'AB' ? 12 : role === 'CE' ? R(24 + rnd() * 6) : i < 13 ? R(16 + rnd() * 10) : R(6 + rnd() * 8);
    const era = clamp(4.4 - q * 5 + gauss() * .55 - (role === 'CE' ? .9 : 0), 1.6, 7.2);
    return [p[0], p[1], p[3], p[4], role, g, role === 'AB' ? 12 : 0, role === 'AB' ? 5.2 + rnd() * 1 : 1 + rnd() * .35, era, clamp(8.4 + gauss() * 1.1 + (role === 'CE' ? 1.5 : 0), 6, 12), clamp(3.3 + gauss() * .6, 2, 5), 0, 0, 0];
  });
  // G-P: 75 % de las decisiones a los abridores, el resto al bulpén; más ganados al que permite menos carreras
  const isAB = p => p[4] === 'AB', wW = pit.map(p => (isAB(p) ? 3 : .35 * p[5] / 20) / p[8]), wL = pit.map(p => (isAB(p) ? 2.4 : .3 * p[5] / 20) * p[8]);
  const W = split(T.w, wW), L = split(T.l, wL), SV = split(R(T.w * .45), pit.map(p => p[4] === 'CE' ? 8 : p[4] === 'RE' ? 1 / p[8] : 0));
  pit.forEach((p, i) => { p[11] = W[i]; p[12] = L[i]; p[13] = SV[i]; });
  return { src: S.src, bat, pit: pit.map(pitcher) };
}
for (const t of TEAMS) if (!out[t.ab] && SRC[t.ab]) out[t.ab] = autoTeam(t.ab);
for (const [ab, T] of Object.entries(out)) {
  const s = k => T.pit.reduce((a, p) => a + p[k], 0);
  console.log(ab, 'W-L', s('w') + '-' + s('l'), 'GS', s('gs'), 'IP', (s('outs') / 3).toFixed(0), 'CL', s('er'), 'C anotadas', T.bat.reduce((a, p) => a + p.r, 0), 'HR', T.bat.reduce((a, p) => a + p.hr, 0));
}
// ID de MLB de cada jugador (su foto en img.mlbstatic.com), de tools/lmb-ids.json: por nombre y, si no, por apellido y número
const IDS = fs.existsSync(path.join(__dirname, 'lmb-ids.json')) ? JSON.parse(fs.readFileSync(path.join(__dirname, 'lmb-ids.json'), 'utf8')) : {};
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/s+/g, ' ').trim();
const last = s => norm(s).split(' ').filter(w => w !== 'jr').pop();
let miss = [];
for (const [ab, T] of Object.entries(out)) [...T.bat, ...T.pit].forEach(p => {
  const ids = IDS[ab] || [], hit = ids.find(x => norm(x.n) === norm(p.n)) || ids.find(x => x.num === p.num && last(x.n) === last(p.n));
  if (hit) p.mlb = hit.id; else miss.push(ab + ' ' + p.n);
});
console.log('Sin foto:', miss.length ? miss.join(', ') : 'ninguno');
const line = o => '{ ' + Object.entries(o).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ') + ' }';
const js = `/* Rosters reales de lmb.com.mx (cierre de la temporada 2026) con estadísticas SIMULADAS de 60 juegos, para demostración.
   Los nombres son reales; los números no son oficiales. Generado con tools/gen-rosters.cjs desde tools/lmb-rosters.json; no editar a mano.
   bats/thr: D = derecho, Z = zurdo. Rol de pitcheo: AB = abridor, CE = cerrador, RE = relevista. outs = entradas × 3. */
const ROSTERS_DEMO = {
${Object.entries(out).map(([ab, T]) => `  ${ab}: {
    src: ${JSON.stringify(T.src)},
    bat: [
${T.bat.map(p => '      ' + line(p) + ',').join('\n')}
    ],
    pit: [
${T.pit.map(p => '      ' + line(p) + ',').join('\n')}
    ],
  },`).join('\n')}
};
`;
fs.writeFileSync(path.join(APP, "js/rosters.js"), js);
