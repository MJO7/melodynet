import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  StyleSheet,
  Linking,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme';

const DEFAULT_CENTER = { latitude: 34.0522, longitude: -118.2437 }; // Los Angeles
const FILTERS = [
  { key: 'nearest', label: 'Nearest' },
  { key: 'earliest', label: 'Earliest' },
  { key: 'popular', label: 'Popular' },
];

// Seatgeek API
import { SEATGEEK_CLIENT_ID } from '../config';

const parse = (d) => new Date(`${d}T12:00:00`);
const fmtDate = (d) =>
  parse(d).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
const fmtCount = (n) =>
  n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n || 0));

function miles(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

function mapEvent(ev) {
  const venue = ev?.venue || {};
  const primary = ev?.performers?.[0] || {};
  const rawDate = ev?.datetime_local || ev?.datetime_utc || '';
  const localDay = String(rawDate).slice(0, 10);
  const lat = Number(venue?.location?.lat);
  const lng = Number(venue?.location?.lon);

  return {
    id: String(ev?.id),
    artist: primary?.name || ev?.short_title || ev?.title || 'Concert',
    venue: venue?.name || 'Venue TBA',
    city:
      venue?.display_location ||
      [venue?.city, venue?.state].filter(Boolean).join(', ') ||
      'Location TBA',
    date: /^\d{4}-\d{2}-\d{2}$/.test(localDay) ? localDay : null,
    lat: Number.isFinite(lat) && venue?.location ? lat : null,
    lng: Number.isFinite(lng) && venue?.location ? lng : null,
    popularity: Math.round(Number(ev?.popularity ?? primary?.score ?? 0) * 100000),
    url: ev?.url || primary?.url || venue?.url || '',
  };
}

async function fetchConcerts({ origin, query, filter, signal }) {
  const cleanClientId = String(SEATGEEK_CLIENT_ID || '').trim();
  if (!cleanClientId) {
    throw new Error('Concerts need a SeatGeek client ID: copy mobile/.env.example to mobile/.env, fill it in, and restart Expo.');
  }

  const lat = Number(origin?.latitude);
  const lon = Number(origin?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('Invalid coordinates for concert search.');
  }

  const params = new URLSearchParams({
    client_id: cleanClientId,
    'taxonomies.name': 'concert',
    lat: String(lat),
    lon: String(lon),
    range: '35mi',
    per_page: '30',
    sort: filter === 'popular' ? 'score.desc' : 'datetime_local.asc',
  });

  const trimmedQuery = query.trim();
  if (trimmedQuery) {
    params.set('q', trimmedQuery);
  }

  const url = `https://api.seatgeek.com/2/events?${params.toString()}`;
  const res = await fetch(url, { signal });

  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.message || body?.error || '';
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(
      detail ? `SeatGeek request failed (${res.status}): ${detail}` : `SeatGeek request failed (${res.status}).`
    );
  }

  const data = await res.json();
  return Array.isArray(data?.events) ? data.events.map(mapEvent).filter((c) => c.date) : [];
}

async function openSite(url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    const msg = 'No official link available for this concert.';
    if (Platform.OS === 'web') window.alert(msg);
    else Alert.alert('Unavailable', msg);
    return;
  }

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
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [rawConcerts, setRawConcerts] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [error, setError] = useState('');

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

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const origin = user ?? DEFAULT_CENTER;

  const loadConcerts = useCallback(
    async (signal) => {
      setLoadingEvents(true);
      setError('');
      try {
        const items = await fetchConcerts({
          origin,
          query: debouncedSearch,
          filter,
          signal,
        });
        setRawConcerts(items);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setRawConcerts([]);
        setError(err instanceof Error ? err.message : 'Unable to load concerts.');
      } finally {
        setLoadingEvents(false);
      }
    },
    [origin, debouncedSearch, filter]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadConcerts(controller.signal);
    return () => controller.abort();
  }, [loadConcerts]);

  const concerts = useMemo(() => {
    const today = new Date().setHours(0, 0, 0, 0);
    const q = search.trim().toLowerCase();

    const list = rawConcerts
      .filter((c) => parse(c.date) >= today)
      .map((c) => ({
        ...c,
        // Venues without coordinates have no distance; they sort last by distance.
        distance: c.lat == null || c.lng == null ? null : miles(origin, { latitude: c.lat, longitude: c.lng }),
      }))
      .filter(
        (c) =>
          !q ||
          [c.artist, c.venue, c.city, fmtDate(c.date)].join(' ').toLowerCase().includes(q)
      );

    const sorts = {
      nearest: (a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity),
      earliest: (a, b) => parse(a.date) - parse(b.date),
      popular: (a, b) => b.popularity - a.popularity,
    };
    return list.sort(sorts[filter]);
  }, [rawConcerts, origin, search, filter]);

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
            <Text style={[styles.chipText, filter === f.key && styles.chipTextOn]}>
              {f.label}
            </Text>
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

      {loadingEvents ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.note}>Loading concerts…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.note}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={() => loadConcerts()}>
            <Text style={styles.link}>Retry</Text>
          </Pressable>
        </View>
      ) : (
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
                  {fmtDate(item.date)}
                  {item.distance == null
                    ? ' · distance unknown'
                    : ` · ${item.distance.toFixed(1)} mi ${user ? 'away' : 'from LA'}`}
                </Text>
                <Text style={styles.small}>★ {fmtCount(item.popularity)} score</Text>
              </View>

              <Text style={styles.link}>Official site ↗</Text>
            </Pressable>
          )}
        />
      )}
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
    color: colors.text,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  filters: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { borderColor: colors.accent },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: colors.accent },
  count: { color: colors.muted, fontSize: 13, marginLeft: 'auto' },
  note: {
    color: colors.muted,
    fontSize: 12,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    textAlign: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  retryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  dateBox: {
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    borderRadius: 10,
    paddingVertical: spacing.sm,
    marginRight: spacing.md,
  },
  month: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  day: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: 2 },
  artist: { color: colors.text, fontSize: 15, fontWeight: '700' },
  venue: { color: colors.text, fontSize: 13, marginTop: 3 },
  small: { color: colors.muted, fontSize: 12, marginTop: 2 },
  link: { color: colors.accent, fontSize: 12, fontWeight: '700', marginLeft: spacing.sm },
  empty: { color: colors.muted, textAlign: 'center', padding: spacing.xl },
});