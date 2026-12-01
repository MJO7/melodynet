// Session storage.
//
// The signed-in session is kept in memory for the screens (getSession is
// synchronous) and mirrored to device storage so it survives a restart:
//   - phones: expo-secure-store (Keychain / Keystore)
//   - web:    localStorage
// Call loadSession() once at startup, before rendering anything that depends on it.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { request } from './api';

const KEY = 'melodynet.session';
const isWeb = Platform.OS === 'web';

let current = null;

async function readStored() {
  try {
    return isWeb ? window.localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

async function writeStored(value) {
  try {
    if (isWeb) window.localStorage.setItem(KEY, value);
    else await SecureStore.setItemAsync(KEY, value);
  } catch {
    // Storage can be unavailable (private browsing, full disk). The session still
    // works until the app closes, so this is not worth interrupting the user for.
  }
}

async function removeStored() {
  try {
    if (isWeb) window.localStorage.removeItem(KEY);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Nothing useful to do if storage cannot be cleared.
  }
}

// Only what is needed to start up. SecureStore values are limited to about 2 KB,
// so the full profile (bio, avatar URL) is fetched again from /me instead.
const toStored = ({ token, user }) =>
  JSON.stringify({
    token,
    user: { id: user.id, username: user.username, display_name: user.display_name },
  });

export function getSession() {
  return current;
}

export function saveSession(session) {
  current = session;
  writeStored(toStored(session));
}

export function clearSession() {
  current = null;
  removeStored();
}

// Restores the saved session and checks it with the server.
//   - token rejected (expired, account deleted)  -> forget it, start signed out
//   - server unreachable                          -> keep the saved session, so a
//     short outage does not sign anyone out
export async function loadSession() {
  const raw = await readStored();
  if (!raw) return null;

  let saved = null;
  try {
    saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  if (!saved || typeof saved.token !== 'string' || !saved.user?.username) {
    await removeStored();
    return null;
  }

  try {
    const { user } = await request('/me', { token: saved.token });
    current = { token: saved.token, user };
    writeStored(toStored(current));
  } catch (err) {
    if (err.status === 401) {
      await removeStored();
      current = null;
    } else {
      current = saved;
    }
  }
  return current;
}
