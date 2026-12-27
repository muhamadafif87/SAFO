/**
 * Google Sign-In — web, memakai Google Identity Services (GIS) resmi:
 * https://accounts.google.com/gsi/client
 *
 * Paket `@react-native-google-signin/google-signin` versi gratis tidak mendukung web,
 * jadi web memakai GIS langsung (tanpa dependency tambahan). GIS menghasilkan ID token
 * (`credential`) yang diverifikasi backend persis seperti token dari Android.
 * API publik file ini sama dengan `google-signin.ts`.
 */

export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

export interface GisCredentialResponse {
  credential?: string;
}

export interface GisButtonOptions {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  logo_alignment?: "left" | "center";
  width?: number;
  locale?: string;
}

interface GisAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GisCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    ux_mode?: "popup" | "redirect";
  }) => void;
  renderButton: (parent: HTMLElement, options: GisButtonOptions) => void;
  disableAutoSelect: () => void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GisAccountsId } };
  }
}

let loader: Promise<GisAccountsId> | null = null;
let initialized = false;
/** Callback aktif — GIS hanya punya satu callback global, layar yang sedang fokus yang memilikinya. */
let activeHandler: ((idToken: string) => void) | null = null;

/** Muat script GIS sekali saja. */
export function loadGoogleIdentityServices(): Promise<GisAccountsId> {
  if (loader) return loader;

  loader = new Promise<GisAccountsId>((resolve, reject) => {
    const ready = () => {
      const id = window.google?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error("Google Identity Services gagal dimuat."));
    };

    if (window.google?.accounts?.id) return ready();

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = ready;
    script.onerror = () => reject(new Error("Gagal memuat Google Sign-In. Periksa koneksi internet."));
    document.head.appendChild(script);
  }).catch((error) => {
    loader = null; // izinkan percobaan ulang
    throw error;
  });

  return loader;
}

/** Inisialisasi GIS sekali dan arahkan credential ke handler yang aktif. */
export async function prepareGoogleIdentityServices(): Promise<GisAccountsId> {
  if (!GOOGLE_WEB_CLIENT_ID) throw new Error("Login Google belum dikonfigurasi.");
  const gis = await loadGoogleIdentityServices();
  if (!initialized) {
    gis.initialize({
      client_id: GOOGLE_WEB_CLIENT_ID,
      callback: ({ credential }) => {
        if (credential) activeHandler?.(credential);
      },
      auto_select: false,
      cancel_on_tap_outside: true,
      ux_mode: "popup",
    });
    initialized = true;
  }
  return gis;
}

export function setActiveGoogleHandler(handler: ((idToken: string) => void) | null) {
  activeHandler = handler;
}

export function isGoogleSignInAvailable(): boolean {
  return Boolean(GOOGLE_WEB_CLIENT_ID) && typeof window !== "undefined";
}

/** Di web, login dipicu oleh tombol resmi GIS (lihat GoogleSignInButton.web). */
export async function requestGoogleIdToken(): Promise<string | null> {
  throw new Error("Di web, gunakan tombol Google Sign-In.");
}

export async function signOutGoogle(): Promise<void> {
  // Cegah GIS otomatis memilih akun yang sama setelah logout.
  window.google?.accounts?.id?.disableAutoSelect();
}
