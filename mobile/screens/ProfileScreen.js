import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import PostCard from '../components/PostCard';
import { SignInButton } from '../components/SignInButton';
import { request } from '../lib/api';
import { getSession } from '../lib/session';
import { colors, spacing } from '../theme';

const PAGE_SIZE = 20;

function joinedLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

// Your own profile, loaded from GET /users/:username and /users/:username/posts.
// Signed out, it explains why there is nothing to show instead of inventing a user.
export function ProfileScreen({ signedIn = false, onSignIn }) {
  const session = getSession();
  const token = session?.token ?? null;
  const username = session?.user?.username ?? null;

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [loading, setLoading] = useState(Boolean(username));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async ({ before = null, replace = true } = {}) => {
      if (!username) return;
      try {
        setError('');
        const qs = before ? `?limit=${PAGE_SIZE}&before=${before}` : `?limit=${PAGE_SIZE}`;
        const [profileRes, postsRes] = await Promise.all([
          request(`/users/${username}`, { token }),
          request(`/users/${username}/posts${qs}`, { token }),
        ]);
        setProfile(profileRes.user);
        setPosts((prev) => (replace ? postsRes.posts : [...prev, ...postsRes.posts]));
        setNextBefore(postsRes.next_before ?? null);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [username, token]
  );

  useEffect(() => {
    if (!username) return;
    setLoading(true);
    load();
  }, [username, load]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const loadMore = () => {
    if (nextBefore && !loading) load({ before: nextBefore, replace: false });
  };

  if (!username) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.header}>
          <Text style={styles.title}>Profile</Text>
          <SignInButton onPress={onSignIn} />
        </View>
        <View style={styles.centered}>
          <Text style={styles.heading}>Sign in to see your profile</Text>
          <Text style={styles.muted}>Your posts, followers and bio live here.</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (loading && !profile) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.header}>
          <Text style={styles.title}>Profile</Text>
        </View>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (error && !profile) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.header}>
          <Text style={styles.title}>Profile</Text>
        </View>
        <View style={styles.centered}>
          <Text style={styles.error}>{error}</Text>
          <Pressable style={styles.retry} onPress={() => { setLoading(true); load(); }}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const displayName = profile.display_name || profile.username;
  const initial = (displayName || '?').charAt(0).toUpperCase();
  const stats = [
    [profile.post_count ?? 0, 'Posts'],
    [profile.follower_count ?? 0, 'Followers'],
    [profile.following_count ?? 0, 'Following'],
  ];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={posts}
        keyExtractor={(p) => String(p.id)}
        renderItem={({ item }) => (
          <PostCard post={item} token={token} currentUser={session?.user ?? null} />
        )}
        contentContainerStyle={styles.list}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />
        }
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <Text style={styles.title}>Profile</Text>
              <Pressable style={styles.moreButton}>
                <Text style={styles.more}>•••</Text>
              </Pressable>
            </View>

            <View style={styles.profile}>
              {profile.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
              ) : (
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initial}</Text>
                </View>
              )}

              <Text style={styles.name}>{displayName}</Text>
              <Text style={styles.username}>@{profile.username}</Text>
              <Text style={styles.bio}>
                {profile.bio || 'No bio yet.'}
              </Text>
              <Text style={styles.joined}>Joined {joinedLabel(profile.created_at)}</Text>

              <View style={styles.stats}>
                {stats.map(([value, label]) => (
                  <View key={label} style={styles.stat}>
                    <Text style={styles.statValue}>{value}</Text>
                    <Text style={styles.statLabel}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.postsHeader}>
              <Text style={styles.postsTitle}>Posts</Text>
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}
          </>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {loading ? 'Loading…' : 'No posts yet.'}
          </Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  moreButton: { padding: 8 },
  more: { color: colors.text, fontSize: 20, fontWeight: '800' },

  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  muted: { color: colors.muted, textAlign: 'center', marginTop: spacing.sm, fontSize: 13 },

  profile: { alignItems: 'center', paddingVertical: spacing.lg },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  avatarText: { color: '#fff', fontSize: 38, fontWeight: '800' },

  name: { color: colors.text, fontSize: 21, fontWeight: '800' },
  username: { color: colors.muted, marginTop: 4 },
  bio: {
    color: colors.text,
    textAlign: 'center',
    lineHeight: 21,
    marginTop: spacing.md,
  },
  joined: { color: colors.muted, fontSize: 12, marginTop: spacing.sm },

  stats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    marginVertical: spacing.lg,
  },
  stat: { alignItems: 'center' },
  statValue: { color: colors.text, fontSize: 19, fontWeight: '800' },
  statLabel: { color: colors.muted, fontSize: 12, marginTop: 4 },

  postsHeader: {
    borderBottomWidth: 1,
    borderColor: colors.border,
    paddingBottom: spacing.sm,
    marginBottom: spacing.md,
  },
  postsTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },

  error: { color: '#FF6B6B', marginTop: spacing.md, textAlign: 'center' },
  retry: {
    marginTop: spacing.lg,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: colors.accent,
  },
  retryText: { color: '#fff', fontWeight: '800' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
