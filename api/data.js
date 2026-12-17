// API de la plataforma de box score: usuarios, equipos, roster y juegos en Postgres.
// Variables de entorno (Vercel → Settings → Environment Variables):
//   DIABLILLOS_DB_URL  cadena de conexión de Postgres (Neon). Si no existe, se usa DATABASE_URL o POSTGRES_URL
//   EDIT_KEY           clave de instalación: solo se usa para crear el primer administrador
//   AUTH_SECRET        opcional: secreto para firmar las sesiones (si falta, se deriva de la cadena de conexión)
//
// Roles: admin (bs_users.is_admin) ve, corrige y administra todo (equipos y usuarios).
//        supervisor (bs_users.is_supervisor) ve y corrige todos los equipos, pero no administra usuarios ni equipos.
//        Por equipo: 'editor' (captura) o 'viewer' (solo lectura).
import pg from 'pg';
import crypto from 'node:crypto';

const DB_URL = process.env.DIABLILLOS_DB_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const SECRET = process.env.AUTH_SECRET || crypto.createHash('sha256').update('bs-session:' + DB_URL).digest('hex');
const TABLES = { roster: 'bs_roster', games: 'bs_games' };
const MAX_DOC = 600 * 1024;
const MAX_LIVE = 96 * 1024;
const MAX_DEMO = 400 * 1024;
const SESSION_DAYS = 30;
const COOKIE = 'bs_session';

let pool, ready;
function getPool() {
  if (!pool) {
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(DB_URL);
    pool = new pg.Pool({ connectionString: DB_URL, max: 3, ssl: local ? false : { rejectUnauthorized: false } });
  }
  return pool;
}
async function db() {
  const p = getPool();
  if (!ready) {
    ready = p.query(`
      create table if not exists bs_roster (id text primary key, data jsonb not null, updated_at timestamptz not null default now());
      create table if not exists bs_games  (id text primary key, data jsonb not null, updated_at timestamptz not null default now());
      create table if not exists bs_config (id text primary key, data jsonb not null, updated_at timestamptz not null default now());
      alter table bs_roster add column if not exists team_id text;
      alter table bs_games  add column if not exists team_id text;
      create index if not exists bs_roster_team on bs_roster(team_id);
      create index if not exists bs_games_team  on bs_games(team_id);
      create table if not exists bs_teams (id text primary key, name text not null, category text not null default '', data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
      create table if not exists bs_users (id text primary key, email text not null unique, name text not null default '', pass_hash text not null,
        is_admin boolean not null default false, active boolean not null default true, must_change boolean not null default true,
        created_at timestamptz not null default now(), last_login timestamptz);
      create table if not exists bs_members (user_id text not null references bs_users(id) on delete cascade, team_id text not null references bs_teams(id) on delete cascade,
        role text not null check (role in ('editor','viewer')), primary key (user_id, team_id));
      alter table bs_users add column if not exists is_supervisor boolean not null default false;
      create table if not exists bs_login_fail (k text primary key, n int not null default 0, first_at timestamptz not null default now(), locked_until timestamptz);
      create table if not exists bs_shares (token text primary key, team_id text not null references bs_teams(id) on delete cascade, pid text not null,
        created_by text, created_at timestamptz not null default now(), revoked boolean not null default false);
      create index if not exists bs_shares_team on bs_shares(team_id, pid);
      alter table bs_teams add column if not exists slug text;
      create unique index if not exists bs_teams_slug on bs_teams(slug);
      create table if not exists bs_live (team_id text primary key references bs_teams(id) on delete cascade, token text not null unique,
        snap jsonb, updated_at timestamptz not null default now());
      create table if not exists bs_visits (id bigserial primary key, user_id text not null references bs_users(id) on delete cascade,
        kind text not null, device text not null default '', at timestamptz not null default now(), seen_at timestamptz not null default now());
      create index if not exists bs_visits_user on bs_visits(user_id, seen_at desc);
      create index if not exists bs_visits_at on bs_visits(at desc);
      create table if not exists bs_drafts (team_id text not null references bs_teams(id) on delete cascade, user_id text not null references bs_users(id) on delete cascade,
        data jsonb not null, at bigint not null, updated_at timestamptz not null default now(), primary key (team_id, user_id));
      create table if not exists bs_tours (id text primary key, data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
      create table if not exists bs_tgames (id text primary key, tour_id text not null references bs_tours(id) on delete cascade,
        data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
      create index if not exists bs_tgames_tour on bs_tgames(tour_id);
      create table if not exists bs_audit (id bigserial primary key, at timestamptz not null default now(), tour_id text, tgame_id text,
        user_id text, user_name text not null default '', op text not null, detail jsonb not null default '{}'::jsonb);
      create index if not exists bs_audit_game on bs_audit(tgame_id, at);
      create table if not exists bs_demo (id text primary key, data jsonb, updated_at timestamptz not null default now());
    `).then(() => fillSlugs(p)).catch(e => { ready = null; throw e; });
  }
  await ready;
  return p;
}

/* ---------- dirección de cada equipo: boxscoremx.vercel.app/<slug> ---------- */
const RESERVED = new Set(['api', 'js', 'tests', 'admin', 'login', 'index', 'app', 'www', 'static', 'assets', 'p']);
const slugify = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');
const okSlug = s => /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(s) && !RESERVED.has(s);
// Primer slug libre: nombre, luego nombre-categoría, luego nombre-2, nombre-3…
async function freeSlug(c, name, category, exceptId) {
  const base = slugify(name) || 'equipo', tries = [base, slugify(base + '-' + category), ...Array.from({ length: 50 }, (_, i) => `${base}-${i + 2}`)];
  for (const s of tries) if (okSlug(s) && !(await c.query('select 1 from bs_teams where slug = $1 and id <> $2', [s, exceptId || ''])).rows[0]) return s;
  return base + '-' + crypto.randomBytes(3).toString('hex');
}
// Equipos creados antes de que existieran las direcciones
async function fillSlugs(c) {
  const rows = (await c.query('select id, name, category from bs_teams where slug is null order by created_at')).rows;
  for (const t of rows) await c.query('update bs_teams set slug = $2 where id = $1', [t.id, await freeSlug(c, t.name, t.category, t.id)]);
}

