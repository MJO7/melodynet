const express = require('express');
const pool = require('../db');
const { optionalAuth } = require('../middleware/auth');
const { parsePaging } = require('../lib/util');
const { POST_SELECT } = require('./posts');

const router = express.Router();

// Engagement score per post: very_like = 3, like = 1, dislike = -1, each comment = 2.
const TRENDING_CTE = `
  WITH scored AS (
    SELECT p.id,
           COALESCE((SELECT sum(CASE type WHEN 'very_like' THEN 3 WHEN 'like' THEN 1 ELSE -1 END)
                       FROM reactions WHERE post_id = p.id), 0)
           + 2 * (SELECT count(*) FROM comments WHERE post_id = p.id) AS score,
           extract(epoch FROM now() - p.created_at) / 3600 AS age_hours
      FROM posts p
     WHERE p.created_at > now() - interval '14 days'
  )`;

// Recommended: ranks recent posts the viewer hasn't written or reacted to.
// $1 = viewer id. Signals and weights:
//   genre taste   x3    net reactions to this genre, relative to the viewer's
//                       strongest genre (-1..1)
//   artist taste  x2    same, for this artist (-1..1)
//   followed      x1.5  the author is someone the viewer follows
//   friends       x1.5  how followed users reacted to this post (-1..1)
//   popularity    x0.5  positive reactions from anyone (0..1)
//   recency       x1    1 for a new post, 0.5 after three days
// With no history, the taste signals are 0 and the rest decide the order.
const WEIGHT = "CASE r.type WHEN 'very_like' THEN 2 WHEN 'like' THEN 1 ELSE -2 END";
const RECOMMENDED_CTE = `
  WITH mine AS (
    SELECT s.genre, s.artist_id, ${WEIGHT} AS w
      FROM reactions r
      JOIN posts p ON p.id = r.post_id
      JOIN songs s ON s.id = p.song_id
     WHERE r.user_id = $1
  ),
  genre_pref AS (
    SELECT genre, sum(w)::float / NULLIF(max(abs(sum(w))) OVER (), 0) AS pref
      FROM mine WHERE genre IS NOT NULL GROUP BY genre
  ),
  artist_pref AS (
    SELECT artist_id, sum(w)::float / NULLIF(max(abs(sum(w))) OVER (), 0) AS pref
      FROM mine GROUP BY artist_id
  ),
  followed AS (
    SELECT followee_id AS id FROM follows WHERE follower_id = $1
  ),
  scored AS (
    SELECT p.id,
           3 * COALESCE(gp.pref, 0)
         + 2 * COALESCE(ap.pref, 0)
         + 1.5 * (p.author_id IN (SELECT id FROM followed))::int
         + 1.5 * GREATEST(-1, LEAST(1, COALESCE(
                   (SELECT sum(${WEIGHT}) FROM reactions r
                     WHERE r.post_id = p.id AND r.user_id IN (SELECT id FROM followed)), 0) / 3.0))
         + 0.5 * LEAST(1, (SELECT count(*) FROM reactions r
                            WHERE r.post_id = p.id AND r.type <> 'dislike') / 5.0)
         + 1 / (1 + extract(epoch FROM now() - p.created_at) / 259200) AS score
      FROM posts p
      LEFT JOIN songs s ON s.id = p.song_id
      LEFT JOIN genre_pref gp ON gp.genre = s.genre
      LEFT JOIN artist_pref ap ON ap.artist_id = s.artist_id
     WHERE p.created_at > now() - interval '30 days'
       AND p.author_id <> $1
       AND NOT EXISTS (SELECT 1 FROM reactions r WHERE r.post_id = p.id AND r.user_id = $1)
  )`;

const SORTS = ['newest', 'trending', 'following', 'recommended'];
const SIGNED_IN_SORTS = ['following', 'recommended'];

// GET /explore?sort=newest|trending|following|recommended&limit=&before=&offset=
//   newest    - all posts, newest first; page with `before` (post-id cursor)
//   trending  - engagement score decayed by age; page with `offset`
//   following - newest posts from people you follow (requires sign-in)
//   recommended - ranked for the viewer (requires sign-in); page with `offset`
// Responses: { posts, next_before } for newest/following,
//            { posts, next_offset } for trending/recommended.
router.get('/explore', optionalAuth, async (req, res) => {
  const sort = req.query.sort == null ? 'newest' : req.query.sort;
  if (!SORTS.includes(sort)) return res.status(400).json({ error: `sort must be one of ${SORTS.join(', ')}` });
  if (SIGNED_IN_SORTS.includes(sort) && !req.user) {
    return res.status(401).json({ error: 'authentication required' });
  }

  const { limit, before } = parsePaging(req.query);
  const viewer = req.user?.id ?? null;

  if (sort === 'newest') {
    const { rows } = await pool.query(
      `${POST_SELECT}
        WHERE ($2::bigint IS NULL OR p.id < $2)
        ORDER BY p.id DESC LIMIT $3`,
      [viewer, before, limit]
    );
    return res.json({ posts: rows, next_before: rows.length === limit ? rows[rows.length - 1].id : null });
  }

  if (sort === 'following') {
    const { rows } = await pool.query(
      `${POST_SELECT}
        WHERE p.author_id IN (SELECT followee_id FROM follows WHERE follower_id = $1)
          AND ($2::bigint IS NULL OR p.id < $2)
        ORDER BY p.id DESC LIMIT $3`,
      [viewer, before, limit]
    );
    return res.json({ posts: rows, next_before: rows.length === limit ? rows[rows.length - 1].id : null });
  }

  // trending and recommended are ranked, so they page by offset
  const offset = Math.min(Math.max(parseInt(req.query.offset, 10) || 0, 0), 1000);
  const ranked =
    sort === 'trending'
      ? `${TRENDING_CTE}
         ${POST_SELECT}
           JOIN scored sc ON sc.id = p.id
          WHERE sc.score > 0
          ORDER BY sc.score / power(sc.age_hours + 2, 1.5) DESC, p.id DESC`
      : `${RECOMMENDED_CTE}
         ${POST_SELECT}
           JOIN scored sc ON sc.id = p.id
          ORDER BY sc.score DESC, p.id DESC`;
  const { rows } = await pool.query(`${ranked} LIMIT $2 OFFSET $3`, [viewer, limit, offset]);
  res.json({ posts: rows, next_offset: rows.length === limit ? offset + limit : null });
});

module.exports = router;
