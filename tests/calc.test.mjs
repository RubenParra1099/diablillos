// Pruebas de js/calc.js con los 9 juegos de referencia (tests/fixture.json). Correr con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../js/calc.js', import.meta.url), 'utf8') + '\n;this.C = { BATK, FLDK, PITK, num, zero, derive, applyPA, indPA, paList, splitOf, rollingBat, mvpScores, pythag, pitchMax, restDays, pitchStatus, parsePlay, sprayOf, rivalKey, ageOn, bdayInfo, ipToOuts, outsToIp, fmtRate, sprayPoint, playFromPoint, sprayCat, liveState, batOutcomes, bbTypes, batTrends, isQab, contactStats, MZT, mztTiebreak, standings, mercyEnd, RES, sheetNotes, boxNotes, gameInfo, durMin, pitchCount };', ctx);
const C = ctx.C;
const fx = JSON.parse(fs.readFileSync(new URL('./fixture.json', import.meta.url), 'utf8'));
const games = Object.entries(fx.games).map(([id, g]) => ({ id, ...g })).sort((a, b) => a.date.localeCompare(b.date));
const near = (a, b, tol = 5e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} no es ${b}`);
const batOf = pid => { const t = C.zero(C.BATK); games.forEach(g => (g.lines || []).filter(l => l.pid === pid).forEach(l => C.BATK.forEach(k => t[k] += C.num(l[k])))); return C.derive(t); };

test('wOBA, OBP y SLG del mejor bateador (p03)', () => {
  const p = batOf('p03');
  assert.equal(p.pa, 45); near(p.woba, .893); near(p.obp, .711); near(p.slg, 1.475); near(p.avg, .675);
});

test('récord esperado (pitagórico)', () => {
  let rs = 0, ra = 0; games.forEach(g => { rs += g.us.reduce((a, v) => a + C.num(v), 0); ra += g.them.reduce((a, v) => a + C.num(v), 0); });
  assert.equal(rs, 81); assert.equal(ra, 38);
  near(C.pythag(rs, ra), .800, 1e-3); near(C.pythag(rs, ra) * games.length, 7.2, .05);
});

test('primer turno de la entrada y OBP por outs (hoja de anotación)', () => {
  const r = C.indPA(games);
  assert.equal(r.inns, 73); assert.equal(r.loOn, 32); assert.equal(r.loOnSc, 21); assert.equal(r.loOff, 41); assert.equal(r.loOffSc, 11);
  assert.equal(JSON.stringify(r.outs), JSON.stringify([[150, 77], [141, 69], [106, 41]]));
  assert.equal(r.reached, 187); assert.equal(r.scored, 81);
});

test('lista de turnos: mismo orden que indPA y jugador correcto', () => {
  const pl = C.paList(games);
  assert.equal(pl.length, 397); assert.equal(pl.filter(x => x.lead).length, 73);
  assert.equal(pl.filter(x => x.scored).length, 81);
  const s = C.splitOf(pl, x => x.outs === 2); assert.equal(s.n, 106); assert.equal(s.on, 41);
  assert.equal(pl.filter(x => x.pid === 'p03').length, 45);
});

test('MVP del 17 de octubre: p03 con 16 puntos', () => {
  const g = games.find(x => x.date === '2026-10-17'), r = C.mvpScores(g);
  assert.equal(r[0].pid, 'p03'); assert.equal(r[0].pts, 16); assert.equal(r[0].bat, 16);
});

test('MVP pitcher del 3 de octubre: 13 puntos', () => {
  const r = C.mvpScores(games.find(x => x.date === '2026-10-03'));
  assert.equal(r[0].pid, 'p10'); assert.equal(r[0].pts, 13); assert.equal(r[0].pit, 13);
});

test('reglas del brazo: máximo por edad y descanso', () => {
  assert.equal(C.pitchMax(8), 50); assert.equal(C.pitchMax(10), 75); assert.equal(C.pitchMax(12), 85); assert.equal(C.pitchMax(16), 95); assert.equal(C.pitchMax(18), 105); assert.equal(C.pitchMax(null), null);
  assert.equal(C.restDays(20, 12), 0); assert.equal(C.restDays(21, 12), 1); assert.equal(C.restDays(50, 12), 2); assert.equal(C.restDays(65, 12), 3); assert.equal(C.restDays(66, 12), 4);
  assert.equal(C.restDays(70, 16), 3); assert.equal(C.restDays(76, 16), 4); assert.equal(C.restDays(30, 16), 0);
  const st = C.pitchStatus([{ date: '2026-11-07', np: 70, age: 12 }], '2026-11-08');
  assert.equal(st.rest, 4); assert.equal(st.availableOn, '2026-11-12'); assert.equal(st.ok, false); assert.equal(st.week, 70);
  assert.equal(C.pitchStatus([{ date: '2026-11-07', np: 70, age: 12 }], '2026-11-12').ok, true);
  assert.equal(C.pitchStatus([{ date: '2026-11-08', np: 30, age: 12 }], '2026-11-08').last, null);
  assert.equal(C.pitchStatus([{ date: '2026-11-08', np: 30, age: 12 }], '2026-11-08', true).ok, false);
});

test('lectura de jugadas anotadas', () => {
  const t = s => { const r = C.parsePlay(s); return r && `${r.zone}${r.type}${r.field}`; };
  assert.equal(t('6-3'), '6groundL'); assert.equal(t('F8'), '8flyC'); assert.equal(t('L6'), '6lineL'); assert.equal(t('3U'), '3groundR');
  assert.equal(t('P4'), '4popR'); assert.equal(t('E5'), '5errorL'); assert.equal(t('5-4-3'), '5groundL'); assert.equal(t(''), null);
  const sp = C.sprayOf(C.paList(games).filter(x => x.play));
  assert.equal(sp.n, 172); assert.equal(sp.zones[6], 46);
});

test('tendencia móvil de 3 juegos', () => {
  const lines = games.map(g => (g.lines || []).find(l => l.pid === 'p03')).filter(Boolean);
  const r = C.rollingBat(lines, 3); assert.equal(r.length, lines.length);
  const t = C.zero(C.BATK); lines.slice(-3).forEach(l => C.BATK.forEach(k => t[k] += C.num(l[k]))); C.derive(t);
  near(r[r.length - 1].woba, t.woba, 1e-9);
});

test('edad, cumpleaños, rivales y entradas', () => {
  assert.equal(C.ageOn('2014-05-01', '2026-11-08'), 12); assert.equal(C.ageOn('2014-11-09', '2026-11-08'), 11); assert.equal(C.ageOn('', '2026-11-08'), null);
  const b = C.bdayInfo('2016-11-12', '2026-11-08'); assert.equal(b.age, 10); assert.equal(b.days, 4); assert.equal(b.date, '2026-11-12');
  assert.equal(C.bdayInfo('2016-11-06', '2026-11-08').days, -2);
  assert.equal(C.rivalKey('  Tóros  '), C.rivalKey('toros'));
  assert.equal(C.ipToOuts('5.2'), 17); assert.equal(C.outsToIp(17), '5.2'); assert.ok(Number.isNaN(C.ipToOuts('5.3')));
});

test('mapa de batazos: punto exacto, aproximado y sector', () => {
  assert.equal(C.sprayPoint({ res: 'K', play: '' }, 'k'), null);
  assert.equal(C.sprayPoint({ res: 'BB', loc: { a: 0, d: .5 } }, 'k'), null);
  const ex = C.sprayPoint({ res: 'H2', loc: { a: 27, d: .9 } }, 'k');
  assert.equal(ex.approx, false); assert.equal(ex.sec, 'R'); assert.equal(ex.cat, 'H2');
  assert.equal(C.sprayPoint({ res: 'H1', loc: { a: -20, d: .6 } }, 'k').sec, 'L');
  assert.equal(C.sprayPoint({ res: 'H1', loc: { a: 10, d: .6 } }, 'k').sec, 'C');
  const ap = C.sprayPoint({ res: 'O', play: 'F8' }, 'k'); assert.equal(ap.approx, true); assert.equal(ap.sec, 'C'); assert.ok(ap.d > .7);
  assert.deepEqual({ ...C.sprayPoint({ res: 'O', play: '6-3' }, 'a') }, { ...C.sprayPoint({ res: 'O', play: '6-3' }, 'a') }, 'el mismo turno siempre cae en el mismo lugar');
  assert.ok(C.sprayPoint({ res: 'HR', play: 'F7' }, 'k').d > 1);
  // reparto de p03 con lo anotado: 6 izquierdo, 3 central, 8 derecho
  const pts = C.paList(games).filter(x => x.pid === 'p03').map(x => C.sprayPoint(x, x.key)).filter(Boolean), c = { L: 0, C: 0, R: 0 }; pts.forEach(p => c[p.sec]++);
  assert.equal(JSON.stringify(c), JSON.stringify({ L: 6, C: 3, R: 8 }));
});

test('jugada sugerida desde el punto tocado', () => {
  assert.equal(C.playFromPoint(28, .9, 'O'), 'F9'); assert.equal(C.playFromPoint(-30, .9, 'H2'), 'F7'); assert.equal(C.playFromPoint(0, .6, 'H1'), 'L8');
  assert.equal(C.playFromPoint(-18, .4, 'O'), '6-3'); assert.equal(C.playFromPoint(18, .4, 'DP'), '4-6-3'); assert.equal(C.playFromPoint(38, .35, 'O'), '3U');
  assert.equal(C.playFromPoint(-38, .35, 'E'), 'E5'); assert.equal(C.playFromPoint(0, .2, 'O'), '1-3'); assert.equal(C.sprayCat('BO'), 'O');
});

test('juego en vivo: entrada, outs, corredores y quién sigue', () => {
  const slots = Array.from({ length: 9 }, (_, i) => ({ pid: 'p' + i })), oslots = Array.from({ length: 9 }, () => ({ num: '', name: '' }));
  const base = { ha: 'L', inns: 7, mode: 'trad', us: { slots, cells: {} }, them: { slots: oslots, cells: {}, runs: Array(7).fill('') } };
  let s = C.liveState(base);
  assert.equal(s.started, false); assert.equal(s.inn, 1); assert.equal(s.half, 'top'); assert.equal(s.side, 'them');
  // El rival anotó 1 en la alta de la 1a (escrito a mano): ahora batea el local
  s = C.liveState({ ...base, them: { ...base.them, runs: ['1', '', '', '', '', '', ''] } });
  assert.equal(s.half, 'bot'); assert.equal(s.side, 'us'); assert.equal(s.outs, 0); assert.equal(s.next.us, 0);
  assert.equal(s.plays.length, 1); assert.equal(s.plays[0].manual, true); assert.equal(s.plays[0].runs, 1);
  // Sencillo, ponche y doble que impulsa: corredor en 2a, 1 out, sigue el 4o
  const cells = { '0_1': [{ res: 'H1', reach: 4 }], '1_1': [{ res: 'K', out: 1 }], '2_1': [{ res: 'H2', reach: 2, rbi: 1 }] };
  s = C.liveState({ ...base, us: { slots, cells }, them: { ...base.them, runs: ['1'] } });
  assert.equal(s.inn, 1); assert.equal(s.half, 'bot'); assert.equal(s.outs, 1);
  assert.deepEqual([...s.bases], [null, 2, null]); assert.equal(s.next.us, 3);
  assert.deepEqual([...s.plays.filter(p => !p.manual).map(p => p.si)], [0, 1, 2]);
  // Dos outs más cierran la entrada: pasa a la alta de la 2a sin corredores
  const c3 = { ...cells, '3_1': [{ res: 'O', out: 2 }], '4_1': [{ res: 'O', out: 3 }] };
  s = C.liveState({ ...base, us: { slots, cells: c3 }, them: { ...base.them, runs: ['1'] } });
  assert.equal(s.inn, 2); assert.equal(s.half, 'top'); assert.equal(s.side, 'them'); assert.deepEqual([...s.bases], [null, null, null]); assert.equal(s.next.us, 5);
  // Como visitantes batean en la alta; la hoja del rival manda sobre lo escrito a mano
  s = C.liveState({ ...base, ha: 'V', us: { slots, cells: c3 }, them: { slots: oslots, cells: { '0_1': [{ res: 'BB', reach: 1 }] }, runs: ['5'] } });
  assert.equal(s.inn, 1); assert.equal(s.half, 'bot'); assert.equal(s.side, 'them'); assert.deepEqual([...s.bases], [0, null, null]); assert.equal(s.next.them, 1);
  // Chupón: la entrada se cierra al batear los N del turno, no por outs
  s = C.liveState({ ...base, ha: 'V', mode: 'chupon', bpi: 2, us: { slots, cells: { '0_1': [{ res: 'O', out: 1 }], '1_1': [{ res: 'H1', reach: 1 }] } } });
  assert.equal(s.half, 'bot'); assert.equal(s.side, 'them');
});

test('Torneo Mazatlán: la entrada se cierra con 10 bateadores o 3 outs y sigue el orden', () => {
  const slots = Array.from({ length: 12 }, (_, i) => ({ pid: 'p' + i })), oslots = Array.from({ length: 12 }, () => ({ num: '', name: '' }));
  const base = { ha: 'V', inns: 5, mode: 'mzt', bpi: 10, them: { slots: oslots, cells: {}, runs: Array(5).fill('') } };
  // 3 outs con 4 bateadores: se cierra la alta aunque no batearon los 10, y la 2a la abre el 5o
  const c3 = { '0_1': [{ res: 'K', out: 1 }], '1_1': [{ res: 'H1', reach: 1 }], '2_1': [{ res: 'O', out: 2 }], '3_1': [{ res: 'DP', out: 3 }] };
  let s = C.liveState({ ...base, us: { slots, cells: c3 } });
  assert.equal(s.half, 'bot'); assert.equal(s.side, 'them'); assert.equal(s.next.us, 4);
  // 10 bateadores con 1 out: también se cierra
  const c10 = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + '_1', [i === 0 ? { res: 'O', out: 1 } : { res: 'H1', reach: 4 }]]));
  s = C.liveState({ ...base, us: { slots, cells: c10 } });
  assert.equal(s.half, 'bot'); assert.equal(s.next.us, 10);
  // 9 bateadores y 2 outs: sigue la alta
  const c9 = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + '_1', [i < 2 ? { res: 'O', out: i + 1 } : { res: 'H1', reach: 4 }]]));
  s = C.liveState({ ...base, us: { slots, cells: c9 } });
  assert.equal(s.half, 'top'); assert.equal(s.outs, 2); assert.equal(s.pas, 9);
  assert.equal(C.MZT.inns, 5); assert.ok(!C.MZT.res.includes('BB') && !C.MZT.res.includes('TS') && !C.MZT.res.includes('FS'));
});

test('Torneo Mazatlán: criterios de desempate en orden', () => {
  const t = (a, b) => { const r = C.mztTiebreak(a, b); return r.w + r.k; };
  assert.equal(t({ outs: 15, so: 5 }, { outs: 13, so: 1 }), 'aA');
  assert.equal(t({ outs: 15, so: 5 }, { outs: 15, so: 3 }), 'bB');
  assert.equal(t({ outs: 15, so: 3, h: 6 }, { outs: 15, so: 3, h: 8 }), 'bC');
  assert.equal(t({ outs: 15, so: 3, h: 8, lob: 4 }, { outs: 15, so: 3, h: 8, lob: 2 }), 'aD');
  assert.equal(t({ outs: 15, so: 3, h: 8, lob: 2, hr: 0 }, { outs: 15, so: 3, h: 8, lob: 2, hr: 1 }), 'bE');
  const v = C.mztTiebreak({ outs: 15, so: 3, h: 8, lob: 2, hr: 1 }, { outs: 15, so: 3, h: 8, lob: 2, hr: 1 });
  assert.equal(v.w, null); assert.equal(v.k, 'F');
});

test('ficha: en qué terminan los turnos, tipo de batazo y tendencias', () => {
  const o = C.batOutcomes({ ab: 52, h: 19, d: 5, t: 1, hr: 2, bb: 7, hbp: 1, sf: 1, sh: 1, so: 9 });
  assert.deepEqual({ ...o }, { pa: 62, h: 19, onb: 8, sac: 2, so: 9, inplay: 24, s1: 11, d: 5, t: 1, hr: 2 });
  const bt = C.bbTypes([{ play: '6-3' }, { play: 'F8' }, { play: 'P4' }, { play: 'L7' }, { play: 'E6' }, { play: '' }]);
  assert.deepEqual({ ...bt }, { n: 4, ground: 1, fly: 2, line: 1 });
  const mk = x => C.derive({ ...C.zero(C.BATK), ...x });
  const team = mk({ ab: 400, h: 100, d: 15, t: 3, hr: 4, bb: 40, so: 100, sb: 30, cs: 10 });
  const b = mk({ ab: 52, h: 19, d: 5, t: 1, hr: 2, bb: 7, hbp: 1, sf: 1, sh: 1, so: 5, sb: 5, cs: 1 });
  // 10 turnos abriendo entrada (2 en base) y 10 sin abrir (8 en base); 12 batazos, 7 al izquierdo
  const pas = [...Array.from({ length: 10 }, (_, i) => ({ lead: true, outs: 0, on: i < 2, play: i < 7 ? 'L7' : '' })), ...Array.from({ length: 10 }, (_, i) => ({ lead: false, outs: 1, on: i < 8, play: i < 5 ? 'F8' : '' }))];
  const tr = C.batTrends({ b, team, recent: { ab: 10, h: 6 }, pas });
  const ks = tr.map(x => x.k);
  assert.equal(ks[0], 'hot'); assert.ok(ks.includes('power') && ks.includes('contact') && ks.includes('speed'));
  assert.ok(tr.length <= 5); assert.equal(tr[tr.length - 1].tone === 'warn' || !tr.some(x => x.tone === 'warn'), true);
  assert.equal(tr.find(x => x.k === 'hot').v, '.600');
  // Sin turnos suficientes no sale nada
  assert.equal(C.batTrends({ b: mk({ ab: 8, h: 4 }), team, pas: [] }).length, 0);
  // La de abrir la entrada sale si no la tapan las buenas
  const tr2 = C.batTrends({ b: mk({ ab: 30, h: 8, bb: 2, so: 6 }), team, pas });
  assert.ok(tr2.some(x => x.k === 'lead' && x.tone === 'warn' && x.v === '20%')); assert.ok(tr2.some(x => x.k === 'spray' && x.title === 'Batea al jardín izquierdo'));
});

test('calidad del contacto y turno de calidad', () => {
  assert.equal(C.isQab({ res: 'O', cq: 'hard' }), true); assert.equal(C.isQab({ res: 'O', cq: 'mid' }), false);
  assert.equal(C.isQab({ res: 'O', rbi: 1 }), true); assert.equal(C.isQab({ res: 'TS' }), true); assert.equal(C.isQab({ res: 'BB' }), true); assert.equal(C.isQab({ res: 'K' }), false); assert.equal(C.isQab({ res: 'K', cq: 'hard' }), false); assert.equal(C.isQab({ res: 'H1', cq: 'soft' }), true);
  const pas = [
    ...Array.from({ length: 6 }, (_, i) => ({ res: i < 2 ? 'H1' : 'O', cq: 'hard' })),
    ...Array.from({ length: 3 }, (_, i) => ({ res: i < 1 ? 'H2' : 'O', cq: 'mid' })),
    { res: 'O', cq: 'soft' }, { res: 'K', cq: 'hard' }, { res: 'BB' }, { res: 'O' },
  ];
  const c = C.contactStats(pas);
  assert.equal(c.n, 10); assert.equal(c.pa, 13); assert.equal(c.by.hard.n, 6); assert.equal(c.by.hard.h, 2); assert.equal(c.hardOuts, 4);
  assert.equal(c.qab, 6 + 1 + 1); assert.ok(Math.abs(c.by.hard.avg - 2 / 6) < 1e-9); assert.ok(Math.abs(c.hardp - .6) < 1e-9);
  const mk = x => C.derive({ ...C.zero(C.BATK), ...x }), team = mk({ ab: 400, h: 100, so: 80, bb: 30 });
  const tr = C.batTrends({ b: mk({ ab: 30, h: 7, so: 6, bb: 2 }), team, pas: [], contact: c });
  assert.ok(tr.some(x => x.k === 'luck' && x.v === '4'));
});

test('posiciones: orden por porcentaje, desempate por ganados y juegos de ventaja', () => {
  const r = C.standings([{ ab: 'B', w: 30, l: 30 }, { ab: 'A', w: 42, l: 18 }, { ab: 'C', w: 40, l: 20 }, { ab: 'D', w: 20, l: 10 }]);
  assert.deepEqual(r.map(x => x.ab), ['A', 'C', 'D', 'B']);
  assert.deepEqual(r.map(x => x.jv), [0, 2, 7, 12]);
  near(r[0].pct, .7); assert.equal(r[3].pos, 4);
});

test('rosters de ejemplo: los G-P de los pitchers suman el récord de la tabla y la rotación abre los 60 juegos', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/posiciones.js', '../js/rosters.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.P = POS_DEMO; this.R = ROSTERS_DEMO;', c);
  const teams = c.P.zones.flatMap(z => z.teams);
  assert.equal(Object.keys(c.R).length, teams.length);
  teams.forEach(t => {
    const pit = c.R[t.ab].pit, sum = k => pit.reduce((a, p) => a + p[k], 0);
    assert.equal(`${sum('w')}-${sum('l')}`, `${t.w}-${t.l}`, t.ab);
    assert.equal(sum('gs'), t.w + t.l, t.ab);
    c.R[t.ab].bat.forEach(p => assert.ok(p.ab >= p.h && p.h >= p.d + p.t + p.hr, p.n));
  });
});

test('pizarra: las jugadas cuadran con el marcador y Unión Laguna va ganando y gana', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSim, pzLine, pzBox, pzLeadsAfterFirst, PZ_GAMES };', c);
  const X = c.X;
  for (let cy = 0; cy < 5; cy++) X.PZ_GAMES.forEach((m, k) => {
    const g = X.pzSim(k, cy), L = X.pzLine(g, g.ev.length);
    assert.deepEqual({ ...L.R }, { ...g.final }, `${m} ciclo ${cy}`);
    assert.notEqual(g.final.A, g.final.H, 'no hay empates');
    const B = X.pzBox(g, g.ev.length);
    ['A', 'H'].forEach(s => {
      assert.equal(B[s].bat.reduce((a, b) => a + b.r, 0), g.final[s], 'carreras anotadas = carreras del equipo');
      assert.equal(B[s === 'A' ? 'H' : 'A'].pit.reduce((a, p) => a + p.r, 0), g.final[s], 'carreras permitidas por el pitcheo rival');
    });
    if (m.includes('UL')) assert.ok(X.pzLeadsAfterFirst(g), 'Unión Laguna va al frente desde la 2ª entrada');
  });
});

test('pizarra: la hoja de anotación y las decisiones cuadran con el juego', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSim, pzSheet, pzDecisions, pzBox, PZ_GAMES };', c);
  const X = c.X;
  for (let cy = 0; cy < 3; cy++) X.PZ_GAMES.forEach((m, k) => {
    const g = X.pzSim(k, cy), n = g.ev.length;
    ['A', 'H'].forEach(s => {
      const pas = Object.values(X.pzSheet(g, n, s).cells).flat();
      assert.equal(pas.filter(p => p.reach === 4).length, g.final[s], `${m} ${s}: los rombos completos son las carreras`);
      assert.equal(pas.reduce((a, p) => a + p.rbi, 0), X.pzBox(g, n)[s].bat.reduce((a, b) => a + b.rbi, 0), 'impulsadas de la hoja = box score');
    });
    const d = Object.values(X.pzDecisions(g)).flatMap(o => Object.values(o));
    assert.equal(d.filter(x => x === 'G').length, 1); assert.equal(d.filter(x => x === 'P').length, 1); assert.ok(d.filter(x => x === 'S').length <= 1);
  });
});

test('pizarra: los lanzamientos de cada turno cuadran con su resultado', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/calc.js', '../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSim, pzPitches, pzBox, PZ_GAMES };', c);
  const X = c.X;
  X.PZ_GAMES.forEach((m, k) => {
    const g = X.pzSim(k, 1), pc = X.pzPitches(g);
    assert.equal(JSON.stringify(X.pzPitches(X.pzSim(k, 1))), JSON.stringify(pc), 'siempre los mismos lanzamientos');
    g.ev.forEach((e, i) => {
      if (e.res === 'SB' || e.res === 'CS') { assert.equal(pc[i], null); return; }
      const L = pc[i].list, f = L[L.length - 1];
      assert.ok(L.slice(0, -1).every(q => q.b < 4 && q.s < 3 && q.t !== 'X' && q.t !== 'G'), `${m} jugada ${i}: la cuenta no se pasa antes del último`);
      if (e.res === 'BB') assert.ok(f.t === 'B' && f.b === 4); else if (e.res === 'K' || e.res === 'KC') assert.ok(f.s === 3 && f.t === (e.res === 'K' ? 'W' : 'S'));
      else if (e.res === 'BG') assert.equal(f.t, 'G'); else assert.equal(f.t, 'X');
    });
    const B = X.pzBox(g, g.ev.length);
    ['A', 'H'].forEach(s => assert.equal(B[s].pit.reduce((a, p) => a + p.np, 0), pc.filter((p, i) => p && g.ev[i].side !== s).reduce((a, p) => a + p.list.length, 0), 'lanzamientos del box = los de la hoja'));
  });
});

test('nocaut: 10 carreras desde la 4ª', () => {
  const rule = { runs: 10, after: 4 };
  assert.equal(C.mercyEnd([0, 0, 0], [4, 4, 4], rule), null, 'antes de la 4ª no aplica aunque haya 12 de diferencia');
  assert.deepEqual({ ...C.mercyEnd([0, 0, 0, 0], [4, 4, 4, ''], rule) }, { inn: 4, half: 'top', lead: 'H', diff: 12 }, 'el local ya gana por 12 al terminar la alta de la 4ª');
  assert.deepEqual({ ...C.mercyEnd([5, 3, 2, 1], [0, 0, 0, 0], rule) }, { inn: 4, half: 'bottom', lead: 'A', diff: 11 });
  assert.equal(C.mercyEnd([1, 1, 1, 1, 1], [1, 1, 1, 1, 9], rule), null, 'con 8 de diferencia sigue el juego');
  assert.equal(C.mercyEnd([0, 0, 0, 0], [9, 0, 0, 0], null), null, 'sin regla no hay nocaut');
});
test('corredor automático: no es turno al bat, pero su carrera cuenta', () => {
  const b = { pa: 0, ...C.zero(C.BATK) };
  C.applyPA(b, { res: 'CA', reach: 4 }); C.applyPA(b, { res: 'CA', reach: 2 });
  assert.equal(b.pa, 0); assert.equal(b.ab, 0); assert.equal(b.r, 1); assert.equal(b.onb, 0);
});

test('notas del box score: dejados en base, doble plays, jonrones por entrada y datos del juego', () => {
  const sheet = { slots: [{ pid: 'a' }, { pid: 'b' }, { pid: 'c' }], cells: {
    '0_1': [{ res: 'H1', reach: 1 }], '1_1': [{ res: 'BB', reach: 2 }], '2_1': [{ res: 'K', out: 3 }],
    '0_2': [{ res: 'HR', reach: 4, rbi: 1 }], '1_2': [{ res: 'H2', reach: 2, out: 1 }], '2_2': [{ res: 'DP', out: 3 }],
    '0_3': [{ res: 'HR', reach: 4, rbi: 1 }], '1_3': [{ res: 'H1', reach: 1, cs: true, out: 1 }] } };
  const sn = C.sheetNotes(sheet, s => s.pid);
  assert.equal(sn.lob, 2, 'quedan en base el sencillo y la base por bolas de la 1ª; no cuentan los que anotaron, el atrapado ni el que fue out');
  assert.deepEqual({ ...sn.gidp }, { c: 1 }); assert.deepEqual([...sn.hrInn.a], [2, 3]);
  assert.equal(C.sheetNotes(sheet, s => s.pid, (si, inn) => inn === 1).lob, 0, 'la media entrada en curso no cuenta');
  const notes = C.boxNotes([{ name: 'Díaz', h: 2, hr: 2, rbi: 2, hrInn: [2, 3] }, { name: 'Soto', h: 1, d: 1, sb: 1 }, { name: 'Ruiz', gidp: 1 }], 2);
  const o = Object.fromEntries(notes.map(([k, v]) => [k, v]));
  assert.equal(o.HR, 'Díaz 2 (2ª, 3ª)'); assert.equal(o['2B'], 'Soto'); assert.equal(o.BT, 'Díaz 8, Soto 2'); assert.equal(o.GIDP, 'Ruiz'); assert.equal(o.LOB, '2'); assert.equal(o['3B'], undefined);
  const gi = Object.fromEntries(C.gameInfo({ hp: 'Pérez', b1: 'López', start: '19:05', end: '21:52', att: '12500' }).map(([k, v]) => [k, v]));
  assert.equal(gi.Umpires, 'HP Pérez · 1B López'); assert.equal(gi['Duración'], '2:47'); assert.equal(gi.Asistencia, '12,500');
  assert.equal(C.durMin('23:30', '01:10'), 100, 'juego que termina después de medianoche');
  assert.equal(C.gameInfo({}).length, 0);
});

test('pizarra: notas del box score (dejados en base por entrada, jonrones y errores)', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/calc.js', '../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSim, pzNotes, pzBox, pzLine, PZ_GAMES };', c);
  const X = c.X;
  for (let cy = 0; cy < 2; cy++) X.PZ_GAMES.forEach((m, k) => {
    const g = X.pzSim(k, cy), N = g.ev.length, prev = { A: 0, H: 0 };
    for (let n = 1; n <= N; n++) {
      const e = g.ev[n - 1], nx = g.ev[n]; if (nx && nx.pre.inn === e.pre.inn && nx.pre.half === e.pre.half) continue;
      const l = X.pzNotes(g, n, e.side).lob; assert.ok(l - prev[e.side] >= 0 && l - prev[e.side] <= 3, `${m} ${e.pre.inn}ª: entre 0 y 3 dejados`); prev[e.side] = l;
    }
    const B = X.pzBox(g, N), L = X.pzLine(g, N);
    ['A', 'H'].forEach(s => {
      const r = X.pzNotes(g, N, s);
      assert.equal(r.list.reduce((a, x) => a + x.hr, 0), B[s].bat.reduce((a, x) => a + x.hr, 0));
      assert.ok(r.list.every(x => x.hrInn.length === x.hr));
      assert.ok(r.list.reduce((a, x) => a + x.e, 0) <= L.E[s], 'errores con nombre ≤ errores del equipo');
    });
  });
});

test('bola por bola: la cuenta y el final del turno', () => {
  let c = C.pitchCount('BSFF');
  assert.deepEqual([c.b, c.s, c.n, c.end], [1, 2, 4, null], 'el foul con dos strikes no suma');
  c = C.pitchCount('BSFFW'); assert.equal(c.end, 'K');
  assert.equal(C.pitchCount('SSBS').end, 'KC', 'tercer strike cantado');
  c = C.pitchCount('BBSBB'); assert.deepEqual([c.end, c.b], ['BB', 3], 'base por bolas; la cuenta mostrada llega a 3');
  c = C.pitchCount('BX'); assert.equal(c.end, 'X');
  c = C.pitchCount('BBBBSS'); assert.equal(c.n, 4, 'lo que sigue al final del turno se ignora'); assert.equal(c.seq, 'BBBB');
  assert.equal(C.pitchCount('G').end, 'BG'); assert.equal(C.pitchCount('').n, 0); assert.equal(C.pitchCount('B?Z').n, 1);
});

test('pizarra: juego anotado en vivo (lanzamientos, corredores, cambio de entrada, deshacer y final)', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSetManual, pzState, pzLine, pzBox, pzSheet, pzManAdd, pzManUndo, pzManPitch, pzManEnd, pzManNow, pzManDest, pzManClash, pzCountNow, pzLineup, pzDecisions, PZ_GAMES };', c);
  const X = c.X;
  const rec = { on: true, v: 1, A: 'MEX', H: 'UL', inns: 1, t0: 1, lu: { A: X.pzLineup('MEX').map(p => p.i), H: X.pzLineup('UL').map(p => p.i) }, pit: { A: 0, H: 1 }, ev: [], pc: [], cur: [] };
  X.pzSetManual(rec);
  assert.deepEqual([...X.PZ_GAMES[0]], ['MEX', 'UL'], 'el juego anotado va en el lugar destacado');
  const all = X.PZ_GAMES.flat(); assert.equal(new Set(all).size, 20, 'cada club en un solo juego');
  const pa = (seq, res, extra = {}) => { let end; for (const t of seq) { const q = X.pzManPitch(rec.cur, t, { x: 0, y: 0 }); rec.cur.push(q); end = X.pzManEnd(q); } return X.pzManAdd(rec, { res: end && end !== 'X' ? end : res, ...extra }); };
  pa('BSX', 'H1', { play: '8' });
  pa('BBBB');
  assert.deepEqual({ ...X.pzCountNow(0) }, { b: 0, s: 0, n: 0, np: 7 }, 'la base por bolas cierra el turno y cuenta los lanzamientos');
  rec.cur.push(X.pzManPitch(rec.cur, 'B', { x: 0, y: 0 })); X.pzManAdd(rec, { res: 'SB', base: 1 });
  assert.equal(rec.cur.length, 1, 'el robo no cierra el turno en curso');
  let e = pa('SX', 'H2', { play: 'L7' });
  assert.equal(e.runs, 1); assert.match(e.txt, /doble al jardín izquierdo/);
  pa('WWW'); pa('X', 'FS', { play: 'F9' }); pa('FFX', 'O', { play: '6-3' });
  let st = X.pzState(0), L = X.pzLine(st.g, st.n);
  assert.deepEqual({ ...L.R }, { A: 2, H: 0 }); assert.equal(L.cur.half, 'bottom'); assert.equal(L.cur.outs, 0); assert.ok(!st.final);
  const B = X.pzBox(st.g, st.n);
  assert.equal(B.A.bat.reduce((a, b) => a + b.r, 0), 2, 'carreras de los bateadores');
  assert.equal(B.H.pit[0].np, 17, 'lanzamientos del pitcher');
  assert.ok(X.pzManClash({ b: 1, r: [1, null, null] }) && !X.pzManClash(X.pzManDest([3, 4, null], 'H1')), 'corredores encimados');
  // Baja de la 1ª (juego de una entrada): el local no alcanza y el juego termina solo
  pa('X', 'O', { play: 'F8' }); pa('X', 'O', { play: '4-3' });
  e = X.pzManUndo(rec); assert.equal(rec.cur.length, 1, 'deshacer deja la bola en juego para corregir');
  X.pzManAdd(rec, { res: 'O', play: '4-3' }); pa('SSS');
  st = X.pzState(0); L = X.pzLine(st.g, st.n);
  assert.ok(st.final && L.done, 'final al terminar la última entrada'); assert.ok(rec.t1, 'hora de término');
  const d = X.pzDecisions(st.g); assert.equal(d.A[0], 'G'); assert.equal(d.H[1], 'P');
  X.pzSetManual(null); assert.ok(!X.pzState(0).manual, 'al quitarlo vuelve la simulación');
});

test('pizarra: sustitutos en el juego anotado (emergente, corredor emergente, cambio defensivo y deshacer)', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSetManual, pzState, pzBox, pzSheet, pzNotes, pzManAdd, pzManUndo, pzManPitch, pzManNow, pzManSub, pzManSubUndo, pzManBench, pzLineup, pzSlotOf, pzSubTxt };', c);
  const X = c.X;
  const rec = { on: true, v: 1, A: 'MEX', H: 'UL', inns: 9, t0: 1, lu: { A: X.pzLineup('MEX').map(p => p.i), H: X.pzLineup('UL').map(p => p.i) }, pit: { A: 0, H: 1 }, ev: [], pc: [], cur: [] };
  X.pzSetManual(rec);
  const add = res => { rec.cur.push(X.pzManPitch(rec.cur, 'X', { x: 0, y: 0 })); return X.pzManAdd(rec, { res, play: '8' }); };
  const [ph, pr, df] = X.pzManBench(rec, 'A');
  const out1 = rec.lu.A[0];
  assert.equal(X.pzManSub(rec, 'A', 1, ph, 'PH'), null, 'el emergente solo entra por el bateador en turno');
  assert.ok(X.pzManSub(rec, 'A', 0, ph, 'PH'));
  assert.equal(X.pzManNow(rec).bat, ph, 'batea el emergente');
  add('H1');
  assert.ok(X.pzManSub(rec, 'A', 0, pr, 'PR'));
  assert.deepEqual([...X.pzManNow(rec).bases], [pr, null, null], 'el corredor emergente toma la base');
  assert.ok(!X.pzManBench(rec, 'A').includes(ph) && !X.pzManBench(rec, 'A').includes(out1), 'ni el que salió ni el que entró vuelven a la banca');
  add('H3');
  let st = X.pzState(0), B = X.pzBox(st.g, st.n), order = st.g.order.A;
  assert.deepEqual([...order.slice(0, 3)], [out1, ph, pr], 'los sustitutos van debajo de su titular');
  assert.equal(B.A.bat.find(b => b.i === ph).h, 1, 'el hit es del emergente'); assert.ok(B.A.bat.find(b => b.i === ph).sub);
  assert.equal(B.A.bat.find(b => b.i === pr).r, 1, 'la carrera es del corredor emergente');
  assert.equal(B.A.bat.find(b => b.i === out1).ab, 0);
  const sh = X.pzSheet(st.g, st.n, 'A');
  assert.deepEqual([...sh.no.slice(0, 4)], [1, '', '', 2], 'la hoja numera solo a los titulares');
  assert.ok(sh.cells['1_1'] && !sh.cells['2_1'], 'el turno del emergente va en su renglón');
  assert.equal(X.pzSlotOf(st.g, 'A', pr), 0);
  assert.ok(X.pzManSub(rec, 'H', 4, X.pzManBench(rec, 'H')[0], 'DEF'));
  assert.match(X.pzSubTxt(st.g, rec.subs[2]), /5º en el orden/);
  assert.ok(X.pzManSubUndo(rec) && rec.subs.length === 2, 'deshacer el último cambio');
  X.pzManUndo(rec);
  assert.equal(rec.subs.length, 2, 'el corredor emergente entró antes de esa jugada y se queda');
  X.pzManUndo(rec);
  assert.equal(rec.subs.length, 1, 'al deshacer la jugada se van los cambios hechos después');
  assert.equal(X.pzNotes(X.pzState(0).g, 0, 'A').list.length, 10, 'las notas incluyen al sustituto');
});

test('pizarra: posiciones de los sustitutos (el emergente hereda la posición, cambio de posición e intercambio)', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSetManual, pzState, pzManAdd, pzManPitch, pzManNow, pzManSub, pzManSubUndo, pzManPos, pzManBench, pzLineup, pzPosTxt, ROSTERS_DEMO };', c);
  const X = c.X;
  const rec = { on: true, v: 1, A: 'MEX', H: 'UL', inns: 9, t0: 1, lu: { A: X.pzLineup('MEX').map(p => p.i), H: X.pzLineup('UL').map(p => p.i) }, pit: { A: 0, H: 1 }, ev: [], pc: [], cur: [] };
  X.pzSetManual(rec);
  const R = X.ROSTERS_DEMO.MEX.bat, pos0 = [...X.pzManNow(rec).pos.A], ph = X.pzManBench(rec, 'A')[0];
  assert.ok(X.pzManSub(rec, 'A', 0, ph, 'PH'));
  let s = X.pzManNow(rec);
  assert.equal(s.pos.A[0], pos0[0], 'el emergente toma la posición del que salió');
  assert.equal(X.pzPosTxt(X.pzState(0).g, 'A', ph), 'BE', 'mientras batea es BE');
  rec.cur.push(X.pzManPitch(rec.cur, 'W', { x: 0, y: 0 })); rec.cur.push(X.pzManPitch(rec.cur, 'W', { x: 0, y: 0 })); rec.cur.push(X.pzManPitch(rec.cur, 'W', { x: 0, y: 0 }));
  X.pzManAdd(rec, { res: 'K' });
  for (let k = 0; k < 2; k++) { rec.cur.push(X.pzManPitch(rec.cur, 'X', { x: 0, y: 0 })); X.pzManAdd(rec, { res: 'O', play: '6-3' }); }
  assert.equal(X.pzManNow(rec).bk, 'H', 'el visitante sale a la defensiva');
  assert.equal(X.pzPosTxt(X.pzState(0).g, 'A', ph), 'BE-' + pos0[0], 'al salir al campo juega la posición de su turno');
  // Lo mueve a la posición del 4º bate: se intercambian
  const target = pos0[3];
  assert.ok(X.pzManPos(rec, 'A', 0, target));
  s = X.pzManNow(rec);
  assert.equal(s.pos.A[0], target); assert.equal(s.pos.A[3], pos0[0], 'el que estaba ahí pasa a la que dejó');
  assert.equal(new Set(s.pos.A).size, 9, 'nadie repite posición');
  assert.ok(X.pzManSubUndo(rec)); assert.deepEqual([...X.pzManNow(rec).pos.A], pos0, 'deshacer quita el cambio y el intercambio');
  // Cambio defensivo a otra posición
  const df = X.pzManBench(rec, 'A')[0];
  assert.ok(X.pzManSub(rec, 'A', 5, df, 'DEF', pos0[2]));
  s = X.pzManNow(rec); assert.equal(s.pos.A[5], pos0[2]); assert.equal(s.pos.A[2], pos0[5]);
  assert.equal(X.pzPosTxt(X.pzState(0).g, 'A', df), pos0[2]);
  assert.equal(R[s.lu.A[5]].n, R[df].n);
});

test('pizarra: pitcheo (carreras al responsable, limpias, strikes) y fildeo cuadran con el juego', () => {
  const c = vm.createContext({});
  vm.runInContext(['../js/posiciones.js', '../js/rosters.js', '../js/pizarra.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join(';\n') + ';this.X = { pzSim, pzBox, pzFielding, PZ_GAMES };', c);
  const X = c.X;
  for (let cy = 0; cy < 3; cy++) X.PZ_GAMES.forEach((m, k) => {
    const g = X.pzSim(k, cy), n = g.ev.length, B = X.pzBox(g, n);
    ['A', 'H'].forEach(s => {
      const o = s === 'A' ? 'H' : 'A', P = B[s].pit, F = X.pzFielding(g, n, s);
      assert.equal(P.reduce((a, p) => a + p.r, 0), g.final[o], 'carreras permitidas = carreras del rival');
      assert.ok(P.every(p => p.er <= p.r && p.st <= p.np), 'limpias <= carreras y strikes <= lanzamientos');
      const outs = g.ev.filter(e => e.side === o).reduce((a, e) => a + e.outs - e.pre.outs, 0);
      assert.equal(F.reduce((a, r) => a + r.po, 0), outs, `${m} ciclo ${cy}: los PO suman los outs de la defensiva`);
      assert.equal(F.reduce((a, r) => a + r.e, 0), g.errors[s], 'errores del fildeo = errores del equipo');
      assert.ok(F.some(r => r.pos === 'P') && F.some(r => r.pos === 'C'), 'salen el pitcher y el receptor');
    });
  });
});
