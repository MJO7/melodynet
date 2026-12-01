import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, FlatList, Pressable, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import PostCard from '../components/PostCard';
import { SignInButton } from '../components/SignInButton';
import { request } from '../lib/api';
import { getSession } from '../lib/session';
import { colors, spacing } from '../theme';

const FEED_TABS = [
  { label: 'Newest', sort: 'newest' },
  { label: 'Trending', sort: 'trending' },
  { label: 'Following', sort: 'following', signedInOnly: true },
  { label: 'For You', sort: 'recommended', signedInOnly: true },
];

const EMPTY_TEXT = {
  newest: 'No posts yet.',
  trending: 'Nothing is trending right now.',
  following: 'Nothing here yet. Follow some people to fill this up.',
  recommended: 'No recommendations yet. React to some posts and check back.',
};

// PostCard expects a display name and the artist as plain text.
const toCardPost = (p) => ({
  ...p,
  author: { ...p.author, display_name: p.author.display_name || p.author.username },
  song: p.song ? { ...p.song, artist: p.song.artist.name } : null,
});

// Home feed, loaded from GET /explore.
export function HomeScreen({ signedIn = false, onSignIn, onPressAuthor = null }) {
  const session = signedIn ? getSession() : null;
  const token = session?.token ?? null;

  const [feedTab, setFeedTab] = useState(FEED_TABS[0]);
  const [posts, setPosts] = useState([]);
  const [nextPage, setNextPage] = useState(null);   // query string for the next page
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const latest = useRef(0);   // ignores responses that arrive after a newer request

  const needsSignIn = Boolean(feedTab.signedInOnly) && !token;

  const load = useCallback(
    async (page = null) => {
      const id = ++latest.current;
      if (feedTab.signedInOnly && !token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const data = await request(`/explore?sort=${feedTab.sort}${page ? `&${page}` : ''}`, { token });
        if (id !== latest.current) return;
        const incoming = data.posts.map(toCardPost);
        setPosts((prev) => {
          if (!page) return incoming;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...incoming.filter((p) => !seen.has(p.id))];
        });
        if (data.next_before != null) setNextPage(`before=${data.next_before}`);
        else if (data.next_offset != null) setNextPage(`offset=${data.next_offset}`);
        else setNextPage(null);
      } catch (err) {
        if (id === latest.current) setError(err.message);
      } finally {
        if (id === latest.current) setLoading(false);
      }
    },
    [feedTab, token]
  );

  useEffect(() => {
    setPosts([]);
    setNextPage(null);
    setError('');
    load();
  }, [load]);

  const empty = needsSignIn ? (
    <View style={styles.status}>
      <Text style={styles.empty}>Sign in to see this feed.</Text>
      <SignInButton onPress={onSignIn} />
    </View>
  ) : loading || error ? null : (
    <Text style={styles.empty}>{EMPTY_TEXT[feedTab.sort]}</Text>
  );

  const footer = loading ? (
    <ActivityIndicator color={colors.accent} style={styles.status} />
  ) : error ? (
    <View style={styles.status}>
      <Text style={styles.empty}>{error}</Text>
      <Pressable onPress={() => load(posts.length ? nextPage : null)} style={styles.tab}>
        <Text style={styles.tabText}>Try again</Text>
      </Pressable>
    </View>
  ) : nextPage ? (
    <Pressable onPress={() => load(nextPage)} style={styles.status}>
      <Text style={styles.more}>Load more</Text>
    </Pressable>
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.logo}>♪ MelodyNet</Text>
        {signedIn ? null : <SignInButton onPress={onSignIn} />}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabs}
      >
        {FEED_TABS.map((t) => (
          <Pressable
            key={t.sort}
            onPress={() => {
              if (t === feedTab) return;
              setPosts([]);
              setFeedTab(t);
            }}
            style={[styles.tab, feedTab === t && styles.tabActive]}
          >
            <Text style={[styles.tabText, feedTab === t && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <FlatList
        data={needsSignIn ? [] : posts}
        keyExtractor={(p) => String(p.id)}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            token={token}
            currentUser={session?.user ?? null}
            onPressAuthor={onPressAuthor}
          />
        )}
        contentContainerStyle={styles.list}
        ListEmptyComponent={empty}
        ListFooterComponent={needsSignIn ? null : footer}
        refreshing={false}
        onRefresh={() => load()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logo: { color: colors.text, fontSize: 22, fontWeight: '800' },
  tabsScroll: { flexGrow: 0, flexShrink: 0, marginBottom: spacing.md },
  tabs: { flexDirection: 'row', paddingHorizontal: spacing.lg },
  tab: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999,
    marginRight: spacing.sm, borderWidth: 1, borderColor: colors.border,
  },
  tabActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { color: colors.muted, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 48, marginBottom: spacing.md },
  status: { alignItems: 'center', paddingVertical: spacing.md },
  more: { color: colors.accent, fontWeight: '600' },
});
