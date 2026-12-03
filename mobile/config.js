// Where the backend lives.
//
// The default works for `npx expo start --web` and the iOS simulator, where the
// app and the API share the same machine. On a physical phone "localhost" means
// the phone itself, so start Expo with your machine's LAN address instead:
//
//   EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
//
// (Windows PowerShell: $env:EXPO_PUBLIC_API_URL="http://192.168.1.20:3000"; npx expo start)
export const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

// SeatGeek client ID for the Concerts tab (free at https://seatgeek.com/build). It is read from
// the environment so no key lives in the repository: copy mobile/.env.example to mobile/.env
// and put your ID there (Expo loads that file automatically), then restart `npx expo start`.
export const SEATGEEK_CLIENT_ID = process.env.EXPO_PUBLIC_SEATGEEK_CLIENT_ID || '';
