// Servidor de prueba local: la app y su API sobre un Postgres en memoria (PGlite), con datos de ejemplo de un torneo.
// Uso: npm run dev  →  http://localhost:5175   (admin: admin@x.mx / secreta123 · anotador: anotador@x.mx / secreta123)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const src = fs.readFileSync(path.join(root, 'api/data.js'), 'utf8').replace("import pg from 'pg';", "import pg from './pgshim.mjs';");
// La API se carga junto a tests/pgshim.mjs, que imita a pg sobre PGlite
const tmp = path.join(root, 'tests/.api-dev.mjs'); fs.writeFileSync(tmp, src);
process.env.DIABLILLOS_DB_URL = 'postgres://dev@pglite/mem'; process.env.EDIT_KEY = 'clave';
const { default: handler } = await import('file:///' + tmp.replace(/\\/g, '/')); fs.unlinkSync(tmp);

async function api(req, res, bodyObj) {
  const u = new URL(req.url, 'http://x');
  const r = { method: req.method, body: bodyObj, query: Object.fromEntries(u.searchParams), url: req.url, headers: req.headers };
  const out = { statusCode: 200, h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.statusCode = c; return this; },
    json(b) { res.writeHead(this.statusCode, { 'Content-Type': 'application/json', ...this.h }); res.end(JSON.stringify(b)); },
    end(b) { res.writeHead(this.statusCode, this.h); res.end(b); } };
  await handler(r, out);
}
// Datos de ejemplo con llamadas reales a la API
let cookie = '';
async function call(body) {
  let result; const req = { method: 'POST', url: '/api/data', headers: { cookie } };
  const res = { writeHead(c, h) { const sc = h && h['Set-Cookie']; if (sc) cookie = sc.split(';')[0]; }, end(b) { result = JSON.parse(b || '{}'); } };
  await api(req, res, body); return result;
}
await call({ op: 'setup', key: 'clave', email: 'admin@x.mx', name: 'Rubén (admin)', password: 'secreta123' });
const vm = await import('node:vm'); const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'js/posiciones.js'), 'utf8') + ';' + fs.readFileSync(path.join(root, 'js/rosters.js'), 'utf8') + ';this.P=POS_DEMO;this.R=ROSTERS_DEMO', ctx);
const team = async (ab, name) => {
  const t = ctx.P.zones.flatMap(z => z.teams).find(x => x.ab === ab), r = await call({ op: 'adminTeamSave', name, category: 'LMB', colors: { primary: t.c1, secondary: t.c2 } });
  const all = [...ctx.R[ab].bat.map(p => ({ ...p, pos: p.pos })), ...ctx.R[ab].pit.map(p => ({ ...p, pos: 'P' }))];
  for (const [i, p] of all.entries()) await call({ op: 'put', team: r.id, col: 'roster', id: ab.toLowerCase() + i, data: { name: p.n, num: +p.num, pos: p.pos, bats: p.bats, throws: p.thr }, base: null });
  return r.id;
};
const ul = await team('UL', 'Algodoneros del Unión Laguna'), mty = await team('MTY', 'Sultanes de Monterrey'), mex = await team('MEX', 'Diablos Rojos del México');
const sc = await call({ op: 'adminUserSave', email: 'anotador@x.mx', name: 'Laura Anotadora', password: 'secreta123', teams: [] });
// La anotadora ya cambió su contraseña temporal (así entra directo)
await call({ op: 'login', email: 'anotador@x.mx', password: 'secreta123' }); await call({ op: 'password', current: 'secreta123', password: 'secreta123' });
await call({ op: 'login', email: 'admin@x.mx', password: 'secreta123' });
const tour = (await call({ op: 'adminTourSave', name: 'Torneo Internacional Unión Laguna', category: 'Profesional', inns: 9, teams: [ul, mty, mex],
  rules: { mercy: { runs: 10, after: 7 }, cont: false, xr: true, pitch: { mode: 'fixed', age: 18 } }, public: true })).id;
