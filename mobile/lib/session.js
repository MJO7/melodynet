// Session storage.
//
// The signed-in session is kept in memory for the screens (getSession is
// synchronous) and mirrored to device storage so it survives a restart:
//   - phones: expo-secure-store (Keychain / Keystore)
//   - web:    localStorage
// Call loadSession() once at startup, before rendering anything that depends on it.
import { Platform, AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { request, setUnauthorizedHandler } from './api';

const KEY = 'melodynet.session';
const isWeb = Platform.OS === 'web';

let current = null;
let expiryTimer = null;
const expiredListeners = new Set();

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

// When the token expires, in ms since 1970, read from its (unsigned) payload.
// Only used to sign out on time; the server still decides whether a token is valid.
function tokenExpiry(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}

function watchExpiry() {
  clearTimeout(expiryTimer);
  const at = current ? tokenExpiry(current.token) : null;
  if (!at) return;
  const token = current.token;
  // setTimeout cannot wait longer than ~24 days; tokens last 7, but stay safe.
  expiryTimer = setTimeout(() => expireSession(token), Math.min(Math.max(at - Date.now(), 0), 2 ** 31 - 1));
}

export function getSession() {
  return current;
}

export function saveSession(session) {
  current = session;
  writeStored(toStored(session));
  watchExpiry();
}

export function clearSession() {
  current = null;
  clearTimeout(expiryTimer);
  removeStored();
}

// Called when the signed-in token stops working while the app is open. Signs out and
// tells the app (once) so it can show a notice. `token` is the one that was rejected,
// so a late reply for an old login cannot sign out a newer one.
export function expireSession(token) {
  if (!current || current.token !== token) return;
  clearSession();
  expiredListeners.forEach((listener) => listener());
}

export function onSessionExpired(listener) {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

setUnauthorizedHandler(expireSession);

// Timers can be paused while the app is in the background or the device sleeps, so
// check again when the app comes back to the foreground.
AppState.addEventListener('change', (state) => {
  if (state !== 'active' || !current) return;
  const at = tokenExpiry(current.token);
  if (at && at <= Date.now()) expireSession(current.token);
});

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
    watchExpiry();
  } catch (err) {
    if (err.status === 401) {
      await removeStored();
      current = null;
      expiredListeners.forEach((listener) => listener());   // tell the user why they are signed out
    } else {
      current = saved;
      watchExpiry();
    }
  }
  return current;
}
