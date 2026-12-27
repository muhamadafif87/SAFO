import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, TokenPayload } from 'google-auth-library';

export interface GoogleProfile {
  /** Google account ID (claim `sub`) — permanen, dipakai sebagai kunci identitas. */
  sub: string;
  /** Email sudah dinormalisasi (trim + lowercase) dan terverifikasi oleh Google. */
  email: string;
  name: string;
}

/**
 * Memverifikasi Google ID token (signature, expiry, issuer, audience) di server.
 * Audience = OAuth client ID milik SAFO (env GOOGLE_CLIENT_IDS, dipisah koma).
 * Web (GIS) dan Android (webClientId) sama-sama menghasilkan token ber-audience Web client ID.
 */
@Injectable()
export class GoogleTokenVerifier {
  private readonly client = new OAuth2Client();
  private readonly audiences: string[];

  constructor(config: ConfigService) {
    this.audiences = (config.get<string>('GOOGLE_CLIENT_IDS') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    if (this.audiences.length === 0) {
      throw new ServiceUnavailableException('Login Google belum dikonfigurasi');
    }

    let payload: TokenPayload | undefined;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.audiences,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Token Google tidak valid atau kedaluwarsa');
    }

    if (!payload?.sub || !payload.email) {
      throw new UnauthorizedException('Token Google tidak valid');
    }

    if (payload.email_verified !== true) {
      throw new UnauthorizedException('Email akun Google belum terverifikasi');
    }

    const email = payload.email.trim().toLowerCase();
    const name = (payload.name?.trim() || email.split('@')[0]).slice(0, 155);

    return { sub: payload.sub, email, name };
  }
}
