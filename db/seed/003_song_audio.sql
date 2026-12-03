-- Attaches the audio clips built by tools/audio/build.py to the sample songs.
-- Generated file: rerun that script instead of editing this one.
-- Safe to run repeatedly. Needs db/migrations/004_song_audio.sql, and the sample
-- songs from db/seed/001_artists_songs.sql and/or backend/scripts/seed.js.

UPDATE songs s SET preview_url = '/media/audio/midnight-drive.m4a', audio_credit = '"Ethernight Club" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Midnight Club' AND s.title = 'Midnight Drive';
UPDATE songs s SET preview_url = '/media/audio/neon-rain.m4a', audio_credit = '"Mesmerizing Galaxy" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Midnight Club' AND s.title = 'Neon Rain';
UPDATE songs s SET preview_url = '/media/audio/after-hours.m4a', audio_credit = '"Late Night Radio" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Midnight Club' AND s.title = 'After Hours';
UPDATE songs s SET preview_url = '/media/audio/midnight-static.m4a', audio_credit = '"Brain Dance" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Nova Lane' AND s.title = 'Midnight Static';
UPDATE songs s SET preview_url = '/media/audio/paper-satellites.m4a', audio_credit = '"Newer Wave" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Nova Lane' AND s.title = 'Paper Satellites';
UPDATE songs s SET preview_url = '/media/audio/last-train-home.m4a', audio_credit = '"Limit 70" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Nova Lane' AND s.title = 'Last Train Home';
UPDATE songs s SET preview_url = '/media/audio/weightless.m4a', audio_credit = '"Dreamer" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Weightless Band' AND s.title = 'Weightless';
UPDATE songs s SET preview_url = '/media/audio/float-on-static.m4a', audio_credit = '"Almost Bliss" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Weightless Band' AND s.title = 'Float On Static';
UPDATE songs s SET preview_url = '/media/audio/paper-moons.m4a', audio_credit = '"Life of Riley" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Weightless Band' AND s.title = 'Paper Moons';
UPDATE songs s SET preview_url = '/media/audio/cotton-candy-sky.m4a', audio_credit = '"Glitter Blast" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Pink & White' AND s.title = 'Cotton Candy Sky';
UPDATE songs s SET preview_url = '/media/audio/sugar-rush.m4a', audio_credit = '"Werq" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Pink & White' AND s.title = 'Sugar Rush';
UPDATE songs s SET preview_url = '/media/audio/front-row.m4a', audio_credit = '"Ready Aim Fire" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'The Stage Left' AND s.title = 'Front Row';
UPDATE songs s SET preview_url = '/media/audio/encore.m4a', audio_credit = '"Exhilarate" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'The Stage Left' AND s.title = 'Encore';
UPDATE songs s SET preview_url = '/media/audio/soundcheck.m4a', audio_credit = '"Twisted" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'The Stage Left' AND s.title = 'Soundcheck';
UPDATE songs s SET preview_url = '/media/audio/pine-and-ember.m4a', audio_credit = '"Evening" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Juniper Hollow' AND s.title = 'Pine and Ember';
UPDATE songs s SET preview_url = '/media/audio/slow-river.m4a', audio_credit = '"Morning" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Juniper Hollow' AND s.title = 'Slow River';
UPDATE songs s SET preview_url = '/media/audio/harbor-lights.m4a', audio_credit = '"Angel Share" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'The Quiet Hours' AND s.title = 'Harbor Lights';
UPDATE songs s SET preview_url = '/media/audio/winter-kitchen.m4a', audio_credit = '"Southern Gothic" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'The Quiet Hours' AND s.title = 'Winter Kitchen';
UPDATE songs s SET preview_url = '/media/audio/slow-parade.m4a', audio_credit = '"Still Pickin" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'The Quiet Hours' AND s.title = 'Slow Parade';
UPDATE songs s SET preview_url = '/media/audio/golden-hour.m4a', audio_credit = '"Too Cool" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Kilo Sunrise' AND s.title = 'Golden Hour';
UPDATE songs s SET preview_url = '/media/audio/blue-note-mornings.m4a', audio_credit = '"Study And Relax" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Kilo Sunrise' AND s.title = 'Blue Note Mornings';
UPDATE songs s SET preview_url = '/media/audio/gold-coast-drive.m4a', audio_credit = '"Dubakupado" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Kofi Mensah' AND s.title = 'Gold Coast Drive';
UPDATE songs s SET preview_url = '/media/audio/market-day.m4a', audio_credit = '"Bumba Crossing" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Kofi Mensah' AND s.title = 'Market Day';
UPDATE songs s SET preview_url = '/media/audio/vespers.m4a', audio_credit = '"Night Vigil" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Halcyon Choir' AND s.title = 'Vespers';
UPDATE songs s SET preview_url = '/media/audio/aurelia.m4a', audio_credit = '"Ether Vox" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Shortened and volume-adjusted.'
  FROM artists a WHERE s.artist_id = a.id AND a.name = 'Halcyon Choir' AND s.title = 'Aurelia';
