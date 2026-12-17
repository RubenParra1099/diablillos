// Pruebas de api/data.js contra un Postgres real en memoria (PGlite): versiones, conflicto, sincronización, límite de intentos y enlaces para papás. Correr con: npm test
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const src = fs.readFileSync(new URL('../api/data.js', import.meta.url), 'utf8').replace("import pg from 'pg';", "import pg from './pgshim.mjs';");
const tmp = new URL('./.api-prueba.mjs', import.meta.url); fs.writeFileSync(tmp, src);
process.env.DIABLILLOS_DB_URL = 'postgres://prueba@pglite/mem'; process.env.EDIT_KEY = 'clave';
const { default: handler } = await import(tmp.href); fs.unlinkSync(tmp);
let cookie = '';
async function call(body, query = {}, opts = {}) {
  const req = { method: body ? 'POST' : 'GET', body: body || undefined, query, url: '/api/data?' + new URLSearchParams(query), headers: { cookie: opts.noCookie ? '' : cookie, 'x-forwarded-for': opts.ip || '10.0.0.1', 'x-forwarded-proto': 'https', 'user-agent': opts.ua || '' } };
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; }, end(b) { this.raw = b; } };
  await handler(req, res);
  const sc = res.h['Set-Cookie']; if (sc && !opts.noCookie) { const v = sc.split(';')[0]; cookie = v.endsWith('=') ? '' : v; }
  return { code: res.code || res.statusCode, ...res.body, raw: res.raw, headers: res.h };
}
const ok = (name, cond, extra = '') => test(name, () => assert.ok(cond, name + ' ' + extra));

let r = await call({ op: 'setup', key: 'clave', email: 'coach@x.mx', name: 'Coach', password: 'secreta123' });
ok('alta del primer administrador', r.code === 200);
r = await call({ op: 'adminTeamSave', name: 'Diablillos', category: 'Infantil' }); const team = r.id;
ok('equipo creado', r.code === 200 && team);

// R2 versiones y conflicto
r = await call({ op: 'put', team, col: 'roster', id: 'p1', data: { name: 'Ana' }, base: null }); const vr = r.version;
ok('alta de jugador devuelve versión', r.code === 200 && /^\d+$/.test(vr), vr);
await call({ op: 'put', team, col: 'roster', id: 'p2', data: { name: 'Beto' }, base: null });
const game = { date: '2026-11-01', opp: 'Toros', us: ['1'], them: ['0'], lines: [{ pid: 'p1', ab: 3, h: 2 }, { pid: 'p2', ab: 3, h: 0 }], pit: [{ pid: 'p2', outs: 9, np: 40 }], sheet: { slots: [{ pid: 'p1' }, { pid: 'p2' }], cells: { '0_1': [{ res: 'H1', reach: 4 }] } } };
r = await call({ op: 'put', team, col: 'games', id: 'g1', data: game, base: null }); const v1 = r.version;
r = await call(null, { team });
ok('la carga trae la versión de cada registro', r.ver.games.g1 === v1 && r.ver.roster.p1 === vr && !r.partial);
const now0 = r.now;
r = await call({ op: 'put', team, col: 'games', id: 'g1', data: { ...game, notes: 'edición del coach' }, base: v1 }); const v2 = r.version;
ok('guardar con la versión vigente funciona', r.code === 200 && v2 !== v1);
r = await call({ op: 'put', team, col: 'games', id: 'g1', data: { ...game, notes: 'edición del papá' }, base: v1 });
ok('guardar sobre una versión vieja da conflicto', r.code === 409 && r.error === 'conflict' && r.current.notes === 'edición del coach' && r.by === 'Coach' && r.version === v2, JSON.stringify({ code: r.code, by: r.by }));
r = await call({ op: 'put', team, col: 'games', id: 'g1', data: { ...game, notes: 'edición del papá' }, force: true });
ok('"Guardar la mía" sobrescribe', r.code === 200);
r = await call({ op: 'put', team, col: 'games', id: 'gNuevo', data: game, base: null });
ok('registro nuevo con base null', r.code === 200);
r = await call({ op: 'put', team, col: 'games', id: 'gNuevo', data: game, base: null });
ok('si alguien ya creó ese id, también avisa', r.code === 409);

// U3 sincronización por cambios
r = await call(null, { team, since: now0 });
ok('carga parcial solo trae lo cambiado', r.partial && Object.keys(r.games).sort().join() === 'g1,gNuevo' && Object.keys(r.roster).length === 0 && r.ids.games.length === 2, Object.keys(r.games).join());
const now1 = r.now;
await call({ op: 'del', team, col: 'games', id: 'gNuevo' });
r = await call(null, { team, since: now1 });
ok('lo borrado desaparece de la lista de ids', r.partial && !r.ids.games.includes('gNuevo') && Object.keys(r.games).length === 0);

