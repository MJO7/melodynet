// Tests for the audio clips: the files themselves, serving them, and the API giving
// every post something to play.
//
//   TEST_DATABASE_URL=postgres://localhost:5432/melodynet_test node --test test/*.test.js
//
// Uses its own `audio_test` schema so it can run alongside the other test files, and
// only runs against a database whose name ends in `_test`.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { Client } = require('pg');

const BACKEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_DIR, '..');
const AUDIO_DIR = path.join(BACKEND_DIR, 'public/audio');
const credits = JSON.parse(fs.readFileSync(path.join(AUDIO_DIR, 'credits.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'tools/audio/manifest.json'), 'utf8'));

// --- Files: these need no database ---------------------------------------------------

test('every song in the manifest has a clip, a credit and a source', () => {
  assert.equal(Object.keys(credits).length, manifest.tracks.length);
  for (const t of manifest.tracks) {
    const entry = Object.values(credits).find((c) => c.song === t.song && c.song_artist === t.artist);
    assert.ok(entry, `no credit for ${t.song}`);
    assert.match(entry.url, /^\/media\/audio\/[a-z0-9-]+\.m4a$/);
    assert.equal(entry.composer, manifest.artist);
    assert.equal(entry.license, manifest.license);
    assert.match(entry.credit, /Kevin MacLeod/);
    assert.match(entry.credit, /CC BY 4\.0/);
    assert.match(entry.source_url, /^https:\/\/incompetech\.com\//);

    const file = path.join(AUDIO_DIR, path.basename(entry.url));
    assert.ok(fs.existsSync(file), `missing file ${entry.url}`);
    const size = fs.statSync(file).size;
    assert.ok(size > 100_000 && size < 1_000_000, `${entry.url} is ${size} bytes`);
    // An .m4a starts with an MP4 "ftyp" box.
    assert.equal(fs.readFileSync(file).subarray(4, 8).toString('latin1'), 'ftyp');
  }
});

test('the seed SQL points only at clips that exist', () => {
  const sql = fs.readFileSync(path.join(REPO_ROOT, 'db/seed/003_song_audio.sql'), 'utf8');
  const urls = [...sql.matchAll(/'(\/media\/audio\/[^']+)'/g)].map((m) => m[1]);
  assert.equal(urls.length, manifest.tracks.length);
  for (const url of urls) assert.ok(fs.existsSync(path.join(AUDIO_DIR, path.basename(url))), url);
});

// --- Database and server -------------------------------------------------------------

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const SCHEMA = 'audio_test';
const PORT = 6700 + Math.floor(Math.random() * 800);
const canRun = Boolean(DB_URL) && new URL(DB_URL).pathname.endsWith('_test');

if (!canRun) {
  test('Audio API tests', { skip: 'set TEST_DATABASE_URL to a database whose name ends in _test' }, () => {});
} else {
  let db;
  let server;
  let token;
  let scopedUrl;

  const api = async (method, url, { auth, body, headers } = {}) => {
    const res = await fetch(`http://127.0.0.1:${PORT}${url}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const isJson = (res.headers.get('content-type') || '').includes('json');
    return { status: res.status, headers: res.headers, json: isJson ? await res.json() : null, res };
  };
  const sqlFile = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8');

  before(async () => {
    const url = new URL(DB_URL);
    url.searchParams.set('options', `-c search_path=${SCHEMA}`);
    scopedUrl = url.toString();

    db = new Client({ connectionString: scopedUrl });
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}`);
    for (const f of ['001_init', '002_reaction_levels', '003_song_genres', '004_song_audio']) {
      await db.query(sqlFile(`db/migrations/${f}.sql`));
    }
    await db.query(sqlFile('db/seed/001_artists_songs.sql'));
    await db.query(sqlFile('db/seed/003_song_audio.sql'));

    server = spawn(process.execPath, ['index.js'], {
      cwd: BACKEND_DIR,
      env: { ...process.env, DATABASE_URL: scopedUrl, PORT: String(PORT), JWT_SECRET: 'audio-test-secret' },
      stdio: 'ignore',
    });
    let up = false;
    for (let i = 0; i < 100 && !up; i++) {
      up = await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 100));
    }
    if (!up) throw new Error(`server did not start on port ${PORT}`);

    const res = await api('POST', '/auth/signup', {
      body: { username: 'listener', email: 'listener@example.com', password: 'password123' },
    });
    token = res.json.token;
  });

  after(async () => {
    if (server) server.kill();
    if (db) {
      await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      await db.end();
    }
  });

  test('the seed SQL attaches a clip and credit to every sample song', async () => {
    const { rows } = await db.query('SELECT title, preview_url, audio_credit FROM songs ORDER BY id');
    assert.equal(rows.length, 10);
    for (const r of rows) {
      assert.match(r.preview_url, /^\/media\/audio\/.+\.m4a$/, r.title);
      assert.match(r.audio_credit, /Kevin MacLeod/, r.title);
    }
    // Rerunning changes nothing.
    await db.query(sqlFile('db/seed/003_song_audio.sql'));
    assert.equal((await db.query('SELECT count(*)::int AS n FROM songs WHERE preview_url IS NOT NULL')).rows[0].n, 10);
  });

  test('a post with a song plays the song’s clip', async () => {
    const song = (await db.query('SELECT id, preview_url FROM songs ORDER BY id LIMIT 1')).rows[0];
    const created = await api('POST', '/posts', { auth: token, body: { body: 'with a song', song_id: song.id } });
    assert.equal(created.status, 201);
    assert.equal(created.json.post.audio_url, song.preview_url);

    const fetched = await api('GET', `/posts/${created.json.post.id}`);
    assert.equal(fetched.json.post.audio_url, song.preview_url);
    assert.equal(fetched.json.post.song.preview_url, song.preview_url);
    assert.match(fetched.json.post.song.audio_credit, /CC BY 4\.0/);
  });

  test('a post’s own audio link beats the song’s clip', async () => {
    const song = (await db.query('SELECT id FROM songs ORDER BY id LIMIT 1')).rows[0];
    const own = 'https://example.com/my-clip.mp3';
    const created = await api('POST', '/posts', { auth: token, body: { audio_url: own, song_id: song.id } });
    assert.equal(created.json.post.audio_url, own);
  });

  test('a post with no song and no audio has none', async () => {
    const created = await api('POST', '/posts', { auth: token, body: { body: 'just words' } });
    assert.equal(created.json.post.audio_url, null);
  });

  test('every feed and search result with a song carries audio', async () => {
    const song = (await db.query('SELECT id FROM songs ORDER BY id LIMIT 1')).rows[0];
    await api('POST', '/posts', { auth: token, body: { body: 'findable audio post', song_id: song.id } });
    for (const url of ['/explore?sort=newest', '/explore?sort=trending', '/search?q=findable&type=posts']) {
      const res = await api('GET', url);
      const posts = res.json.posts || res.json.items;
      if (!url.includes('trending')) assert.ok(posts.some((x) => x.song), `${url} has posts with songs`);
      // Own links win over the song's clip, so only check that something plays.
      for (const p of posts.filter((x) => x.song)) assert.ok(p.audio_url, `${url} post ${p.id}`);
    }
  });

  test('the song page returns its clip and credit', async () => {
    const id = (await db.query('SELECT id FROM songs ORDER BY id LIMIT 1')).rows[0].id;
    const res = await api('GET', `/songs/${id}`);
    assert.match(res.json.song.preview_url, /^\/media\/audio\//);
    assert.match(res.json.song.audio_credit, /Kevin MacLeod/);
  });

  test('clips are served with the right type and answer range requests', async () => {
    const url = Object.values(credits)[0].url;
    const full = await api('GET', url);
    assert.equal(full.status, 200);
    assert.match(full.headers.get('content-type'), /^audio\//);
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    const size = Number(full.headers.get('content-length'));
    assert.ok(size > 100_000);

    const part = await api('GET', url, { headers: { range: 'bytes=0-99' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 0-99/${size}`);
    assert.equal((await part.res.arrayBuffer()).byteLength, 100);

    const tail = await api('GET', url, { headers: { range: `bytes=${size - 50}-` } });
    assert.equal(tail.status, 206);
    assert.equal((await tail.res.arrayBuffer()).byteLength, 50);
  });

  test('the media route does not list folders or leak other files', async () => {
    for (const url of ['/media/audio/nope.m4a', '/media/audio/', '/media/', '/media/%2e%2e/index.js', '/media/..%2findex.js', '/media/audio/%2e%2e/%2e%2e/.env']) {
      const res = await api('GET', url);
      assert.ok([403, 404].includes(res.status), `${url} -> ${res.status}`);
    }
  });

  test('the seed script gives every sample song a clip and every sample post a song', async () => {
    const run = spawnSync(process.execPath, ['scripts/seed.js'], {
      cwd: BACKEND_DIR,
      env: { ...process.env, DATABASE_URL: scopedUrl },
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, run.stderr);

    const missing = await db.query(
      `SELECT s.title FROM songs s JOIN artists a ON a.id = s.artist_id
        WHERE a.name IN ('Weightless Band','Midnight Club','Pink & White','The Stage Left','Juniper Hollow','Kilo Sunrise')
          AND s.preview_url IS NULL`
    );
    assert.deepEqual(missing.rows, []);

    const silent = await db.query(
      `SELECT count(*)::int AS n FROM posts p JOIN users u ON u.id = p.author_id
        WHERE u.username LIKE 'seed\\_%' AND p.song_id IS NULL AND p.audio_url IS NULL`
    );
    assert.equal(silent.rows[0].n, 0);
    const total = await db.query(
      `SELECT count(*)::int AS n FROM posts p JOIN users u ON u.id = p.author_id WHERE u.username LIKE 'seed\\_%'`
    );
    assert.ok(total.rows[0].n >= 80);
  });
}
