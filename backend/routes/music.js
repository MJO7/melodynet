const express = require('express');
const pool = require('../db');
const { optionalAuth } = require('../middleware/auth');
const { parseId, parsePaging } = require('../lib/util');
const { POST_SELECT } = require('./posts');

const router = express.Router();

// Song + its artist, in the same shape posts embed for `song`.
// An artist page is "verified" once more than ten posts reference their songs.
// Derived at read time so it stays correct as posts are added, with no stored flag.
const VERIFIED_POST_THRESHOLD = 10;

const SONG_SELECT = `
  SELECT s.id, s.title, s.album, s.duration_seconds, s.cover_url, s.created_at,
         s.preview_url, s.audio_credit,
         json_build_object('id', a.id::text, 'name', a.name, 'bio', a.bio,
                           'image_url', a.image_url,
                           'is_verified',
                           (SELECT count(*) FROM posts p
                              JOIN songs s2 ON s2.id = p.song_id
                             WHERE s2.artist_id = a.id) > ${VERIFIED_POST_THRESHOLD}) AS artist
    FROM songs s JOIN artists a ON a.id = s.artist_id`;

// GET /songs/:id?limit=&before= -> song, its artist, and recent posts that use it
router.get('/songs/:id', optionalAuth, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'song not found' });

  const { rows } = await pool.query(`${SONG_SELECT} WHERE s.id = $1`, [id]);
  if (!rows[0]) return res.status(404).json({ error: 'song not found' });

  const { limit, before } = parsePaging(req.query);
  const posts = await pool.query(
    `${POST_SELECT}
      WHERE p.song_id = $2 AND ($3::bigint IS NULL OR p.id < $3)
      ORDER BY p.id DESC LIMIT $4`,
    [req.user?.id ?? null, id, before, limit]
  );

  res.json({
    song: rows[0],
    posts: posts.rows,
    next_before: posts.rows.length === limit ? posts.rows[posts.rows.length - 1].id : null,
  });
});

// GET /artists/:id -> artist, the artist's songs, and how many posts use them
router.get('/artists/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'artist not found' });

  const { rows } = await pool.query(
    'SELECT a.id, a.name, a.bio, a.image_url, a.created_at FROM artists a WHERE a.id = $1',
    [id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'artist not found' });

  // One grouped pass over the artist's posts instead of a count subquery per song,
  // so the cost stays flat as the catalogue grows. The artist's own total is the
  // sum of those per-song counts.
  const songs = await pool.query(
    `SELECT s.id, s.title, s.album, s.duration_seconds, s.cover_url,
            COALESCE(c.n, 0)::int AS post_count
       FROM songs s
       LEFT JOIN (
         SELECT p.song_id, count(*) AS n
           FROM posts p
           JOIN songs s2 ON s2.id = p.song_id
          WHERE s2.artist_id = $1
          GROUP BY p.song_id
       ) c ON c.song_id = s.id
      WHERE s.artist_id = $1
      ORDER BY s.id`,
    [id]
  );

  const artist = rows[0];
  artist.post_count = songs.rows.reduce((total, song) => total + song.post_count, 0);
  artist.is_verified = artist.post_count > VERIFIED_POST_THRESHOLD;

  res.json({ artist, songs: songs.rows });
});

module.exports = router;
