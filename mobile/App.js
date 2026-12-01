import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from './screens/HomeScreen';
import { ExploreScreen } from './screens/ExploreScreen';
import { AuthScreen } from './screens/AuthScreen';
import { PostScreen } from './screens/PostScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { UserListScreen } from './screens/UserListScreen';
import { getSession, saveSession, clearSession } from './lib/session';
import { colors, spacing } from './theme';

// Bottom navigation.
const TABS = [
  { key: 'home', label: 'Home', icon: '⌂' },
  { key: 'explore', label: 'Explore', icon: '⌕' },
  { key: 'post', label: 'Post', icon: '＋' },
  { key: 'profile', label: 'Profile', icon: '☻' },
];

export default function App() {
  const [tab, setTab] = useState('home');
  const [session, setSession] = useState(getSession());
  const [showAuth, setShowAuth] = useState(false);
  // Set when viewing someone else's profile; their screen covers the tab bar.
  const [viewedUsername, setViewedUsername] = useState(null);
  // Set when a profile's Followers/Following count is tapped.
  const [viewedList, setViewedList] = useState(null);

  const signedIn = Boolean(session);

  function handleLogin(next) {
    saveSession(next);
    setSession(next);
    setShowAuth(false);
  }

  function handleLogout() {
    clearSession();
    setSession(null);
    setViewedUsername(null);
    setViewedList(null);
    setTab('home');
  }

  function openProfile(username) {
    if (!username) return;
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
    setViewedList({ username: name, kind });
  }

  // Signing in is optional: the feed is public, so auth covers the app only while
  // the user is actually authenticating.
  if (showAuth) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <AuthScreen onLogin={handleLogin} onCancel={() => setShowAuth(false)} />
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
          onSignIn={() => setShowAuth(true)}
          onOpenList={openList}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={styles.root}>
        <View style={styles.content}>
          {tab === 'home' ? (
            <HomeScreen
              signedIn={signedIn}
              onSignIn={() => setShowAuth(true)}
              onPressAuthor={openProfile}
            />
          ) : tab === 'profile' ? (
            <ProfileScreen
              signedIn={signedIn}
              onSignIn={() => setShowAuth(true)}
              onPressAuthor={openProfile}
              onOpenList={openList}
              onLogout={handleLogout}
            />
          ) : tab === 'explore' ? (
            <ExploreScreen onPressUser={openProfile} />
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

        <SafeAreaView edges={['bottom']} style={styles.bar}>
          <View style={styles.barRow}>
            {TABS.map((t) => (
              <Pressable key={t.key} style={styles.barItem} onPress={() => setTab(t.key)}>
                <Text style={[styles.barIcon, tab === t.key && styles.barActive]}>{t.icon}</Text>
                <Text style={[styles.barLabel, tab === t.key && styles.barActive]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  placeholderText: { color: colors.muted, fontSize: 16 },
  bar: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  barRow: { flexDirection: 'row', paddingVertical: spacing.sm },
  barItem: { flex: 1, alignItems: 'center' },
  barIcon: { color: colors.muted, fontSize: 20 },
  barLabel: { color: colors.muted, fontSize: 11, marginTop: 2 },
  barActive: { color: colors.accent },
});
