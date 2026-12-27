import { create } from "zustand";

/**
 * State sementara (in-memory, tidak dipersist) untuk alur "hubungkan Google ke akun lama".
 * ID token sengaja tidak dikirim lewat route params agar tidak muncul di URL/riwayat browser.
 */
export interface PendingGoogleLink {
  idToken: string;
  email: string;
}

interface GoogleLinkState {
  pending: PendingGoogleLink | null;
  setPending: (pending: PendingGoogleLink) => void;
  clear: () => void;
}

export const useGoogleLinkStore = create<GoogleLinkState>((set) => ({
  pending: null,
  setPending: (pending) => set({ pending }),
  clear: () => set({ pending: null }),
}));
