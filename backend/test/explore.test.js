// Integration tests for GET /explore and CORS.
//
//   TEST_DATABASE_URL=postgres://localhost:5432/melodynet_test node --test test/*.test.js
//
// Works in its own `explore_test` schema, so it can run alongside api.test.js
// (which rebuilds `public`). Like that file, it only runs against a database whose
// name ends in `_test`.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const BACKEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_DIR, '..');
const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const SCHEMA = 'explore_test';
const PORT = 4950 + Math.floor(Math.random() * 800);

const canRun = Boolean(DB_URL) && new URL(DB_URL).pathname.endsWith('_test');

if (!canRun) {
  test('Explore tests', { skip: 'set TEST_DATABASE_URL to a database whose name ends in _test' }, () => {});
} else {
  let db;
  let server;
  const tokens = {};
  const posts = {};   // label -> post id

  const api = async (method, url, { auth, body } = {}) => {
    const res = await fetch(`http://127.0.0.1:${PORT}${url}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, json };
  };
  const ids = (res) => res.json.posts.map((p) => String(p.id));

  before(async () => {
    const url = new URL(DB_URL);
    url.searchParams.set('options', `-c search_path=${SCHEMA}`);

    db = new Client({ connectionString: url.toString() });
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}`);
    for (const file of ['001_init.sql', '002_reaction_levels.sql', '003_song_genres.sql', '004_song_audio.sql']) {
      await db.query(fs.readFileSync(path.join(REPO_ROOT, 'db/migrations', file), 'utf8'));
    }

    server = spawn(process.execPath, ['index.js'], {
      cwd: BACKEND_DIR,
      env: { ...process.env, DATABASE_URL: url.toString(), PORT: String(PORT), JWT_SECRET: 'explore-test-secret' },
      stdio: 'ignore',
    });
    let up = false;
    for (let i = 0; i < 100 && !up; i++) {
      up = await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 100));
    }
    if (!up) throw new Error(`server did not start on port ${PORT}`);

    const userIds = {};
    for (const name of ['viewer', 'friend', 'stranger']) {
      const res = await api('POST', '/auth/signup', {
        body: { username: name, email: `${name}@example.com`, password: 'password123' },
      });
      tokens[name] = res.json.token;
      userIds[name] = (await db.query('SELECT id FROM users WHERE username = $1', [name])).rows[0].id;
    }

    const song = async (genre) => {
      const a = await db.query('INSERT INTO artists (name) VALUES ($1) RETURNING id', [`${genre} artist`]);
      const s = await db.query(
        'INSERT INTO songs (artist_id, title, genre) VALUES ($1, $2, $3) RETURNING id',
        [a.rows[0].id, `${genre} song`, genre]
      );
      return s.rows[0].id;
    };
    const rock = await song('rock');
    const pop = await song('pop');

    // Inserted oldest first, all by the stranger unless noted.
    const add = async (label, author, songId, hoursAgo) => {
      const r = await db.query(
        `INSERT INTO posts (author_id, song_id, body, created_at)
         VALUES ($1, $2, $3, now() - make_interval(hours => $4)) RETURNING id`,
        [userIds[author], songId, label, hoursAgo]
      );
      posts[label] = String(r.rows[0].id);
    };
    await add('likedRock', 'stranger', rock, 50);
    await add('dislikedPop', 'stranger', pop, 49);
    await add('newRock', 'stranger', rock, 5);
    await add('newPlain', 'stranger', null, 5);
    await add('newPop', 'stranger', pop, 5);
    await add('friendPlain', 'friend', null, 5);
    await add('own', 'viewer', null, 1);

    await api('POST', '/users/friend/follow', { auth: tokens.viewer });
    await db.query('INSERT INTO reactions (post_id, user_id, type) VALUES ($1, $2, $3), ($4, $2, $5)', [
      posts.likedRock, userIds.viewer, 'very_like', posts.dislikedPop, 'dislike',
    ]);
  });

  after(async () => {
    if (server) server.kill();
    if (db) {
      await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      await db.end();
    }
  });

  test('newest pages through every post once, newest first', async () => {
    const seen = [];
    let cursor = '';
    do {
      const res = await api('GET', `/explore?limit=3${cursor}`);
      assert.equal(res.status, 200);
      seen.push(...ids(res));
      cursor = res.json.next_before ? `&before=${res.json.next_before}` : null;
    } while (cursor);
    assert.deepEqual(seen, Object.values(posts).reverse());
  });

  test('trending only includes posts with a positive score', async () => {
    assert.deepEqual(ids(await api('GET', '/explore?sort=trending')), [posts.likedRock]);
  });

  test('following returns only posts from followed users', async () => {
    const res = await api('GET', '/explore?sort=following', { auth: tokens.viewer });
    assert.deepEqual(ids(res), [posts.friendPlain]);
  });

  test('recommended ranks by taste and follows, skipping own and reacted posts', async () => {
    const res = await api('GET', '/explore?sort=recommended', { auth: tokens.viewer });
    assert.equal(res.status, 200);
    assert.deepEqual(ids(res), [posts.newRock, posts.friendPlain, posts.newPlain, posts.newPop]);
  });

  test('a genre the viewer likes often outranks one liked once', async () => {
    const { rows } = await db.query("SELECT id, title FROM songs ORDER BY id");
    const songId = Object.fromEntries(rows.map((r) => [r.title, r.id]));
    const user = async (name) =>
      (await db.query('SELECT id FROM users WHERE username = $1', [name])).rows[0].id;
    const viewer = await user('viewer');
    const stranger = await user('stranger');

    await db.query('BEGIN');
    const jazz = await db.query(
      `INSERT INTO songs (artist_id, title, genre)
       SELECT artist_id, 'jazz song', 'jazz' FROM songs WHERE title = 'pop song' RETURNING id`
    );
    const add = async (id) =>
      (await db.query(
        `INSERT INTO posts (author_id, song_id, body, created_at)
         VALUES ($1, $2, 'extra', now() - interval '5 hours') RETURNING id`,
        [stranger, id]
      )).rows[0].id;
    const react = async (postId) =>
      db.query("INSERT INTO reactions (post_id, user_id, type) VALUES ($1, $2, 'very_like')", [postId, viewer]);
    await react(await add(songId['rock song']));
    await react(await add(songId['rock song']));
    await react(await add(jazz.rows[0].id));
    const candidate = String(await add(jazz.rows[0].id));
    await db.query('COMMIT');

    const order = ids(await api('GET', '/explore?sort=recommended&limit=50', { auth: tokens.viewer }));
    assert.ok(order.indexOf(posts.newRock) < order.indexOf(candidate));

    await db.query("DELETE FROM posts WHERE body = 'extra'");
    await db.query('DELETE FROM songs WHERE id = $1', [jazz.rows[0].id]);
  });

  test('recommended differs for a user with no history', async () => {
    const res = await api('GET', '/explore?sort=recommended', { auth: tokens.friend });
    assert.equal(res.status, 200);
    assert.ok(!ids(res).includes(posts.friendPlain), 'own post excluded');
    assert.ok(ids(res).includes(posts.dislikedPop), 'another user’s dislikes do not hide posts');
  });

  test('recommended pages by offset without repeats', async () => {
    const first = await api('GET', '/explore?sort=recommended&limit=2', { auth: tokens.viewer });
    const second = await api('GET', `/explore?sort=recommended&limit=2&offset=${first.json.next_offset}`, {
      auth: tokens.viewer,
    });
    assert.equal(new Set([...ids(first), ...ids(second)]).size, 4);
  });

  test('signed-in sorts reject anonymous requests', async () => {
    for (const sort of ['following', 'recommended']) {
      assert.equal((await api('GET', `/explore?sort=${sort}`)).status, 401);
    }
  });

  test('an unknown sort is rejected', async () => {
    assert.equal((await api('GET', '/explore?sort=random')).status, 400);
  });

  test('CORS preflight and responses allow the web app', async () => {
    const preflight = await api('OPTIONS', '/explore');
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/i);
    assert.equal((await api('GET', '/explore')).headers.get('access-control-allow-origin'), '*');
  });
}
