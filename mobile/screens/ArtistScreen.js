import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, FlatList, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CoverArt } from '../components/CoverArt';
import { request } from '../lib/api';
import { colors, spacing } from '../theme';

const formatDuration = (seconds) => {
  if (!seconds) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

// An artist's page: photo, bio, post count and their songs (each opens the song page).
export function ArtistScreen({ id, onBack, onPressSong }) {
  const [artist, setArtist] = useState(null);
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const load = useCallback(async () => {
    const seq = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const data = await request(`/artists/${id}`);
      if (seq !== latest.current) return;
      setArtist(data.artist);
      setSongs(data.songs);
    } catch (err) {
      if (seq === latest.current) setError(err.message);
    } finally {
      if (seq === latest.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setArtist(null);
    setSongs([]);
    load();
  }, [load]);

  const header = (
    <>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={10} style={styles.back} accessibilityLabel="Back">
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Artist</Text>
      </View>

      {artist ? (
        <View style={styles.hero}>
          <CoverArt uri={artist.image_url} size={132} round label={artist.name[0].toUpperCase()} />
          <View style={styles.nameRow}>
            <Text style={styles.name}>{artist.name}</Text>
            {artist.is_verified ? (
              <View style={styles.badge} accessibilityLabel="Verified artist">
                <Text style={styles.badgeText}>✓</Text>
              </View>
            ) : null}
          </View>
          {artist.bio ? <Text style={styles.bio}>{artist.bio}</Text> : null}
          <Text style={styles.meta}>
            {artist.post_count} {artist.post_count === 1 ? 'post' : 'posts'} using their songs
          </Text>
          <Text style={styles.section}>Songs</Text>
        </View>
      ) : null}
    </>
  );

  const footer = loading ? (
    <ActivityIndicator color={colors.accent} style={styles.status} />
  ) : error ? (
    <View style={styles.status}>
      <Text style={styles.muted}>{error}</Text>
      <Pressable onPress={load} style={styles.retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={songs}
        keyExtractor={(s) => String(s.id)}
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => onPressSong?.(item.id)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.title}`}
          >
            <CoverArt uri={item.cover_url} size={48} />
            <View style={styles.rowText}>
              <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {[item.album, formatDuration(item.duration_seconds)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          artist && !loading && !error ? <Text style={styles.muted}>No songs yet.</Text> : null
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
  hero: { alignItems: 'center', marginBottom: spacing.sm },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
  },
  name: {
    color: colors.text, fontSize: 24, fontWeight: '800', textAlign: 'center',
  },
  badge: {
    marginLeft: spacing.sm,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800', lineHeight: 16 },
  bio: { color: colors.text, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: spacing.sm },
  meta: { color: colors.muted, fontSize: 13, marginTop: spacing.xs },
  section: {
    color: colors.muted, fontSize: 13, fontWeight: '700', alignSelf: 'flex-start',
    marginTop: spacing.xl,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  rowText: { flex: 1, marginLeft: spacing.md },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  chevron: { color: colors.muted, fontSize: 22, paddingLeft: spacing.sm },
  muted: { color: colors.muted, fontSize: 14, textAlign: 'center', marginTop: spacing.md },
  status: { alignItems: 'center', paddingVertical: spacing.md },
  retry: {
    marginTop: spacing.sm, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 1, borderColor: colors.border,
  },
  retryText: { color: colors.text, fontWeight: '600' },
});