// U5 enlace para papás
r = await call({ op: 'shareCreate', team, pid: 'p1' }); const tok = r.token;
ok('se crea el enlace', r.code === 200 && tok && tok.length >= 20);
r = await call({ op: 'shareCreate', team, pid: 'p1' });
ok('pedirlo otra vez devuelve el mismo', r.token === tok);
r = await call(null, { team });
ok('la carga del coach incluye los enlaces activos', r.shares && r.shares.p1 === tok);
r = await call(null, { share: tok }, { noCookie: true });
const g = r.games && r.games.g1;
ok('el papá ve la ficha sin iniciar sesión', r.code === 200 && r.share && r.pid === 'p1' && Object.keys(r.roster).join() === 'p1');
ok('no viajan datos de otros niños', g.lines.length === 1 && g.lines[0].pid === 'p1' && g.pit.length === 0 && g.sheet.slots[1].pid === 'x' && !JSON.stringify(r).includes('Beto'));
ok('viajan solo los totales de bateo del equipo', g.tl && g.tl.ab === 6 && g.tl.h === 2 && Object.keys(g.tl).length === 12, JSON.stringify(g.tl));
r = await call({ op: 'shareRevoke', team, pid: 'p1' });
r = await call(null, { share: tok }, { noCookie: true });
ok('al desactivarlo deja de funcionar', r.code === 404 && r.error === 'share_gone');

// Dirección de cada equipo (boxscoremx.vercel.app/<slug>)
r = await call(null, { team });
ok('el equipo recibe su dirección a partir del nombre', r.team.slug === 'diablillos', r.team.slug);
r = await call({ op: 'adminTeamSave', name: 'Diablillos', category: 'Juvenil' }); const team2 = r.id;
r = await call({ op: 'adminTeamSave', name: 'Águilas', category: '' }); const team3 = r.id;
r = await call(null, { team });
const slugOf = id => r.me.teams.find(t => t.id === id).slug;
ok('mismo nombre en otra categoría usa nombre-categoría', slugOf(team2) === 'diablillos-juvenil', slugOf(team2));
ok('los acentos se quitan', slugOf(team3) === 'aguilas', slugOf(team3));
r = await call(null, { team, slug: 'aguilas' });
ok('abrir /aguilas carga ese equipo', r.team.id === team3 && !r.slugMiss);
r = await call(null, { team, slug: 'no-existe' });
ok('una dirección desconocida avisa y abre el equipo pedido', r.team.id === team && r.slugMiss);
r = await call({ op: 'adminTeamSave', id: team3, name: 'Águilas', category: '', slug: 'diablillos' });
ok('no se repite una dirección', r.code === 409 && r.error === 'slug_taken');
r = await call({ op: 'adminTeamSave', id: team3, name: 'Águilas', category: '', slug: 'api' });
ok('no se usan direcciones reservadas', r.code === 400 && r.error === 'bad_slug');
r = await call({ op: 'adminTeamSave', id: team3, name: 'Águilas Reales', category: '', slug: 'Las Águilas' });
r = await call(null, { team: team3 });
ok('el administrador puede cambiar la dirección', r.team.slug === 'las-aguilas' && r.team.name === 'Águilas Reales', r.team.slug);
r = await call({ op: 'adminTeamSave', id: team3, name: 'Otro nombre', category: '' });
r = await call(null, { team: team3 });
ok('renombrar el equipo no cambia su dirección', r.team.slug === 'las-aguilas', r.team.slug);
r = await call(null, { home: '1' });
ok('el inicio trae los equipos con sus totales y sin datos de juegos', r.home && r.me.teams.length === 3 && r.stats[team].players === 2 && r.stats[team].games === 1 && r.stats[team].last === "2026-11-01" && r.stats[team3].games === 0 && !r.games && !r.roster, JSON.stringify(r.stats));
const hs = r.stats[team];
ok('el inicio trae récord, último marcador y racha', hs.season === '2026' && hs.w === 1 && hs.l === 0 && hs.lastGame.opp === 'Toros' && hs.lastGame.us === 1 && hs.lastGame.them === 0 && hs.form.join() === 'G', JSON.stringify(hs));

// Paquetes (Básico, Gold, Pro) y vigencia de la licencia
r = await call(null, { team });
ok('un equipo nuevo empieza en Gold y sin vencer', r.team.plan === 'gold' && !r.team.expired, r.team.plan);
await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', plan: 'basico' });
r = await call({ op: 'shareCreate', team, pid: 'p1' });
ok('en Básico no se crea enlace para papás', r.code === 403 && r.error === 'plan');
await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', plan: 'gold', expires: '2020-01-01' });
r = await call(null, { team });
ok('la licencia vencida se marca', r.team.plan === 'gold' && r.team.expired && r.team.expires === '2020-01-01');
ok('el administrador puede seguir corrigiendo un equipo vencido', r.canEdit === true);
r = await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', expires: 'mañana' });
ok('una fecha de vencimiento inválida se rechaza', r.code === 400 && r.error === 'bad_date');
await call({ op: 'adminUserSave', email: 'captura@x.mx', name: 'Capturista', password: 'temporal123', teams: [{ team, role: 'editor' }] });
await call({ op: 'login', email: 'captura@x.mx', password: 'temporal123' }, {}, { ip: '10.0.1.1' });
r = await call(null, { team });
ok('con la licencia vencida, Captura queda en solo lectura', r.team.id === team && r.canEdit === false);
r = await call({ op: 'put', team, col: 'roster', id: 'p9', data: { name: 'Nuevo' }, base: null });
ok('con la licencia vencida, Captura no puede guardar', r.code === 403);
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.1.2' });
await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', expires: '' });
r = await call(null, { team });
ok('al quitar el vencimiento vuelve a estar vigente', !r.team.expired && r.team.expires === '' && r.canEdit);

