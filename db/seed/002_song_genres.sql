-- Genres for the artists loaded by 001_artists_songs.sql. Safe to run repeatedly;
-- only fills in songs that have no genre yet.
-- Run after 003_song_genres.sql and 001_artists_songs.sql.

UPDATE songs s
   SET genre = v.genre
  FROM artists a,
       (VALUES ('Nova Lane', 'synthwave'),
               ('The Quiet Hours', 'folk'),
               ('Kofi Mensah', 'afrobeat'),
               ('Halcyon Choir', 'ambient')) AS v(name, genre)
 WHERE s.artist_id = a.id AND a.name = v.name AND s.genre IS NULL;
