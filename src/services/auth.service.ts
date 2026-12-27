import api from './api';
import type {
  LoginRequest,
  RegisterCustomerRequest,
  RegisterCustomerResponse,
  RegisterMitraRequest,
  AuthResponse,
  GoogleLinkRequest,
  ApiResponse,
  User,
  MitraProfile,
} from '@/types';

// ── Auth Endpoints ────────────────────────────────────────────────────────

export const authService = {
  /**
   * Login dengan email + password.
   * Returns user info, role, tokens, dan mitra profile (jika role=mitra).
   */
  login: async (data: LoginRequest): Promise<AuthResponse> => {
    const res = await api.post<AuthResponse>('/auth/login', data);
    return res.data;
  },

  /**
   * Register customer baru. Backend langsung menerbitkan session (user + tokens)
   * sehingga client bisa auto-login tanpa melewati layar login.
   */
  registerCustomer: async (
    data: RegisterCustomerRequest,
  ): Promise<RegisterCustomerResponse> => {
    const res = await api.post<RegisterCustomerResponse>('/auth/register/customer', data);
    return res.data;
  },

  /**
   * Login / daftar dengan Google ID token.
   * Error 409 `ACCOUNT_LINK_REQUIRED` → email milik akun SAFO lama; lanjutkan via `linkGoogle`.
   */
  googleAuth: async (idToken: string): Promise<AuthResponse> => {
    const res = await api.post<AuthResponse>('/auth/google', { idToken });
    return res.data;
  },

  /**
   * Tautkan Google ke akun SAFO lama (verifikasi password), lalu login.
   */
  linkGoogle: async (data: GoogleLinkRequest): Promise<AuthResponse> => {
    const res = await api.post<AuthResponse>('/auth/google/link', data);
    return res.data;
  },

  /**
   * Register mitra baru (dokumen diupload terpisah via /mitra/documents).
   */
  registerMitra: async (data: RegisterMitraRequest): Promise<AuthResponse> => {
    const res = await api.post<AuthResponse>('/auth/register/mitra', data);
    return res.data;
  },

  /**
   * Ambil info user yang sedang login (validasi token).
   */
  me: async (): Promise<{ user: User; mitra?: MitraProfile }> => {
    const res = await api.get<{ user: User; mitra?: MitraProfile }>('/auth/me');
    return res.data;
  },

  /**
   * Logout — invalidate refresh token di server.
   */
  logout: async (refreshToken?: string | null): Promise<void> => {
    try {
      await api.post('/auth/logout', { refreshToken }, { timeout: 3500 });
    } catch {
      // Silent catch: jika offline, timeout, atau token sudah invalid,
      // pembersihan lokal di client tetap harus berlanjut dengan aman.
    }
  },
};
