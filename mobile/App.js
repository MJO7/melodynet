import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from './screens/HomeScreen';
import { ExploreScreen } from './screens/ExploreScreen';
import { ConcertScreen } from './screens/ConcertScreen';
import { AuthScreen } from './screens/AuthScreen';
import { PostScreen } from './screens/PostScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { UserListScreen } from './screens/UserListScreen';
import { SongScreen } from './screens/SongScreen';
import { ArtistScreen } from './screens/ArtistScreen';
import {
  getSession,
  saveSession,
  clearSession,
  loadSession,
  onSessionExpired,
} from './lib/session';
import { stopPlayback } from './lib/audio';
import { colors, spacing } from './theme';

// Bottom navigation.
const TABS = [
  { key: 'home', label: 'Home', icon: '⌂' },
  { key: 'explore', label: 'Explore', icon: '⌕' },
  { key: 'concerts', label: 'Concerts', icon: '♫' },
  { key: 'post', label: 'Post', icon: '＋' },
  { key: 'profile', label: 'Profile', icon: '☻' },
];

export default function App() {
  const [tab, setTab] = useState('home');
  const [session, setSession] = useState(getSession());
  // False until the saved sign-in (if any) has been restored and checked.
  const [ready, setReady] = useState(false);
  // Song and artist pages stack on top of whatever is showing, so back returns to it
  // (including song -> artist -> song).
  const [detail, setDetail] = useState([]);
  // Shown when the saved sign-in stops working while the app is open.
  const [notice, setNotice] = useState('');
  const [showAuth, setShowAuth] = useState(false);
  // Set when viewing someone else's profile; their screen covers the tab bar.
  const [viewedUsername, setViewedUsername] = useState(null);
  // Set when a profile's Followers/Following count is tapped.
  const [viewedList, setViewedList] = useState(null);

  useEffect(() => {
    let alive = true;

    loadSession().then((restored) => {
      if (!alive) return;
      setSession(restored);
      setReady(true);
    });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () =>
      onSessionExpired(() => {
        setSession(null);
        setNotice('Your session expired. Please sign in again.');
      }),
    []
  );

  const signedIn = Boolean(session);

  // A clip should not keep playing after you move to another tab, page or screen.
  useEffect(() => {
    stopPlayback();
  }, [tab, detail.length, viewedUsername, viewedList, showAuth]);

  const openSong = (id) =>
    setDetail((stack) => [...stack, { kind: 'song', id: String(id) }]);

  const openArtist = (id) =>
    setDetail((stack) => [...stack, { kind: 'artist', id: String(id) }]);

  const closeDetail = () => setDetail((stack) => stack.slice(0, -1));

  function handleLogin(next) {
    saveSession(next);
    setSession(next);
    setNotice('');
    setShowAuth(false);
  }

  function handleLogout() {
    clearSession();
    setSession(null);
    setDetail([]);
    setViewedUsername(null);
    setViewedList(null);
    setTab('home');
  }

  function openProfile(username) {
    if (!username) return;

    setDetail([]);

    if (session?.user?.username === username) {
      setViewedUsername(null);
      setTab('profile');
      return;
    }

    setViewedUsername(username);
  }

  // Followers/following of whoever's profile is on screen.
  function openList(kind) {
    const name = viewedUsername || session?.user?.username;
    if (!name) return;

    setDetail([]);
    setViewedList({ username: name, kind });
  }

  if (!ready) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <View style={styles.placeholder}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </SafeAreaProvider>
    );
  }

  // Signing in is optional: the feed is public, so auth covers the app only while
  // the user is actually authenticating.
  if (showAuth) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <AuthScreen
          onLogin={handleLogin}
          onCancel={() => setShowAuth(false)}
        />
      </SafeAreaProvider>
    );
  }

  const top = detail[detail.length - 1];

  const detailScreen = !top ? null : top.kind === 'song' ? (
    <SongScreen
      key={`song-${top.id}`}
      id={top.id}
      onBack={closeDetail}
      onPressArtist={openArtist}
      onPressAuthor={openProfile}
      onPressSong={openSong}
    />
  ) : (
    <ArtistScreen
      key={`artist-${top.id}`}
      id={top.id}
      onBack={closeDetail}
      onPressSong={openSong}
    />
  );

  // Opened from a profile or follower list: those screens replace the whole app.
  if (detailScreen && (viewedList || viewedUsername)) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        {detailScreen}
      </SafeAreaProvider>
    );
  }

  if (viewedList) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <UserListScreen
          username={viewedList.username}
          kind={viewedList.kind}
          onBack={() => setViewedList(null)}
          onPressUser={(name) => {
            setViewedList(null);
            openProfile(name);
          }}
        />
      </SafeAreaProvider>
    );
  }

  if (viewedUsername) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <ProfileScreen
          username={viewedUsername}
          onBack={() => setViewedUsername(null)}
          onPressAuthor={openProfile}
          onPressSong={openSong}
          onSignIn={() => setShowAuth(true)}
          onOpenList={openList}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />

      {/* The page underneath stays mounted (just hidden) while a song or artist page is
          open, so Back returns to the same search results and feed position. */}
      {detailScreen ? (
        <View style={styles.root}>{detailScreen}</View>
      ) : null}

      <View style={[styles.root, detailScreen ? styles.hidden : null]}>
        <View style={styles.content}>
          {tab === 'home' ? (
            <HomeScreen
              signedIn={signedIn}
              onSignIn={() => setShowAuth(true)}
              onPressAuthor={openProfile}
              onPressSong={openSong}
            />
          ) : tab === 'profile' ? (
            <ProfileScreen
              signedIn={signedIn}
              onSignIn={() => setShowAuth(true)}
              onPressAuthor={openProfile}
              onOpenList={openList}
              onLogout={handleLogout}
              onPressSong={openSong}
            />
          ) : tab === 'explore' ? (
            <ExploreScreen
              onPressUser={openProfile}
              onPressSong={openSong}
              onPressArtist={openArtist}
            />
          ) : tab === 'concerts' ? (
            <ConcertScreen />
          ) : tab === 'post' ? (
            <PostScreen
              signedIn={signedIn}
              onSignIn={() => setShowAuth(true)}
              onPosted={() => setTab('home')}
            />
          ) : (
            <View style={styles.placeholder}>
              <Text style={styles.placeholderText}>Coming soon</Text>
            </View>
          )}
        </View>

        {notice ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{notice}</Text>

            <Pressable
              onPress={() => setShowAuth(true)}
              accessibilityRole="button"
            >
              <Text style={styles.noticeAction}>Sign in</Text>
            </Pressable>

            <Pressable
              onPress={() => setNotice('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
            >
              <Text style={styles.noticeClose}>✕</Text>
            </Pressable>
          </View>
        ) : null}

        <SafeAreaView edges={['bottom']} style={styles.bar}>
          <View style={styles.barRow}>
            {TABS.map((t) => (
              <Pressable
                key={t.key}
                style={styles.barItem}
                onPress={() => setTab(t.key)}
              >
                <Text
                  style={[
                    styles.barIcon,
                    tab === t.key && styles.barActive,
                  ]}
                >
                  {t.icon}
                </Text>

                <Text
                  style={[
                    styles.barLabel,
                    tab === t.key && styles.barActive,
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flex: 1,
  },
  hidden: {
    display: 'none',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accentSoft,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  noticeText: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
  },
  noticeAction: {
    color: colors.accent,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: spacing.md,
  },
  noticeClose: {
    color: colors.muted,
    fontSize: 14,
    marginLeft: spacing.md,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: colors.muted,
    fontSize: 16,
  },
  bar: {
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  barRow: {
    flexDirection: 'row',
    paddingVertical: spacing.sm,
  },
  barItem: {
    flex: 1,
    alignItems: 'center',
  },
  barIcon: {
    color: colors.muted,
    fontSize: 20,
  },
  barLabel: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  barActive: {
    color: colors.accent,
  },
});