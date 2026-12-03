-- A short audio clip for each song, played from the post cards and the song page.
--   preview_url  path (e.g. /media/audio/midnight-drive.m4a) or full http(s) URL
--   audio_credit who made the clip and its license, shown on the song page
-- Posts without their own audio link play their song's clip (see routes/posts.js).

BEGIN;

ALTER TABLE songs ADD COLUMN preview_url TEXT;
ALTER TABLE songs ADD COLUMN audio_credit TEXT;

COMMIT;
