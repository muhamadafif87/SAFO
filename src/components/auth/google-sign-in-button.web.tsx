import {
  isGoogleSignInAvailable,
  prepareGoogleIdentityServices,
  setActiveGoogleHandler,
} from "@/services/google-signin.web";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import type { GoogleSignInButtonProps } from "./google-sign-in-button.types";

const MAX_GIS_WIDTH = 400; // batas lebar tombol GIS

/**
 * Tombol Google — web. Merender tombol resmi Google Identity Services (wajib sesuai
 * kebijakan Google untuk web) dan meneruskan `credential` (ID token) ke `onIdToken`.
 */
export function GoogleSignInButton({
  onIdToken,
  isLoading = false,
  variant = "signin",
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const available = isGoogleSignInAvailable();

  // Selalu gunakan callback terbaru tanpa re-render tombol GIS.
  const onIdTokenRef = useRef(onIdToken);
  useEffect(() => {
    onIdTokenRef.current = onIdToken;
  }, [onIdToken]);

  // GIS hanya punya satu callback global; layar yang sedang fokus yang menerimanya
  // (login & register bisa sama-sama ter-mount di stack).
  useFocusEffect(
    useCallback(() => {
      const handler = (idToken: string) => onIdTokenRef.current(idToken);
      setActiveGoogleHandler(handler);
      return () => setActiveGoogleHandler(null);
    }, []),
  );

  useEffect(() => {
    if (!available || width === 0 || !containerRef.current) return;
    let cancelled = false;

    prepareGoogleIdentityServices()
      .then((gis) => {
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = "";
        gis.renderButton(containerRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text: variant === "signup" ? "signup_with" : "signin_with",
          logo_alignment: "center",
          width: Math.min(Math.floor(width), MAX_GIS_WIDTH),
          locale: "id",
        });
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Google Sign-In tidak tersedia");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [available, width, variant]);

  if (!available) return null;

  return (
    <View
      style={styles.wrapper}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityLabel={variant === "signup" ? "Daftar dengan Google" : "Masuk dengan Google"}
    >
      <div ref={containerRef} style={{ display: "flex", justifyContent: "center", minHeight: 44 }} />
      {isLoading && (
        // Blok interaksi selama request ke backend berjalan.
        <View style={styles.overlay}>
          <ActivityIndicator color="#1f1f1f" />
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    alignItems: "stretch",
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.75)",
  },
  error: {
    marginTop: 6,
    fontSize: 12,
    color: "#d95c5c",
    textAlign: "center",
  },
});
