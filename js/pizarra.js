/* Pizarra en vivo de la LMB (demostración): simula los 10 juegos de una jornada turno por turno con los rosters de js/rosters.js.
   La simulación depende solo del reloj: cada PZ_STEP ms avanza una jugada, así que todos los que la ven (y cualquiera que abra
   el enlace de un juego) ven lo mismo al mismo tiempo, como una transmisión. Cada juego dura un "turno" de PZ_SLOT jugadas:
   se juega y queda como Final unos minutos hasta que empieza el siguiente. No usa el DOM; lo usan la app y las pruebas. */
const PZ_STEP = 14000, PZ_SLOT = 92, PZ_LEN = [78, 86]; // un juego de 78 a 86 jugadas (unos 19 minutos) y 1 a 3 minutos como Final
// Visitante @ local. Unión Laguna abre la jornada en casa y siempre va ganando
const PZ_GAMES = [['MTY', 'UL'], ['YUC', 'MEX'], ['MVA', 'JAL'], ['DL', 'TIJ'], ['SAL', 'AGS'], ['DGO', 'CHI'], ['TAB', 'PUE'], ['LEO', 'OAX'], ['VER', 'CAM'], ['QRO', 'QR']];
const PZ_PARK = { UL: 'Estadio Revolución', JAL: 'Estadio Panamericano', TIJ: 'Estadio Chevron', AGS: 'Parque Alberto Romo Chávez', CHI: 'Estadio Chihuahua', MEX: 'Estadio Alfredo Harp Helú', PUE: 'Estadio Hermanos Serdán', OAX: 'Estadio Eduardo Vasconcelos', CAM: 'Estadio Nelson Barrera Romellón', QR: 'Estadio Beto Ávila' };
const PZ_FAV = 0, PZ_FAV_LEN = [PZ_SLOT - 4, PZ_SLOT - 1]; // el juego de Unión Laguna: casi no se queda en Final, siempre está en vivo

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
  const boost = k => fav ? (T[k].ab === 'UL' ? 1.12 : .93) : 1; // en el juego de Unión Laguna, la Laguna batea y lanza un poco mejor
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
      let txt = '', rbi = 0;
      if (res === 'HR') { bases.forEach(score1); bases.fill(null); score1(b); rbi = sc.length; txt = sc.length === 4 ? `¡Grand slam de ${n} ${pick(PZ_OF)}!` : `¡Jonrón de ${n} ${pick(PZ_OF)}!`; }
      else if (res === 'H3') { bases.forEach(score1); bases.fill(null); bases[2] = b; rbi = sc.length; txt = `${n} conecta triple ${pick(PZ_OF)}.`; }
      else if (res === 'H2') { score1(bases[2]); score1(bases[1]); const r = bases[0]; bases.fill(null); if (r) { if (rnd() < .45) score1(r); else bases[2] = r; } bases[1] = b; rbi = sc.length; txt = `${n} conecta doble ${pick(PZ_OF)}.`; }
      else if (res === 'H1') { score1(bases[2]); const r2 = bases[1], r1b = bases[0]; bases.fill(null); if (r2) { if (rnd() < .6) score1(r2); else bases[2] = r2; } if (r1b) { if (!bases[2] && rnd() < .28) bases[2] = r1b; else bases[1] = r1b; } bases[0] = b; rbi = sc.length; txt = `${n} conecta sencillo ${pick(PZ_OF)}.`; }
      else if (res === 'BB' || res === 'BG') { if (bases[0]) { if (bases[1]) { if (bases[2]) score1(bases[2]); bases[2] = bases[1]; } bases[1] = bases[0]; } bases[0] = b; rbi = sc.length; txt = res === 'BB' ? `${n} recibe base por bolas.` : `${n} es golpeado por un lanzamiento.`; }
      else if (res === 'E') { score1(bases[2]); bases[2] = bases[1]; bases[1] = bases[0]; bases[0] = b; fld.E++; const [w] = pick(PZ_IF); txt = `${n} se embasa por error del fildeo (rodado ${w}).`; }
      else if (res === 'K') { outs++; res = rnd() < .25 ? 'KC' : 'K'; txt = res === 'KC' ? `${n} se poncha sin tirarle.` : `${n} se poncha tirándole.`; }
      else {
        // Out en juego: rodado, elevado o línea; con corredores puede ser doble play o fly de sacrificio
        const kind = rnd();
        if (kind < .45) {
          const [w, pos] = pick(PZ_IF);
          if (bases[0] && outs < 2 && rnd() < .3) { outs += 2; bases[0] = null; if (outs < 3) { score1(bases[2]); bases[2] = bases[1]; bases[1] = null; } res = 'DP'; txt = `${n} batea para doble play (${pos === 6 ? '6-4-3' : pos === 4 ? '4-6-3' : pos === 5 ? '5-4-3' : '1-6-3'}).`; }
          else { outs++; if (outs < 3) { if (bases[2] && rnd() < .45) { score1(bases[2]); bases[2] = null; rbi = 1; } if (bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; } } txt = `${n} batea rodado ${w}.`; }
        } else if (kind < .85) {
          outs++; const w = pick(PZ_OF);
          if (bases[2] && outs < 3 && rnd() < .55) { score1(bases[2]); bases[2] = null; rbi = 1; res = 'FS'; txt = `${n} pega elevado de sacrificio ${w}.`; }
          else txt = `${n} pega elevado ${w}.`;
        } else { outs++; txt = `${n} batea línea ${pick(PZ_IF)[0]}.`; }
      }
      if (['H1', 'H2', 'H3', 'HR'].includes(res)) bat.H++;
      fld.runsOff += sc.length;
      if (sc.length && res !== 'HR') txt += ` ${sc.length === 1 ? 'Anota' : 'Anotan'} ${pzList(sc.map(r => pzShort(r.n)))}.`;
      ev.push({ pre, side: bk, res, who: b.i, txt, runs: sc.length, rbi: res === 'E' || res === 'DP' ? 0 : rbi, sc: sc.map(r => r.i), outs, score: { ...score } });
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
    const [lo, hi] = fav ? PZ_FAV_LEN : PZ_LEN;
    if (g.ev.length >= lo && g.ev.length <= hi && (!fav || pzLeadsAfterFirst(g))) break;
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
  const g = pzSim(k, cycle), n = Math.min(pos, g.ev.length);
  return { k, g, cycle, n, final: pos >= g.ev.length, next: (PZ_SLOT - pos) * PZ_STEP };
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
    g.lu[s].forEach(i => bat[i] = { i, ab: 0, r: 0, h: 0, rbi: 0, bb: 0, so: 0, hr: 0, res: [] });
    g.ev.slice(0, n).forEach(e => {
      if (e.side === s) {
        const b = bat[e.who]; if (!b) return;
        if (!['SB', 'CS'].includes(e.res)) { b.res.push(e.res); if (!['BB', 'BG', 'FS'].includes(e.res)) b.ab++; if (['H1', 'H2', 'H3', 'HR'].includes(e.res)) b.h++; if (e.res === 'HR') b.hr++; if (e.res === 'BB') b.bb++; if (e.res === 'K' || e.res === 'KC') b.so++; b.rbi += e.rbi; }
        e.sc.forEach(i => bat[i] && bat[i].r++);
      } else {
        const p = pit[e.pre.pit] || (pit[e.pre.pit] = { i: e.pre.pit, outs: 0, h: 0, r: 0, bb: 0, so: 0, hr: 0, bf: 0 });
        p.outs += e.outs - e.pre.outs; p.r += e.runs;
        if (!['SB', 'CS'].includes(e.res)) p.bf++;
        if (['H1', 'H2', 'H3', 'HR'].includes(e.res)) p.h++; if (e.res === 'HR') p.hr++; if (e.res === 'BB') p.bb++; if (e.res === 'K' || e.res === 'KC') p.so++;
      }
    });
    out[s] = { ab, bat: g.lu[s].map(i => bat[i]), pit: Object.values(pit).filter(p => p.bf || p.outs) };
  });
  return out;
}
