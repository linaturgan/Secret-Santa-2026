const types = new Set(['alcool', 'soft', 'bouffe sucrée', 'bouffe salée']);
const units = new Set(['bouteille', 'paquet', 'canette', 'pièce', 'portion', 'boîte', 'sachet', 'litre', 'kg', 'g']);

function nameKey(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR');
}

async function readState(db) {
  const [participants, contributions] = await db.batch([
    db.prepare('SELECT name FROM participants ORDER BY name'),
    db.prepare(`
      SELECT c.id, p.name, c.type, c.description, c.hundredths / 100.0 AS quantity, c.unit, c.comments
      FROM contributions c JOIN participants p ON p.name_key = c.name_key
      ORDER BY c.sequence
    `)
  ]);
  return { names: participants.results.map(row => row.name), entries: contributions.results };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const respond = (body, status = 200) => Response.json(body, { status, headers });

    if (origin && origin !== env.SITE_ORIGIN) {
      return respond({ error: 'Origine non autorisée.' }, 403);
    }
    if (origin) headers['Access-Control-Allow-Origin'] = origin;

    const path = new URL(request.url).pathname;
    const methods = { '/': 'GET', '/names': 'POST', '/entries': 'POST' };
    if (!Object.hasOwn(methods, path)) return respond({ error: 'Adresse inconnue.' }, 404);
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          'Access-Control-Allow-Methods': methods[path],
          'Access-Control-Allow-Headers': 'Content-Type'
        }
      });
    }
    if (request.method !== methods[path]) {
      return respond({ error: 'Méthode non autorisée.' }, 405);
    }

    try {
      const db = env.DB.withSession('first-primary');
      if (request.method === 'GET') return respond(await readState(db));
      if (!origin) return respond({ error: 'Origine requise.' }, 403);
      if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
        return respond({ error: 'Format de saisie incorrect.' }, 415);
      }
      const payload = await request.json().catch(() => null);
      const name = typeof payload?.name === 'string' ? payload.name.trim().replace(/\s+/g, ' ') : '';
      if (!name || name.length > 50) return respond({ error: 'Indiquez un prénom valide.' }, 400);
      const key = nameKey(name);
      if (!key) return respond({ error: 'Indiquez un prénom valide.' }, 400);

      if (path === '/names') {
        await db.prepare('INSERT INTO participants (name_key, name) VALUES (?, ?) ON CONFLICT(name_key) DO NOTHING')
          .bind(key, name).run();
        const saved = await db.prepare('SELECT name FROM participants WHERE name_key = ?').bind(key).first();
        return respond({ name: saved.name, state: await readState(db) });
      }

      const { id, type, unit, quantity } = payload;
      const description = typeof payload.description === 'string' ? payload.description.trim() : '';
      const comments = typeof payload.comments === 'string' ? payload.comments.trim() : '';
      if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || !types.has(type) ||
          !units.has(unit) || !Number.isInteger(quantity) || quantity < 1 || quantity > 9999 ||
          !description || description.length > 160 || comments.length > 200) {
        return respond({ error: 'Vérifiez la description, la quantité et l’unité.' }, 400);
      }
      const participant = await db.prepare('SELECT 1 FROM participants WHERE name_key = ?').bind(key).first();
      if (!participant) return respond({ error: 'Enregistrez votre prénom avant d’ajouter une contribution.' }, 400);
      await db.prepare(`
        INSERT INTO contributions (id, name_key, type, description, hundredths, unit, comments)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
      `).bind(id, key, type, description, quantity * 100, unit, comments).run();
      return respond({ state: await readState(db) });
    } catch (error) {
      console.error(error);
      return respond({ error: 'Le tableau est temporairement indisponible.' }, 503);
    }
  }
};
