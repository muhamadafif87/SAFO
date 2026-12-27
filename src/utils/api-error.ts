import { isAxiosError } from "axios";
import type { AuthErrorCode } from "@/types";

/** Body error standar dari backend NestJS (+ field `code` untuk error auth). */
interface ApiErrorBody {
  message?: string | string[];
  code?: AuthErrorCode | string;
  [key: string]: unknown;
}

export const getApiErrorBody = (error: unknown): ApiErrorBody | undefined =>
  isAxiosError(error) ? (error.response?.data as ApiErrorBody | undefined) : undefined;

export const getApiErrorCode = (error: unknown) => getApiErrorBody(error)?.code;

/** Pesan error yang aman ditampilkan ke user. */
export const getApiErrorMessage = (
  error: unknown,
  fallback = "Terjadi kesalahan pada server",
): string => {
  if (isAxiosError(error)) {
    if (!error.response) return "Gagal terhubung ke server";
    const msg = (error.response.data as ApiErrorBody | undefined)?.message;
    if (Array.isArray(msg)) return msg.join("\n");
    if (typeof msg === "string" && msg) return msg;
    return fallback;
  }
  return error instanceof Error && error.message ? error.message : fallback;
};