const g1 = (await call({ op: 'adminTgameSave', tour, no: '1', away: mty, home: ul, date: '2027-03-10', time: '19:00', park: 'Estadio Revolución', scorer: sc.id })).id;
const g2 = (await call({ op: 'adminTgameSave', tour, no: '2', away: ul, home: mex, date: '2027-03-11', time: '18:00', park: 'Estadio Alfredo Harp Helú', scorer: sc.id })).id;
// El juego 1 ya va en vivo: Touki Toussaint (ul16) lleva 95 lanzamientos, así que el 11 de marzo todavía no puede lanzar
await call({ op: 'login', email: 'anotador@x.mx', password: 'secreta123' });
await call({ op: 'tgamePut', id: g1, draft: { official: { gid: g1 }, pit: [{ pid: 'ul16', np: '95', from: '' }], opit: [{ pid: 'mty16', np: '60', from: '' }] }, line: { R: { A: 2, H: 5 }, H: { A: 6, H: 9 }, inn: 8, half: 'top' } });
// Juego 1 cerrado (Laguna 5, Sultanes 2) para que el portal tenga posiciones, líderes y box score; juego 2 en vivo
const L = (pid, pos, ab, h, o = {}) => ({ pid, pos, ab, h, r: 0, d: 0, t: 0, hr: 0, rbi: 0, bb: 0, so: 0, hbp: 0, sf: 0, sh: 0, sb: 0, cs: 0, ...o });
await call({ op: 'tgameFinal', id: g1, draft: { official: { gid: g1 } }, line: { R: { A: 2, H: 5 }, H: { A: 7, H: 10 }, inn: 9, half: 'top' }, docs: {
  home: { date: '2027-03-10', opp: 'Sultanes de Monterrey', ha: 'L', inns: 9, info: { hp: 'Umpire de home', b1: 'Umpire de 1B', start: '19:05', end: '21:52', att: '9850' }, us: ['2', '0', '0', '1', '0', '2', '0', '0', 'X'], them: ['0', '0', '1', '0', '0', '0', '1', '0', '0'],
    lines: [L('ul6', 'LF', 4, 3, { hr: 2, rbi: 4, r: 2 }), L('ul2', 'RF', 4, 2, { r: 1, d: 1 }), L('ul0', 'CF', 4, 2, { sb: 2, r: 1 }), L('ul4', '1B', 3, 1, { bb: 1, r: 1, rbi: 1 }), L('ul1', 'SS', 4, 1), L('ul3', '3B', 4, 1, { so: 1 })],
    pit: [{ pid: 'ul16', from: '', outs: 21, h: 6, r: 2, er: 2, bb: 2, so: 8, hr: 1, np: 95, dec: 'G' }, { pid: 'ul21', from: '8', outs: 6, h: 1, r: 0, er: 0, bb: 0, so: 3, hr: 0, np: 24, dec: 'S' }] },
  away: { date: '2027-03-10', opp: 'Algodoneros del Unión Laguna', ha: 'V', inns: 9, us: ['0', '0', '1', '0', '0', '0', '1', '0', '0'], them: ['2', '0', '0', '1', '0', '2', '0', '0', 'X'],
    lines: [L('mty0', 'SS', 4, 2, { r: 1 }), L('mty1', '3B', 4, 1, { hr: 1, rbi: 1, r: 1 }), L('mty2', '1B', 4, 1, { so: 2 }), L('mty3', 'C', 3, 1, { bb: 1 })],
    pit: [{ pid: 'mty16', from: '', outs: 18, h: 8, r: 5, er: 4, bb: 1, so: 5, hr: 2, np: 98, dec: 'P' }] } } });
await call({ op: 'tgamePut', id: g2, draft: { official: { gid: g2 } }, line: { R: { A: 3, H: 1 }, H: { A: 5, H: 4 }, inn: 5, half: 'bottom' } });
await call({ op: 'login', email: 'admin@x.mx', password: 'secreta123' });
console.log('datos listos', { ul, mty, mex, tour, scorer: sc.id, portal: 'http://localhost:5175/?t=' + tour });

const T = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/data') {
    let raw = ''; req.on('data', c => raw += c); await new Promise(r => req.on('end', r));
    return api(req, res, raw ? JSON.parse(raw) : undefined);
  }
  if (req.method === 'POST' && u.pathname === '/__out') { const ch = []; req.on('data', c => ch.push(c)); await new Promise(r => req.on('end', r)); fs.writeFileSync(path.join(process.argv[2] || root, (u.searchParams.get('n') || 'out') + '.txt'), Buffer.concat(ch)); return res.end('ok'); }
  let p = decodeURIComponent(u.pathname); if (p === '/' || !path.extname(p)) p = '/index.html';
  fs.readFile(path.join(root, p), (e, d) => {
    if (e) { res.writeHead(404); return res.end(); }
    const js = u.searchParams.get('js'); if (p === '/index.html' && js) d = Buffer.from(String(d).replace('</body>', () => '<script>setTimeout(async()=>{' + js + '},' + (u.searchParams.get('wait') || 3000) + ')</script></body>'));
    res.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream' }); res.end(d);
  });
}).listen(5175, () => console.log('http://localhost:5175'));
