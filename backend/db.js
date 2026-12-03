const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

pool.on('error', (err) => {              // idle client died (e.g. Postgres stopped); log, don't crash
  console.error('idle pg client error:', err.message);
});

// Runs fn(client) inside one transaction: COMMIT if it resolves, ROLLBACK if it throws.
// Atomicity: all of the statements apply or none do. Isolation: they see one consistent snapshot.
pool.withTransaction = async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* connection already gone */ }
    throw err;
  } finally {
    client.release();
  }
};

module.exports = pool;
