// Integration tests for input hardening and login protection.
//
//   TEST_DATABASE_URL=postgres://localhost:5432/melodynet_test node --test test/*.test.js
//
// Uses its own `security_test` schema so it can run alongside the other test files,
// and only runs against a database whose name ends in `_test`.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const BACKEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_DIR, '..');
const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const SCHEMA = 'security_test';
const PORT = 5800 + Math.floor(Math.random() * 800);
const PASSWORD = 'correct-horse-battery';

const canRun = Boolean(DB_URL) && new URL(DB_URL).pathname.endsWith('_test');

if (!canRun) {
  test('Security tests', { skip: 'set TEST_DATABASE_URL to a database whose name ends in _test' }, () => {});
} else {
  let db;
  let server;
  let token;

  const api = async (method, url, { auth, body, raw } = {}) => {
    const started = Date.now();
    const res = await fetch(`http://127.0.0.1:${PORT}${url}`, {
      method,
      headers: {
        ...(body || raw ? { 'content-type': 'application/json' } : {}),
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, json, ms: Date.now() - started };
  };
  const login = (identifier, password) => api('POST', '/auth/login', { body: { identifier, password } });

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
      env: {
        ...process.env,
        DATABASE_URL: url.toString(),
        PORT: String(PORT),
        JWT_SECRET: 'security-test-secret',
        LOGIN_MAX_PER_ACCOUNT: '3',
      },
      stdio: 'ignore',
    });
    let up = false;
    for (let i = 0; i < 100 && !up; i++) {
      up = await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 100));
    }
    if (!up) throw new Error(`server did not start on port ${PORT}`);

    for (const name of ['alice', 'bob']) {
      const res = await api('POST', '/auth/signup', {
        body: { username: name, email: `${name}@example.com`, password: PASSWORD },
      });
      if (name === 'alice') token = res.json.token;
    }
  });

  after(async () => {
    if (server) server.kill();
    if (db) {
      await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      await db.end();
    }
  });

  test('NUL characters are rejected with 400 instead of crashing', async () => {
    const attempts = [
      api('GET', '/search?q=a%00b'),
      api('GET', '/search?q=a%00b&type=songs'),
      api('GET', '/users/a%00b'),
      api('GET', '/users/a%00b/posts'),
      api('POST', '/users/a%00b/follow', { auth: token }),
      api('POST', '/posts', { auth: token, raw: '{"body":"a\\u0000b"}' }),
      api('POST', '/posts/1/comments', { auth: token, raw: '{"body":"a\\u0000b"}' }),
      api('POST', '/auth/login', { raw: '{"identifier":"a\\u0000b","password":"x"}' }),
      api('POST', '/auth/signup', {
        raw: '{"username":"nulluser","email":"nul@example.com","password":"password123","display_name":"a\\u0000b"}',
      }),
      api('PATCH', '/me', { auth: token, raw: '{"bio":"a\\u0000b"}' }),
      api('POST', '/posts', { auth: token, raw: '{"nested":{"deep":["a\\u0000b"]},"body":"ok"}' }),
    ];
    for (const res of await Promise.all(attempts)) {
      assert.equal(res.status, 400);
      assert.equal(res.json.error, 'invalid characters in request');
    }
  });

  test('normal unicode and punctuation are still accepted', async () => {
    const res = await api('POST', '/posts', { auth: token, body: { body: '音楽 — 100% “quoted” 🎵' } });
    assert.equal(res.status, 201);
    assert.equal((await api('GET', '/search?q=%E9%9F%B3%E6%A5%BD')).status, 200);
  });

  test('image and audio links must be http(s) URLs', async () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'ftp://example.com/a.png', 'not a url', '//example.com/a.png']) {
      const image = await api('POST', '/posts', { auth: token, body: { body: 'x', image_url: bad } });
      assert.equal(image.status, 400, `image_url ${bad}`);
      const audio = await api('POST', '/posts', { auth: token, body: { body: 'x', audio_url: bad } });
      assert.equal(audio.status, 400, `audio_url ${bad}`);
    }
    const ok = await api('POST', '/posts', {
      auth: token,
      body: { image_url: 'https://example.com/a.png', audio_url: 'http://example.com/a.mp3' },
    });
    assert.equal(ok.status, 201);
  });

  test('avatar_url must be an http(s) URL or null', async () => {
    assert.equal((await api('PATCH', '/me', { auth: token, body: { avatar_url: 'javascript:alert(1)' } })).status, 400);
    assert.equal((await api('PATCH', '/me', { auth: token, body: { avatar_url: 'https://example.com/me.png' } })).status, 200);
    const cleared = await api('PATCH', '/me', { auth: token, body: { avatar_url: null } });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.json.user.avatar_url, null);
  });

  test('an unknown user takes as long to reject as a wrong password', async () => {
    const unknown = await login('nobody_here', 'wrong-password-1');
    const wrong = await login('bob', 'wrong-password-1');
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(unknown.json, wrong.json);
    // Without the dummy comparison an unknown user answers in ~1 ms; bcrypt takes tens.
    assert.ok(unknown.ms >= 15, `unknown user answered in ${unknown.ms} ms`);
  });

  test('repeated failed logins for one account are blocked with 429', async () => {
    for (let i = 0; i < 3; i++) {
      assert.equal((await login('alice', `wrong-password-${i}`)).status, 401);
    }
    const blocked = await login('alice', 'wrong-password-again');
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);

    // Even the right password waits out the block, so guesses cannot be tried in bursts.
    assert.equal((await login('alice', PASSWORD)).status, 429);
  });

  test('a block on one account does not affect another', async () => {
    const res = await login('bob', PASSWORD);
    assert.equal(res.status, 200);
    assert.ok(res.json.token);
  });

  test('a successful login resets the failure count', async () => {
    await api('POST', '/auth/signup', {
      body: { username: 'carol', email: 'carol@example.com', password: PASSWORD },
    });
    assert.equal((await login('carol', 'wrong-1')).status, 401);
    assert.equal((await login('carol', 'wrong-2')).status, 401);
    assert.equal((await login('carol', PASSWORD)).status, 200);
    for (let i = 0; i < 3; i++) assert.equal((await login('carol', `wrong-${i}`)).status, 401);
    assert.equal((await login('carol', PASSWORD)).status, 429);
  });
}
