import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Pressable, Image, ActivityIndicator, StyleSheet } from 'react-native';
import { reportUnauthorized } from '../lib/api';
import { usePlayback, togglePlay, formatTime } from '../lib/audio';
import { colors, spacing } from '../theme';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

// Reaction levels match the backend: dislike / like / very_like.
const REACTIONS = [
  { type: 'dislike', label: '👎', name: 'Dislike' },
  { type: 'like', label: '👍', name: 'Like' },
  { type: 'very_like', label: '🔥', name: 'Very like' },
];

// A local image (number from require) or a URL string from the API.
const toSource = (img) => (typeof img === 'string' ? { uri: img } : img);

function timeAgo(iso) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h`;
  return `${Math.round(mins / (60 * 24))}d`;
}

export default function PostCard({
  post,
  token = null,
  currentUser = null,
  onPressAuthor = null,
  onPressSong = null,
}) {
  // Reaction counts come from the server; the local copy only exists so a tap can
  // apply optimistically and roll back if the request fails.
  const [reactions, setReactions] = useState(post.reactions || {});
  const [myReaction, setMyReaction] = useState(post.my_reaction ?? null);
  const [reacting, setReacting] = useState(false);
  const [reactError, setReactError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);   // hide images that cannot load
  const playback = usePlayback(post.audio_url);
  const playing = playback.status === 'playing';
  const loadingAudio = playback.status === 'loading';
  const audioActive = playback.status !== 'idle';
  const progress = playback.duration > 0 ? Math.min(playback.position / playback.duration, 1) : 0;

  const [openComments, setOpenComments] = useState(false);
  const [comments, setComments] = useState(post.comments || []);
  const [nextAfter, setNextAfter] = useState(null);
  const [commentCount, setCommentCount] = useState(post.comment_count || 0);
  const [draft, setDraft] = useState('');
  const [commentError, setCommentError] = useState('');

  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  const loadComments = async (after = null) => {
    try {
      setCommentError('');
      const qs = after != null ? `?after=${after}` : '';
      const res = await fetch(`${API_BASE}/posts/${post.id}/comments${qs}`);
      const data = await res.json();
      if (!res.ok) {
        setCommentError(data.error || 'Could not load comments');
        return;
      }
      setComments((prev) => (after != null ? [...prev, ...data.comments] : data.comments));
      setNextAfter(data.next_after ?? null);
    } catch {
      setCommentError('Network error loading comments');
    }
  };

  const toggleComments = () => {
    const next = !openComments;
    setOpenComments(next);
    if (next && comments.length === 0) loadComments();
  };

  const addComment = async () => {
    const body = draft.trim();
    if (!body) return;
    if (!token) {
      setCommentError('Sign in to comment');
      return;
    }
    try {
      setCommentError('');
      const res = await fetch(`${API_BASE}/posts/${post.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) reportUnauthorized(token);
        setCommentError(data.error || 'Could not post comment');
        return;
      }
      setComments((prev) => [...prev, data.comment]);
      setCommentCount((c) => c + 1);
      setDraft('');
    } catch {
      setCommentError('Network error posting comment');
    }
  };

  const deleteComment = async (id) => {
    if (!token) return;
    try {
      setCommentError('');
      const res = await fetch(`${API_BASE}/comments/${id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (!res.ok) {
        if (res.status === 401) reportUnauthorized(token);
        const data = await res.json().catch(() => ({}));
        setCommentError(data.error || 'Could not delete comment');
        return;
      }
      setComments((prev) => prev.filter((c) => c.id !== id));
      setCommentCount((c) => Math.max(0, c - 1));
    } catch {
      setCommentError('Network error deleting comment');
    }
  };

  // Keep in step with the feed: if the parent refetches and the counts change,
  // adopt them (unless a tap is mid-flight, to avoid clobbering the optimistic UI).
  const reactionsKey = JSON.stringify(post.reactions || {});
  useEffect(() => {
    if (reacting) return;
    setReactions(post.reactions || {});
    setMyReaction(post.my_reaction ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id, post.my_reaction, reactionsKey]);

  const countFor = (type) => reactions[type] || 0;

  const onReact = async (type) => {
    if (reacting) return;
    if (!token) {
      setReactError('Sign in to react');
      return;
    }

    const previous = { reactions, myReaction };
    const next = myReaction === type ? null : type;   // tapping your own reaction removes it

    // Optimistic update: adjust the old and new counters locally.
    const optimistic = { ...reactions };
    if (myReaction) optimistic[myReaction] = Math.max(0, (optimistic[myReaction] || 0) - 1);
    if (next) optimistic[next] = (optimistic[next] || 0) + 1;
    setMyReaction(next);
    setReactions(optimistic);
    setReacting(true);
    setReactError('');

    try {
      const res = await fetch(`${API_BASE}/posts/${post.id}/reaction`, {
        method: next ? 'PUT' : 'DELETE',
        headers: {
          ...(next ? { 'Content-Type': 'application/json' } : {}),
          ...authHeaders,
        },
        body: next ? JSON.stringify({ type: next }) : undefined,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 401) reportUnauthorized(token);
        setReactions(previous.reactions);
        setMyReaction(previous.myReaction);
        setReactError(
          res.status === 401
            ? 'Your session expired — sign in again'
            : data.error || 'Could not update reaction'
        );
        return;
      }

      // Trust the server's counts over our arithmetic.
      setReactions(data.reactions || {});
      setMyReaction(data.my_reaction ?? null);
    } catch {
      setReactions(previous.reactions);
      setMyReaction(previous.myReaction);
      setReactError('Network error updating reaction');
    } finally {
      setReacting(false);
    }
  };

  const { author } = post;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Pressable
          onPress={() => onPressAuthor?.(author.username)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${author.display_name}'s profile`}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(author.display_name || author.username || '?')[0].toUpperCase()}
            </Text>
          </View>
        </Pressable>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => onPressAuthor?.(author.username)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${author.display_name}'s profile`}
        >
          <Text style={styles.name}>{author.display_name}</Text>
          <Text style={styles.muted}>@{author.username} · {timeAgo(post.created_at)}</Text>
        </Pressable>
      </View>

      {post.body ? <Text style={styles.body}>{post.body}</Text> : null}

      {post.image_url && !imageFailed ? (
        <Image
          source={toSource(post.image_url)}
          style={styles.image}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
        />
      ) : null}

      {post.audio_url || post.song ? (
        <>
        <Pressable
          style={styles.audio}
          onPress={() => post.audio_url && togglePlay(post.audio_url)}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause clip' : 'Play clip'}
        >
          {post.song?.cover_url ? (
            <View style={styles.coverWrap}>
              <Image source={toSource(post.song.cover_url)} style={styles.cover} />
              {loadingAudio ? (
                <ActivityIndicator color="#fff" />
              ) : post.audio_url ? (
                <Text style={styles.coverPlay}>{playing ? '❚❚' : '▶'}</Text>
              ) : null}
            </View>
          ) : loadingAudio ? (
            <View style={styles.play}><ActivityIndicator color={colors.text} size="small" /></View>
          ) : (
            <Text style={styles.play}>{post.audio_url ? (playing ? '❚❚' : '▶') : '♪'}</Text>
          )}
          <Pressable
            style={{ flex: 1 }}
            disabled={!(post.song && onPressSong)}
            onPress={() => onPressSong(post.song.id)}
            accessibilityRole="link"
            accessibilityLabel={post.song ? `Open ${post.song.title}` : undefined}
          >
            <Text style={styles.songTitle} numberOfLines={1}>
              {post.song ? post.song.title : 'Audio clip'}
            </Text>
            <Text style={styles.muted} numberOfLines={1}>
              {post.song
                ? typeof post.song.artist === 'string'
                  ? post.song.artist
                  : post.song.artist?.name ?? ''
                : `by ${author.display_name}`}
            </Text>
          </Pressable>
          {audioActive && playback.status !== 'error' ? (
            <Text style={styles.time}>{formatTime(playback.position)}</Text>
          ) : null}
          {audioActive ? (
            <View style={styles.progressTrack} pointerEvents="none">
              <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
            </View>
          ) : null}
        </Pressable>
        {playback.status === 'error' ? (
          <Text style={styles.audioError}>Couldn't play this clip. Tap to try again.</Text>
        ) : null}
        </>
      ) : null}

      <View style={styles.actions}>
        {REACTIONS.map((r) => {
          const active = myReaction === r.type;
          return (
            <Pressable
              key={r.type}
              onPress={() => onReact(r.type)}
              disabled={reacting}
              style={[styles.pill, active && styles.pillActive, reacting && styles.pillBusy]}
              accessibilityLabel={r.name}
            >
              <Text style={styles.pillText}>{r.label} {countFor(r.type)}</Text>
            </Pressable>
          );
        })}
        <View style={{ flex: 1 }} />
        <Pressable onPress={toggleComments}>
          <Text style={styles.muted}>💬 {commentCount}</Text>
        </Pressable>
      </View>

      {reactError ? <Text style={styles.reactError}>{reactError}</Text> : null}

      {openComments ? (
        <View style={styles.comments}>
          {comments.map((c) => {
            const canDelete =
              currentUser &&
              (currentUser.id === c.author_id || currentUser.username === c.author?.username);
            return (
              <View key={c.id} style={styles.commentRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.commentAuthor}>
                    {c.author?.display_name}{' '}
                    <Text style={styles.muted}>@{c.author?.username} · {timeAgo(c.created_at)}</Text>
                  </Text>
                  <Text style={styles.commentBody}>{c.body}</Text>
                </View>
                {canDelete ? (
                  <Pressable onPress={() => deleteComment(c.id)}>
                    <Text style={styles.muted}>✕</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {nextAfter != null ? (
            <Pressable onPress={() => loadComments(nextAfter)} style={{ marginBottom: spacing.sm }}>
              <Text style={styles.loadMore}>Load more</Text>
            </Pressable>
          ) : null}
          {commentError ? <Text style={styles.error}>{commentError}</Text> : null}
          <View style={styles.commentForm}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Add a comment..."
              placeholderTextColor={colors.muted}
              maxLength={1000}
              style={styles.commentInput}
              onSubmitEditing={addComment}
              returnKeyType="send"
            />
            <Pressable onPress={addComment} style={styles.commentBtn}>
              <Text style={styles.commentBtnText}>Post</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  avatar: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center', marginRight: spacing.md,
  },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  name: { color: colors.text, fontWeight: '600', fontSize: 15 },
  muted: { color: colors.muted, fontSize: 13 },
  body: { color: colors.text, fontSize: 15, lineHeight: 21, marginBottom: spacing.md },
  // 16:9 rather than a full square: a square photo took up most of the screen in the feed.
  image: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12, marginBottom: spacing.md },
  coverWrap: { width: 52, height: 52, marginRight: spacing.md, alignItems: 'center', justifyContent: 'center' },
  cover: { position: 'absolute', width: 52, height: 52, borderRadius: 8 },
  coverPlay: { color: '#fff', fontSize: 16, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 },
  audio: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.accentSoft,
    borderRadius: 12, padding: spacing.md, marginBottom: spacing.md,
    overflow: 'hidden',
  },
  play: { color: colors.text, fontSize: 18, width: 32, alignItems: 'center' },
  time: { color: colors.muted, fontSize: 12, marginLeft: spacing.sm, fontVariant: ['tabular-nums'] },
  progressTrack: {
    position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.12)',
  },
  progressFill: { height: 3, backgroundColor: colors.accent },
  audioError: { color: '#e11d48', fontSize: 12, marginTop: -spacing.sm, marginBottom: spacing.md },
  songTitle: { color: colors.text, fontWeight: '600', fontSize: 14 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  pill: {
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999,
    borderWidth: 1, borderColor: colors.border, marginRight: spacing.sm,
  },
  pillActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  pillBusy: { opacity: 0.6 },
  pillText: { color: colors.text, fontSize: 13 },
  reactError: { color: '#FF6B6B', fontSize: 12, marginTop: spacing.sm },
  comments: {
    marginTop: spacing.md, paddingTop: spacing.md,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.sm },
  commentAuthor: { color: colors.text, fontWeight: '600', fontSize: 13 },
  commentBody: { color: colors.text, fontSize: 14, marginTop: 2 },
  loadMore: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  error: { color: '#e11d48', fontSize: 12, marginBottom: spacing.sm },
  commentForm: { flexDirection: 'row', alignItems: 'center' },
  commentInput: {
    flex: 1, color: colors.text, backgroundColor: colors.accentSoft,
    borderRadius: 10, paddingHorizontal: spacing.md, paddingVertical: 8,
    marginRight: spacing.sm, fontSize: 14,
  },
  commentBtn: {
    backgroundColor: colors.accent, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  commentBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
});