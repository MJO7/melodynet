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

// You shouldn't have private API key's out in the repository but for convenience so you don't need to register your own Seatgeek API I put mine here:
export const SEATGEEK_CLIENT_ID = 'NTY0NzI4MzV8MTc5NjE2MjIyMS43NDMyNjk'; // process.env.EXPO_PUBLIC_SEATGEEK_CLIENT_ID;
