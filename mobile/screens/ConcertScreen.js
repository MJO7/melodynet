import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View, Text, TextInput, Pressable, FlatList, StyleSheet, Linking, Alert, Platform,
} from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme';

/* Demo data. Replace with your API. `popularity` = fans interested/attending,
   `url` = the official concert or venue page. */
const CONCERTS = [
  { id: '1', artist: 'The Weeknd', venue: 'Kia Forum', city: 'Inglewood, CA', date: '2026-12-12', lat: 33.9583, lng: -118.3417, popularity: 48200, url: 'https://www.fabulousforum.com' },
  { id: '2', artist: 'Billie Eilish', venue: 'Crypto.com Arena', city: 'Los Angeles, CA', date: '2026-12-15', lat: 34.043, lng: -118.2673, popularity: 61500, url: 'https://www.cryptoarena.com' },
  { id: '3', artist: 'Tyler, The Creator', venue: 'Hollywood Bowl', city: 'Los Angeles, CA', date: '2026-12-19', lat: 34.1122, lng: -118.3391, popularity: 39800, url: 'https://www.hollywoodbowl.com' },
  { id: '4', artist: 'Sabrina Carpenter', venue: 'Kia Forum', city: 'Inglewood, CA', date: '2026-12-22', lat: 33.9583, lng: -118.3417, popularity: 55100, url: 'https://www.fabulousforum.com' },
  { id: '5', artist: 'Local Natives', venue: 'The Wiltern', city: 'Los Angeles, CA', date: '2026-12-05', lat: 34.0617, lng: -118.3089, popularity: 8700, url: 'https://www.wiltern.com' },
];

const DEFAULT_CENTER = { latitude: 34.0522, longitude: -118.2437 }; // Los Angeles
const FILTERS = [
  { key: 'nearest', label: 'Nearest' },
  { key: 'earliest', label: 'Earliest' },
  { key: 'popular', label: 'Popular' },
];

const parse = (d) => new Date(`${d}T12:00:00`);
const fmtDate = (d) => parse(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const fmtCount = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

function miles(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

async function openSite(url) {
  try {
    if (Platform.OS === 'web') window.open(url, '_blank', 'noopener,noreferrer');
    else await Linking.openURL(url);
  } catch {
    const msg = 'Unable to open the official concert website.';
    if (Platform.OS === 'web') window.alert(msg);
    else Alert.alert('Could Not Open Link', msg);
  }
}

export function ConcertScreen() {
  const [user, setUser] = useState(null);
  const [locStatus, setLocStatus] = useState('loading'); // loading | ready | denied | error
  const [filter, setFilter] = useState('earliest');
  const [search, setSearch] = useState('');

  const locate = useCallback(async () => {
    setLocStatus('loading');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return setLocStatus('denied');
      // Timeout so an ignored browser permission prompt can't hang the spinner.
      const { coords } = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 12000)),
      ]);
      setUser({ latitude: coords.latitude, longitude: coords.longitude });
      setLocStatus('ready');
    } catch {
      setLocStatus('error');
    }
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  const concerts = useMemo(() => {
    const origin = user ?? DEFAULT_CENTER;
    const today = new Date().setHours(0, 0, 0, 0);
    const q = search.trim().toLowerCase();

    const list = CONCERTS
      .filter((c) => parse(c.date) >= today) // hide past concerts
      .map((c) => ({ ...c, distance: miles(origin, { latitude: c.lat, longitude: c.lng }) }))
      .filter((c) => !q || [c.artist, c.venue, c.city, fmtDate(c.date)].join(' ').toLowerCase().includes(q));

    const sorts = {
      nearest: (a, b) => a.distance - b.distance,
      earliest: (a, b) => parse(a.date) - parse(b.date),
      popular: (a, b) => b.popularity - a.popularity,
    };
    return list.sort(sorts[filter]);
  }, [user, search, filter]);

  const needsLocation = filter === 'nearest' && !user && locStatus !== 'loading';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Concerts</Text>
        <Text style={styles.subtitle}>Find live music near you</Text>
      </View>

      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder="Search artist, venue, city, or date"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        clearButtonMode="while-editing"
      />

      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Pressable
            key={f.key}
            onPress={() => setFilter(f.key)}
            style={[styles.chip, filter === f.key && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === f.key }}
          >
            <Text style={[styles.chipText, filter === f.key && styles.chipTextOn]}>{f.label}</Text>
          </Pressable>
        ))}
        <Text style={styles.count}>{concerts.length}</Text>
      </View>

      {needsLocation ? (
        <Pressable onPress={locate}>
          <Text style={styles.note}>
            Location is off, so distances are measured from downtown Los Angeles. Tap to try again.
          </Text>
        </Pressable>
      ) : null}

      <FlatList
        style={styles.flex}
        data={concerts}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={styles.empty}>No concerts found.</Text>}
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => openSite(item.url)}
            accessibilityRole="link"
            accessibilityLabel={`${item.artist} at ${item.venue}. Open official website.`}
          >
            <View style={styles.dateBox}>
              <Text style={styles.month}>
                {parse(item.date).toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}
              </Text>
              <Text style={styles.day}>{parse(item.date).getDate()}</Text>
            </View>

            <View style={styles.flex}>
              <Text style={styles.artist}>{item.artist}</Text>
              <Text style={styles.venue}>{item.venue}</Text>
              <Text style={styles.small}>{item.city}</Text>
              <Text style={styles.small}>
                {fmtDate(item.date)} · {item.distance.toFixed(1)} mi {user ? 'away' : 'from LA'}
              </Text>
              <Text style={styles.small}>★ {fmtCount(item.popularity)} interested</Text>
            </View>

            <Text style={styles.link}>Official site ↗</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: 3 },
  search: {
    color: colors.text, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1,
    borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    marginHorizontal: spacing.lg, marginBottom: spacing.sm,
  },
  filters: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  chipOn: { borderColor: colors.accent },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: colors.accent },
  count: { color: colors.muted, fontSize: 13, marginLeft: 'auto' },
  note: { color: colors.muted, fontSize: 12, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1,
    borderColor: colors.border, borderRadius: 14, padding: spacing.md, marginBottom: spacing.sm,
  },
  dateBox: {
    width: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg,
    borderRadius: 10, paddingVertical: spacing.sm, marginRight: spacing.md,
  },
  month: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  day: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: 2 },
  artist: { color: colors.text, fontSize: 15, fontWeight: '700' },
  venue: { color: colors.text, fontSize: 13, marginTop: 3 },
  small: { color: colors.muted, fontSize: 12, marginTop: 2 },
  link: { color: colors.accent, fontSize: 12, fontWeight: '700', marginLeft: spacing.sm },
  empty: { color: colors.muted, textAlign: 'center', padding: spacing.xl },
});