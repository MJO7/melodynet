import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme';
import { API_BASE } from '../config';

const API_BASE_URL = API_BASE;
const SEARCH_TYPES = ['all', 'posts', 'users', 'songs', 'artists'];
const DEBOUNCE_MS = 250;

const TYPE_LABELS = {
  all: 'All',
  posts: 'Posts',
  users: 'Users',
  songs: 'Songs',
  artists: 'Artists',
};

function formatDuration(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) return null;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function ExploreScreen({ onPressUser = null, onPressSong = null, onPressArtist = null }) {
  const [query, setQuery] = useState('');
  const [activeType, setActiveType] = useState('all');

  // Grouped state for activeType === 'all'
  const [groupedResults, setGroupedResults] = useState({
    posts: [],
    users: [],
    songs: [],
    artists: [],
  });
  const [groupedCursors, setGroupedCursors] = useState({
    posts: null,
    users: null,
    songs: null,
    artists: null,
  });

  // Single-type state for activeType !== 'all'
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);

  const [loading, setLoading] = useState(false);
  const [loadingMoreType, setLoadingMoreType] = useState(null);
  const [error, setError] = useState(null);

  const requestSeqRef = useRef(0);
  const abortRef = useRef(null);

  const runSearch = useCallback(async ({ q, type, cursor = null, append = false }) => {
    const trimmed = q.trim();
    if (!trimmed) {
      if (abortRef.current) abortRef.current.abort();
      setError(null);
      setLoading(false);
      setGroupedResults({ posts: [], users: [], songs: [], artists: [] });
      setGroupedCursors({ posts: null, users: null, songs: null, artists: null });
      setItems([]);
      setNextCursor(null);
      return;
    }

    if (trimmed.length > 100) {
      setError('Search query must be 100 characters or fewer.');
      return;
    }

    const seq = ++requestSeqRef.current;
    if (!append && abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    if (!append) {
      abortRef.current = controller;
    }

    setError(null);
    if (append) {
      setLoadingMoreType(type);
    } else {
      setLoading(true);
    }

    try {
      const params = new URLSearchParams({ q: trimmed });
      if (type !== 'all') {
        params.set('type', type);
      }
      if (cursor) {
        params.set('cursor', String(cursor));
      }

      const res = await fetch(`${API_BASE_URL}/search?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json();

      if (seq !== requestSeqRef.current) return;

      if (!res.ok) {
        setError(data?.error || 'Unable to complete search.');
        return;
      }

      if (type === 'all') {
        setGroupedResults({
          posts: data.posts ?? [],
          users: data.users ?? [],
          songs: data.songs ?? [],
          artists: data.artists ?? [],
        });
        setGroupedCursors({
          posts: data.next_cursor?.posts ?? null,
          users: data.next_cursor?.users ?? null,
          songs: data.next_cursor?.songs ?? null,
          artists: data.next_cursor?.artists ?? null,
        });
      } else if (append) {
        setItems((prev) => [...prev, ...(data.items ?? [])]);
        setNextCursor(data.next_cursor ?? null);
      } else {
        setItems(data.items ?? []);
        setNextCursor(data.next_cursor ?? null);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || seq !== requestSeqRef.current) return;
      setError('Network error while searching. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
        setLoadingMoreType(null);
      }
    }
  }, []);

  // Debounced search whenever query or activeType changes
  useEffect(() => {
    const timer = setTimeout(() => {
      runSearch({ q: query, type: activeType, cursor: null, append: false });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, activeType, runSearch]);

  const handleClear = () => {
    setQuery('');
    setError(null);
  };

  const handleSelectType = (type) => {
    setActiveType(type);
  };

  const handleSeeMoreInGroup = (groupType) => {
    const cursor = groupedCursors[groupType];
    if (!cursor) return;
    setActiveType(groupType);
    runSearch({ q: query, type: groupType, cursor, append: false });
  };

  const handleLoadMoreSingle = () => {
    if (!nextCursor || activeType === 'all' || loadingMoreType) return;
    runSearch({ q: query, type: activeType, cursor: nextCursor, append: true });
  };

  const renderResultItem = (groupType, item) => {
    if (groupType === 'posts') {
      const authorName =
        item.author?.display_name || item.author?.username || item.username || 'Post';
      return (
        <View key={`post-${item.id}`} style={styles.card}>
          <Text style={styles.cardMeta}>{authorName}</Text>
          <Text style={styles.cardBody} numberOfLines={3}>
            {item.body}
          </Text>
        </View>
      );
    }

    if (groupType === 'users') {
      return (
        <TouchableOpacity
          key={`user-${item.id}`}
          style={styles.card}
          onPress={() => onPressUser?.(item.username)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.display_name || item.username}'s profile`}
        >
          <Text style={styles.cardTitle}>{item.display_name || item.username}</Text>
          <Text style={styles.cardMeta}>@{item.username}</Text>
          {item.bio ? (
            <Text style={styles.cardBody} numberOfLines={2}>
              {item.bio}
            </Text>
          ) : null}
        </TouchableOpacity>
      );
    }

    if (groupType === 'songs') {
      const duration = formatDuration(item.duration_seconds);
      return (
        <TouchableOpacity
          key={`song-${item.id}`}
          style={styles.card}
          onPress={() => onPressSong?.(item.id)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.title}`}
        >
          <Text style={styles.cardTitle}>{item.title}</Text>
          <Text style={styles.cardMeta}>
            {item.artist?.name || 'Unknown artist'}
            {item.album ? ` · ${item.album}` : ''}
            {duration ? ` · ${duration}` : ''}
          </Text>
        </TouchableOpacity>
      );
    }

    return (
      <TouchableOpacity
        key={`artist-${item.id}`}
        style={styles.card}
        onPress={() => onPressArtist?.(item.id)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.name}`}
      >
        <Text style={styles.cardTitle}>{item.name}</Text>
        {item.bio ? (
          <Text style={styles.cardBody} numberOfLines={2}>
            {item.bio}
          </Text>
        ) : null}
      </TouchableOpacity>
    );
  };

  const renderGroupedSections = () => {
    const groupOrder = ['posts', 'users', 'songs', 'artists'];
    const totalCount = groupOrder.reduce(
      (sum, key) => sum + (groupedResults[key]?.length ?? 0),
      0
    );

    if (totalCount === 0) {
      return (
        <View style={styles.centeredState}>
          <Text style={styles.heading}>No matches found</Text>
          <Text style={styles.muted}>Try a different keyword or check another filter.</Text>
        </View>
      );
    }

    return groupOrder.map((groupKey) => {
      const groupItems = groupedResults[groupKey] ?? [];
      if (groupItems.length === 0) return null;
      const hasMore = Boolean(groupedCursors[groupKey]);

      return (
        <View key={groupKey} style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{TYPE_LABELS[groupKey]}</Text>
            {hasMore ? (
              <TouchableOpacity onPress={() => handleSeeMoreInGroup(groupKey)}>
                <Text style={styles.linkText}>See more</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {groupItems.map((item) => renderResultItem(groupKey, item))}
        </View>
      );
    });
  };

  const renderSingleTypeList = () => {
    if (items.length === 0) {
      return (
        <View style={styles.centeredState}>
          <Text style={styles.heading}>No {TYPE_LABELS[activeType].toLowerCase()} found</Text>
          <Text style={styles.muted}>Try adjusting your search query.</Text>
        </View>
      );
    }

    return (
      <View style={styles.section}>
        {items.map((item) => renderResultItem(activeType, item))}
        {nextCursor ? (
          <TouchableOpacity
            style={styles.loadMoreButton}
            onPress={handleLoadMoreSingle}
            disabled={loadingMoreType === activeType}
          >
            {loadingMoreType === activeType ? (
              <ActivityIndicator size="small" color={colors.text} />
            ) : (
              <Text style={styles.loadMoreText}>Load more {TYPE_LABELS[activeType].toLowerCase()}</Text>
            )}
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const hasQuery = query.trim().length > 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Explore</Text>
        <View style={styles.searchBox}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() =>
              runSearch({ q: query, type: activeType, cursor: null, append: false })
            }
            placeholder="Search posts, users, songs, artists..."
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="never"
          />
          {query.length > 0 ? (
            <TouchableOpacity
              onPress={handleClear}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Clear search"
            >
              <Text style={styles.clearButton}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {SEARCH_TYPES.map((type) => {
            const selected = activeType === type;
            return (
              <TouchableOpacity
                key={type}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() => handleSelectType(type)}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {TYPE_LABELS[type]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {!hasQuery ? (
        <View style={styles.body}>
          <Text style={styles.heading}>Search MelodyNet</Text>
          <Text style={styles.muted}>
            Find posts, people, songs and artists. Feeds are on the Home tab.
          </Text>
        </View>
      ) : loading ? (
        <View style={styles.centeredState}>
          <ActivityIndicator size="small" color={colors.text} />
        </View>
      ) : (
        <ScrollView
          style={styles.resultsScroll}
          contentContainerStyle={styles.resultsContent}
          keyboardShouldPersistTaps="handled"
        >
          {activeType === 'all' ? renderGroupedSections() : renderSingleTypeList()}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: spacing.sm },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface || colors.bg,
    borderWidth: 1,
    borderColor: colors.border || colors.muted,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    height: 42,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    paddingVertical: 0,
  },
  clearButton: {
    color: colors.muted,
    fontSize: 14,
    paddingLeft: spacing.sm,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border || colors.muted,
  },
  chipSelected: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  chipText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: colors.bg,
  },
  errorBanner: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    padding: spacing.sm,
    borderRadius: 8,
    backgroundColor: 'rgba(220, 38, 38, 0.12)',
  },
  errorText: {
    color: '#dc2626',
    fontSize: 13,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  centeredState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xl,
  },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  muted: {
    color: colors.muted,
    textAlign: 'center',
    marginTop: spacing.sm,
    lineHeight: 20,
  },
  resultsScroll: {
    flex: 1,
  },
  resultsContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  section: {
    marginTop: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  linkText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  card: {
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border || colors.muted,
    backgroundColor: colors.surface || colors.bg,
    marginBottom: spacing.sm,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  cardMeta: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  cardBody: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 19,
    marginTop: 6,
  },
  loadMoreButton: {
    marginTop: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border || colors.muted,
    alignItems: 'center',
  },
  loadMoreText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
});