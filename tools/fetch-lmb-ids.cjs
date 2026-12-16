// Baja de lmb.com.mx el ID de MLB de cada jugador (es el que usa su foto en img.mlbstatic.com) y lo guarda en tools/lmb-ids.json.
// Uso, desde la carpeta de la app: node tools/fetch-lmb-ids.cjs   (luego: node tools/gen-rosters.cjs)
const fs = require('fs'), path = require('path');
const SRC = JSON.parse(fs.readFileSync(path.join(__dirname, 'lmb-rosters.json'), 'utf8'));
const URLS = { UL: 'https://lmb.com.mx/equipos/algodoneros/roster', MEX: 'https://lmb.com.mx/equipos/diablos-rojos/roster' };
Object.entries(SRC).forEach(([ab, t]) => { if (t && t.src) URLS[ab] = t.src; });

(async () => {
  const out = {};
  for (const [ab, url] of Object.entries(URLS)) {
    const html = await (await fetch(url)).text();
    // Cada jugador: <a href="/jugador/ID"> … <img alt="Nombre #12">
    out[ab] = html.split('href="/jugador/').slice(1).map(chunk => {
      const id = chunk.match(/^(\d+)"/), alt = chunk.match(/alt="([^"]*)"/);
      if (!id || !alt) return null;
      const m = alt[1].replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').match(/^(.*?)\s*#\s*(\d*)\s*$/);
      return { id: id[1], n: (m ? m[1] : alt[1]).trim(), num: m ? m[2] : '' };
    }).filter(Boolean).filter((p, i, a) => a.findIndex(x => x.id === p.id) === i);
    console.log(ab, out[ab].length, 'jugadores');
  }
  fs.writeFileSync(path.join(__dirname, 'lmb-ids.json'), JSON.stringify({ _nota: 'IDs de MLB de lmb.com.mx/equipos/<slug>/roster. Generado por fetch-lmb-ids.cjs.', ...out }, null, 1));
})();
