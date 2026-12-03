import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, FlatList, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import PostCard from '../components/PostCard';
import { CoverArt } from '../components/CoverArt';
import { request } from '../lib/api';
import { getSession } from '../lib/session';
import { toCardPost } from '../lib/cardPost';
import { usePlayback, togglePlay, formatTime } from '../lib/audio';
import { colors, spacing } from '../theme';

const formatDuration = (seconds) => {
  if (!seconds) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

// A song's page: cover, title, artist (links to the artist page) and every post
// that uses the song.
export function SongScreen({ id, onBack, onPressArtist, onPressAuthor, onPressSong }) {
  const session = getSession();
  const token = session?.token ?? null;

  const [song, setSong] = useState(null);
  const [posts, setPosts] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const latest = useRef(0);   // ignores responses that arrive after a newer request
  const playback = usePlayback(song?.preview_url);

  const load = useCallback(
    async (before = null) => {
      const seq = ++latest.current;
      setLoading(true);
      setError('');
      try {
        const data = await request(`/songs/${id}${before ? `?before=${before}` : ''}`, { token });
        if (seq !== latest.current) return;
        setSong(data.song);
        const incoming = data.posts.map(toCardPost);
        setPosts((prev) => {
          if (!before) return incoming;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...incoming.filter((p) => !seen.has(p.id))];
        });
        setNextBefore(data.next_before ?? null);
      } catch (err) {
        if (seq === latest.current) setError(err.message);
      } finally {
        if (seq === latest.current) setLoading(false);
      }
    },
    [id, token]
  );

  useEffect(() => {
    setSong(null);
    setPosts([]);
    load();
  }, [load]);

  const header = (
    <>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={10} style={styles.back} accessibilityLabel="Back">
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Song</Text>
      </View>

      {song ? (
        <View style={styles.hero}>
          <CoverArt uri={song.cover_url} size={132} />
          <Text style={styles.songTitle}>{song.title}</Text>
          <Pressable
            onPress={() => onPressArtist?.(song.artist.id)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${song.artist.name}`}
          >
            <View style={styles.artistRow}>
              <Text style={styles.artist}>{song.artist.name}</Text>
              {song.artist.is_verified ? (
                <View style={styles.badge} accessibilityLabel="Verified artist">
                  <Text style={styles.badgeText}>✓</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
          <Text style={styles.meta}>
            {[song.album, formatDuration(song.duration_seconds)].filter(Boolean).join(' · ')}
          </Text>

          {song.preview_url ? (
            <View style={styles.player}>
              <Pressable
                onPress={() => togglePlay(song.preview_url)}
                style={styles.playButton}
                accessibilityRole="button"
                accessibilityLabel={playback.status === 'playing' ? 'Pause clip' : 'Play clip'}
              >
                <Text style={styles.playButtonText}>
                  {playback.status === 'playing'
                    ? '❚❚  Pause'
                    : playback.status === 'loading'
                      ? 'Loading…'
                      : playback.status === 'error'
                        ? '▶  Try again'
                        : '▶  Play clip'}
                </Text>
              </Pressable>
              {playback.status !== 'idle' ? (
                <>
                  <View style={styles.bar}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${
                            playback.duration > 0 ? Math.min(playback.position / playback.duration, 1) * 100 : 0
                          }%`,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.meta}>
                    {playback.status === 'error'
                      ? "Couldn't play this clip."
                      : `${formatTime(playback.position)} / ${formatTime(playback.duration)}`}
                  </Text>
                </>
              ) : null}
              {song.audio_credit ? <Text style={styles.credit}>{song.audio_credit}</Text> : null}
            </View>
          ) : null}

          <Text style={styles.section}>Posts with this song</Text>
        </View>
      ) : null}
    </>
  );

  const footer = loading ? (
    <ActivityIndicator color={colors.accent} style={styles.status} />
  ) : error ? (
    <View style={styles.status}>
      <Text style={styles.muted}>{error}</Text>
      <Pressable onPress={() => load(posts.length ? nextBefore : null)} style={styles.retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  ) : nextBefore ? (
    <Pressable onPress={() => load(nextBefore)} style={styles.status}>
      <Text style={styles.more}>Load more</Text>
    </Pressable>
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={posts}
        keyExtractor={(p) => String(p.id)}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            token={token}
            currentUser={session?.user ?? null}
            onPressAuthor={onPressAuthor}
            onPressSong={onPressSong}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          song && !loading && !error ? (
            <Text style={styles.muted}>No posts use this song yet.</Text>
          ) : null
        }
        ListFooterComponent={footer}
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  back: { paddingRight: spacing.md },
  backText: { color: colors.text, fontSize: 30, fontWeight: '700', lineHeight: 30 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  hero: { alignItems: 'center', marginBottom: spacing.lg },
  songTitle: {
    color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center', marginTop: spacing.lg,
  },
  artistRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  artist: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  badge: {
    marginLeft: spacing.sm,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800', lineHeight: 14 },
  meta: { color: colors.muted, fontSize: 13, marginTop: spacing.xs },
  player: { alignSelf: 'stretch', alignItems: 'center', marginTop: spacing.lg },
  playButton: {
    backgroundColor: colors.accent, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 28,
    minWidth: 150, alignItems: 'center',
  },
  playButtonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  bar: {
    alignSelf: 'stretch', height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: spacing.md,
    overflow: 'hidden',
  },
  barFill: { height: 4, backgroundColor: colors.accent },
  credit: { color: colors.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: spacing.md },
  section: {
    color: colors.muted, fontSize: 13, fontWeight: '700', alignSelf: 'flex-start',
    marginTop: spacing.xl,
  },
  muted: { color: colors.muted, fontSize: 14, textAlign: 'center', marginTop: spacing.md },
  status: { alignItems: 'center', paddingVertical: spacing.md },
  more: { color: colors.accent, fontWeight: '600' },
  retry: {
    marginTop: spacing.sm, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 1, borderColor: colors.border,
  },
  retryText: { color: colors.text, fontWeight: '600' },
});
