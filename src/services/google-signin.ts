/**
 * Google Sign-In — native (Android).
 * Versi web ada di `google-signin.web.ts` (Google Identity Services); Metro memilih otomatis.
 *
 * Modul native dimuat secara lazy: binary/dev build lama yang belum di-rebuild dengan
 * `@react-native-google-signin/google-signin` tidak crash, tombol Google cukup disembunyikan.
 */
type GoogleSigninModule = typeof import("@react-native-google-signin/google-signin");

export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

let cachedModule: GoogleSigninModule | null | undefined;
let configured = false;

function getModule(): GoogleSigninModule | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedModule = require("@react-native-google-signin/google-signin") as GoogleSigninModule;
  } catch (error) {
    console.warn("[google-signin] Native module tidak tersedia, rebuild app diperlukan:", error);
    cachedModule = null;
  }
  return cachedModule;
}

function getConfiguredModule(): GoogleSigninModule | null {
  const mod = getModule();
  if (!mod || !GOOGLE_WEB_CLIENT_ID) return null;
  if (!configured) {
    // webClientId wajib agar Google mengembalikan idToken (audience = Web client ID).
    mod.GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
    configured = true;
  }
  return mod;
}

/** True bila Google Sign-In siap dipakai di platform ini (env + modul native tersedia). */
export function isGoogleSignInAvailable(): boolean {
  return getConfiguredModule() !== null;
}

/**
 * Tampilkan pemilih akun Google dan kembalikan ID token.
 * @returns ID token, atau `null` bila user membatalkan.
 */
export async function requestGoogleIdToken(): Promise<string | null> {
  const mod = getConfiguredModule();
  if (!mod) throw new Error("Login Google belum tersedia di perangkat ini.");

  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = mod;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null; // dibatalkan user

    const { idToken } = response.data;
    if (!idToken) throw new Error("Google tidak mengembalikan ID token.");
    return idToken;
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) return null;
      if (error.code === statusCodes.IN_PROGRESS) return null;
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error("Google Play Services tidak tersedia atau perlu diperbarui.");
      }
    }
    throw error;
  }
}

/** Akhiri sesi Google lokal agar pemilih akun muncul lagi pada login berikutnya. */
export async function signOutGoogle(): Promise<void> {
  const mod = getConfiguredModule();
  if (!mod) return;
  try {
    await mod.GoogleSignin.signOut();
  } catch {
    // Tidak kritikal: session SAFO tetap dibersihkan oleh auth store.
  }
}