/* ---------- utilidades ---------- */
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_.:@+~-]{1,80}$/.test(id);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const newId = p => p + crypto.randomBytes(6).toString('hex');
const normEmail = e => String(e || '').trim().toLowerCase();
const okEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 160;
function fail(status, error, message) { const e = new Error(message || error); e.status = status; e.code = error; throw e; }
// Respuestas públicas (portal, overlay, en vivo): la CDN de Vercel las guarda unos segundos, así miles de personas viendo el mismo juego
// hacen una consulta a la base cada pocos segundos en vez de una por persona. No dependen de la sesión de quien pide.
const pubCache = s => ({ 'Cache-Control': `public, max-age=0, s-maxage=${s}, stale-while-revalidate=${s * 5}` });
function send(res, code, body, extraHeaders = {}) {
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.status(code).json(body);
}
function hashPass(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
function checkPass(pw, stored) {
  try {
    const [alg, s, k] = String(stored).split('$'); if (alg !== 'scrypt') return false;
    const key = crypto.scryptSync(String(pw), Buffer.from(s, 'base64'), 64, { N: 16384, r: 8, p: 1 });
    const want = Buffer.from(k, 'base64');
    return want.length === key.length && crypto.timingSafeEqual(want, key);
  } catch { return false; }
}
const goodPass = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= 200;
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + mac;
}
function verify(token) {
  const [body, mac] = String(token || '').split('.'); if (!body || !mac) return null;
  const want = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (want.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(mac))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
}
function readCookie(req, name) {
  const m = String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
function sessionCookie(req, value, maxAge) {
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
const VER = "(extract(epoch from updated_at) * 1000000)::bigint::text";
// base: versión que tenía abierta quien guarda (null = registro nuevo). Si no coincide, alguien más guardó antes.
async function upsertDoc(c, table, id, teamId, data, base) {
  // El id es único en toda la tabla: no permitir pisar un registro de otro equipo
  const prev = (await c.query(`select team_id, data, ${VER} as v from ${table} where id = $1`, [id])).rows[0];
  // La app recibe la foto como dirección (/api/data?photo=…): si regresa así, se conserva la foto guardada
  if (table === 'bs_roster' && typeof data.photo === 'string' && !data.photo.startsWith('data:image/')) {
    const keep = prev && prev.team_id === teamId && prev.data && typeof prev.data.photo === 'string' && prev.data.photo.startsWith('data:image/') ? prev.data.photo : '';
    data = { ...data }; if (keep) data.photo = keep; else delete data.photo;
  }
  const json = JSON.stringify(data);
  if (json.length > MAX_DOC) fail(413, 'too_big', 'El registro es demasiado grande.');
  if (prev && prev.team_id && prev.team_id !== teamId) fail(403, 'forbidden', 'Ese registro pertenece a otro equipo.');
  if (base !== undefined && prev && String(base || '') !== prev.v) {
    const e = new Error('Otra persona guardó este registro mientras lo editabas.'); e.status = 409; e.code = 'conflict';
    e.extra = { current: prev.data, version: prev.v, by: (prev.data && prev.data._by) || '' }; throw e;
  }
  const row = (await c.query(`insert into ${table} (id, team_id, data, updated_at) values ($1, $2, $3::jsonb, now())
                 on conflict (id) do update set data = excluded.data, team_id = excluded.team_id, updated_at = now() returning ${VER} as v`, [id, teamId, json])).rows[0];
  return row.v;
}
// Las fotos no viajan en la carga del equipo (pesan casi todo): van como dirección y se piden aparte.
// v cambia cuando cambia el jugador (para que el navegador no use una foto vieja) y k son los KB de la foto
function slimPlayer(d, id, teamId, v) {
  if (!d || typeof d.photo !== 'string' || !d.photo.startsWith('data:image/')) return d;
  return { ...d, photo: `/api/data?photo=${encodeURIComponent(id)}&team=${encodeURIComponent(teamId)}&v=${v}&k=${Math.round(d.photo.length * 3 / 4 / 1024)}` };
}
const TEAM_BAT = ['ab', 'h', 'd', 't', 'hr', 'bb', 'so', 'hbp', 'sf', 'sh', 'sb', 'cs'];
// Vista para papás: solo el jugador compartido; de los demás no viajan nombres ni líneas
function shareGame(g, pid) {
  const keep = ['date', 'no', 'liga', 'opp', 'ha', 'inns', 'us', 'them', 'themH', 'themE', 'mode', 'bpi', 'tb'];
  const o = Object.fromEntries(keep.filter(k => g[k] !== undefined).map(k => [k, g[k]]));
  o.lines = (g.lines || []).filter(l => l.pid === pid);
  // Totales de bateo del equipo en el juego (solo sumas): las tendencias de la ficha se comparan contra el equipo
  o.tl = Object.fromEntries(TEAM_BAT.map(k => [k, (g.lines || []).reduce((a, l) => a + (Number(l[k]) > 0 ? Math.floor(Number(l[k])) : 0), 0)]));
  o.pit = (g.pit || []).filter(p => p.pid === pid);
  if (g.sheet && Array.isArray(g.sheet.slots)) {
    const mask = v => v === pid ? pid : (v ? 'x' : '');
    o.sheet = { slots: g.sheet.slots.map(s => ({ pid: mask(s.pid), pos: s.pid === pid ? s.pos : '', sub: s.sub ? { pid: mask(s.sub.pid), pos: s.sub.pid === pid ? s.sub.pos : '', from: s.sub.from } : null })), cells: g.sheet.cells || {} };
  }
  return o;
}
/* ---------- entradas a la plataforma ---------- */
const VISIT_GAP = '30 minutes', VISIT_KEEP = '365 days';
function deviceOf(req) {
  const ua = String(req.headers['user-agent'] || '');
  const kind = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? 'Tableta' : /Mobi|iPhone|Android/i.test(ua) ? 'Celular' : 'Computadora';
  const os = /iPhone|iPad|iPod/i.test(ua) ? 'iPhone/iPad' : /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'Mac' : /CrOS/i.test(ua) ? 'Chromebook' : /Linux/i.test(ua) ? 'Linux' : '';
  return os ? `${kind} · ${os}` : kind;
}
// Cada petición con sesión alarga la entrada abierta; si pasaron 30 minutos sin actividad cuenta como entrada nueva
async function touchVisit(p, uid, req) {
  await p.query(`with upd as (update bs_visits set seen_at = now() where id = (select id from bs_visits where user_id = $1 and seen_at > now() - interval '${VISIT_GAP}' order by seen_at desc limit 1) returning 1)
                 insert into bs_visits (user_id, kind, device) select $1, 'visit', $2 where not exists (select 1 from upd)`, [uid, deviceOf(req)]);
}
const okTz = tz => { try { return typeof tz === 'string' && tz.length < 60 && !!new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { return false; } };
const clientIp = req => String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim().slice(0, 60) || 'desconocida';

/* ---------- sesión y permisos ---------- */
async function loadUser(p, req) {
  const s = verify(readCookie(req, COOKIE)); if (!s) return null;
  const u = (await p.query('select id, email, name, is_admin, is_supervisor, active, must_change, pass_hash from bs_users where id = $1', [s.uid])).rows[0];
  if (!u || !u.active) return null;
  // La sesión deja de valer si cambió la contraseña
  if (s.ph !== u.pass_hash.slice(-12)) return null;
  const teams = (u.is_admin || u.is_supervisor)
    ? (await p.query(`select t.id, t.name, t.category, t.slug, t.data, $1::text as role, (m.user_id is not null) as own
                      from bs_teams t left join bs_members m on m.team_id = t.id and m.user_id = $2
                      order by (m.user_id is null), t.name`, [u.is_admin ? 'admin' : 'supervisor', u.id])).rows
    : (await p.query('select t.id, t.name, t.category, t.slug, t.data, m.role from bs_members m join bs_teams t on t.id = m.team_id where m.user_id = $1 order by t.name', [u.id])).rows;
  return { id: u.id, email: u.email, name: u.name, isAdmin: u.is_admin, isSupervisor: !u.is_admin && u.is_supervisor, mustChange: u.must_change, ph: u.pass_hash, teams };
}
/* ---------- paquetes (Básico, Gold, Pro) y vigencia de la licencia de cada equipo ---------- */
const PLANS = ['basico', 'gold', 'pro'];
// Equipos dados de alta antes de los paquetes: Pro y sin vencimiento, para que no pierdan nada
const planOf = d => PLANS.includes(d && d.plan) ? d.plan : 'pro';
const hasPlan = (d, need) => PLANS.indexOf(planOf(d)) >= PLANS.indexOf(need);
const todayMx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
// La licencia vale hasta el día de vencimiento inclusive
const isExpired = d => !!(d && d.expires) && d.expires < todayMx();
const roleIn = (u, teamId) => { const t = u.teams.find(t => t.id === teamId); return t ? t.role : null; };
const canRead = (u, teamId) => !!roleIn(u, teamId);
// Con la licencia vencida el equipo queda en solo lectura; el administrador puede seguir corrigiendo
const canWrite = (u, teamId) => { const t = u.teams.find(t => t.id === teamId); if (!t) return false; return t.role === 'admin' || (['supervisor', 'editor'].includes(t.role) && !isExpired(t.data)); };
// Modalidades cerradas (torneo terminado): sus juegos quedan en solo lectura para todos; el administrador puede reabrirlas
const closedOf = d => Array.isArray(d && d.closed) ? d.closed.filter(m => ['trad', 'chupon', 'mzt'].includes(m)) : [];
async function assertOpenGame(c, teamId, id, data) {
  const t = (await c.query('select data from bs_teams where id = $1', [teamId])).rows[0], closed = closedOf(t && t.data); if (!closed.length) return;
  const prev = (await c.query(`select data->>'mode' as mode from bs_games where id = $1 and team_id = $2`, [id, teamId])).rows[0];
  const modes = [prev && (prev.mode || 'trad'), data && (data.mode || 'trad')].filter(Boolean);
  if (modes.some(m => closed.includes(m))) fail(403, 'closed', 'Este torneo ya se cerró: sus juegos son de solo lectura.');
}
const teamColors = d => (d && d.colors && typeof d.colors === 'object') ? d.colors : null;
const teamLook = d => ({ logo: (d && d.logo) || '', colors: teamColors(d), wordmark: (d && d.wordmark) || '', font: (d && d.font) || 'default', lettering: (d && d.lettering) || null, mode: (d && ['chupon', 'mzt'].includes(d.mode)) ? d.mode : 'trad',
  plan: planOf(d), expires: (d && d.expires) || '', expired: isExpired(d), closed: closedOf(d) });
const publicTeam = t => ({ id: t.id, name: t.name, category: t.category, slug: t.slug || '', ...teamLook(t.data), role: t.role, own: t.own !== false });
const publicMe = u => ({ id: u.id, email: u.email, name: u.name, isAdmin: u.isAdmin, isSupervisor: u.isSupervisor, mustChange: u.mustChange, teams: u.teams.map(publicTeam) });

/* ---------- torneos: juegos oficiales entre dos equipos de la plataforma ---------- */
// Un juego oficial lo captura su anotador asignado; al cerrarlo, cada equipo recibe su copia (de solo lectura para sus coaches)
const TOUR_MODES = ['trad', 'chupon', 'mzt'];
const PITCH_RULES = ['off', 'age', 'fixed'];
const intIn = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
// mercy: nocaut por diferencia de carreras desde una entrada · cont: orden al bat continuo · xr: corredor automático en 2ª en extras
// pitch: topes de lanzamientos (off, por la edad de cada jugador o con una edad fija de la categoría) y descanso entre juegos del torneo
function tourRules(r, inns) {
  r = isObj(r) ? r : {};
  const m = isObj(r.mercy) && Number(r.mercy.runs) > 0 ? { runs: intIn(r.mercy.runs, 1, 50, 10), after: intIn(r.mercy.after, 1, inns, Math.min(4, inns)) } : null;
  const pm = isObj(r.pitch) && PITCH_RULES.includes(r.pitch.mode) ? r.pitch.mode : 'off';
  return { mercy: m, cont: !!r.cont, xr: !!r.xr, pitch: { mode: pm, age: intIn(isObj(r.pitch) ? r.pitch.age : 12, 5, 25, 12) } };
}
const pubTour = d => { const inns = Math.min(12, Math.max(1, Number(d && d.inns) || 9)); return { name: (d && d.name) || 'Torneo', category: (d && d.category) || '', inns, mode: TOUR_MODES.includes(d && d.mode) ? d.mode : 'trad', teams: Array.isArray(d && d.teams) ? d.teams : [], rules: tourRules(d && d.rules, inns), public: !!(d && d.public) }; };
const offId = (gid, side) => gid + '_' + side; // id de la copia en los juegos de cada equipo (h local, a visitante)
// Portal público: datos del torneo sin usuarios ni correos. Los números de cada jugador salen de las copias oficiales de los juegos cerrados
const PUB_BAT = ['ab', 'r', 'h', 'd', 't', 'hr', 'rbi', 'bb', 'so', 'hbp', 'sf', 'sh', 'sb', 'cs'];
const PUB_PIT = ['outs', 'h', 'r', 'er', 'bb', 'so', 'hr', 'np'];
// Bitácora de los juegos oficiales: quién hizo qué y cuándo (no se borra al borrar el juego)
const audit = (p, tour, game, me, op, detail = {}) => p.query('insert into bs_audit (tour_id, tgame_id, user_id, user_name, op, detail) values ($1, $2, $3, $4, $5, $6::jsonb)',
  [tour || null, game || null, me ? me.id : null, me ? (me.name || me.email || '') : '', op, JSON.stringify(detail)]);
const lineR = l => l && isObj(l.R) ? { A: Math.max(0, Math.round(Number(l.R.A) || 0)), H: Math.max(0, Math.round(Number(l.R.H) || 0)) } : null;
// Firma del juego: en público solo la fecha (el portal no muestra a los anotadores)
const pubSigned = s => isObj(s) ? { at: s.at || '' } : null;
const pubGame = g => { const d = g.data || {}; return { id: g.id, no: d.no || '', date: d.date || '', time: d.time || '', park: d.park || '', away: d.away, home: d.home, status: d.status || 'prog', line: d.line || null, signed: pubSigned(d.signed) }; };
async function pubTeams(p, ids) {
  return Object.fromEntries((await p.query('select id, name, category, slug, data from bs_teams where id = any($1)', [ids])).rows.map(t => [t.id, { id: t.id, name: t.name, category: t.category, ...teamLook(t.data) }]));
}
// Nombres y números de los rosters (sin fotos ni fechas de nacimiento)
async function pubRosters(p, ids) {
  const out = Object.fromEntries(ids.map(id => [id, {}]));
  (await p.query("select id, team_id, data->>'name' as name, data->>'num' as num, data->>'pos' as pos from bs_roster where team_id = any($1)", [ids])).rows
    .forEach(r => { out[r.team_id][r.id] = { name: r.name || 'Jugador', num: r.num ?? '', pos: r.pos || '' }; });
  return out;
}
async function tourPublic(p, id) {
  const t = validId(id) && (await p.query('select id, data from bs_tours where id = $1', [id])).rows[0];
  const T = t && pubTour(t.data);
  if (!T || !T.public) fail(404, 'tour_gone', 'Este torneo no está publicado. Pide el enlace al organizador.');
  return { id: t.id, ...T };
}
async function isOfficialGame(c, id) { const r = (await c.query("select data->'official' as o from bs_games where id = $1", [id])).rows[0]; return !!(r && r.o); }

async function body(req) { return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); }

/* ---------- handler ---------- */
export default async function handler(req, res) {
  if (!DB_URL) return send(res, 500, { error: 'no_db', message: 'Falta conectar la base de datos (DIABLILLOS_DB_URL).' });
  try {
    const p = await db();
    const usersCount = Number((await p.query('select count(*)::int as n from bs_users')).rows[0].n);
    const b = req.method === 'POST' ? await body(req) : {};
    const op = req.method === 'GET' ? 'load' : b.op;

    // Primer arranque: crear el primer administrador con la clave de instalación (EDIT_KEY)
    if (usersCount === 0) {
      if (op !== 'setup') return send(res, 401, { error: 'setup', message: 'Crea la cuenta del primer administrador.', hasKey: !!process.env.EDIT_KEY });
      if (!process.env.EDIT_KEY) fail(503, 'no_edit_key', 'Falta configurar EDIT_KEY en Vercel.');
      if (String(b.key || '') !== process.env.EDIT_KEY) fail(401, 'bad_key', 'La clave de instalación no es correcta.');
      const email = normEmail(b.email); if (!okEmail(email)) fail(400, 'bad_email', 'Escribe un correo válido.');
      if (!goodPass(b.password)) fail(400, 'weak_password', 'La contraseña debe tener al menos 8 caracteres.');
      const client = await p.connect();
      try {
        await client.query('begin');
        const uid = newId('u');
        await client.query('insert into bs_users (id, email, name, pass_hash, is_admin, must_change) values ($1, $2, $3, $4, true, false)', [uid, email, String(b.name || '').slice(0, 80), hashPass(b.password)]);
        // Los datos que ya existían quedan en un primer equipo
        const orphan = Number((await client.query('select (select count(*) from bs_roster where team_id is null) + (select count(*) from bs_games where team_id is null) as n')).rows[0].n);
        const cfg = (await client.query("select data from bs_config where id = 'team'")).rows[0];
        if (orphan > 0 || cfg) {
          const tname = (cfg && cfg.data && cfg.data.name) || 'Mi equipo';
          const tid = (tname.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'equipo').slice(0, 40);
          await client.query('insert into bs_teams (id, name) values ($1, $2) on conflict (id) do nothing', [tid, tname]);
          await client.query('update bs_roster set team_id = $1 where team_id is null', [tid]);
          await client.query('update bs_games  set team_id = $1 where team_id is null', [tid]);
        }
        await client.query('commit');
        await fillSlugs(p);
        const row = (await p.query('select pass_hash from bs_users where id = $1', [uid])).rows[0];
        const token = sign({ uid, ph: row.pass_hash.slice(-12), exp: Date.now() + SESSION_DAYS * 864e5 });
        return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, token, SESSION_DAYS * 86400) });
      } catch (e) { await client.query('rollback').catch(() => {}); throw e; }
      finally { client.release(); }
    }

    if (op === 'login') {
      const email = normEmail(b.email), keys = ['e:' + email, 'ip:' + clientIp(req)];
      // 10 intentos fallidos por correo (40 por dirección IP) en 15 minutos bloquean 5 minutos
      const locked = (await p.query('select 1 from bs_login_fail where k = any($1) and locked_until > now()', [keys])).rows[0];
      if (locked) fail(429, 'locked', 'Demasiados intentos fallidos. Espera 5 minutos e intenta de nuevo.');
      const u = (await p.query('select id, pass_hash, active from bs_users where email = $1', [email])).rows[0];
      if (!u || !u.active || !checkPass(b.password, u.pass_hash)) {
        for (const k of keys) await p.query(`insert into bs_login_fail (k, n, first_at) values ($1, 1, now())
          on conflict (k) do update set n = case when bs_login_fail.first_at < now() - interval '15 minutes' then 1 else bs_login_fail.n + 1 end,
            first_at = case when bs_login_fail.first_at < now() - interval '15 minutes' then now() else bs_login_fail.first_at end,
            locked_until = case when (case when bs_login_fail.first_at < now() - interval '15 minutes' then 1 else bs_login_fail.n + 1 end) >= $2 then now() + interval '5 minutes' else null end`,
          [k, k.startsWith('e:') ? 10 : 40]);
        await new Promise(r => setTimeout(r, 600)); fail(401, 'bad_login', 'Correo o contraseña incorrectos.');
      }
      await p.query('delete from bs_login_fail where k = $1', ['e:' + email]);
      await p.query('update bs_users set last_login = now() where id = $1', [u.id]);
      await p.query("insert into bs_visits (user_id, kind, device) values ($1, 'login', $2)", [u.id, deviceOf(req)]);
      await p.query(`delete from bs_visits where at < now() - interval '${VISIT_KEEP}'`);
      const token = sign({ uid: u.id, ph: u.pass_hash.slice(-12), exp: Date.now() + SESSION_DAYS * 864e5 });
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, token, SESSION_DAYS * 86400) });
    }
    if (op === 'logout') return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    if (op === 'load') {
      const q0 = req.query || Object.fromEntries(new URLSearchParams(String(req.url || '').split('?')[1] || ''));
      // Juego en vivo: enlace de solo lectura del equipo, sin usuario
      if (q0.live) {
        const lv = (await p.query(`select l.team_id, l.snap, extract(epoch from now() - l.updated_at)::int as ago, t.name, t.category, t.data
                                   from bs_live l join bs_teams t on t.id = l.team_id where l.token = $1`, [String(q0.live).slice(0, 80)])).rows[0];
        if (!lv) fail(404, 'live_gone', 'Este enlace ya no está disponible. Pide uno nuevo al coach.');
        if (!hasPlan(lv.data, 'gold')) fail(404, 'live_gone', 'Este enlace ya no está disponible en el paquete del equipo.');
        return send(res, 200, { live: true, team: { id: lv.team_id, name: lv.name, category: lv.category, ...teamLook(lv.data) }, snap: lv.snap || null, ago: lv.ago }, pubCache(2));
      }
      // Pizarra: el juego que se está anotando en vivo (demostración), sin usuario
      if (q0.demo) {
        const d = (await p.query("select data from bs_demo where id = 'pz'")).rows[0];
        return send(res, 200, { demo: d && d.data ? d.data : null }, pubCache(1));
      }
      // Portal del torneo: calendario, resultados, posiciones y líderes, sin usuario
      if (q0.tour) {
        const T = await tourPublic(p, String(q0.tour).slice(0, 80));
        const [gr, og] = await Promise.all([
          p.query("select id, data from bs_tgames where tour_id = $1 order by data->>'date', data->>'time', data->>'no'", [T.id]),
          p.query("select team_id, data from bs_games where data->'official'->>'tour' = $1", [T.id]),
        ]);
        // Bateo y pitcheo acumulados por jugador en los juegos cerrados del torneo
        const players = {}, gp = {};
        og.rows.forEach(({ team_id, data: d }) => {
          gp[team_id] = (gp[team_id] || 0) + 1;
          (Array.isArray(d.lines) ? d.lines : []).forEach(l => {
            if (!l || !validId(l.pid)) return; const k = team_id + '|' + l.pid, P = players[k] ||= { team: team_id, pid: l.pid, g: 0, bat: Object.fromEntries(PUB_BAT.map(x => [x, 0])), pit: null };
            const pa = ['ab', 'bb', 'hbp', 'sf', 'sh'].reduce((a, x) => a + (Number(l[x]) || 0), 0); if (pa) P.g++;
            PUB_BAT.forEach(x => P.bat[x] += Number(l[x]) || 0);
          });
          (Array.isArray(d.pit) ? d.pit : []).forEach(x => {
            if (!x || !validId(x.pid)) return; const k = team_id + '|' + x.pid, P = players[k] ||= { team: team_id, pid: x.pid, g: 0, bat: Object.fromEntries(PUB_BAT.map(y => [y, 0])), pit: null };
            const pt = P.pit ||= { g: 0, gs: 0, w: 0, l: 0, sv: 0, ...Object.fromEntries(PUB_PIT.map(y => [y, 0])) };
            pt.g++; if (!x.from || String(x.from) === '1') pt.gs++;
            if (x.dec === 'G') pt.w++; if (x.dec === 'P') pt.l++; if (x.dec === 'S') pt.sv++;
            PUB_PIT.forEach(y => pt[y] += Number(x[y]) || 0);
          });
        });
        const teams = await pubTeams(p, T.teams), rosters = await pubRosters(p, T.teams);
        const list = Object.values(players).map(x => ({ ...x, name: (rosters[x.team] && rosters[x.team][x.pid] || {}).name || 'Jugador', num: (rosters[x.team] && rosters[x.team][x.pid] || {}).num ?? '' }));
        return send(res, 200, { tour: T, teams, games: gr.rows.map(pubGame), players: list, gp }, pubCache(10));
      }
      // Un juego del portal: el box score de los dos equipos (cerrado) o la hoja en curso (en vivo)
      if (q0.tgame) {
        const g = validId(String(q0.tgame)) && (await p.query('select id, tour_id, data from bs_tgames where id = $1', [String(q0.tgame)])).rows[0];
        if (!g) fail(404, 'not_found', 'Ese juego ya no existe.');
        const T = await tourPublic(p, g.tour_id), ids = [g.data.home, g.data.away];
        const docs = g.data.status === 'final' ? Object.fromEntries((await p.query('select id, data from bs_games where id = any($1)', [[offId(g.id, 'h'), offId(g.id, 'a')]])).rows.map(r => [r.id.endsWith('_h') ? 'home' : 'away', r.data])) : null;
        const dr = isObj(g.data.draft) ? g.data.draft : null;
        return send(res, 200, { tour: T, game: pubGame(g), teams: await pubTeams(p, ids), rosters: await pubRosters(p, ids), docs,
          draft: !docs && dr ? { slots: dr.slots, cells: dr.cells, oslots: dr.oslots, ocells: dr.ocells, pit: dr.pit, opit: dr.opit, inns: dr.inns, info: isObj(dr.info) ? dr.info : null, pend: isObj(dr.pend) ? { p: String(dr.pend.p || '').slice(0, 30) } : null } : null }, pubCache(2));
      }
      if (q0.share) {
        const sh = (await p.query('select s.team_id, s.pid, t.name, t.category, t.data from bs_shares s join bs_teams t on t.id = s.team_id where s.token = $1 and not s.revoked', [String(q0.share).slice(0, 80)])).rows[0];
        if (!sh) fail(404, 'share_gone', 'Este enlace ya no está disponible. Pide uno nuevo al coach.');
        if (!hasPlan(sh.data, 'gold')) fail(404, 'share_gone', 'Este enlace ya no está disponible en el paquete del equipo.');
        const [pr, gr] = await Promise.all([
          p.query('select data from bs_roster where id = $1 and team_id = $2', [sh.pid, sh.team_id]),
          p.query('select id, data from bs_games where team_id = $1', [sh.team_id]),
        ]);
        if (!pr.rows[0]) fail(404, 'share_gone', 'Este jugador ya no está en el roster.');
        return send(res, 200, { share: true, pid: sh.pid, team: { id: sh.team_id, name: sh.name, category: sh.category, ...teamLook(sh.data) },
          roster: { [sh.pid]: pr.rows[0].data }, games: Object.fromEntries(gr.rows.map(x => [x.id, shareGame(x.data, sh.pid)])) });
      }
    }

    const me = await loadUser(p, req);
    if (!me) fail(401, 'auth', 'Inicia sesión para continuar.');
    // Foto de un jugador (la app la pide aparte con la dirección que trae el roster)
    const qp = op === 'load' ? (req.query || Object.fromEntries(new URLSearchParams(String(req.url || '').split('?')[1] || ''))) : {};
    if (qp.photo) {
      const teamId = String(qp.team || ''), pid = String(qp.photo);
      if (!validId(pid) || !canRead(me, teamId)) fail(404, 'not_found', 'Foto no encontrada.');
      const row = (await p.query("select data->>'photo' as ph from bs_roster where id = $1 and team_id = $2", [pid, teamId])).rows[0];
      const m = row && /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]*)$/i.exec(row.ph || '');
      if (!m) fail(404, 'not_found', 'Foto no encontrada.');
      // La dirección cambia (v) cuando cambia el jugador, así que el navegador la puede guardar mucho tiempo
      res.setHeader('Content-Type', m[1]); res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.statusCode = 200; return res.end(Buffer.from(m[2], 'base64'));
    }
    // El registro de entradas nunca debe impedir guardar ni cargar
    await touchVisit(p, me.id, req).catch(e => console.error('touchVisit', e));

    if (op === 'password') {
      if (!checkPass(b.current, me.ph)) fail(401, 'bad_password', 'La contraseña actual no es correcta.');
      if (!goodPass(b.password)) fail(400, 'weak_password', 'La contraseña nueva debe tener al menos 8 caracteres.');
      const h = hashPass(b.password);
      await p.query('update bs_users set pass_hash = $2, must_change = false where id = $1', [me.id, h]);
      const token = sign({ uid: me.id, ph: h.slice(-12), exp: Date.now() + SESSION_DAYS * 864e5 });
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, token, SESSION_DAYS * 86400) });
    }

    if (op === 'load') {
      const q = req.query || Object.fromEntries(new URLSearchParams(String(req.url || '').split('?')[1] || ''));
      let teamId = String(q.team || ''), slugMiss = false;
      // Si se abrió boxscoremx.vercel.app/<slug>, ese equipo manda (si el usuario tiene acceso)
      if (q.slug) { const t = me.teams.find(t => t.slug === String(q.slug).toLowerCase()); if (t) teamId = t.id; else slugMiss = true; }
      // Inicio de la plataforma (boxscoremx.vercel.app sin equipo): solo los equipos del usuario y sus totales
      if (q.home === '1') {
        const ids = me.teams.map(t => t.id);
        const [r, g] = await Promise.all([
          p.query('select team_id, count(*)::int as n from bs_roster where team_id = any($1) group by team_id', [ids]),
          p.query(`select team_id, data->>'date' as date, data->>'opp' as opp, data->'us' as us, data->'them' as them, data->'tb'->>'w' as tbw from bs_games where team_id = any($1)`, [ids]),
        ]);
        const stats = Object.fromEntries(ids.map(id => [id, { players: 0, games: 0, last: null }]));
        r.rows.forEach(x => stats[x.team_id].players = x.n);
        // Récord de la temporada más reciente (año del último juego), último marcador y racha de los últimos 5
        const runs = a => (Array.isArray(a) ? a : []).reduce((s, v) => { const n = parseInt(v, 10); return s + (n > 0 ? n : 0); }, 0);
        const byTeam = {}; g.rows.forEach(x => (byTeam[x.team_id] = byTeam[x.team_id] || []).push(x));
        Object.entries(byTeam).forEach(([id, list]) => {
          list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          const res = x => { const u = runs(x.us), t = runs(x.them); return { us: u, them: t, res: u > t ? 'G' : u < t ? 'P' : x.tbw === 'us' ? 'G' : x.tbw === 'them' ? 'P' : 'E' }; };
          const season = String(list[0].date || '').slice(0, 4), rec = { w: 0, l: 0, t: 0 };
          list.filter(x => String(x.date || '').slice(0, 4) === season).forEach(x => { const s = res(x).res; s === 'G' ? rec.w++ : s === 'P' ? rec.l++ : rec.t++; });
          Object.assign(stats[id], { games: list.length, last: list[0].date || null, season, ...rec,
            lastGame: { date: list[0].date || null, opp: list[0].opp || '', ...res(list[0]) }, form: list.slice(0, 5).map(x => res(x).res) });
        });
        return send(res, 200, { me: publicMe(me), home: true, stats });
      }
      if (!canRead(me, teamId)) teamId = me.teams[0] ? me.teams[0].id : '';
      const since = /^\d{1,20}$/.test(String(q.since || '')) && q.team === teamId ? String(q.since) : '';
      const out = { me: publicMe(me), team: null, roster: {}, games: {}, ver: { roster: {}, games: {} }, canEdit: false, partial: !!since, slugMiss,
        now: (await p.query('select (extract(epoch from now()) * 1000000)::bigint::text as v')).rows[0].v };
      if (teamId) {
        const cond = since ? 'team_id = $1 and updated_at > to_timestamp($2::numeric / 1000000)' : 'team_id = $1', args = since ? [teamId, since] : [teamId];
        const [r, g] = await Promise.all([
          p.query(`select id, data, ${VER} as v from bs_roster where ${cond}`, args),
          p.query(`select id, data, ${VER} as v from bs_games where ${cond}`, args),
        ]);
        out.team = publicTeam(me.teams.find(t => t.id === teamId));
        out.roster = Object.fromEntries(r.rows.map(x => [x.id, slimPlayer(x.data, x.id, teamId, x.v)])); r.rows.forEach(x => out.ver.roster[x.id] = x.v);
        out.games = Object.fromEntries(g.rows.map(x => [x.id, x.data])); g.rows.forEach(x => out.ver.games[x.id] = x.v);
        if (since) {
          // ids vigentes, para saber qué se borró
          const [ri, gi] = await Promise.all([p.query('select id from bs_roster where team_id = $1', [teamId]), p.query('select id from bs_games where team_id = $1', [teamId])]);
          out.ids = { roster: ri.rows.map(x => x.id), games: gi.rows.map(x => x.id) };
        }
        out.canEdit = canWrite(me, teamId);
        // Copia en la nube del box score en curso de este usuario (por si se borra el teléfono o se recarga la página)
        if (out.canEdit && !since) { const d = (await p.query('select data, at from bs_drafts where team_id = $1 and user_id = $2', [teamId, me.id])).rows[0]; out.draft = d ? { draft: d.data, at: Number(d.at) } : null; }
        if (out.canEdit) {
          out.shares = Object.fromEntries((await p.query('select pid, token from bs_shares where team_id = $1 and not revoked', [teamId])).rows.map(x => [x.pid, x.token]));
          out.live = ((await p.query('select token from bs_live where team_id = $1', [teamId])).rows[0] || {}).token || '';
        }
      }
      return send(res, 200, out);
    }

    // ---- juego anotado en vivo para la pizarra (demostración): lo anotan el administrador y el supervisor; null lo quita
    if (op === 'demoPut') {
      if (!me.isAdmin && !me.isSupervisor) fail(403, 'forbidden', 'Solo el administrador o el supervisor pueden anotar el juego en vivo de la pizarra.');
      if (b.data !== null && !isObj(b.data)) fail(400, 'bad_request');
      const json = b.data === null ? null : JSON.stringify(b.data);
      if (json && json.length > MAX_DEMO) fail(413, 'too_big', 'El juego en vivo es demasiado grande.');
      await p.query("insert into bs_demo (id, data, updated_at) values ('pz', $1::jsonb, now()) on conflict (id) do update set data = excluded.data, updated_at = now()", [json]);
      return send(res, 200, { ok: true });
    }

    // ---- escritura de datos de un equipo
    if (['put', 'del', 'import', 'teamName', 'shareCreate', 'shareRevoke', 'liveLink', 'livePut', 'liveRevoke', 'draftPut', 'draftDel'].includes(op)) {
      const teamId = String(b.team || '');
      if (!canWrite(me, teamId)) fail(403, 'forbidden', 'Tu usuario no puede modificar los datos de este equipo.');
      // Box score en curso: se guarda solo el más reciente (at = hora del teléfono en ms)
      if (op === 'draftPut') {
        if (!isObj(b.draft)) fail(400, 'bad_request');
        // La copia debe ser de quien tiene la sesión: si en el teléfono entró otro usuario, no se mezcla
        if (b.owner !== me.id) fail(409, 'owner', 'Este box score es de otro usuario.');
        const json = JSON.stringify(b.draft); if (json.length > MAX_DOC) fail(413, 'too_big', 'El box score es demasiado grande.');
        const at = Number.isSafeInteger(b.at) && b.at > 0 ? b.at : Date.now();
        await p.query(`insert into bs_drafts (team_id, user_id, data, at) values ($1, $2, $3::jsonb, $4)
                       on conflict (team_id, user_id) do update set data = excluded.data, at = excluded.at, updated_at = now() where bs_drafts.at <= excluded.at`, [teamId, me.id, json, at]);
        return send(res, 200, { ok: true });
      }
      if (op === 'draftDel') {
        await p.query('delete from bs_drafts where team_id = $1 and user_id = $2 and ($3::bigint is null or at <= $3)', [teamId, me.id, Number.isSafeInteger(b.at) ? b.at : null]);
        return send(res, 200, { ok: true });
      }
      if (op === 'put' || op === 'del') {
        const table = TABLES[b.col];
        if (!table || !validId(b.id)) fail(400, 'bad_request');
        if (op === 'put') {
          if (!isObj(b.data)) fail(400, 'bad_request');
          if (table === 'bs_games') { if (b.data.official || await isOfficialGame(p, b.id)) fail(403, 'official', 'Es un juego oficial del torneo: solo su anotador oficial lo puede corregir.'); await assertOpenGame(p, teamId, b.id, b.data); b.data._by = me.name || me.email; }
          const v = await upsertDoc(p, table, b.id, teamId, b.data, b.force ? undefined : ('base' in b ? b.base : undefined));
          return send(res, 200, { ok: true, version: v });
        }
        if (table === 'bs_games') { if (await isOfficialGame(p, b.id)) fail(403, 'official', 'Es un juego oficial del torneo: solo su anotador oficial lo puede corregir.'); await assertOpenGame(p, teamId, b.id, null); }
        await p.query(`delete from ${table} where id = $1 and team_id = $2`, [b.id, teamId]);
        return send(res, 200, { ok: true });
      }
      if (op === 'shareCreate') {
        const td = (me.teams.find(t => t.id === teamId) || {}).data;
        if (!hasPlan(td, 'gold')) fail(403, 'plan', 'El enlace para papás es parte del paquete Gold.');
        if (!validId(b.pid) || !(await p.query('select 1 from bs_roster where id = $1 and team_id = $2', [b.pid, teamId])).rows[0]) fail(404, 'not_found', 'Ese jugador no está en el roster.');
        const cur = (await p.query('select token from bs_shares where team_id = $1 and pid = $2 and not revoked', [teamId, b.pid])).rows[0];
        if (cur) return send(res, 200, { ok: true, token: cur.token });
        const token = crypto.randomBytes(18).toString('base64url');
        await p.query('insert into bs_shares (token, team_id, pid, created_by) values ($1, $2, $3, $4)', [token, teamId, b.pid, me.id]);
        return send(res, 200, { ok: true, token });
      }
      if (op === 'shareRevoke') {
        if (!validId(b.pid)) fail(400, 'bad_request');
        await p.query('update bs_shares set revoked = true where team_id = $1 and pid = $2', [teamId, b.pid]);
        return send(res, 200, { ok: true });
      }
      // Juego en vivo: un enlace por equipo; el teléfono del coach sube el marcador mientras captura
      if (op === 'liveLink' || op === 'livePut') {
        const td = (me.teams.find(t => t.id === teamId) || {}).data;
        if (!hasPlan(td, 'gold')) fail(403, 'plan', 'El juego en vivo es parte del paquete Gold.');
        if (op === 'liveLink') {
          await p.query('insert into bs_live (team_id, token) values ($1, $2) on conflict (team_id) do nothing', [teamId, crypto.randomBytes(18).toString('base64url')]);
          return send(res, 200, { ok: true, token: (await p.query('select token from bs_live where team_id = $1', [teamId])).rows[0].token });
        }
        if (b.snap !== null && !isObj(b.snap)) fail(400, 'bad_request');
        const json = b.snap === null ? null : JSON.stringify(b.snap);
        if (json && json.length > MAX_LIVE) fail(413, 'too_big', 'El juego en vivo es demasiado grande.');
        const r = await p.query('update bs_live set snap = $2::jsonb, updated_at = now() where team_id = $1', [teamId, json]);
        if (!r.rowCount) fail(404, 'live_off', 'Primero crea el enlace del juego en vivo.');
        return send(res, 200, { ok: true });
      }
      if (op === 'liveRevoke') {
        await p.query('delete from bs_live where team_id = $1', [teamId]);
        return send(res, 200, { ok: true });
      }
      if (op === 'teamName') {
        const name = String(b.name || '').trim().slice(0, 60); if (!name) fail(400, 'bad_request');
        await p.query('update bs_teams set name = $2 where id = $1', [teamId, name]);
        return send(res, 200, { ok: true });
      }
      if (op === 'import') {
        const roster = isObj(b.roster) ? b.roster : {}, games = isObj(b.games) ? b.games : {};
        const client = await p.connect();
        try {
          await client.query('begin');
          for (const [id, d] of Object.entries(roster)) if (validId(id) && isObj(d)) await upsertDoc(client, 'bs_roster', id, teamId, d);
          for (const [id, d] of Object.entries(games)) if (validId(id) && isObj(d) && !d.official && !(await isOfficialGame(client, id))) { await assertOpenGame(client, teamId, id, d); await upsertDoc(client, 'bs_games', id, teamId, d); }
          await client.query('commit');
        } catch (e) { await client.query('rollback').catch(() => {}); throw e; }
        finally { client.release(); }
        return send(res, 200, { ok: true, roster: Object.keys(roster).length, games: Object.keys(games).length });
      }
    }

    // ---- torneos: lista, captura del anotador oficial y cierre del juego
    if (['tourList', 'tgameOpen', 'tgamePut', 'tgameFinal', 'tgameSign', 'tgameAudit'].includes(op)) {
      const mine = me.teams.map(t => t.id);
      const canScore = g => me.isAdmin || (!!g.data.scorer && g.data.scorer === me.id);
      const teamInfo = async ids => Object.fromEntries((await p.query('select id, name, category, slug, data from bs_teams where id = any($1)', [ids])).rows.map(t => [t.id, { id: t.id, name: t.name, category: t.category, slug: t.slug || '', ...teamLook(t.data) }]));
      const sum = g => { const d = g.data; return { id: g.id, tour: g.tour_id, no: d.no || '', date: d.date || '', time: d.time || '', park: d.park || '', away: d.away, home: d.home, scorer: d.scorer || '', scorerName: d.scorerName || '', status: d.status || 'prog', line: d.line || null, mine: canScore(g), signed: isObj(d.signed) ? d.signed : null }; };
      if (op === 'tourList') {
        const [tr, gr] = await Promise.all([p.query('select id, data from bs_tours order by created_at desc'), p.query("select id, tour_id, data from bs_tgames order by data->>'date', data->>'time', data->>'no'")]);
        // Cada quien ve los torneos de sus equipos y los que tiene juegos por anotar; el administrador y el supervisor, todos
        const tours = tr.rows.map(t => ({ id: t.id, ...pubTour(t.data), games: gr.rows.filter(g => g.tour_id === t.id) }))
          .filter(t => me.isAdmin || me.isSupervisor || t.teams.some(x => mine.includes(x)) || t.games.some(canScore));
        const teams = await teamInfo([...new Set(tours.flatMap(t => t.teams))]);
        return send(res, 200, { tours: tours.map(t => ({ ...t, games: t.games.map(sum) })), teams, isAdmin: me.isAdmin, isSup: !!me.isSupervisor });
      }
      const g = (await p.query('select id, tour_id, data from bs_tgames where id = $1', [String(b.id || '')])).rows[0];
      if (!g) fail(404, 'not_found', 'Ese juego ya no existe.');
      if (op === 'tgameAudit') {
        if (!me.isAdmin && !me.isSupervisor && !canScore(g)) fail(403, 'forbidden');
        const r = await p.query('select at, user_name, op, detail from bs_audit where tgame_id = $1 order by at, id', [g.id]);
        return send(res, 200, { log: r.rows.map(x => ({ at: new Date(x.at).toISOString(), by: x.user_name, op: x.op, detail: x.detail || {} })), signed: g.data.signed || null });
      }
      if (!canScore(g)) fail(403, 'forbidden', 'Solo el anotador oficial asignado puede capturar este juego.');
      // Un juego firmado ya no se cambia; solo un administrador lo puede desbloquear (y queda en la bitácora)
      if (isObj(g.data.signed) && op !== 'tgameOpen') fail(423, 'signed', 'Este juego ya está firmado por el anotador oficial y no se puede cambiar. Pide a un administrador que lo desbloquee.');
      if (op === 'tgameSign') {
        if (g.data.status !== 'final') fail(400, 'not_final', 'Primero cierra el juego.');
        const signed = { by: me.id, name: me.name || me.email, at: new Date().toISOString() };
        await p.query('update bs_tgames set data = $2::jsonb, updated_at = now() where id = $1', [g.id, JSON.stringify({ ...g.data, signed })]);
        await audit(p, g.tour_id, g.id, me, 'sign', { R: lineR(g.data.line) });
        return send(res, 200, { ok: true, signed });
      }
      const tour = pubTour(((await p.query('select data from bs_tours where id = $1', [g.tour_id])).rows[0] || {}).data);
      if (op === 'tgameOpen') {
        const ro = await p.query(`select id, team_id, data, ${VER} as v from bs_roster where team_id = any($1)`, [[g.data.home, g.data.away]]);
        const rosters = { [g.data.home]: {}, [g.data.away]: {} }; ro.rows.forEach(r => { rosters[r.team_id][r.id] = slimPlayer(r.data, r.id, r.team_id, r.v); });
        const others = (await p.query('select id, data from bs_tgames where tour_id = $1 and id <> $2', [g.tour_id, g.id])).rows;
        const pitchLog = [];
        others.forEach(o => {
          const d = o.data || {}, dr = isObj(d.draft) ? d.draft : {}, date = d.date || '';
          if (!date || (g.data.date && date > g.data.date)) return;
          [[d.home, dr.pit], [d.away, dr.opit]].forEach(([team, list]) => {
            if (![g.data.home, g.data.away].includes(team) || !Array.isArray(list)) return;
            list.forEach(x => { if (x && validId(x.pid)) pitchLog.push({ team, pid: x.pid, date, np: Math.max(0, Math.round(Number(x.np) || 0)), game: o.id }); });
          });
        });
        return send(res, 200, { game: { ...sum(g), draft: g.data.draft || null }, tour: { id: g.tour_id, ...tour }, teams: await teamInfo([g.data.home, g.data.away]), rosters, pitchLog });
      }
      // Avance de la captura (también alimenta el marcador del torneo) y cierre con las copias para los dos equipos
      if (!isObj(b.draft)) fail(400, 'bad_request');
      const line = isObj(b.line) ? b.line : null;
      if (op === 'tgamePut') {
        // En la bitácora: el arranque de la captura y el inicio de una corrección de un juego ya cerrado
        const st0 = g.data.status || 'prog', fixing = st0 === 'final' && !g.data.fixing;
        const json = JSON.stringify({ ...g.data, draft: b.draft, line, status: st0 === 'final' ? 'final' : 'live', ...(fixing ? { fixing: true } : {}) }); if (json.length > MAX_DOC) fail(413, 'too_big', 'El box score es demasiado grande.');
        await p.query('update bs_tgames set data = $2::jsonb, updated_at = now() where id = $1', [g.id, json]);
        if (st0 === 'prog') await audit(p, g.tour_id, g.id, me, 'start', {});
        if (fixing) await audit(p, g.tour_id, g.id, me, 'fix', { R: lineR(g.data.finalLine || g.data.line) });
        return send(res, 200, { ok: true });
      }
      if (!isObj(b.docs) || !isObj(b.docs.home) || !isObj(b.docs.away)) fail(400, 'bad_request');
      const client = await p.connect();
      try {
        await client.query('begin');
        for (const [side, teamId, d] of [['h', g.data.home, b.docs.home], ['a', g.data.away, b.docs.away]]) {
          const doc = { ...d, official: { tour: g.tour_id, game: g.id, side, name: tour.name }, _by: me.name || me.email };
          await upsertDoc(client, 'bs_games', offId(g.id, side), teamId, doc);
        }
        await client.query('update bs_tgames set data = $2::jsonb, updated_at = now() where id = $1', [g.id, JSON.stringify({ ...g.data, draft: b.draft, line, status: 'final', closedBy: me.name || me.email, fixing: false, finalLine: line })]);
        await client.query('commit');
        await audit(p, g.tour_id, g.id, me, g.data.status === 'final' ? 'refinal' : 'final', { R: lineR(line), prev: g.data.status === 'final' ? lineR(g.data.finalLine || g.data.line) : null });
      } catch (e) { await client.query('rollback').catch(() => {}); throw e; }
      finally { client.release(); }
      return send(res, 200, { ok: true });
    }

    // ---- administración (solo admins)
    if (op && op.startsWith('admin')) {
      if (!me.isAdmin) fail(403, 'forbidden', 'Solo un administrador puede hacer esto.');
      if (op === 'adminList') {
        const [teams, users, members, recent, week, visits] = await Promise.all([
          p.query(`select t.id, t.name, t.category, t.slug, t.data, t.created_at,
                     (select count(*)::int from bs_roster r where r.team_id = t.id) as players,
                     (select count(*)::int from bs_games g where g.team_id = t.id) as games,
                     (select max(g.data->>'date') from bs_games g where g.team_id = t.id) as last_game
                   from bs_teams t order by t.name`),
          p.query('select id, email, name, is_admin, is_supervisor, active, must_change, last_login, created_at from bs_users order by name, email'),
          p.query('select user_id, team_id, role from bs_members'),
          p.query(`select team_id, data->>'date' as date, data->>'opp' as opp, data->>'ha' as ha, data->'us' as us, data->'them' as them, data->'tb'->>'w' as tbw, data->>'_by' as by
                   from bs_games order by data->>'date' desc nulls last, updated_at desc limit 8`),
          p.query(`select count(*)::int as n from bs_games where data->>'date' >= to_char(current_date - 7, 'YYYY-MM-DD')`),
          p.query(`select user_id, count(*) filter (where at > now() - interval '30 days')::int as n30, max(seen_at) as last from bs_visits group by user_id`),
        ]);
        const vis = Object.fromEntries(visits.rows.map(v => [v.user_id, v]));
        return send(res, 200, {
          teams: teams.rows.map(t => ({ id: t.id, name: t.name, category: t.category, slug: t.slug || '', ...teamLook(t.data), players: t.players, games: t.games, lastGame: t.last_game })),
          users: users.rows.map(u => ({ id: u.id, email: u.email, name: u.name, isAdmin: u.is_admin, isSupervisor: !u.is_admin && u.is_supervisor, active: u.active, mustChange: u.must_change, lastLogin: u.last_login,
            lastSeen: vis[u.id] ? vis[u.id].last : null, visits30: vis[u.id] ? vis[u.id].n30 : 0,
            teams: members.rows.filter(m => m.user_id === u.id).map(m => ({ team: m.team_id, role: m.role })) })),
          recent: recent.rows.map(g => ({ team: g.team_id, date: g.date, opp: g.opp, ha: g.ha, us: Array.isArray(g.us) ? g.us : [], them: Array.isArray(g.them) ? g.them : [], tb: g.tbw ? { w: g.tbw } : null, by: g.by || '' })),
          gamesWeek: week.rows[0].n,
        });
      }
      // Espacio: cuánto ocupa cada equipo en la base y cuánto pesa abrirlo (la carga no puede pasar de 4.5 MB en Vercel)
      if (op === 'adminUsage') {
        const [ro, ga, db, tb] = await Promise.all([
          p.query(`select team_id, count(*)::int as n, count(*) filter (where data->>'photo' like 'data:image/%')::int as photos,
                     coalesce(sum(pg_column_size(data)), 0)::bigint as disk, coalesce(sum(octet_length(coalesce(data->>'photo', ''))), 0)::bigint as photo_bytes,
                     coalesce(sum(octet_length((data - 'photo')::text)), 0)::bigint as load_bytes from bs_roster group by team_id`),
          p.query(`select team_id, count(*)::int as n, count(distinct left(data->>'date', 4))::int as seasons,
                     coalesce(sum(pg_column_size(data)), 0)::bigint as disk, coalesce(sum(octet_length(data::text)), 0)::bigint as load_bytes from bs_games group by team_id`),
          p.query('select pg_database_size(current_database())::bigint as size'),
          p.query(`select relname as name, pg_total_relation_size(relid)::bigint as size from pg_catalog.pg_statio_user_tables where relname like 'bs\\_%' order by 2 desc`),
        ]);
        const N = x => Number(x || 0), by = rows => Object.fromEntries(rows.map(x => [x.team_id, x]));
        const R = by(ro.rows), G = by(ga.rows);
        const teams = (await p.query('select id from bs_teams')).rows.map(({ id }) => {
          const r = R[id] || {}, g = G[id] || {};
          // Al abrir: roster sin fotos (cada foto es una dirección de ~110 bytes) y todos los juegos
          return { id, players: N(r.n), photos: N(r.photos), photoBytes: N(r.photo_bytes), rosterDisk: N(r.disk), games: N(g.n), seasons: N(g.seasons), gamesDisk: N(g.disk), gamesLoad: N(g.load_bytes),
            load: N(r.load_bytes) + N(r.photos) * 110 + N(g.load_bytes) };
        });
        return send(res, 200, { teams, db: N(db.rows[0].size), dbLimit: (Number(process.env.DB_LIMIT_MB) || 512) * 1024 * 1024, loadLimit: 4.5 * 1024 * 1024,
          tables: tb.rows.map(x => ({ name: x.name, size: N(x.size) })) });
      }
      // Historial de entradas: de todos o de un usuario, por periodo, de 100 en 100 (before = cursor)
      if (op === 'adminVisits') {
        const days = [1, 7, 30, 90, 365].includes(Number(b.days)) ? Number(b.days) : 30, tz = okTz(b.tz) ? b.tz : 'America/Mexico_City';
        const user = validId(b.user) ? b.user : null, before = /^\d{1,18}$/.test(String(b.before || '')) ? String(b.before) : null;
        // Días completos en la hora local de quien consulta: "Hoy" desde la medianoche, "7 días" = hoy y los 6 anteriores
        const cond = `v.at >= (date_trunc('day', now() at time zone $1) at time zone $1) - interval '${days - 1} days' and ($2::text is null or v.user_id = $2)`;
        const rows = (await p.query(`select v.id, v.user_id, v.kind, v.device, v.at, v.seen_at from bs_visits v
                                     where ${cond} and ($3::bigint is null or v.id < $3) order by v.id desc limit 101`, [tz, user, before])).rows;
        const out = { more: rows.length > 100, rows: rows.slice(0, 100).map(v => ({ id: String(v.id), user: v.user_id, kind: v.kind, device: v.device, at: v.at, seen: v.seen_at })) };
        if (!before) {
          const [daily, tot] = await Promise.all([
            p.query(`select to_char(v.at at time zone $1, 'YYYY-MM-DD') as d, count(*)::int as n from bs_visits v where ${cond} group by 1 order by 1`, [tz, user]),
            p.query(`select count(*)::int as n, count(distinct v.user_id)::int as users, count(*) filter (where v.kind = 'login')::int as logins,
                       coalesce(sum(extract(epoch from v.seen_at - v.at)), 0)::bigint as secs from bs_visits v where ${cond}`, [tz, user]),
          ]);
          out.daily = daily.rows; out.total = { ...tot.rows[0], secs: Number(tot.rows[0].secs) };
        }
        return send(res, 200, out);
      }
      if (op === 'adminTeamSave') {
        const name = String(b.name || '').trim().slice(0, 60); if (!name) fail(400, 'bad_request', 'Escribe el nombre del equipo.');
        const category = String(b.category || '').trim().slice(0, 60);
        const logo = typeof b.logo === 'string' && b.logo.startsWith('data:image/') && b.logo.length < 300 * 1024 ? b.logo : (b.logo === '' ? '' : undefined);
        const wordmark = typeof b.wordmark === 'string' && b.wordmark.startsWith('data:image/') && b.wordmark.length < 420 * 1024 ? b.wordmark : (b.wordmark === '' ? '' : undefined);
        const font = ['default','script','brush','college','slab','gothic','western','modern','lobster','damion','grandhotel','leckerli','sansita','bevan','dafoe'].includes(b.font) ? b.font : undefined;
        const lettering = isObj(b.lettering) ? { tail: b.lettering.tail === 'thick' ? 'thick' : !!b.lettering.tail, fill: ['team', 'solid', 'varsity'].includes(b.lettering.fill) ? b.lettering.fill : 'white', tilt: !!b.lettering.tilt } : undefined;
        const mode = ['trad', 'chupon', 'mzt'].includes(b.mode) ? b.mode : undefined;
        const plan = PLANS.includes(b.plan) ? b.plan : undefined;
        const closed = Array.isArray(b.closed) ? closedOf({ closed: b.closed }) : undefined;
        // Vigencia: fecha AAAA-MM-DD; vacía = sin vencimiento
        if (b.expires !== undefined && b.expires !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.expires))) fail(400, 'bad_date', 'La fecha de vencimiento no es válida.');
        const expires = b.expires === undefined ? undefined : String(b.expires);
        const dup = (await p.query('select id from bs_teams where lower(trim(name)) = lower($1) and lower(trim(category)) = lower($2) and id <> $3', [name, category, String(b.id || '')])).rows[0];
        if (dup) fail(409, 'team_exists', 'Ya existe un equipo con ese nombre y categoría.');
        // Dirección: la que escribió el administrador o, si la dejó vacía, una libre a partir del nombre
        let slug = typeof b.slug === 'string' && b.slug.trim() ? slugify(b.slug) : '';
        if (slug) {
          if (!okSlug(slug)) fail(400, 'bad_slug', 'Esa dirección no se puede usar. Usa letras, números y guiones.');
          if ((await p.query('select 1 from bs_teams where slug = $1 and id <> $2', [slug, String(b.id || '')])).rows[0]) fail(409, 'slug_taken', 'Esa dirección ya la usa otro equipo.');
        }
        const hex = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null;
        const colors = b.colors === null ? null : (isObj(b.colors) && hex(b.colors.primary) ? { primary: hex(b.colors.primary), secondary: hex(b.colors.secondary) || '#8d9096' } : undefined);
        if (b.id) {
          if (!validId(b.id)) fail(400, 'bad_request');
          const cur = (await p.query('select data, slug from bs_teams where id = $1', [b.id])).rows[0];
          if (!cur) fail(404, 'not_found', 'Ese equipo ya no existe.');
          const data = { ...(cur.data || {}) };
          if (logo !== undefined) { if (logo) data.logo = logo; else delete data.logo; }
          if (colors !== undefined) { if (colors) data.colors = colors; else delete data.colors; }
          if (wordmark !== undefined) { if (wordmark) data.wordmark = wordmark; else delete data.wordmark; }
          if (font !== undefined) data.font = font;
          if (lettering !== undefined) data.lettering = lettering;
          if (mode !== undefined) data.mode = mode;
          if (plan !== undefined) data.plan = plan;
          if (expires !== undefined) { if (expires) data.expires = expires; else delete data.expires; }
          if (closed !== undefined) { if (closed.length) data.closed = closed; else delete data.closed; }
          if (!slug && !cur.slug) slug = await freeSlug(p, name, category, b.id);
          await p.query('update bs_teams set name = $2, category = $3, data = $4::jsonb, slug = coalesce($5, slug) where id = $1', [b.id, name, category, JSON.stringify(data), slug || null]);
          return send(res, 200, { ok: true, id: b.id });
        }
        const id = newId('t');
        const data = {}; if (logo) data.logo = logo; if (colors) data.colors = colors; if (wordmark) data.wordmark = wordmark; if (font) data.font = font; if (lettering) data.lettering = lettering; if (mode) data.mode = mode;
        data.plan = plan || 'gold'; if (expires) data.expires = expires;
        if (!slug) slug = await freeSlug(p, name, category, id);
        await p.query('insert into bs_teams (id, name, category, data, slug) values ($1, $2, $3, $4::jsonb, $5)', [id, name, category, JSON.stringify(data), slug]);
        return send(res, 200, { ok: true, id });
      }
      if (op === 'adminTeamDelete') {
        if (!validId(b.id)) fail(400, 'bad_request');
        const n = (await p.query('select (select count(*) from bs_roster where team_id = $1) + (select count(*) from bs_games where team_id = $1) as n', [b.id])).rows[0].n;
        if (Number(n) > 0 && b.force !== true) fail(409, 'not_empty', 'El equipo todavía tiene jugadores o juegos. Bórralos primero.');
        // Con force borra también jugadores y juegos; accesos, enlaces compartidos y en vivo caen por cascada
        const client = await p.connect();
        try {
          await client.query('begin');
          await client.query('delete from bs_roster where team_id = $1', [b.id]);
          await client.query('delete from bs_games where team_id = $1', [b.id]);
          await client.query('delete from bs_teams where id = $1', [b.id]);
          await client.query('commit');
        } catch (e) { await client.query('rollback').catch(() => {}); throw e; } finally { client.release(); }
        return send(res, 200, { ok: true });
      }
      if (op === 'adminUserSave') {
        const email = normEmail(b.email); if (!okEmail(email)) fail(400, 'bad_email', 'Escribe un correo válido.');
        const name = String(b.name || '').trim().slice(0, 80);
        const level = ['admin', 'supervisor'].includes(b.level) ? b.level : (b.isAdmin ? 'admin' : 'user');
        const isAdmin = level === 'admin', isSup = level === 'supervisor', active = b.active !== false;
        const teams = (Array.isArray(b.teams) ? b.teams.filter(m => m && validId(m.team) && ['editor', 'viewer'].includes(m.role)) : []).map(m => ({ team: m.team, role: isAdmin || isSup ? 'editor' : m.role }));
        if (b.id === me.id && (!isAdmin || !active)) fail(400, 'self', 'No puedes quitarte a ti mismo el rol de administrador ni desactivarte.');
        const client = await p.connect();
        try {
          await client.query('begin');
          let id = b.id;
          if (id) {
            if (!validId(id)) fail(400, 'bad_request');
            await client.query('update bs_users set email = $2, name = $3, is_admin = $4, is_supervisor = $5, active = $6 where id = $1', [id, email, name, isAdmin, isSup, active]);
            if (b.password) { if (!goodPass(b.password)) fail(400, 'weak_password', 'La contraseña debe tener al menos 8 caracteres.'); await client.query('update bs_users set pass_hash = $2, must_change = true where id = $1', [id, hashPass(b.password)]); }
          } else {
            if (!goodPass(b.password)) fail(400, 'weak_password', 'Pon una contraseña temporal de al menos 8 caracteres.');
            id = newId('u');
            await client.query('insert into bs_users (id, email, name, pass_hash, is_admin, is_supervisor, active, must_change) values ($1, $2, $3, $4, $5, $6, $7, true)', [id, email, name, hashPass(b.password), isAdmin, isSup, active]);
          }
          await client.query('delete from bs_members where user_id = $1', [id]);
          for (const m of teams) await client.query('insert into bs_members (user_id, team_id, role) values ($1, $2, $3) on conflict (user_id, team_id) do update set role = excluded.role', [id, m.team, m.role]);
          await client.query('commit');
          return send(res, 200, { ok: true, id });
        } catch (e) {
          await client.query('rollback').catch(() => {});
          if (e.code === '23505') fail(409, 'email_taken', 'Ya existe un usuario con ese correo.');
          throw e;
        } finally { client.release(); }
      }
      if (op === 'adminTeamAccess') {
        if (!validId(b.team)) fail(400, 'bad_request');
        if (!(await p.query('select 1 from bs_teams where id = $1', [b.team])).rows[0]) fail(404, 'not_found', 'Ese equipo ya no existe.');
        const members = Array.isArray(b.members) ? b.members.filter(m => m && validId(m.user) && ['editor', 'viewer'].includes(m.role)) : [];
        const client = await p.connect();
        try {
          await client.query('begin');
          await client.query('delete from bs_members where team_id = $1', [b.team]);
          for (const m of members) await client.query('insert into bs_members (user_id, team_id, role) select $1, $2, $3 where exists (select 1 from bs_users where id = $1) on conflict (user_id, team_id) do update set role = excluded.role', [m.user, b.team, m.role]);
          await client.query('commit');
        } catch (e) { await client.query('rollback').catch(() => {}); throw e; }
        finally { client.release(); }
        return send(res, 200, { ok: true });
      }
      if (op === 'adminUserReset') {
        if (!validId(b.id)) fail(400, 'bad_request');
        if (!goodPass(b.password)) fail(400, 'weak_password', 'La contraseña debe tener al menos 8 caracteres.');
        if (b.id === me.id) fail(400, 'self', 'Para tu propia cuenta usa “Cambiar contraseña”.');
        const r = await p.query('update bs_users set pass_hash = $2, must_change = true where id = $1', [b.id, hashPass(b.password)]);
        if (!r.rowCount) fail(404, 'not_found', 'Ese usuario ya no existe.');
        return send(res, 200, { ok: true });
      }
      if (op === 'adminUserActive') {
        if (!validId(b.id) || b.id === me.id) fail(400, 'self', 'No puedes desactivar tu propia cuenta.');
        await p.query('update bs_users set active = $2 where id = $1', [b.id, !!b.active]);
        return send(res, 200, { ok: true });
      }
      if (op === 'adminTourSave') {
        const id = validId(b.id) ? b.id : newId('t'), name = String(b.name || '').trim().slice(0, 80); if (!name) fail(400, 'bad_request', 'Ponle nombre al torneo.');
        const ids = (Array.isArray(b.teams) ? b.teams : []).filter(validId);
        const teams = (await p.query('select id from bs_teams where id = any($1)', [ids])).rows.map(r => r.id);
        const prev = (await p.query('select data from bs_tours where id = $1', [id])).rows[0];
        const inns = Math.min(12, Math.max(1, Number(b.inns) || 9));
        const data = { ...((prev && prev.data) || {}), name, category: String(b.category || '').trim().slice(0, 60), inns, mode: TOUR_MODES.includes(b.mode) ? b.mode : 'trad', teams: ids.filter(x => teams.includes(x)), rules: tourRules(b.rules, inns), public: !!b.public };
        await p.query('insert into bs_tours (id, data) values ($1, $2::jsonb) on conflict (id) do update set data = excluded.data', [id, JSON.stringify(data)]);
        await audit(p, id, null, me, prev ? 'tour_edit' : 'tour_new', { name });
        return send(res, 200, { ok: true, id });
      }
      if (op === 'adminTourDelete') {
        if (!validId(b.id)) fail(400, 'bad_request');
        // Se van también las copias de sus juegos oficiales en cada equipo
        await p.query("delete from bs_games where data->'official'->>'tour' = $1", [b.id]);
        await p.query('delete from bs_tours where id = $1', [b.id]);
        await audit(p, b.id, null, me, 'tour_delete', {});
        return send(res, 200, { ok: true });
      }
      if (op === 'adminTgameSave') {
        const t = validId(b.tour) && (await p.query('select data from bs_tours where id = $1', [b.tour])).rows[0]; if (!t) fail(404, 'not_found', 'Ese torneo ya no existe.');
        const teams = pubTour(t.data).teams;
        if (!teams.includes(b.away) || !teams.includes(b.home) || b.away === b.home) fail(400, 'bad_teams', 'Elige dos equipos distintos del torneo.');
        let scorerName = '';
        if (b.scorer) { const u = validId(b.scorer) && (await p.query('select name, email from bs_users where id = $1 and active', [b.scorer])).rows[0]; if (!u) fail(400, 'bad_scorer', 'Ese anotador no existe o está desactivado.'); scorerName = u.name || u.email; }
        const id = validId(b.id) ? b.id : newId('j');
        const prev = (await p.query('select tour_id, data from bs_tgames where id = $1', [id])).rows[0];
        if (prev && prev.tour_id !== b.tour) fail(400, 'bad_request');
        if (prev && prev.data.status && prev.data.status !== 'prog' && (prev.data.home !== b.home || prev.data.away !== b.away)) fail(400, 'started', 'Este juego ya empezó: no se pueden cambiar sus equipos.');
        const data = { ...((prev && prev.data) || { status: 'prog' }), no: String(b.no || '').slice(0, 10), date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : '', time: /^\d{2}:\d{2}$/.test(b.time || '') ? b.time : '',
          park: String(b.park || '').trim().slice(0, 80), away: b.away, home: b.home, scorer: b.scorer || '', scorerName };
        await p.query('insert into bs_tgames (id, tour_id, data) values ($1, $2, $3::jsonb) on conflict (id) do update set data = excluded.data, updated_at = now()', [id, b.tour, JSON.stringify(data)]);
        const ch = prev ? ['no', 'date', 'time', 'park', 'away', 'home', 'scorer'].filter(k => String(prev.data[k] || '') !== String(data[k] || '')) : [];
        if (!prev || ch.length) await audit(p, b.tour, id, me, prev ? 'game_edit' : 'game_new', { fields: ch, date: data.date, time: data.time, scorer: scorerName });
        return send(res, 200, { ok: true, id });
      }
      if (op === 'adminTgameUnlock') {
        const g = validId(b.id) && (await p.query('select id, tour_id, data from bs_tgames where id = $1', [b.id])).rows[0]; if (!g) fail(404, 'not_found', 'Ese juego ya no existe.');
        const reason = String(b.reason || '').trim().slice(0, 300); if (!reason) fail(400, 'no_reason', 'Escribe el motivo del desbloqueo.');
        if (!isObj(g.data.signed)) return send(res, 200, { ok: true });
        await p.query('update bs_tgames set data = $2::jsonb, updated_at = now() where id = $1', [g.id, JSON.stringify({ ...g.data, signed: null })]);
        await audit(p, g.tour_id, g.id, me, 'unlock', { reason, signedBy: g.data.signed.name || '', signedAt: g.data.signed.at || '' });
        return send(res, 200, { ok: true });
      }
      if (op === 'adminTgameDelete') {
        if (!validId(b.id)) fail(400, 'bad_request');
        await p.query('delete from bs_games where id = any($1)', [[offId(b.id, 'h'), offId(b.id, 'a')]]);
        const gone = (await p.query('select tour_id from bs_tgames where id = $1', [b.id])).rows[0];
        await p.query('delete from bs_tgames where id = $1', [b.id]);
        if (gone) await audit(p, gone.tour_id, b.id, me, 'game_delete', {});
        return send(res, 200, { ok: true });
      }
      if (op === 'adminUserDelete') {
        if (!validId(b.id) || b.id === me.id) fail(400, 'self', 'No puedes borrar tu propia cuenta.');
        await p.query('delete from bs_users where id = $1', [b.id]);
        return send(res, 200, { ok: true });
      }
    }
    return send(res, 400, { error: 'bad_op' });
  } catch (e) {
    if (!e.status) console.error(e);
    return send(res, e.status || 500, { error: e.status ? e.code : 'server', message: e.status ? e.message : 'Error en el servidor.', ...(e.extra || {}) });
  }
}
