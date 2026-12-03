// Integration tests for POST /uploads.
//
// Requires a database whose name ends in `_test` (the schema is rebuilt here).
//   cd backend
//   TEST_DATABASE_URL=postgres://postgres:password@localhost:5432/melodynet_test \
//     node --test --test-isolation=none test/uploads.test.js
//
// Files are written to backend/public/uploads; the test removes the ones it creates.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const BACKEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_DIR, '..');
const UPLOAD_DIR = path.join(BACKEND_DIR, 'public', 'uploads');
const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const PORT = 4100 + Math.floor(Math.random() * 800);

// A valid 1x1 PNG, so the success case is a real image rather than random bytes.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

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
  test('image uploads', { skip: skipReason }, () => {});
} else {
  let db;
  let server;
  let token;
  let existingFiles;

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

  const upload = (bytes, type, name) => {
    const form = new FormData();
    form.append('image', new Blob([bytes], { type }), name);
    return fetch(`http://127.0.0.1:${PORT}/uploads`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
  };

  before(async () => {
    db = new Client({ connectionString: DB_URL });
    await db.connect();
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await db.query(sql('db/migrations/001_init.sql'));
    await db.query(sql('db/migrations/002_reaction_levels.sql'));

    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    existingFiles = new Set(fs.readdirSync(UPLOAD_DIR));

    server = spawn(process.execPath, ['index.js'], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        DATABASE_URL: DB_URL,
        PORT: String(PORT),
        JWT_SECRET: 'uploads-test-secret',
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
      body: { username: 'uploadtester', email: 'uploadtester@example.com', password: 'password123' },
    });
    assert.equal(signup.status, 201);
    token = signup.json.token;
  });

  after(async () => {
    if (server) server.kill();
    if (db) await db.end();
    // Remove every file this run created, leaving anything that was already there.
    if (!fs.existsSync(UPLOAD_DIR)) return;
    for (const name of fs.readdirSync(UPLOAD_DIR)) {
      if (!existingFiles.has(name)) fs.rmSync(path.join(UPLOAD_DIR, name), { force: true });
    }
  });

  test('uploading requires a signed-in user', async () => {
    const form = new FormData();
    form.append('image', new Blob([PNG], { type: 'image/png' }), 'photo.png');
    const res = await fetch(`http://127.0.0.1:${PORT}/uploads`, { method: 'POST', body: form });
    assert.equal(res.status, 401);
  });

  test('only image types are accepted', async () => {
    const res = await upload(Buffer.from('not an image'), 'text/plain', 'notes.txt');
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /JPEG, PNG, WebP or GIF/);
  });

  test('oversized files are rejected', async () => {
    const res = await upload(Buffer.alloc(6 * 1024 * 1024, 1), 'image/png', 'huge.png');
    assert.equal(res.status, 413);
    assert.match((await res.json()).error, /5 MB/);
  });

  test('a valid image is stored and served back', async () => {
    const res = await upload(PNG, 'image/png', 'photo.png');
    assert.equal(res.status, 201);

    const body = await res.json();
    assert.match(body.url, /^http:\/\/127\.0\.0\.1:\d+\/media\/uploads\/[0-9a-f-]+\.png$/);
    assert.match(body.path, /^\/media\/uploads\//);
    assert.equal(body.bytes, PNG.length);

    // The returned URL must actually resolve, and keep the PNG content type.
    const fetched = await fetch(body.url);
    assert.equal(fetched.status, 200);
    assert.match(fetched.headers.get('content-type'), /image\/png/);
    assert.equal(Buffer.from(await fetched.arrayBuffer()).length, PNG.length);
  });
}
