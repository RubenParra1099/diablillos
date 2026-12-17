/* Pizarra en vivo de la LMB (demostración): simula los 10 juegos de una jornada turno por turno con los rosters de js/rosters.js.
   La simulación depende solo del reloj: cada PZ_STEP ms avanza una jugada, así que todos los que la ven (y cualquiera que abra
   el enlace de un juego) ven lo mismo al mismo tiempo, como una transmisión. Cada juego dura un "turno" de PZ_SLOT jugadas:
   se juega y queda como Final unos minutos hasta que empieza el siguiente. No usa el DOM; lo usan la app y las pruebas. */
const PZ_STEP = 14000, PZ_SLOT = 92, PZ_LEN = [78, 86]; // un juego de 78 a 86 jugadas (unos 19 minutos) y 1 a 3 minutos como Final
// Visitante @ local. Unión Laguna abre la jornada en casa y siempre va ganando
const PZ_GAMES = [['MTY', 'UL'], ['YUC', 'MEX'], ['MVA', 'JAL'], ['DL', 'TIJ'], ['SAL', 'AGS'], ['DGO', 'CHI'], ['TAB', 'PUE'], ['LEO', 'OAX'], ['VER', 'CAM'], ['QRO', 'QR']];
const PZ_PARK = { UL: 'Estadio Revolución', JAL: 'Estadio Panamericano', TIJ: 'Estadio Chevron', AGS: 'Parque Alberto Romo Chávez', CHI: 'Estadio Chihuahua', MEX: 'Estadio Alfredo Harp Helú', PUE: 'Estadio Hermanos Serdán', OAX: 'Estadio Eduardo Vasconcelos', CAM: 'Estadio Nelson Barrera Romellón', QR: 'Estadio Beto Ávila' };
const PZ_FAV = 0; // el juego de Unión Laguna: sus jugadas se reparten en todo su turno, así que casi nunca se queda en Final

function pzRng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// "Nick Torres" → "N. Torres"; "Dwight Smith Jr." → "D. Smith Jr."
function pzShort(n) { const w = String(n).split(/\s+/); const jr = w.length > 2 && /^jr\.?$/i.test(w[w.length - 1]) ? ' ' + w.pop() : ''; return w.length > 1 ? w[0][0] + '. ' + w[w.length - 1] + jr : n; }
const pzOps = p => { const d = p.ab + p.bb + p.hbp + p.sf; return (d ? (p.h + p.bb + p.hbp) / d : 0) + (p.ab ? (p.h + p.d + 2 * p.t + 3 * p.hr) / p.ab : 0); };
// Los 9 titulares (los que más juegan) en un orden al bat clásico: el 3º y el 4º son los mejores bateadores
function pzLineup(ab) {
  const s = ROSTERS_DEMO[ab].bat.map((p, i) => ({ ...p, i })).sort((a, b) => b.g - a.g).slice(0, 9).sort((a, b) => pzOps(b) - pzOps(a));
  return [s[3], s[1], s[0], s[2], s[4], s[5], s[6], s[7], s[8]].filter(Boolean);
}
const PZ_OF = ['al jardín izquierdo', 'al jardín central', 'al jardín derecho'];
const PZ_IF = [['al pitcher', 1], ['a primera', 3], ['a segunda', 4], ['a tercera', 5], ['al campo corto', 6]];
const pzList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1];

