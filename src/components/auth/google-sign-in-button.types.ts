export interface GoogleSignInButtonProps {
  /** Dipanggil dengan Google ID token setelah user memilih akun. */
  onIdToken: (idToken: string) => void;
  /** Sedang memproses (mis. request ke backend) — tombol dinonaktifkan. */
  isLoading?: boolean;
  /** Variasi label: layar login vs registrasi. */
  variant?: "signin" | "signup";
}