// Torneo cerrado: sus juegos quedan de solo lectura; los demás se siguen capturando
await call({ op: 'put', team, col: 'games', id: 'gmz1', data: { date: '2026-11-20', opp: 'Tiburones', mode: 'mzt' }, base: null });
await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', closed: ['mzt', 'otra'] });
r = await call(null, { team });
ok('el torneo cerrado se marca en el equipo', JSON.stringify(r.team.closed) === '["mzt"]' && r.games.gmz1, JSON.stringify(r.team.closed));
r = await call({ op: 'put', team, col: 'games', id: 'gmz1', data: { date: '2026-11-20', opp: 'Tiburones', mode: 'mzt' } });
ok('un juego del torneo cerrado no se edita (ni el administrador)', r.code === 403 && r.error === 'closed');
r = await call({ op: 'put', team, col: 'games', id: 'gmz1', data: { date: '2026-11-20', opp: 'Tiburones', mode: 'trad' } });
ok('cambiarle la modalidad no lo saca del torneo cerrado', r.code === 403 && r.error === 'closed');
r = await call({ op: 'put', team, col: 'games', id: 'gmz2', data: { date: '2026-11-29', opp: 'Delfines', mode: 'mzt' }, base: null });
ok('no se capturan juegos nuevos del torneo cerrado', r.code === 403 && r.error === 'closed');
r = await call({ op: 'del', team, col: 'games', id: 'gmz1' });
ok('un juego del torneo cerrado no se borra', r.code === 403 && r.error === 'closed');
r = await call({ op: 'put', team, col: 'games', id: 'gtr1', data: { date: '2026-11-29', opp: 'Delfines', mode: 'trad' }, base: null });
ok('los juegos de otra modalidad se siguen capturando', r.code === 200);
await call({ op: 'del', team, col: 'games', id: 'gtr1' });
await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', closed: [] });
r = await call({ op: 'del', team, col: 'games', id: 'gmz1' });
ok('al reabrir el torneo se vuelve a poder modificar', r.code === 200);

// Juego en vivo
r = await call({ op: 'livePut', team, snap: { status: 'live' } });
ok('sin enlace no se puede transmitir', r.code === 404 && r.error === 'live_off');
r = await call({ op: 'liveLink', team }); const ltok = r.token;
ok('se crea el enlace en vivo', r.code === 200 && ltok && ltok.length >= 20);
r = await call({ op: 'liveLink', team });
ok('pedirlo otra vez devuelve el mismo', r.token === ltok);
r = await call(null, { team });
ok('la carga del coach incluye el enlace en vivo', r.live === ltok);
r = await call(null, { live: ltok }, { noCookie: true });
ok('antes de transmitir el enlace abre sin juego', r.code === 200 && r.live && r.snap === null && r.team.name === 'Diablillos');
r = await call({ op: 'livePut', team, snap: { status: 'live', inn: 3, line: { us: ['1', '0', '2'] } } });
ok('el coach sube el marcador', r.code === 200);
r = await call(null, { live: ltok }, { noCookie: true });
ok('los papás ven el marcador sin usuario', r.snap && r.snap.inn === 3 && r.snap.line.us[2] === '2' && r.ago >= 0);
r = await call({ op: 'livePut', team, snap: { big: 'x'.repeat(100 * 1024) } });
ok('un marcador demasiado grande se rechaza', r.code === 413);
r = await call({ op: 'livePut', team, snap: 'texto' });
ok('un marcador que no es objeto se rechaza', r.code === 400);
await call({ op: 'adminUserSave', email: 'lectura@x.mx', name: 'Lectura', password: 'temporal123', teams: [{ team, role: 'viewer' }] });
await call({ op: 'login', email: 'lectura@x.mx', password: 'temporal123' }, {}, { ip: '10.0.2.1' });
r = await call({ op: 'livePut', team, snap: { status: 'live' } });
ok('un usuario de solo lectura no puede transmitir', r.code === 403);
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.2.2' });
await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', plan: 'basico' });
r = await call(null, { live: ltok }, { noCookie: true });
ok('en Básico el enlace en vivo deja de abrir', r.code === 404 && r.error === 'live_gone');
r = await call({ op: 'liveLink', team });
ok('en Básico no se crea enlace en vivo', r.code === 403 && r.error === 'plan');
await call({ op: 'adminTeamSave', id: team, name: 'Diablillos', category: 'Infantil', plan: 'gold' });
r = await call({ op: 'liveRevoke', team });
r = await call(null, { live: ltok }, { noCookie: true });
ok('al desactivarlo, el enlace anterior ya no abre', r.code === 404);
r = await call({ op: 'liveLink', team });
ok('el enlace nuevo es distinto', r.code === 200 && r.token !== ltok);

