// verification rule tests: an artist is "verified" once more than ten posts use
// their songs. Kept in its own file because it creates posts, so it must not
// inherit (or disturb) the fixtures in api.test.js.
//
// Requires a database whose name ends in `_test`; the schema is rebuilt here.
//   cd backend
//   TEST_DATABASE_URL=postgres://postgres:password@localhost:5432/melodynet_test \
//     node --test --test-isolation=none test/verified.test.js
//
// The test files share one database and each rebuilds the schema, so run them
// sequentially (node --test --test-concurrency=1 test/) rather than in parallel.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const BACKEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_DIR, '..');
const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const PORT = 4100 + Math.floor(Math.random() * 800);
const THRESHOLD = 10;   // must match VERIFIED_POST_THRESHOLD in routes/music.js

function databaseName(connectionString) {
  try {
    return new URL(connectionString).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

const dbName = DB_URL ? databaseName(DB_URL) : '';
const canRun = Boolean(DB_URL) && dbName.endsWith('_test');
const skipReason = !DB_URL
  ? 'set TEST_DATABASE_URL to a database whose name ends in _test'
  : `refusing to run against "${dbName}": the database name must end in _test`;

if (!canRun) {
  test('verification rule', { skip: skipReason }, () => {});
} else {
  let db;
  let server;
  let token;
  let songId;
  let artistId;

  const sql = (file) => fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
  const api = async (method, url, { auth, body } = {}) => {
    const res = await fetch(`http://127.0.0.1:${PORT}${url}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {}
    return { status: res.status, json };
  };

  before(async () => {
    db = new Client({ connectionString: DB_URL });
    await db.connect();
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await db.query(sql('db/migrations/001_init.sql'));
    await db.query(sql('db/migrations/002_reaction_levels.sql'));
    await db.query(sql('db/migrations/004_song_audio.sql'));
    await db.query(sql('db/seed/001_artists_songs.sql'));

    const seeded = (await db.query(
      'SELECT s.id, s.artist_id FROM songs s ORDER BY s.id LIMIT 1'
    )).rows[0];
    songId = seeded.id;
    artistId = seeded.artist_id;

    server = spawn(process.execPath, ['index.js'], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        DATABASE_URL: DB_URL,
        PORT: String(PORT),
        JWT_SECRET: 'verification-test-secret',
      },
      stdio: 'ignore',
    });

    let up = false;
    for (let i = 0; i < 100 && !up; i++) {
      try {
        up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok;
      } catch {}
      if (!up) await new Promise((r) => setTimeout(r, 100));
    }
    if (!up) throw new Error(`server did not start on port ${PORT}`);

    const signup = await api('POST', '/auth/signup', {
      body: { username: 'verifytester', email: 'verifytester@example.com', password: 'password123' },
    });
    assert.equal(signup.status, 201);
    token = signup.json.token;
  });

  after(async () => {
    if (server) server.kill();
    if (db) await db.end();
  });

  const postWithSong = (n) =>
    api('POST', '/posts', {
      auth: token,
      body: { body: `threshold post ${n}`, song_id: songId },
    });

  const artistState = async () => (await api('GET', `/artists/${artistId}`)).json.artist;
  const songArtistState = async () => (await api('GET', `/songs/${songId}`)).json.song.artist;

  test('ten posts is not enough to verify an artist', async () => {
    for (let i = 0; i < THRESHOLD; i++) {
      const res = await postWithSong(i);
      assert.equal(res.status, 201);
    }

    const artist = await artistState();
    assert.equal(artist.post_count, THRESHOLD);
    assert.equal(artist.is_verified, false);

    const songArtist = await songArtistState();
    assert.equal(songArtist.is_verified, false);
  });

  test('the eleventh post verifies the artist on both endpoints', async () => {
    const res = await postWithSong(THRESHOLD);
    assert.equal(res.status, 201);
    const eleventhId = res.json.post.id;

    const artist = await artistState();
    assert.equal(artist.post_count, THRESHOLD + 1);
    assert.equal(artist.is_verified, true);

    const songArtist = await songArtistState();
    assert.equal(songArtist.is_verified, true);

    // Derived, not stored: removing the post drops them back below the threshold.
    const del = await api('DELETE', `/posts/${eleventhId}`, { auth: token });
    assert.equal(del.status, 204);

    const after = await artistState();
    assert.equal(after.post_count, THRESHOLD);
    assert.equal(after.is_verified, false);
  });
}
