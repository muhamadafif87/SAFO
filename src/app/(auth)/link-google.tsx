import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";
import { useGoogleLinkStore } from "@/stores/google-link.store";
import { showAlert } from "@/utils/alert";
import { getApiErrorMessage } from "@/utils/api-error";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const SECONDARY = "#00615F";
const FONT_TITLE = "Alkatra_600SemiBold";
const FONT_LIGHT = "Poppins_300Light";
const FONT_REGULAR = "Poppins_400Regular";
const FONT_MEDIUM = "Poppins_500Medium";

/**
 * Email akun Google sudah dipakai akun SAFO lama → user membuktikan kepemilikan
 * akun lama dengan password-nya, lalu Google ditautkan dan user langsung login.
 */
export default function LinkGoogleScreen() {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  // Snapshot saat mount: perubahan store setelahnya tidak memicu redirect ganda.
  const [pending] = useState(() => useGoogleLinkStore.getState().pending);
  const clearPending = useGoogleLinkStore((state) => state.clear);
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    // Dibuka langsung (mis. refresh di web) tanpa konteks Google → kembali ke login.
    if (!pending) router.replace("/(auth)/login");
    return () => clearPending(); // ID token tidak disimpan lebih lama dari layar ini
  }, [pending, router, clearPending]);

  if (!pending) return null;

  const handleLink = async () => {
    if (inFlightRef.current) return;
    if (!password) {
      showAlert("Error", "Password wajib diisi");
      return;
    }

    Keyboard.dismiss();
    inFlightRef.current = true;
    setIsLoading(true);
    try {
      const res = await authService.linkGoogle({ idToken: pending.idToken, password });
      // Redirect ke beranda ditangani auth guard di app/_layout.tsx.
      await setAuth(res.user, res.tokens, res.mitra ?? undefined);
    } catch (error) {
      showAlert("Gagal Menghubungkan", getApiErrorMessage(error));
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Text style={styles.brand}>safo</Text>
        <Text style={styles.title}>Hubungkan akun Google</Text>
        <Text style={styles.description}>
          Email <Text style={styles.email}>{pending.email}</Text> sudah terdaftar di
          SAFO. Masukkan password akun SAFO Anda untuk menghubungkan akun Google.
          Setelah itu Anda bisa masuk dengan Google maupun password.
        </Text>

        <TextInput
          style={styles.input}
          placeholder="password akun SAFO"
          placeholderTextColor="#a9a9a9"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoFocus
          onSubmitEditing={handleLink}
          returnKeyType="go"
        />

        <TouchableOpacity
          style={[styles.primaryButton, isLoading && styles.buttonDisabled]}
          onPress={handleLink}
          disabled={isLoading}
          activeOpacity={0.85}
        >
          <Text style={styles.primaryButtonText}>
            {isLoading ? "Loading..." : "Hubungkan & Masuk"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => router.replace("/(auth)/login")}
          disabled={isLoading}
        >
          <Text style={styles.cancelText}>Batal</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  container: {
    flex: 1,
    paddingHorizontal: 32,
    paddingTop: 48,
  },
  brand: {
    fontFamily: FONT_TITLE,
    fontStyle: "italic",
    fontSize: 36,
    color: SECONDARY,
    alignSelf: "center",
    marginBottom: 32,
  },
  title: {
    fontFamily: FONT_MEDIUM,
    fontSize: 20,
    color: "#000000",
    marginBottom: 12,
  },
  description: {
    fontFamily: FONT_REGULAR,
    fontSize: 14,
    lineHeight: 21,
    color: "#444444",
    marginBottom: 28,
  },
  email: {
    fontFamily: FONT_MEDIUM,
    color: "#111111",
  },
  input: {
    width: "100%",
    height: 52,
    backgroundColor: "#ffffff",
    borderRadius: 20,
    paddingHorizontal: 22,
    fontFamily: FONT_LIGHT,
    fontSize: 16,
    color: "#111111",
    borderWidth: 1,
    borderColor: "#e6e6e6",
    marginBottom: 24,
  },
  primaryButton: {
    height: 49,
    backgroundColor: SECONDARY,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    fontFamily: FONT_MEDIUM,
    fontSize: 17,
    color: "#ffffff",
  },
  cancelButton: {
    alignSelf: "center",
    marginTop: 18,
    padding: 8,
  },
  cancelText: {
    fontFamily: FONT_REGULAR,
    fontSize: 14,
    color: "#444444",
    textDecorationLine: "underline",
  },
});
