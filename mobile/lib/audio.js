// Audio playback shared by the whole app.
//
// One player plays one clip at a time: starting a clip stops the one before it, and
// every play button (post cards, the song page) reads the same state, so a clip shows
// as playing everywhere it appears.
//
//   const { status, position, duration } = usePlayback(url);   // for a play button
//   togglePlay(url);                                            // play / pause / retry
//   stopPlayback();                                             // e.g. when leaving a screen
//
// status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { API_BASE } from '../config';

const LOAD_TIMEOUT_MS = 15000;   // a clip that has not started by then is reported as failed
const SETTLE_MS = 1200;          // after play(), a not-yet-playing player is still "loading"

// Clips from the backend are paths like /media/audio/x.m4a; links users add are full URLs.
export const resolveMediaUrl = (url) => (url && url.startsWith('/') ? `${API_BASE}${url}` : url);

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const IDLE = { url: null, status: 'idle', position: 0, duration: 0 };
let state = IDLE;
const listeners = new Set();

function update(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

let player = null;
let modeReady = false;
let loadTimer = null;
let playedAt = 0;

async function ensureAudioMode() {
  if (modeReady) return;
  modeReady = true;
  try {
    // Play even when the iPhone's silent switch is on, like a music app would.
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' });
  } catch {
    // Not supported everywhere (for example web); playback still works.
  }
}

function ensurePlayer() {
  if (player) return player;
  player = createAudioPlayer(null);
  player.addListener('playbackStatusUpdate', (s) => {
    if (!state.url) return;

    if (s.didJustFinish) {
      clearTimeout(loadTimer);
      state = IDLE;
      listeners.forEach((listener) => listener());
      return;
    }
    if (state.status === 'paused' || state.status === 'error') {
      update({ position: s.currentTime, duration: s.duration || state.duration });
      return;
    }

    const settling = Date.now() - playedAt < SETTLE_MS;
    const status = s.playing ? 'playing' : !s.isLoaded || s.isBuffering || settling ? 'loading' : 'paused';
    if (status === 'playing') clearTimeout(loadTimer);
    update({ status, position: s.currentTime, duration: s.duration || state.duration });
  });
  return player;
}

function start(url) {
  clearTimeout(loadTimer);
  const p = ensurePlayer();
  try {
    p.replace(url);
    p.play();
  } catch {
    update({ url, status: 'error', position: 0, duration: 0 });
    return;
  }
  playedAt = Date.now();
  update({ url, status: 'loading', position: 0, duration: 0 });
  loadTimer = setTimeout(() => {
    if (state.url === url && state.status === 'loading') {
      try { p.pause(); } catch { /* player already gone */ }
      update({ status: 'error' });
    }
  }, LOAD_TIMEOUT_MS);
}

export async function togglePlay(rawUrl) {
  const url = resolveMediaUrl(rawUrl);
  if (!url) return;
  await ensureAudioMode();
  const p = ensurePlayer();

  if (state.url !== url || state.status === 'error') {
    start(url);                       // a different clip, or retrying a failed one
  } else if (state.status === 'playing' || state.status === 'loading') {
    clearTimeout(loadTimer);
    p.pause();
    update({ status: 'paused' });
  } else {
    playedAt = Date.now();
    p.play();
    update({ status: 'loading' });
  }
}

export function stopPlayback() {
  clearTimeout(loadTimer);
  if (player && state.url) {
    try { player.pause(); } catch { /* player already gone */ }
  }
  if (state !== IDLE) {
    state = IDLE;
    listeners.forEach((listener) => listener());
  }
}

// Pause when the app goes to the background; it should not keep playing out loud.
AppState.addEventListener('change', (next) => {
  if (next !== 'active' && player && (state.status === 'playing' || state.status === 'loading')) {
    clearTimeout(loadTimer);
    try { player.pause(); } catch { /* player already gone */ }
    update({ status: 'paused' });
  }
});

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Buttons for clips that are not playing get the same constant back, so only the
// button for the active clip re-renders as the position ticks.
export function usePlayback(rawUrl) {
  const url = resolveMediaUrl(rawUrl);
  return useSyncExternalStore(subscribe, () => (url && state.url === url ? state : IDLE));
}