// Entradas a la plataforma
const tz = 'America/Mexico_City';
r = await call({ op: 'adminVisits', days: 30, tz });
const coachId = (await call({ op: 'adminList' })).users.find(u => u.email === 'coach@x.mx').id;
ok('cada inicio de sesión queda registrado', r.code === 200 && r.rows.filter(v => v.user === coachId && v.kind === 'login').length === 2 && r.total.logins === 4, JSON.stringify(r.total));
ok('las peticiones de una sesión no crean entradas de visita extra', r.rows.filter(v => v.kind === 'visit').length === 1, r.rows.map(v => v.kind).join());
const n0 = r.total.n;
await call({ op: 'login', email: 'lectura@x.mx', password: 'temporal123' }, {}, { ip: '10.0.3.1', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile' });
await call(null, { team });
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.3.2' });
r = await call({ op: 'adminVisits', days: 1, tz });
const lect = r.rows.find(v => v.kind === 'login' && v.device.startsWith('Celular'));
ok('se registra el dispositivo', lect && lect.device === 'Celular · iPhone/iPad', lect && lect.device);
ok('el total del periodo suma las nuevas entradas', r.total.n === n0 + 2 && r.daily.length === 1 && r.daily[0].n === r.total.n, JSON.stringify(r.daily));
r = await call({ op: 'adminVisits', days: 30, tz, user: lect.user });
ok('se filtra por usuario', r.rows.length >= 1 && r.rows.every(v => v.user === lect.user) && r.total.users === 1);
r = await call({ op: 'adminList' });
ok('la lista de usuarios trae entradas de 30 días y la última', r.users.find(u => u.id === lect.user).visits30 >= 1 && r.users.find(u => u.id === lect.user).lastSeen);
r = await call({ op: 'adminVisits', days: 30, tz, before: r.users.length ? '1' : '' });
ok('el cursor pagina hacia atrás', r.code === 200 && r.rows.length === 0 && !r.more && !r.daily);
await call({ op: 'login', email: 'lectura@x.mx', password: 'temporal123' }, {}, { ip: '10.0.3.3' });
r = await call({ op: 'adminVisits', days: 30, tz });
ok('solo un administrador ve las entradas', r.code === 403);
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.3.4' });

// Fotos: no viajan en la carga del equipo, se piden aparte
const png = 'data:image/png;base64,' + Buffer.from('foto-de-prueba').toString('base64');
r = await call({ op: 'put', team, col: 'roster', id: 'pf', data: { name: 'Con Foto', photo: png }, base: null });
ok('se guarda un jugador con foto', r.code === 200);
r = await call(null, { team });
const purl = r.roster.pf.photo;
ok('la carga trae la dirección de la foto y no la foto', typeof purl === 'string' && purl.startsWith('/api/data?photo=pf&') && !JSON.stringify(r.roster).includes('base64'), purl);
const pq = Object.fromEntries(new URLSearchParams(purl.split('?')[1]));
r = await call(null, pq);
ok('la foto se descarga aparte', r.code === 200 && Buffer.from(r.raw).toString() === 'foto-de-prueba' && r.headers['Content-Type'] === 'image/png' && /immutable/.test(r.headers['Cache-Control']));
let vp = (await call(null, { team })).ver.roster.pf;
r = await call({ op: 'put', team, col: 'roster', id: 'pf', data: { name: 'Con Foto Editado', photo: purl }, base: vp });
r = await call(null, pq);
ok('editar al jugador sin cambiar la foto la conserva', Buffer.from(r.raw || '').toString() === 'foto-de-prueba');
r = await call(null, { team });
ok('la dirección cambia al editar al jugador', r.roster.pf.photo !== purl && r.roster.pf.name === 'Con Foto Editado');
r = await call({ op: 'put', team, col: 'roster', id: 'pf', data: { name: 'Sin Foto' }, base: r.ver.roster.pf });
r = await call(null, pq);
ok('quitar la foto la borra', r.code === 404);
r = await call(null, { photo: 'pf', team: 'otro-equipo' });
ok('no se piden fotos de un equipo sin acceso', r.code === 404);

// Espacio que ocupa cada equipo
await call({ op: 'put', team, col: 'roster', id: 'pf2', data: { name: 'Otra Foto', photo: png }, base: null });
r = await call({ op: 'adminUsage' });
const ut = r.teams && r.teams.find(t => t.id === team), loadReal = JSON.stringify((await call(null, { team })).games).length;
ok('el espacio trae jugadores, fotos y juegos de cada equipo', r.code === 200 && ut.players >= 3 && ut.photos === 1 && ut.photoBytes === png.length && ut.games >= 1 && ut.seasons === 1, JSON.stringify(ut));
ok('la carga estimada no cuenta las fotos', ut.load >= loadReal && ut.load < loadReal + 5000, ut.load + ' vs ' + loadReal);
ok('el espacio trae el tamaño de la base y sus tablas', r.db > 0 && r.dbLimit === 512 * 1024 * 1024 && r.tables.some(t => t.name === 'bs_games'));
await call({ op: 'del', team, col: 'roster', id: 'pf2' });

// Copia en la nube del box score en curso
r = await call(null, { team });
ok('sin box score en curso la carga trae draft vacío', r.draft === null);
const myId = (await call(null, { team })).me.id;
r = await call({ op: 'draftPut', team, draft: { opp: 'X' }, at: 1, owner: 'otro' });
ok('una copia de otro usuario se rechaza', r.code === 409 && r.error === 'owner');
r = await call({ op: 'draftPut', team, owner: myId, draft: { opp: 'Toros', cells: { '0_1': [{ res: 'H1' }] } }, at: 1000 });
ok('se guarda el box score en curso', r.code === 200);
r = await call(null, { team });
ok('la carga lo devuelve para recuperarlo', r.draft && r.draft.at === 1000 && r.draft.draft.opp === 'Toros');
await call({ op: 'draftPut', team, owner: myId, draft: { opp: 'Viejo' }, at: 500 });
r = await call(null, { team });
ok('una copia más vieja no pisa a la nueva', r.draft.draft.opp === 'Toros');
r = await call(null, { team, since: r.now });
ok('la carga parcial no lo repite', !('draft' in r));
await call({ op: 'draftDel', team, at: 900 });
r = await call(null, { team });
ok('borrar con una marca anterior no borra la copia más nueva', r.draft && r.draft.at === 1000);
await call({ op: 'draftDel', team, at: 2000 });
r = await call(null, { team });
ok('al guardar el juego se borra la copia', r.draft === null);
r = await call({ op: 'draftPut', team, draft: 'x' });
ok('un box score que no es objeto se rechaza', r.code === 400);
await call({ op: 'login', email: 'lectura@x.mx', password: 'temporal123' }, {}, { ip: '10.0.4.1' });
r = await call({ op: 'draftPut', team, draft: { opp: 'X' }, at: 1 });
ok('un usuario de solo lectura no guarda box score en curso', r.code === 403);
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.4.2' });

// Eliminar un equipo con datos
await call({ op: 'put', team: team2, col: 'roster', id: 'px', data: { name: 'Uno' }, base: null });
r = await call({ op: 'adminTeamDelete', id: team2 });
ok('un equipo con datos no se borra sin confirmación', r.code === 409 && r.error === 'not_empty');
r = await call({ op: 'adminTeamDelete', id: team2, force: true });
r = await call({ op: 'adminList' });
ok('con confirmación se borra el equipo y sus jugadores', !r.teams.some(t => t.id === team2));
r = await call({ op: 'put', team, col: 'roster', id: 'px', data: { name: 'Reusa id' }, base: null });
ok('el jugador borrado ya no existe', r.code === 200);

// T1 torneos: juego oficial con anotador asignado y copia a los dos equipos
r = await call({ op: 'adminTeamSave', name: 'Algodoneros', category: 'LMB' }); const tL = r.id;
r = await call({ op: 'adminTeamSave', name: 'Sultanes', category: 'LMB' }); const tS = r.id;
await call({ op: 'put', team: tL, col: 'roster', id: 'ul1', data: { name: 'Nick Torres', num: 10, pos: 'LF' }, base: null });
await call({ op: 'put', team: tS, col: 'roster', id: 'ms1', data: { name: 'Maikel Franco', num: 65, pos: '3B' }, base: null });
r = await call({ op: 'adminUserSave', email: 'anotador@x.mx', name: 'Anotador', password: 'temporal123', teams: [] }); const scorer = r.id;
await call({ op: 'adminUserSave', email: 'coachul@x.mx', name: 'Coach UL', password: 'temporal123', teams: [{ team: tL, role: 'editor' }] });
r = await call({ op: 'adminTourSave', name: 'Torneo Internacional', category: '12 años', inns: 6, teams: [tL, tS, 'no-existe'] }); const tour = r.id;
ok('se crea el torneo', r.code === 200 && tour);
r = await call({ op: 'adminTgameSave', tour, away: tS, home: tS, date: '2027-03-10' });
ok('un juego necesita dos equipos distintos', r.code === 400 && r.error === 'bad_teams');
r = await call({ op: 'adminTgameSave', tour, no: '1', away: tS, home: tL, date: '2027-03-10', time: '19:00', park: 'Estadio Revolución', scorer }); const jg = r.id;
ok('se programa el juego con su anotador', r.code === 200 && jg);
r = await call({ op: 'tourList' });
ok('el torneo trae sus equipos válidos y el juego', r.tours[0].games[0].date === '2027-03-10' && r.tours[0].games[0].time === '19:00' && r.tours.length === 1 && r.tours[0].teams.join() === [tL, tS].join() && r.tours[0].inns === 6 && r.tours[0].games[0].scorerName === 'Anotador' && r.teams[tL].name === 'Algodoneros');
await call({ op: 'login', email: 'coachul@x.mx', password: 'temporal123' }, {}, { ip: '10.0.5.1' });
r = await call({ op: 'tourList' });
ok('el coach ve el torneo de su equipo, pero no lo anota', r.tours.length === 1 && r.tours[0].games[0].mine === false);
r = await call({ op: 'tgameOpen', id: jg });
ok('quien no es el anotador asignado no puede capturar', r.code === 403);
await call({ op: 'login', email: 'anotador@x.mx', password: 'temporal123' }, {}, { ip: '10.0.5.2' });
r = await call({ op: 'tourList' });
ok('el anotador ve el torneo donde tiene juegos', r.tours.length === 1 && r.tours[0].games[0].mine === true);
r = await call({ op: 'tgameOpen', id: jg });
ok('el anotador abre el juego con los rosters de los dos equipos', r.code === 200 && r.rosters[tL].ul1.name === 'Nick Torres' && r.rosters[tS].ms1.name === 'Maikel Franco' && r.tour.inns === 6);
r = await call({ op: 'tgamePut', id: jg, draft: { cells: { '0_1': [{ res: 'HR' }] } }, line: { R: { A: 0, H: 1 }, inn: 1 } });
r = await call({ op: 'tourList' });
ok('el avance deja el juego en vivo con su marcador', r.tours[0].games[0].status === 'live' && r.tours[0].games[0].line.R.H === 1);
const doc = side => ({ date: '2027-03-10', opp: side === 'home' ? 'Sultanes' : 'Algodoneros', us: side === 'home' ? ['1'] : ['0'], them: side === 'home' ? ['0'] : ['1'], lines: [], pit: [] });
r = await call({ op: 'tgameFinal', id: jg, draft: { cells: {} }, line: { R: { A: 0, H: 1 } }, docs: { home: doc('home'), away: doc('away') } });
ok('el anotador cierra el juego', r.code === 200);
await call({ op: 'login', email: 'coachul@x.mx', password: 'temporal123' }, {}, { ip: '10.0.5.3' });
r = await call(null, { team: tL });
const og = r.games[jg + '_h'];
ok('el local recibe su copia oficial', og && og.official.side === 'h' && og.official.tour === tour && og.opp === 'Sultanes' && og._by === 'Anotador');
r = await call({ op: 'put', team: tL, col: 'games', id: jg + '_h', data: { ...og, notes: 'cambio' }, force: true });
ok('el coach no puede cambiar el juego oficial', r.code === 403 && r.error === 'official');
r = await call({ op: 'del', team: tL, col: 'games', id: jg + '_h' });
ok('ni borrarlo', r.code === 403);
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.5.4' });
r = await call(null, { team: tS });
ok('el visitante recibe su copia desde su lado', r.games[jg + '_a'] && r.games[jg + '_a'].us[0] === '0' && r.games[jg + '_a'].official.side === 'a');
r = await call({ op: 'tourList' });
ok('el juego queda como final', r.tours[0].games[0].status === 'final');
r = await call({ op: 'adminTgameSave', id: jg, tour, away: tL, home: tS, date: '2027-03-10', scorer });
ok('un juego ya jugado no cambia de equipos', r.code === 400 && r.error === 'started');
// T2 reglas del torneo y lanzamientos de los demás juegos para el descanso
r = await call({ op: 'adminTourSave', id: tour, name: 'Torneo Internacional', category: '12 años', inns: 6, teams: [tL, tS], rules: { mercy: { runs: 10, after: 9 }, cont: 1, xr: true, pitch: { mode: 'fixed', age: 99 } } });
r = await call({ op: 'tourList' });
const rl = r.tours[0].rules;
ok('las reglas se guardan y se ajustan a rango', rl.mercy.runs === 10 && rl.mercy.after === 6 && rl.cont === true && rl.xr === true && rl.pitch.mode === 'fixed' && rl.pitch.age === 25, JSON.stringify(rl));
r = await call({ op: 'adminTourSave', id: tour, name: 'Torneo Internacional', inns: 6, teams: [tL, tS], rules: { mercy: null, pitch: { mode: 'raro' } } });
r = await call({ op: 'tourList' });
ok('sin nocaut y con un modo de pitcheo inválido quedan apagados', r.tours[0].rules.mercy === null && r.tours[0].rules.pitch.mode === 'off');
r = await call({ op: 'adminTgameSave', tour, no: '2', away: tL, home: tS, date: '2027-03-11', scorer }); const jg2 = r.id;
r = await call({ op: 'adminTgameSave', tour, no: '3', away: tS, home: tL, date: '2027-03-15', scorer }); const jg3 = r.id;
await call({ op: 'login', email: 'anotador@x.mx', password: 'temporal123' }, {}, { ip: '10.0.5.9' });
await call({ op: 'tgamePut', id: jg, draft: { pit: [{ pid: 'ul1', np: '84' }], opit: [{ pid: 'ms1', np: 30 }] }, line: null });
r = await call({ op: 'tgameOpen', id: jg2 });
ok('al abrir un juego llegan los lanzamientos de los juegos anteriores del torneo', r.pitchLog.length === 2 && r.pitchLog.some(x => x.pid === 'ul1' && x.np === 84 && x.team === tL && x.date === '2027-03-10') && r.pitchLog.some(x => x.pid === 'ms1' && x.team === tS), JSON.stringify(r.pitchLog));
r = await call({ op: 'tgameOpen', id: jg });
ok('los juegos posteriores no cuentan para el descanso', r.pitchLog.length === 0, JSON.stringify(r.pitchLog));
// T3 portal público del torneo
r = await call({ op: 'tgameFinal', id: jg2, draft: { cells: {} }, line: { R: { A: 1, H: 3 } }, docs: {
  home: { date: '2027-03-11', us: ['3'], them: ['1'], lines: [{ pid: 'ms1', pos: '3B', ab: 4, h: 2, hr: 1, rbi: 3, bb: 1 }], pit: [{ pid: 'ms1', from: '', outs: 27, h: 5, r: 1, er: 1, bb: 0, so: 9, dec: 'G', np: 101 }] },
  away: { date: '2027-03-11', us: ['1'], them: ['3'], lines: [{ pid: 'ul1', pos: 'LF', ab: 4, h: 1 }], pit: [{ pid: 'ul1', from: '', outs: 24, h: 2, r: 3, er: 3, bb: 1, so: 4, dec: 'P', np: 95 }] } } });
ok('se cierra otro juego con números', r.code === 200);
r = await call(null, { tour }, { noCookie: true });
ok('un torneo sin publicar no se ve sin usuario', r.code === 404 && r.error === 'tour_gone');
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.5.10' });
r = await call({ op: 'adminTourSave', id: tour, name: 'Torneo Internacional', inns: 6, teams: [tL, tS], public: true });
r = await call(null, { tour }, { noCookie: true });
const fr = r.players && r.players.find(x => x.pid === 'ms1');
ok('el portal publicado trae juegos, equipos y números por jugador', r.code === 200 && r.tour.public && r.games.length === 3 && r.teams[tS].name === 'Sultanes' && fr && fr.name === 'Maikel Franco' && fr.bat.hr === 1 && fr.bat.rbi === 3 && fr.pit.w === 1 && fr.pit.so === 9 && fr.pit.gs === 1, JSON.stringify(fr));
ok('el portal no expone anotadores ni correos', !JSON.stringify(r).includes('anotador@x.mx') && !JSON.stringify(r).includes('scorer'));
r = await call(null, { tgame: jg2 }, { noCookie: true });
ok('el box score de un juego cerrado se ve en el portal', r.code === 200 && r.docs.home.lines[0].pid === 'ms1' && r.docs.away.pit[0].dec === 'P' && r.rosters[tS].ms1.name === 'Maikel Franco' && r.draft === null);
ok('las páginas públicas se pueden guardar unos segundos en la CDN', /s-maxage=2/.test(r.headers['Cache-Control']) && /public/.test(r.headers['Cache-Control']));
r = await call(null, { tour }, { noCookie: true });
ok('el portal también, un poco más', /s-maxage=10/.test(r.headers['Cache-Control']));
r = await call(null, { tour: 'no-existe' }, { noCookie: true });
ok('los errores no se guardan', r.code === 404 && r.headers['Cache-Control'] === 'no-store');
r = await call({ op: 'tourList' });
ok('lo privado nunca se guarda', r.headers['Cache-Control'] === 'no-store');
r = await call(null, { tgame: jg2 }, { noCookie: true });
r = await call(null, { tgame: jg3 }, { noCookie: true });
ok('un juego sin jugar se ve sin box score', r.code === 200 && r.docs === null && r.game.status === 'prog');
// T4 firma, candado y bitácora de los juegos oficiales
await call({ op: 'login', email: 'anotador@x.mx', password: 'temporal123' }, {}, { ip: '10.0.5.11' });
r = await call({ op: 'tgameSign', id: jg3 });
ok('no se firma un juego que no está cerrado', r.code === 400 && r.error === 'not_final');
r = await call({ op: 'tgameSign', id: jg2 });
ok('el anotador firma el juego cerrado', r.code === 200 && r.signed.name === 'Anotador' && r.signed.at);
r = await call({ op: 'tgamePut', id: jg2, draft: { cells: {} }, line: null });
ok('un juego firmado ya no se puede capturar', r.code === 423 && r.error === 'signed');
r = await call({ op: 'tgameFinal', id: jg2, draft: { cells: {} }, line: { R: { A: 9, H: 0 } }, docs: { home: {}, away: {} } });
ok('ni volver a cerrar', r.code === 423);
r = await call({ op: 'tgameOpen', id: jg2 });
ok('pero sí abrirlo para verlo, con su firma', r.code === 200 && r.game.signed && r.game.signed.name === 'Anotador');
r = await call(null, { tgame: jg2 }, { noCookie: true });
ok('el portal muestra que está firmado sin decir quién lo firmó', r.code === 200 && r.game.signed && r.game.signed.at && !('name' in r.game.signed) && !('by' in r.game.signed));
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.5.12' });
r = await call({ op: 'adminTgameUnlock', id: jg2 });
ok('desbloquear pide el motivo', r.code === 400 && r.error === 'no_reason');
r = await call({ op: 'adminTgameUnlock', id: jg2, reason: 'El umpire corrigió una carrera' });
ok('el administrador lo desbloquea', r.code === 200);
await call({ op: 'login', email: 'anotador@x.mx', password: 'temporal123' }, {}, { ip: '10.0.5.13' });
r = await call({ op: 'tgamePut', id: jg2, draft: { cells: {} }, line: { R: { A: 1, H: 3 } } });
ok('desbloqueado se puede corregir', r.code === 200);
r = await call({ op: 'tgamePut', id: jg2, draft: { cells: {} }, line: { R: { A: 1, H: 4 } } });
r = await call({ op: 'tgameFinal', id: jg2, draft: { cells: {} }, line: { R: { A: 1, H: 4 } }, docs: { home: { date: '2027-03-11', us: ['4'], them: ['1'], lines: [], pit: [] }, away: { date: '2027-03-11', us: ['1'], them: ['4'], lines: [], pit: [] } } });
ok('y volver a cerrar', r.code === 200);
r = await call({ op: 'tgameAudit', id: jg2 });
const ops = (r.log || []).map(x => x.op);
ok('la bitácora guarda todo en orden', r.code === 200 && ops.join() === 'game_new,final,sign,unlock,fix,refinal', ops.join());
const un = r.log.find(x => x.op === 'unlock'), rf = r.log.find(x => x.op === 'refinal'), fx = r.log.filter(x => x.op === 'fix');
ok('con quién, el motivo y los marcadores antes y después', un.by === 'Coach' && un.detail.reason === 'El umpire corrigió una carrera' && un.detail.signedBy === 'Anotador' && rf.detail.prev.H === 3 && rf.detail.R.H === 4 && fx.length === 1 && rf.by === 'Anotador', JSON.stringify(r.log));
await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.5.14' });
r = await call({ op: 'adminTourDelete', id: tour });
r = await call(null, { team: tS });
ok('al borrar el torneo se van sus copias oficiales', !r.games[jg + '_a']);

// Juego anotado en vivo de la pizarra: lo escribe el administrador o el supervisor y lo lee cualquiera
r = await call(null, { demo: '1' }, { noCookie: true });
ok('sin juego anotado la pizarra recibe null', r.code === 200 && r.demo === null);
r = await call({ op: 'demoPut', data: { on: true, v: 3, A: 'MTY', H: 'UL', ev: [] } }, {}, { noCookie: true });
ok('sin sesión no se puede anotar', r.code === 401);
r = await call({ op: 'demoPut', data: { on: true, v: 3, A: 'MTY', H: 'UL', ev: [] } });
ok('el administrador anota el juego', r.code === 200);
r = await call(null, { demo: '1' }, { noCookie: true });
ok('cualquiera lo lee sin usuario', r.code === 200 && r.demo.v === 3 && r.demo.H === 'UL');
r = await call({ op: 'demoPut', data: 'x' });
ok('datos inválidos se rechazan', r.code === 400);
r = await call({ op: 'demoPut', data: null });
r = await call(null, { demo: '1' }, { noCookie: true });
ok('al quitarlo vuelve la simulación', r.code === 200 && r.demo === null);

// R4 límite de intentos
await call({ op: 'logout' });
for (let i = 0; i < 10; i++) { r = await call({ op: 'login', email: 'coach@x.mx', password: 'mala' + i }, {}, { ip: '10.0.0.' + (i + 2) }); }
ok('10 intentos fallidos responden "incorrectos"', r.code === 401);
r = await call({ op: 'login', email: 'coach@x.mx', password: 'secreta123' }, {}, { ip: '10.0.0.99' });
ok('el 11º intento queda bloqueado aunque la contraseña sea buena', r.code === 429 && r.error === 'locked', r.message);
r = await call({ op: 'login', email: 'otro@x.mx', password: 'x' }, {}, { ip: '10.0.0.9' });
ok('otro correo desde otra IP no se bloquea', r.code === 401);
console.log('\nTodas las pruebas de la API pasaron.');
