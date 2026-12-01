// Shapes a post from the API for PostCard, which needs a display name to show
// (the API allows null) and the artist as plain text.
export const toCardPost = (p) => ({
  ...p,
  author: { ...p.author, display_name: p.author.display_name || p.author.username },
  song: p.song ? { ...p.song, artist: p.song.artist?.name ?? '' } : null,
});