// Juega un partido completo y devuelve sus jugadas. Cada jugada guarda la situación de antes (pre) y lo que pasó.
function pzPlay(A, H, seed, fav) {
  const rnd = pzRng(seed), pick = a => a[Math.floor(rnd() * a.length)];
  const side = ab => {
    const R = ROSTERS_DEMO[ab], pit = R.pit.map((p, i) => ({ ...p, i }));
    const starters = pit.filter(p => p.role === 'AB'), pen = pit.filter(p => p.role === 'RE').sort((a, b) => a.er / a.outs - b.er / b.outs);
    return { ab, lu: pzLineup(ab), nx: 0, sp: pick(starters), pen, cl: pit.find(p => p.role === 'CE') || pen[0], used: 0, runsOff: 0, H: 0, E: 0 };
  };
  const T = { A: side(A), H: side(H) }, score = { A: 0, H: 0 }, line = { A: [], H: [] }, ev = [];
  const boost = k => fav ? (T[k].ab === 'UL' ? 1.06 : .96) : 1; // en el juego de Unión Laguna, la Laguna batea y lanza un poco mejor
  let inn = 1, half = 'top', over = false;
  while (!over) {
    const bk = half === 'top' ? 'A' : 'H', fk = bk === 'A' ? 'H' : 'A', bat = T[bk], fld = T[fk];
    // Pitcher de la entrada: el abridor hasta la 6ª (7ª si va bien), luego un relevista por entrada y el cerrador en la 9ª si hay salvamento
    const lead = score[fk] - score[bk];
    let p = inn <= 6 || (inn === 7 && fld.runsOff <= 3 && fld.sp.era < 4.5) ? fld.sp : inn >= 9 && lead > 0 && lead <= 3 ? fld.cl : fld.pen[fld.used++ % Math.max(1, fld.pen.length)] || fld.sp;
    const pf = Math.sqrt(Math.min(1.6, Math.max(.6, (p.outs ? p.er * 27 / p.outs : 4.4) / 4.4))) / boost(fk);
    const kf = Math.sqrt(Math.min(1.5, Math.max(.7, (p.outs ? p.so * 27 / p.outs : 8.4) / 8.4)));
    let outs = 0, runs = 0; const bases = [null, null, null];
    while (outs < 3) {
      if (half === 'top' ? false : inn >= 9 && score.H > score.A) break; // dejó tendido al rival
      const pre = { inn, half, outs, bases: bases.map(b => b && b.i), score: { ...score }, bat: bat.lu[bat.nx].i, pit: p.i };
      const r1 = bases[0];
      // Robo de segunda: corredor en primera con la segunda libre
      if (r1 && !bases[1] && outs < 2 && rnd() < Math.min(.3, (r1.sb + r1.cs) / Math.max(1, r1.g) * .55)) {
        const ok = rnd() < (r1.sb + 1) / (r1.sb + r1.cs + 2);
        if (ok) { bases[1] = r1; bases[0] = null; } else { bases[0] = null; outs++; }
        ev.push({ pre, side: bk, res: ok ? 'SB' : 'CS', who: r1.i, txt: ok ? `${pzShort(r1.n)} se roba la segunda.` : `${pzShort(r1.n)} es atrapado robando la segunda.`, runs: 0, rbi: 0, sc: [], outs, score: { ...score } });
        continue;
      }
      const b = bat.lu[bat.nx]; bat.nx = (bat.nx + 1) % bat.lu.length;
      const pa = b.ab + b.bb + b.hbp + b.sf + b.sh, hb = boost(bk) * pf;
      const P = { HR: b.hr / pa * hb, H3: b.t / pa * hb, H2: b.d / pa * hb, H1: (b.h - b.d - b.t - b.hr) / pa * hb, BB: b.bb / pa * pf, BG: b.hbp / pa, K: b.so / pa * kf / boost(bk), E: .012 };
      let x = rnd(), res = 'O';
      for (const [k, v] of Object.entries(P)) { if (x < v) { res = k; break; } x -= v; }
      const sc = [], n = pzShort(b.n);
      const score1 = r => { if (r) { sc.push(r); score[bk]++; runs++; } };
      // play: la anotación del scorer (7, 8, 9 = jardines; 6-3, F8, L6, E5…), como en la hoja de la app
      let txt = '', rbi = 0, play = '';
      const of = () => { const w = pick(PZ_OF); play = String(7 + PZ_OF.indexOf(w)); return w; };
      if (res === 'HR') { bases.forEach(score1); bases.fill(null); score1(b); rbi = sc.length; txt = sc.length === 4 ? `¡Grand slam de ${n} ${of()}!` : `¡Jonrón de ${n} ${of()}!`; }
      else if (res === 'H3') { bases.forEach(score1); bases.fill(null); bases[2] = b; rbi = sc.length; txt = `${n} conecta triple ${of()}.`; }
      else if (res === 'H2') { score1(bases[2]); score1(bases[1]); const r = bases[0]; bases.fill(null); if (r) { if (rnd() < .45) score1(r); else bases[2] = r; } bases[1] = b; rbi = sc.length; txt = `${n} conecta doble ${of()}.`; }
      else if (res === 'H1') { score1(bases[2]); const r2 = bases[1], r1b = bases[0]; bases.fill(null); if (r2) { if (rnd() < .6) score1(r2); else bases[2] = r2; } if (r1b) { if (!bases[2] && rnd() < .28) bases[2] = r1b; else bases[1] = r1b; } bases[0] = b; rbi = sc.length; txt = `${n} conecta sencillo ${of()}.`; }
      else if (res === 'BB' || res === 'BG') { if (bases[0]) { if (bases[1]) { if (bases[2]) score1(bases[2]); bases[2] = bases[1]; } bases[1] = bases[0]; } bases[0] = b; rbi = sc.length; txt = res === 'BB' ? `${n} recibe base por bolas.` : `${n} es golpeado por un lanzamiento.`; }
      else if (res === 'E') { score1(bases[2]); bases[2] = bases[1]; bases[1] = bases[0]; bases[0] = b; fld.E++; const [w, pos] = pick(PZ_IF); play = 'E' + pos; txt = `${n} se embasa por error del fildeo (rodado ${w}).`; }
      else if (res === 'K') { outs++; res = rnd() < .25 ? 'KC' : 'K'; txt = res === 'KC' ? `${n} se poncha sin tirarle.` : `${n} se poncha tirándole.`; }
      else {
        // Out en juego: rodado, elevado o línea; con corredores puede ser doble play o fly de sacrificio
        const kind = rnd();
        if (kind < .45) {
          const [w, pos] = pick(PZ_IF);
          if (bases[0] && outs < 2 && rnd() < .3) { outs += 2; bases[0] = null; if (outs < 3) { score1(bases[2]); bases[2] = bases[1]; bases[1] = null; } res = 'DP'; play = pos === 6 ? '6-4-3' : pos === 4 ? '4-6-3' : pos === 5 ? '5-4-3' : '1-6-3'; txt = `${n} batea para doble play (${play}).`; }
          else { outs++; if (outs < 3) { if (bases[2] && rnd() < .45) { score1(bases[2]); bases[2] = null; rbi = 1; } if (bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; } } play = pos === 3 ? '3U' : pos + '-3'; txt = `${n} batea rodado ${w}.`; }
        } else if (kind < .85) {
          outs++; const w = of(); play = 'F' + play;
          if (bases[2] && outs < 3 && rnd() < .55) { score1(bases[2]); bases[2] = null; rbi = 1; res = 'FS'; txt = `${n} pega elevado de sacrificio ${w}.`; }
          else txt = `${n} pega elevado ${w}.`;
        } else { outs++; const [w, pos] = pick(PZ_IF); play = 'L' + pos; txt = `${n} batea línea ${w}.`; }
      }
      if (['H1', 'H2', 'H3', 'HR'].includes(res)) bat.H++;
      fld.runsOff += sc.length;
      if (sc.length && res !== 'HR') txt += ` ${sc.length === 1 ? 'Anota' : 'Anotan'} ${pzList(sc.map(r => pzShort(r.n)))}.`;
      ev.push({ pre, side: bk, res, who: b.i, play, txt, runs: sc.length, rbi: res === 'E' || res === 'DP' ? 0 : rbi, sc: sc.map(r => r.i), outs, score: { ...score } });
      if (inn >= 9 && half === 'bottom' && score.H > score.A) break;
    }
    line[bk].push(runs);
    if (half === 'top') { if (inn >= 9 && score.H > score.A) { line.H.push('X'); over = true; } else half = 'bottom'; }
    else { if (inn >= 9 && score.H !== score.A) over = true; else { inn++; half = 'top'; } }
    if (inn > 15) over = true;
  }
  return { A, H, ev, line, final: { ...score }, hits: { A: T.A.H, H: T.H.H }, errors: { A: T.A.E, H: T.H.E }, lu: { A: T.A.lu.map(p => p.i), H: T.H.lu.map(p => p.i) } };
}
// En el juego de Unión Laguna se busca una simulación en la que la Laguna va al frente desde la 2ª entrada y gana
const PZ_CACHE = {};
function pzSim(k, cycle) {
  const key = k + ':' + cycle; if (PZ_CACHE[key]) return PZ_CACHE[key];
  const [A, H] = PZ_GAMES[k], fav = k === PZ_FAV, base = (k + 1) * 7919 + cycle * 104729;
  let g;
  for (let t = 0; t < 3000; t++) {
    g = pzPlay(A, H, base + t, fav);
    if (g.ev.length >= PZ_LEN[0] && g.ev.length <= PZ_LEN[1] && (!fav || pzLeadsAfterFirst(g))) break;
  }
  return PZ_CACHE[key] = g;
}
// Va ganando la Laguna en cada jugada a partir de la 2ª entrada, y gana
function pzLeadsAfterFirst(g) {
  const ul = g.H === 'UL' ? 'H' : 'A', op = ul === 'H' ? 'A' : 'H';
  return g.final[ul] > g.final[op] && g.ev.every(e => e.pre.inn === 1 || e.pre.score[ul] > e.pre.score[op]);
}
// Estado de un juego a la hora "now": cuántas jugadas van (n) y si ya terminó. Cada juego arranca desfasado para que la pizarra
// tenga juegos en distintas entradas
function pzState(k, now = Date.now()) {
  const t = Math.floor(now / PZ_STEP) + k * 37 + (k === PZ_FAV ? 0 : 11), cycle = Math.floor(t / PZ_SLOT), pos = t % PZ_SLOT;
  const g = pzSim(k, cycle), L = g.ev.length;
  if (k === PZ_FAV) { const end = PZ_SLOT - 2; return { k, g, cycle, n: Math.min(L, Math.floor(pos * L / end)), final: pos >= end, next: (PZ_SLOT - pos) * PZ_STEP }; }
  return { k, g, cycle, n: Math.min(pos, L), final: pos >= L, next: (PZ_SLOT - pos) * PZ_STEP };
}
// Marcador, línea por entrada, hits y errores después de n jugadas
function pzLine(g, n) {
  const R = { A: 0, H: 0 }, Hh = { A: 0, H: 0 }, L = { A: [], H: [] }, done = n >= g.ev.length;
  g.ev.slice(0, n).forEach(e => { R[e.side] += e.runs; if (['H1', 'H2', 'H3', 'HR'].includes(e.res)) Hh[e.side]++; });
  const cur = done ? null : g.ev[n].pre, innMax = done ? Math.max(9, g.line.A.length) : Math.max(9, cur.inn);
  for (let i = 1; i <= innMax; i++) ['A', 'H'].forEach(s => {
    const half = s === 'A' ? 'top' : 'bottom';
    const started = done ? i <= g.line[s].length : i < cur.inn || (i === cur.inn && (half === 'top' || cur.half === 'bottom'));
    if (!started) { L[s].push(done && s === 'H' && g.line.H[i - 1] === 'X' ? 'X' : ''); return; }
    if (done && g.line[s][i - 1] === 'X') { L[s].push('X'); return; }
    L[s].push(g.ev.slice(0, n).filter(e => e.side === s && e.pre.inn === i).reduce((a, e) => a + e.runs, 0));
  });
  const E = { A: 0, H: 0 }; g.ev.slice(0, n).forEach(e => { if (e.res === 'E') E[e.side === 'A' ? 'H' : 'A']++; });
  return { R, H: Hh, E, L, cur, done };
}
// Líneas de bateo y pitcheo de cada equipo después de n jugadas
function pzBox(g, n) {
  const out = {};
  ['A', 'H'].forEach(s => {
    const ab = g[s], bat = {}, pit = {};
    g.lu[s].forEach(i => bat[i] = { i, ab: 0, r: 0, h: 0, d: 0, t: 0, rbi: 0, bb: 0, so: 0, hr: 0, res: [], ev: [] });
    const pc = pzPitches(g);
    g.ev.slice(0, n).forEach((e, k) => {
      if (e.side === s) {
        const b = bat[e.who]; if (!b) return;
        if (!['SB', 'CS'].includes(e.res)) { b.res.push(e.res); b.ev.push(k); if (!['BB', 'BG', 'FS'].includes(e.res)) b.ab++; if (['H1', 'H2', 'H3', 'HR'].includes(e.res)) b.h++; if (e.res === 'H2') b.d++; if (e.res === 'H3') b.t++; if (e.res === 'HR') b.hr++; if (e.res === 'BB') b.bb++; if (e.res === 'K' || e.res === 'KC') b.so++; b.rbi += e.rbi; }
        e.sc.forEach(i => bat[i] && bat[i].r++);
      } else {
        const p = pit[e.pre.pit] || (pit[e.pre.pit] = { i: e.pre.pit, outs: 0, h: 0, r: 0, bb: 0, so: 0, hr: 0, bf: 0, np: 0 });
        p.outs += e.outs - e.pre.outs; p.r += e.runs; if (pc[k]) p.np += pc[k].list.length;
        if (!['SB', 'CS'].includes(e.res)) p.bf++;
        if (['H1', 'H2', 'H3', 'HR'].includes(e.res)) p.h++; if (e.res === 'HR') p.hr++; if (e.res === 'BB') p.bb++; if (e.res === 'K' || e.res === 'KC') p.so++;
      }
    });
    out[s] = { ab, bat: g.lu[s].map(i => bat[i]), pit: Object.values(pit).filter(p => p.bf || p.outs) };
  });
  return out;
}
// Hoja de anotación de un equipo después de n jugadas, en el formato de la app (celdas "turno_entrada" como en la captura):
// cada turno con su resultado, la jugada del scorer, el out, las impulsadas, hasta qué base llegó y si robó o lo atraparon
function pzSheet(g, n, s) {
  const lu = g.lu[s], cells = {}, ev = g.ev.slice(0, n), last = {};
  ev.forEach((e, k) => {
    if (e.side !== s) return;
    if (e.res === 'SB' || e.res === 'CS') { const pa = last[e.who]; if (pa) { if (e.res === 'SB') pa.sb++; else { pa.cs = true; pa.out = e.outs; } } return; }
    const si = lu.indexOf(e.who), key = si + '_' + e.pre.inn;
    const pa = { ev: k, res: e.res, play: e.play || '', out: e.outs > e.pre.outs ? e.outs : 0, rbi: e.rbi, reach: pzReach(g, k, n), sb: 0, cs: false };
    (cells[key] = cells[key] || []).push(pa); last[e.who] = pa;
  });
  return { slots: lu, cells };
}
// Hasta dónde llegó el bateador de la jugada k: se sigue al corredor en las jugadas siguientes de la misma media entrada (hasta la n)
function pzReach(g, k, n = g.ev.length) {
  const e = g.ev[k], R0 = { H1: 1, H2: 2, H3: 3, HR: 4, BB: 1, BG: 1, E: 1 }[e.res] || 0; let reach = R0;
  for (let j = k + 1; j < n && R0 > 0 && R0 < 4; j++) {
    const f = g.ev[j]; if (f.pre.inn !== e.pre.inn || f.side !== e.side) break;
    if (f.sc.includes(e.who)) return 4;
    const b = f.pre.bases.indexOf(e.who); if (b >= 0) reach = Math.max(reach, b + 1);
  }
  return reach;
}
// Lanzamientos de cada turno (simulados y siempre los mismos para el mismo juego): tipo, velocidad, lugar en la zona y la cuenta.
// t: B bola, S strike cantado, W strike tirándole, F foul, X en juego, G golpe. x, y: lugar visto por el umpire (±1 = orilla de la zona)
const PZ_ARS = [['Recta', 91, 97], ['Sinker', 89, 94], ['Cutter', 86, 91], ['Slider', 82, 88], ['Cambio', 81, 87], ['Curva', 75, 81], ['Splitter', 83, 88]];
const pzHash = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function pzArsenal(p) {
  const r = pzRng(pzHash(p.n)), ids = [1, 2, 3, 4, 5, 6].sort(() => r() - .5).slice(0, 2 + Math.floor(r() * 2));
  return [0, ...ids].map((i, j) => ({ ty: PZ_ARS[i][0], lo: PZ_ARS[i][1], hi: PZ_ARS[i][2], w: j ? .55 / ids.length : .45 }));
}
function pzPitches(g) {
  if (g.pc) return g.pc;
  const rnd = pzRng(pzHash(g.A + g.H + g.ev.length + ':' + g.final.A + '-' + g.final.H)), np = {};
  const U = (a, b) => a + rnd() * (b - a), sg = () => rnd() < .5 ? -1 : 1;
  const where = t => t === 'B' ? (rnd() < .5 ? [sg() * U(1.15, 1.75), U(-1.3, 1.3)] : [U(-1.2, 1.2), rnd() < .7 ? -U(1.15, 1.6) : U(1.15, 1.5)])
    : t === 'S' ? [U(-.85, .85), U(-.85, .85)] : t === 'W' ? (rnd() < .45 ? [U(-1.3, 1.3), -U(.9, 1.5)] : [U(-1, 1), U(-1, 1)])
    : t === 'F' ? [U(-1.1, 1.1), U(-1.1, 1.1)] : [U(-.95, .95), U(-.95, .95)];
  g.pc = g.ev.map(e => {
    if (e.res === 'SB' || e.res === 'CS') return null;
    const fk = e.side === 'A' ? 'H' : 'A', p = ROSTERS_DEMO[g[fk]].pit[e.pre.pit], ars = pzArsenal(p), b = ROSTERS_DEMO[g[e.side]].bat[e.who];
    const last = e.res === 'BB' ? 'B' : e.res === 'BG' ? 'G' : e.res === 'K' ? 'W' : e.res === 'KC' ? 'S' : 'X';
    // Cuenta antes del último lanzamiento; con dos strikes puede haber fouls
    const b0 = last === 'B' ? 3 : Math.min(3, Math.floor(rnd() * rnd() * 4.6)), s0 = last === 'W' || last === 'S' ? 2 : Math.min(2, Math.floor(rnd() * 3.2));
    const seq = [...Array(b0).fill('B'), ...Array(s0).fill('K')].sort(() => rnd() - .5).map(t => t === 'B' ? 'B' : rnd() < .38 ? 'S' : rnd() < .5 ? 'W' : 'F');
    if (s0 === 2) { let f = 0; while (f < 4 && rnd() < .3) f++; for (let j = 0; j < f; j++) seq.push('F'); }
    seq.push(last);
    const pre = np[e.pre.pit] || 0; let bb = 0, ss = 0;
    const list = seq.map(t => {
      const pick = rnd() * ars.reduce((a, x) => a + x.w, 0); let acc = 0, a = ars[0];
      for (const x of ars) { acc += x.w; if (pick < acc) { a = x; break; } }
      let [x, y] = where(t); if (t === 'G') { x = (b.bats === 'Z' ? 1 : -1) * U(1.6, 1.85); y = U(-.4, .9); }
      if (t === 'B') bb++; else if (t === 'S' || t === 'W' || (t === 'F' && ss < 2)) ss++;
      return { t, ty: a.ty, mph: Math.round(U(a.lo, a.hi) - (pre > 80 ? 1 : 0)), x: +x.toFixed(2), y: +y.toFixed(2), b: Math.min(bb, 4), s: Math.min(ss, 3) };
    });
    np[e.pre.pit] = pre + list.length;
    return { list, from: pre + 1, to: pre + list.length };
  });
  Object.defineProperty(g, 'pc', { value: g.pc, enumerable: false });
  return g.pc;
}
// Decisiones al final: ganador (el pitcher del equipo ganador cuando se fue arriba para no perder la ventaja; el abridor
// necesita 5 entradas), perdedor (el que permitió esa carrera) y salvamento (el último relevista si entró ganando por 3 o menos)
function pzDecisions(g) {
  const W = g.final.H > g.final.A ? 'H' : 'A', Lx = W === 'H' ? 'A' : 'H', ev = g.ev;
  let k = ev.length - 1; while (k > 0 && ev[k - 1].score[W] > ev[k - 1].score[Lx]) k--;
  const goAhead = ev[k], loser = goAhead.pre.pit;
  const wPit = []; ev.forEach(e => { if (e.side === Lx && !wPit.includes(e.pre.pit)) wPit.push(e.pre.pit); });
  const outsOf = i => ev.filter(e => e.side === Lx && e.pre.pit === i).reduce((a, e) => a + e.outs - e.pre.outs, 0);
  const before = ev.slice(0, k + 1).filter(e => e.side === Lx).map(e => e.pre.pit);
  let win = before.length ? before[before.length - 1] : wPit[0];
  if (win === wPit[0] && outsOf(win) < 15 && wPit.length > 1) win = wPit[1];
  const closer = wPit[wPit.length - 1], first = ev.find(e => e.side === Lx && e.pre.pit === closer);
  const lead = first ? first.pre.score[W] - first.pre.score[Lx] : 0;
  return { [W]: { [win]: 'G', ...(closer !== win && lead > 0 && lead <= 3 ? { [closer]: 'S' } : {}) }, [Lx]: { [loser]: 'P' } };
}
// Notas del box score de un equipo después de n jugadas (para boxNotes): extrabases, jonrones con su entrada, impulsadas, robos,
// sacrificios, golpeados, doble plays, errores de sus fildeadores y corredores dejados en base (sin contar la media entrada en curso)
const PZ_POS = { 2: 'C', 3: '1B', 4: '2B', 5: '3B', 6: 'SS', 7: 'LF', 8: 'CF', 9: 'RF' };
function pzNotes(g, n, s) {
  const P = {}, cur = n >= g.ev.length ? null : g.ev[n].pre, bat = i => ROSTERS_DEMO[g[s]].bat[i];
  g.lu[s].forEach(i => P[i] = { h: 0, d: 0, t: 0, hr: 0, rbi: 0, sb: 0, cs: 0, sf: 0, hbp: 0, gidp: 0, e: 0, hrInn: [] });
  let lob = 0, half = null;
  const close = () => { if (half && !(cur && cur.inn === half.inn && cur.half === half.half)) lob += Math.max(0, half.on - half.runs - half.gone); };
  g.ev.slice(0, n).forEach(e => {
    if (e.side === s) {
      if (!half || half.inn !== e.pre.inn) { close(); half = { inn: e.pre.inn, half: e.pre.half, on: 0, runs: 0, gone: 0 }; }
      half.runs += e.runs;
      const b = P[e.who]; if (!b) return;
      if (e.res === 'SB') { b.sb++; return; }
      if (e.res === 'CS') { b.cs++; half.gone++; return; }
      if (['H1', 'H2', 'H3', 'HR', 'BB', 'BG', 'E'].includes(e.res)) half.on++;
      if (['H1', 'H2', 'H3', 'HR'].includes(e.res)) b.h++;
      if (e.res === 'H2') b.d++; else if (e.res === 'H3') b.t++; else if (e.res === 'HR') { b.hr++; b.hrInn.push(e.pre.inn); }
      else if (e.res === 'FS') b.sf++; else if (e.res === 'BG') b.hbp++; else if (e.res === 'DP') { b.gidp++; half.gone++; }
      b.rbi += e.rbi;
    } else if (e.res === 'E' && /^E\d$/.test(e.play || '')) {
      const i = g.lu[s].find(x => bat(x).pos === PZ_POS[+e.play[1]]); if (i != null) P[i].e++;
    }
  });
  close();
  return { list: g.lu[s].map(i => ({ ...P[i], name: pzShort(bat(i).n) })), lob };
}
// Datos del juego simulados: hora de inicio, duración (por los lanzamientos) y asistencia al final
function pzInfo(g, n) {
  const k = PZ_GAMES.findIndex(m => m[1] === g.H), np = pzPitches(g).slice(0, n).reduce((a, p) => a + (p ? p.list.length : 0), 0);
  const att = 6000 + pzHash(g.A + g.H + g.final.A) % 9000 + (g.H === 'UL' ? 4000 : 0);
  return { start: ['19:05', '19:30', '18:35', '20:05', '19:05'][k % 5], min: Math.round(np * .55), att: n >= g.ev.length ? att : 0 };
}
// Cuenta del turno en curso a la hora "now": los lanzamientos de la siguiente jugada se van mostrando durante su espera
// (el último, el que la resuelve, sale con la jugada). Para el marcador de transmisión (overlay).
function pzCountNow(k, now = Date.now()) {
  const st = pzState(k, now); if (st.final) return null;
  const pc = pzPitches(st.g)[st.n]; if (!pc) return null;
  const tf = now / PZ_STEP + k * 37 + (k === PZ_FAV ? 0 : 11), pos = tf % PZ_SLOT, L = st.g.ev.length;
  const f = k === PZ_FAV ? (x => x - Math.floor(x))(pos * L / (PZ_SLOT - 2)) : pos - Math.floor(pos);
  const m = Math.min(pc.list.length - 1, Math.floor(f * pc.list.length)), q = pc.list[m - 1];
  return { b: q ? Math.min(q.b, 3) : 0, s: q ? Math.min(q.s, 2) : 0, n: m, np: pc.from - 1 + m };
}
