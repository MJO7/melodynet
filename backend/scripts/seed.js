// Seeds sample users, artists, songs, posts, comments, reactions and follows.
//   node scripts/seed.js        (run from backend/, uses DATABASE_URL from .env)
//
// Safe to re-run: it only removes and recreates its own data (usernames starting
// with "seed_" and the artists listed below); everything else is left alone.
// All seed users share the password "password123" (local development only).
// Randomness is seeded, so every run produces the same data.
//
// Each user gets an avatar, a join date in the past year, and at least two posts.
// The demo account is given a few follows so the Following feed has content.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const pool = require('../db');

// Audio clips built by tools/audio/build.py, looked up by artist and song title.
const CLIPS = (() => {
  try {
    const credits = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/audio/credits.json'), 'utf8'));
    return new Map(Object.values(credits).map((c) => [`${c.song_artist}|${c.song}`, c]));
  } catch {
    return new Map();   // clips not built; songs are created without audio
  }
})();

let state = 42;
function rand() {                       // small deterministic PRNG (mulberry32)
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

const USERS = [
  ['seed_ava', 'Ava Chen', 'Indie and dream pop all day.'],
  ['seed_marcus', 'Marcus Webb', 'Vinyl collector. Jazz first.'],
  ['seed_priya', 'Priya Nair', 'Concert regular. Hip hop and R&B.'],
  ['seed_leo', 'Leo Martins', 'Bedroom producer.'],
  ['seed_sofia', 'Sofia Reyes', 'Latin pop and everything danceable.'],
  ['seed_noah', 'Noah Kim', 'Heavy rotation: synthwave.'],
  ['seed_zara', 'Zara Ali', 'Folk, acoustic, rainy-day playlists.'],
  ['seed_eli', 'Eli Brooks', 'Rock lifer.'],
];

// [name, bio, genre, song titles]
const CATALOG = [
  ['Weightless Band', 'Dreamy indie from the coast.', 'indie', ['Weightless', 'Float On Static', 'Paper Moons']],
  ['Midnight Club', 'Late-night synthwave.', 'synthwave', ['Midnight Drive', 'Neon Rain', 'After Hours']],
  ['Pink & White', 'Bright, bubbly pop.', 'pop', ['Cotton Candy Sky', 'Sugar Rush']],
  ['The Stage Left', 'Loud guitars, louder crowds.', 'rock', ['Front Row', 'Encore', 'Soundcheck']],
  ['Juniper Hollow', 'Quiet folk storytelling.', 'folk', ['Pine and Ember', 'Slow River']],
  ['Kilo Sunrise', 'Hip hop with a jazz pulse.', 'hip-hop', ['Golden Hour', 'Blue Note Mornings']],
];

// Each user's favourite genre, so reactions (and recommendations) differ by taste.
const TASTE = {
  seed_ava: 'indie', seed_marcus: 'hip-hop', seed_priya: 'hip-hop', seed_leo: 'synthwave',
  seed_sofia: 'pop', seed_noah: 'synthwave', seed_zara: 'folk', seed_eli: 'rock',
};

const BODIES = [
  'This one has been on repeat all week.',
  'Cannot stop listening to this.',
  'Perfect study soundtrack.',
  'Played this on the drive home and it hit different.',
  'Underrated. Everyone needs to hear this.',
  'The bridge in this song is unreal.',
  'Throwback that still holds up.',
  'Saw this live and it was even better in person.',
  'Which song got you through finals?',
  'New favorite discovered today.',
  'Pure vibes, no skips.',
  'Sharing this with anyone who needs a good mood.',
];
const COMMENTS = ['Love this!', 'Great pick.', 'Adding to my playlist.', 'Not for me, honestly.', 'Same here!', 'Classic.', 'Had this on repeat too.', 'Where do I start with this artist?'];
const REACTION_TYPES = ['dislike', 'like', 'like', 'like', 'very_like', 'very_like'];

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query("DELETE FROM users WHERE username LIKE 'seed\\_%'");
    await client.query('DELETE FROM artists WHERE name = ANY($1)', [CATALOG.map((c) => c[0])]);

    const hash = await bcrypt.hash('password123', 10);
    const userIds = [];
    for (const [i, [username, display, bio]] of USERS.entries()) {
      const { rows } = await client.query(
        `INSERT INTO users (username, email, password_hash, display_name, bio, avatar_url, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, now() - make_interval(months => $7)) RETURNING id`,
        [
          username,
          `${username}@example.com`,
          hash,
          display,
          bio,
          `https://picsum.photos/seed/${username}/200`,
          i + 1,                       // spread join dates over the past year
        ]
      );
      userIds.push(rows[0].id);
    }

    const songIds = [];
    const genreOf = new Map();          // song id -> genre
    for (const [name, bio, genre, titles] of CATALOG) {
      const a = await client.query('INSERT INTO artists (name, bio) VALUES ($1, $2) RETURNING id', [name, bio]);
      for (const title of titles) {
        const s = await client.query(
          `INSERT INTO songs (artist_id, title, genre, duration_seconds, preview_url, audio_credit)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [
            a.rows[0].id, title, genre, 150 + Math.floor(rand() * 120),
            CLIPS.get(`${name}|${title}`)?.url ?? null,
            CLIPS.get(`${name}|${title}`)?.credit ?? null,
          ]
        );
        songIds.push(s.rows[0].id);
        genreOf.set(s.rows[0].id, genre);
      }
    }

    // Each user follows 2-4 others.
    for (const u of userIds) {
      const others = userIds.filter((x) => x !== u).sort(() => rand() - 0.5).slice(0, 2 + Math.floor(rand() * 3));
      for (const o of others) {
        await client.query('INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2)', [u, o]);
      }
    }

    // 80 posts spread over the last 10 days. A few are "hits" with lots of reactions.
    // Inserted oldest-first so post ids increase with created_at, like real data
    // (the "newest" feed pages by id).
    const postIds = [];
    const ages = Array.from({ length: 80 }, () => Math.floor(rand() * 240)).sort((a, b) => b - a);
    for (const hoursAgo of ages) {
      const songId = pick(songIds);   // every sample post has a song, so every one can play
      const p = await client.query(
        `INSERT INTO posts (author_id, song_id, body, created_at)
         VALUES ($1, $2, $3, now() - make_interval(hours => $4)) RETURNING id`,
        [pick(userIds), songId, pick(BODIES), hoursAgo]
      );
      postIds.push([p.rows[0].id, rand() < 0.15, genreOf.get(songId)]);
    }

    // Every seed user gets at least two posts, so no profile is empty.
    for (const u of userIds) {
      const { rows } = await client.query(
        'SELECT count(*)::int AS n FROM posts WHERE author_id = $1',
        [u]
      );
      for (let i = rows[0].n; i < 2; i++) {
        const songId = pick(songIds);
        const p = await client.query(
          `INSERT INTO posts (author_id, song_id, body, created_at)
           VALUES ($1, $2, $3, now() - make_interval(hours => $4)) RETURNING id`,
          [u, songId, pick(BODIES), 1 + Math.floor(rand() * 120)]
        );
        postIds.push([p.rows[0].id, false, genreOf.get(songId)]);
      }
    }

    // Give the demo account a few follows so the Following feed is not empty on a
    // fresh sign-in. Idempotent, and only touches demo's outgoing follows.
    const demo = await client.query("SELECT id FROM users WHERE username = 'demo'");
    if (demo.rows[0]) {
      for (const target of ['seed_ava', 'seed_priya', 'seed_noah']) {
        const t = await client.query('SELECT id FROM users WHERE username = $1', [target]);
        if (t.rows[0]) {
          await client.query(
            'INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [demo.rows[0].id, t.rows[0].id]
          );
        }
      }
    }

    for (const [postId, isHit, genre] of postIds) {
      for (const [i, u] of userIds.entries()) {
        const isFavourite = genre !== undefined && TASTE[USERS[i][0]] === genre;
        if (rand() >= (isFavourite ? 0.7 : isHit ? 0.8 : 0.2)) continue;
        const type = isFavourite || (isHit && rand() < 0.7) ? 'very_like' : pick(REACTION_TYPES);
        await client.query('INSERT INTO reactions (post_id, user_id, type) VALUES ($1, $2, $3)', [postId, u, type]);
      }
      const commentCount = isHit ? 2 + Math.floor(rand() * 3) : Math.floor(rand() * 2);
      for (let c = 0; c < commentCount; c++) {
        await client.query('INSERT INTO comments (post_id, author_id, body) VALUES ($1, $2, $3)', [postId, pick(userIds), pick(COMMENTS)]);
      }
    }

    await client.query('COMMIT');
    console.log(`seeded ${userIds.length} users, ${songIds.length} songs, ${postIds.length} posts`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('seed failed:', err.message);
  process.exit(1);
});
