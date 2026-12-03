import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { SignInButton } from '../components/SignInButton';
import { request } from '../lib/api';
import { API_BASE } from '../config';
import { getSession } from '../lib/session';
import { colors, spacing } from '../theme';

// Limits mirror POST /posts on the backend.
const MAX_BODY = 2000;
const MAX_URL = 500;
const isHttpUrl = (s) => /^https?:\/\/\S+$/i.test(s);

// Composer: text plus an optional song, image link and audio link.
// Creates the post with POST /posts, then calls onPosted so the app can show it.
export function PostScreen({ signedIn = false, onSignIn, onPosted }) {
  const token = signedIn ? getSession()?.token ?? null : null;

  const [body, setBody] = useState('');
  const [song, setSong] = useState(null);          // { id, title, artist }
  const [songQuery, setSongQuery] = useState('');
  const [songResults, setSongResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [showLinks, setShowLinks] = useState(false);
  const [posting, setPosting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState('');
  const searchSeq = useRef(0);

  // Debounced song search: waits for a pause in typing, ignores stale responses.
  useEffect(() => {
    const q = songQuery.trim();
    const seq = ++searchSeq.current;
    if (!q || song) {
      setSongResults([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const data = await request(`/search?q=${encodeURIComponent(q)}&type=songs&limit=5`);
        if (seq === searchSeq.current) setSongResults(data.items || []);
      } catch {
        if (seq === searchSeq.current) setSongResults([]);
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [songQuery, song]);

  const text = body.trim();
  const image = imageUrl.trim();
  const audio = audioUrl.trim();
  const hasContent = Boolean(text || image || audio);

  function validate() {
    if (!hasContent) return 'Write something, or add an image or audio link.';
    if (text.length > MAX_BODY) return `Posts can be up to ${MAX_BODY} characters.`;
    if (image && (!isHttpUrl(image) || image.length > MAX_URL)) return 'The image link must be a valid http(s) URL.';
    if (audio && (!isHttpUrl(audio) || audio.length > MAX_URL)) return 'The audio link must be a valid http(s) URL.';
    return '';
  }

  // Pick an image from the library, upload it, and use the returned URL as image_url.
  // Expo SDK 58's fetch only understands Blob/File parts, so a React Native
  // {uri, name, type} part throws "Unsupported FormDataPart implementation".
  // XMLHttpRequest still supports that part, so native uploads go through it.
  function uploadImage(form) {
    if (Platform.OS === 'web') {
      return fetch(`${API_BASE}/uploads`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: form,
      }).then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || `Upload failed (${res.status})`);
        return data;
      });
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/uploads`);
      xhr.setRequestHeader('authorization', `Bearer ${token}`);
      xhr.onload = () => {
        let data = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data?.error || `Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error(`Could not reach the server at ${API_BASE} to upload the photo.`));
      xhr.send(form);
    });
  }

  // Web picks a File; native sends the local URI as multipart form data.
  async function attachPhoto() {
    setError('');
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setError('Photo access is needed to attach an image.');
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      setUploadingImage(true);

      const form = new FormData();
      if (Platform.OS === 'web') {
        const blob = await (await fetch(asset.uri)).blob();
        form.append('image', blob, asset.fileName || 'photo.jpg');
      } else {
        form.append('image', {
          uri: asset.uri,
          name: asset.fileName || 'photo.jpg',
          type: asset.mimeType || 'image/jpeg',
        });
      }

      const data = await uploadImage(form);

      setImageUrl(data.url);
      setShowLinks(true);
    } catch (err) {
      setError(err.message || 'Could not attach that image.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function submit() {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setPosting(true);
    try {
      await request('/posts', {
        method: 'POST',
        token,
        body: {
          ...(text ? { body: text } : {}),
          ...(image ? { image_url: image } : {}),
          ...(audio ? { audio_url: audio } : {}),
          ...(song ? { song_id: song.id } : {}),
        },
      });
      setBody('');
      setSong(null);
      setSongQuery('');
      setImageUrl('');
      setAudioUrl('');
      setShowLinks(false);
      if (onPosted) onPosted();
    } catch (err) {
      setError(
        err.status === 401 ? 'Your session has expired. Please sign in again.' : err.message
      );
    } finally {
      setPosting(false);
    }
  }

  if (!signedIn) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.header}>
          <Text style={styles.title}>New post</Text>
        </View>
        <View style={styles.centered}>
          <Text style={styles.heading}>Sign in to share a post</Text>
          <Text style={styles.muted}>Creating a post requires an account.</Text>
          <View style={styles.action}>
            <SignInButton onPress={onSignIn} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const canPost = hasContent && !posting;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Text style={styles.title}>New post</Text>
          <Pressable
            onPress={submit}
            disabled={!canPost}
            accessibilityRole="button"
            accessibilityLabel="Post"
            style={[styles.postButton, !canPost && styles.postButtonDisabled]}
          >
            {posting ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.postButtonText}>Post</Text>
            )}
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
        >
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="What are you listening to?"
            placeholderTextColor={colors.muted}
            multiline
            maxLength={MAX_BODY}
            style={styles.bodyInput}
            accessibilityLabel="Post text"
          />
          <Text style={styles.counter}>{body.length}/{MAX_BODY}</Text>

          <Text style={styles.label}>Song</Text>
          {song ? (
            <View style={styles.songChip}>
              <View style={styles.flex}>
                <Text style={styles.songTitle} numberOfLines={1}>{song.title}</Text>
                <Text style={styles.songArtist} numberOfLines={1}>{song.artist}</Text>
              </View>
              <Pressable onPress={() => setSong(null)} accessibilityLabel="Remove song">
                <Text style={styles.remove}>✕</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <TextInput
                value={songQuery}
                onChangeText={setSongQuery}
                placeholder="Search for a song to attach"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
                accessibilityLabel="Search songs"
              />
              {searching ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
              {songResults.map((s) => (
                <Pressable
                  key={s.id}
                  style={styles.result}
                  onPress={() => {
                    setSong({ id: s.id, title: s.title, artist: s.artist?.name || '' });
                    setSongQuery('');
                    setSongResults([]);
                  }}
                >
                  <Text style={styles.songTitle} numberOfLines={1}>{s.title}</Text>
                  <Text style={styles.songArtist} numberOfLines={1}>{s.artist?.name}</Text>
                </Pressable>
              ))}
              {!searching && songQuery.trim() && songResults.length === 0 ? (
                <Text style={styles.muted}>No songs found.</Text>
              ) : null}
            </>
          )}

          <Pressable
            onPress={attachPhoto}
            disabled={uploadingImage}
            style={styles.attach}
            accessibilityRole="button"
            accessibilityLabel="Attach a photo"
          >
            {uploadingImage ? (
              <ActivityIndicator color={colors.accent} size="small" />
            ) : (
              <Text style={styles.attachText}>
                {image ? '+ Replace photo' : '+ Attach a photo'}
              </Text>
            )}
          </Pressable>

          {image ? (
            <View style={styles.previewWrap}>
              <Image source={{ uri: image }} style={styles.preview} resizeMode="cover" />
              <Pressable
                onPress={() => setImageUrl('')}
                style={styles.previewRemove}
                accessibilityLabel="Remove photo"
              >
                <Text style={styles.remove}>✕</Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable onPress={() => setShowLinks((v) => !v)} style={styles.toggle}>
            <Text style={styles.toggleText}>
              {showLinks ? '− Hide image and audio links' : '+ Add an image or audio link'}
            </Text>
          </Pressable>
          {showLinks ? (
            <>
              <TextInput
                value={imageUrl}
                onChangeText={setImageUrl}
                placeholder="Image link (https://…)"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                maxLength={MAX_URL}
                style={styles.input}
                accessibilityLabel="Image link"
              />
              <TextInput
                value={audioUrl}
                onChangeText={setAudioUrl}
                placeholder="Audio clip link (https://…)"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                maxLength={MAX_URL}
                style={[styles.input, styles.inputGap]}
                accessibilityLabel="Audio link"
              />
            </>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  postButton: {
    minWidth: 64,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  postButtonDisabled: { opacity: 0.4 },
  postButtonText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  form: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  bodyInput: {
    color: colors.text,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: spacing.lg,
    minHeight: 140,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  counter: { color: colors.muted, fontSize: 12, textAlign: 'right', marginTop: spacing.xs },
  label: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  input: {
    color: colors.text,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputGap: { marginTop: spacing.sm },
  spinner: { marginTop: spacing.sm },
  result: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  songChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accentSoft,
    borderRadius: 12,
    padding: spacing.md,
  },
  songTitle: { color: colors.text, fontWeight: '600', fontSize: 14 },
  songArtist: { color: colors.muted, fontSize: 13 },
  remove: { color: colors.muted, fontSize: 16, paddingHorizontal: spacing.sm },
  toggle: { marginTop: spacing.lg, marginBottom: spacing.sm },
  toggleText: { color: colors.accent, fontWeight: '600', fontSize: 14 },
  attach: { marginTop: spacing.lg, paddingVertical: spacing.sm, alignSelf: 'flex-start' },
  attachText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  previewWrap: {
    position: 'relative',
    marginTop: spacing.sm,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  preview: { width: '100%', height: 180 },
  previewRemove: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  error: { color: '#e11d48', fontSize: 13, marginTop: spacing.md },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  muted: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  action: { marginTop: spacing.lg },
});
