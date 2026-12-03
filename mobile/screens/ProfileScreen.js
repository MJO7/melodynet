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

// Loads a profile from GET /users/:username and /users/:username/posts.
// `username` opens someone else's profile; without it, the signed-in user's own.
export function ProfileScreen({
  signedIn = false,
  onSignIn,
  username: viewedUsername = null,
  onBack = null,
  onPressAuthor = null,
  onOpenList = null,
  onLogout = null,
  onPressSong = null,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const session = getSession();
  const token = session?.token ?? null;
  const ownUsername = session?.user?.username ?? null;
  const username = viewedUsername || ownUsername;
  const isOwnProfile = !viewedUsername || viewedUsername === ownUsername;

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [loading, setLoading] = useState(Boolean(username));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState('');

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
        setFollowing(Boolean(profileRes.user.is_following));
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
    setProfile(null);
    setPosts([]);
    setNextBefore(null);
    setFollowError('');
    load();
  }, [username, load]);

  // Follow/unfollow with an optimistic label and follower count; both roll back
  // if the request fails. Signed out, the button opens the auth screen instead.
  const toggleFollow = async () => {
    if (isOwnProfile || followBusy) return;
    if (!token) {
      onSignIn?.();
      return;
    }

    const next = !following;
    const previous = { following, count: profile?.follower_count ?? 0 };

    setFollowing(next);
    setFollowError('');
    setProfile((p) =>
      p ? { ...p, follower_count: Math.max(0, (p.follower_count ?? 0) + (next ? 1 : -1)) } : p
    );
    setFollowBusy(true);

    try {
      await request(`/users/${username}/follow`, { method: next ? 'POST' : 'DELETE', token });
    } catch (err) {
      setFollowing(previous.following);
      setProfile((p) => (p ? { ...p, follower_count: previous.count } : p));
      setFollowError(
        err.status === 401
          ? 'Your session expired — sign in again'
          : err.message || 'Could not update follow'
      );
    } finally {
      setFollowBusy(false);
    }
  };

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
        <View style={[styles.header, styles.headerPadded]}>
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
        <View style={[styles.header, styles.headerPadded]}>
          <View style={styles.headerLeft}>
            {onBack ? (
              <Pressable onPress={onBack} hitSlop={10} style={styles.back}>
                <Text style={styles.backText}>‹</Text>
              </Pressable>
            ) : null}
            <Text style={styles.title}>Profile</Text>
          </View>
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
        <View style={[styles.header, styles.headerPadded]}>
          <View style={styles.headerLeft}>
            {onBack ? (
              <Pressable onPress={onBack} hitSlop={10} style={styles.back}>
                <Text style={styles.backText}>‹</Text>
              </Pressable>
            ) : null}
            <Text style={styles.title}>Profile</Text>
          </View>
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
          <PostCard
            post={item}
            token={token}
            currentUser={session?.user ?? null}
            onPressAuthor={onPressAuthor}
            onPressSong={onPressSong}
          />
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
              <View style={styles.headerLeft}>
                {onBack ? (
                  <Pressable onPress={onBack} hitSlop={10} style={styles.back}>
                    <Text style={styles.backText}>‹</Text>
                  </Pressable>
                ) : null}
                <Text style={styles.title}>
                  {isOwnProfile ? 'Profile' : `@${profile.username}`}
                </Text>
              </View>
              {isOwnProfile ? (
                <Pressable
                  style={styles.moreButton}
                  onPress={() => setMenuOpen((open) => !open)}
                  accessibilityRole="button"
                  accessibilityLabel="Profile options"
                >
                  <Text style={styles.more}>•••</Text>
                </Pressable>
              ) : null}
            </View>

            {isOwnProfile && menuOpen ? (
              <View style={styles.menu}>
                <Pressable
                  onPress={() => {
                    setMenuOpen(false);
                    onLogout?.();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Log out"
                >
                  <Text style={styles.menuItem}>Log out</Text>
                </Pressable>
              </View>
            ) : null}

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
                {stats.map(([value, label]) => {
                  const kind =
                    label === 'Followers' ? 'followers' : label === 'Following' ? 'following' : null;
                  const body = (
                    <>
                      <Text style={styles.statValue}>{value}</Text>
                      <Text style={styles.statLabel}>{label}</Text>
                    </>
                  );
                  return kind ? (
                    <Pressable
                      key={label}
                      style={styles.stat}
                      onPress={() => onOpenList?.(kind)}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${label.toLowerCase()}`}
                    >
                      {body}
                    </Pressable>
                  ) : (
                    <View key={label} style={styles.stat}>
                      {body}
                    </View>
                  );
                })}
              </View>

              {isOwnProfile ? null : (
                <Pressable
                  onPress={toggleFollow}
                  disabled={followBusy}
                  accessibilityRole="button"
                  style={[
                    styles.followButton,
                    following && styles.followingButton,
                    followBusy && styles.followBusy,
                  ]}
                >
                  <Text style={[styles.followText, following && styles.followingText]}>
                    {!token ? 'Sign in to follow' : following ? 'Following' : 'Follow'}
                  </Text>
                </Pressable>
              )}

              {followError ? <Text style={styles.error}>{followError}</Text> : null}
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
  headerPadded: { paddingHorizontal: spacing.lg },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  back: { paddingRight: spacing.sm, paddingVertical: 4 },
  backText: { color: colors.text, fontSize: 30, lineHeight: 32, fontWeight: '600' },
  moreButton: { padding: 8 },
  menu: {
    alignSelf: 'flex-end',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  menuItem: { color: colors.text, fontSize: 15, fontWeight: '600', paddingVertical: 10, paddingHorizontal: 18 },
  more: { color: colors.text, fontSize: 20, fontWeight: '800' },

  followButton: {
    width: '100%',
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  followingButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  followBusy: { opacity: 0.6 },
  followText: { color: '#fff', fontWeight: '800' },
  followingText: { color: colors.text },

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
