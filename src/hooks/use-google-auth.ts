import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";
import { useGoogleLinkStore } from "@/stores/google-link.store";
import { showAlert } from "@/utils/alert";
import { getApiErrorBody, getApiErrorMessage } from "@/utils/api-error";
import { useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";

/**
 * Alur login/daftar Google yang dipakai bersama oleh layar login & registrasi.
 *
 * - Sukses → `setAuth()`; redirect ke beranda ditangani auth guard di app/_layout.tsx.
 * - 409 ACCOUNT_LINK_REQUIRED → email milik akun SAFO lama; arahkan ke layar
 *   konfirmasi password untuk menautkan Google (tidak pernah auto-link).
 */
export function useGoogleAuth() {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  const setPendingLink = useGoogleLinkStore((state) => state.setPending);
  const [isLoading, setIsLoading] = useState(false);
  const inFlightRef = useRef(false);

  const signInWithIdToken = useCallback(
    async (idToken: string) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setIsLoading(true);
      try {
        const res = await authService.googleAuth(idToken);
        await setAuth(res.user, res.tokens, res.mitra ?? undefined);
      } catch (error) {
        const body = getApiErrorBody(error);
        if (body?.code === "ACCOUNT_LINK_REQUIRED" && typeof body.email === "string") {
          setPendingLink({ idToken, email: body.email });
          router.push("/(auth)/link-google");
          return;
        }
        showAlert("Login Google Gagal", getApiErrorMessage(error));
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [router, setAuth, setPendingLink],
  );

  return { signInWithIdToken, isLoading };
}
