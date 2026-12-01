-- Music category per song, used by the Recommended feed.

BEGIN;

ALTER TABLE songs ADD COLUMN genre TEXT;
CREATE INDEX songs_genre_idx ON songs (genre);

COMMIT;
