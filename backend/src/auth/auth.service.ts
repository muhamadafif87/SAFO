import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, ILike, Raw, QueryFailedError } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';

import { User, UserRole, UserStatus } from '../database/entities/user.entity';
import { MitraProfile, VerificationStatus } from '../database/entities/mitra-profile.entity';
import { Order } from '../database/entities/order.entity';
import { AuthProvider, UserIdentity } from '../database/entities/user-identity.entity';
import { RegisterCustomerDto } from './dto/register-customer.dto';
import { RegisterMitraDto } from './dto/register-mitra.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleProfile, GoogleTokenVerifier } from './google-token.verifier';

/** Number of completed orders required to be considered VIP */
const VIP_ORDER_THRESHOLD = 5;

/** Kode error yang dibaca client untuk menentukan alur UI (bukan hanya pesan). */
export const AuthErrorCode = {
  ACCOUNT_LINK_REQUIRED: 'ACCOUNT_LINK_REQUIRED',
  EMAIL_AMBIGUOUS: 'EMAIL_AMBIGUOUS',
  GOOGLE_ALREADY_LINKED: 'GOOGLE_ALREADY_LINKED',
  PASSWORD_NOT_SET: 'PASSWORD_NOT_SET',
} as const;

/** Postgres unique_violation */
const PG_UNIQUE_VIOLATION = '23505';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(MitraProfile)
    private mitraProfileRepository: Repository<MitraProfile>,
    @InjectRepository(Order)
    private orderRepository: Repository<Order>,
    @InjectRepository(UserIdentity)
    private identityRepository: Repository<UserIdentity>,
    private jwtService: JwtService,
    private dataSource: DataSource,
    private googleVerifier: GoogleTokenVerifier,
  ) {}

  /**
   * Cari user berdasarkan email secara case-insensitive & literal.
   * Data lama di production menyimpan email apa adanya (bisa berhuruf besar), dan
   * ILike memperlakukan `_`/`%` sebagai wildcard — maka pakai LOWER(email) = :email.
   */
  private findUsersByEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    return this.userRepository.find({
      where: { email: Raw((alias) => `LOWER(${alias}) = :email`, { email: normalized }) },
      relations: { mitraProfile: true },
      take: 2, // cukup untuk mendeteksi duplikat beda kapitalisasi
    });
  }

  private assertActive(user: User) {
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Akun Anda sedang dinonaktifkan. Hubungi tim support SAFO.');
    }
  }

  private static isUniqueViolation(error: unknown) {
    return (
      error instanceof QueryFailedError &&
      (error as QueryFailedError & { driverError?: { code?: string } }).driverError?.code ===
        PG_UNIQUE_VIOLATION
    );
  }

  /** Returns true if the customer has >= VIP_ORDER_THRESHOLD completed orders */
  private async checkIsVip(userId: string): Promise<boolean> {
    try {
      const count = await this.orderRepository.count({
        where: { customerId: userId, status: 'completed' as any },
      });
      return count >= VIP_ORDER_THRESHOLD;
    } catch {
      return false;
    }
  }

  /** Builds the auth payload (user without password, tokens, mitra) shared by login & register. */
  private async buildAuthResponse(user: User) {
    const payload = { sub: user.id, email: user.email, role: user.role };

    // Generate tokens (In real app, add refresh token logic)
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, { expiresIn: '7d' }); // Simple refresh mock

    const { passwordHash, identities, ...userWithoutPassword } = user;

    const isVip = user.role === UserRole.CUSTOMER ? await this.checkIsVip(user.id) : false;

    return {
      user: { ...userWithoutPassword, isVip },
      tokens: {
        accessToken,
        refreshToken,
      },
      mitra: user.mitraProfile || null,
    };
  }

  async registerCustomer(dto: RegisterCustomerDto) {
    const email = dto.email.trim().toLowerCase();
    const existingUsers = await this.findUsersByEmail(email);
    if (existingUsers.length > 0) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = this.userRepository.create({
      name: dto.name,
      email,
      passwordHash,
      phone: dto.phone,
      role: UserRole.CUSTOMER,
    });

    await this.userRepository.save(user);

    // Auto-login: issue a session right away so the client can skip the login screen.
    return {
      message: 'Registrasi berhasil',
      ...(await this.buildAuthResponse(user)),
    };
  }

  async registerMitra(dto: RegisterMitraDto) {
    // Case-insensitive agar tidak bisa membuat akun "kembar" beda kapitalisasi
    // dengan akun (termasuk akun Google) yang sudah ada.
    const existingUsers = await this.findUsersByEmail(dto.email);
    if (existingUsers.length > 0) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    // Create user
    const user = this.userRepository.create({
      name: dto.businessName,
      email: dto.email,
      passwordHash,
      role: UserRole.MITRA,
    });
    await this.userRepository.save(user);

    // locationPoint logic removed for now

    const profile = this.mitraProfileRepository.create({
      userId: user.id,
      businessName: dto.businessName,
      category: dto.category,
      address: dto.address,
      latitude: dto.latitude || 0,
      longitude: dto.longitude || 0,
      verificationStatus: VerificationStatus.PENDING,
    });

    await this.mitraProfileRepository.save(profile);

    return { message: 'Registrasi Mitra berhasil, menunggu verifikasi admin' };
  }

  async login(dto: LoginDto) {
    const cleanEmail = dto.email.trim();
    const user = await this.userRepository.findOne({
      where: { email: ILike(cleanEmail) },
      relations: { mitraProfile: true },
    });

    if (!user) {
      console.warn(`[AuthService.login] Gagal login: Email "${cleanEmail}" tidak ditemukan di tabel users database Supabase.`);
      throw new UnauthorizedException('Email atau password salah');
    }

    // Akun yang dibuat via Google tidak punya password SAFO.
    if (!user.passwordHash) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: AuthErrorCode.PASSWORD_NOT_SET,
        message: 'Akun ini terdaftar menggunakan Google. Silakan masuk dengan tombol Google.',
      });
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      console.warn(`[AuthService.login] Gagal login: Password salah untuk user "${user.email}" (Role: ${user.role}). Format hash DB: ${user.passwordHash?.substring(0, 7)}...`);
      throw new UnauthorizedException('Email atau password salah');
    }

    return this.buildAuthResponse(user);
  }

  // ── Google OAuth ─────────────────────────────────────────────────────────

  /**
   * Masuk / daftar dengan Google ID token.
   *  1. Identitas Google (sub) sudah tertaut      → login user tersebut.
   *  2. Email sudah dipakai akun ber-password     → 409 ACCOUNT_LINK_REQUIRED
   *     (tidak auto-link: registrasi SAFO tidak memverifikasi email, jadi pemilik
   *      email harus membuktikan kepemilikan akun lama dengan password-nya).
   *  3. Email belum terdaftar                     → buat akun customer baru (tanpa password).
   */
  async loginWithGoogle(idToken: string) {
    const profile = await this.googleVerifier.verify(idToken);
    return this.resolveGoogleLogin(profile, true);
  }

  private async resolveGoogleLogin(profile: GoogleProfile, allowRetry: boolean) {
    const identity = await this.findGoogleIdentity(profile.sub);
    if (identity) {
      this.assertActive(identity.user);
      return this.buildAuthResponse(identity.user);
    }

    const matches = await this.findUsersByEmail(profile.email);
    if (matches.length > 1) throw this.emailAmbiguousError();

    if (matches.length === 1) {
      const existing = matches[0];
      this.assertActive(existing);

      if (existing.passwordHash) {
        throw new ConflictException({
          statusCode: 409,
          code: AuthErrorCode.ACCOUNT_LINK_REQUIRED,
          message:
            'Email ini sudah terdaftar di SAFO. Masukkan password akun Anda untuk menghubungkan akun Google.',
          email: existing.email,
        });
      }

      // Akun Google-only yang identitasnya belum tersimpan (mis. penyimpanan identitas
      // sebelumnya gagal). Tidak ada password yang bisa disalahgunakan → tautkan langsung.
      await this.saveGoogleIdentity(existing, profile);
      return this.buildAuthResponse(existing);
    }

    try {
      const user = this.userRepository.create({
        name: profile.name,
        email: profile.email,
        passwordHash: null,
        phone: null,
        role: UserRole.CUSTOMER,
      });
      await this.userRepository.save(user);
      await this.saveGoogleIdentity(user, profile);
      return this.buildAuthResponse(user);
    } catch (error) {
      // Dua request bersamaan untuk akun yang sama → salah satu kena unique constraint.
      // Ulangi sekali: request kedua akan menemukan akun/identitas yang sudah dibuat.
      if (allowRetry && AuthService.isUniqueViolation(error)) {
        return this.resolveGoogleLogin(profile, false);
      }
      throw error;
    }
  }

  /**
   * Tautkan Google ke akun SAFO lama (yang emailnya sama) setelah password diverifikasi,
   * lalu login.
   */
  async linkGoogle(idToken: string, password: string) {
    const profile = await this.googleVerifier.verify(idToken);

    const matches = await this.findUsersByEmail(profile.email);
    if (matches.length > 1) throw this.emailAmbiguousError();
    const user = matches[0];

    const invalid = new UnauthorizedException('Password salah');
    if (!user || !user.passwordHash) throw invalid;
    if (!(await bcrypt.compare(password, user.passwordHash))) throw invalid;

    this.assertActive(user);

    const identity = await this.findGoogleIdentity(profile.sub);
    if (identity) {
      if (identity.userId === user.id) return this.buildAuthResponse(user); // idempotent
      throw this.googleAlreadyLinkedError();
    }

    try {
      await this.saveGoogleIdentity(user, profile);
    } catch (error) {
      // UQ(user_id, provider): akun ini sudah tertaut ke akun Google lain.
      if (AuthService.isUniqueViolation(error)) throw this.googleAlreadyLinkedError();
      throw error;
    }

    return this.buildAuthResponse(user);
  }

  private findGoogleIdentity(sub: string) {
    return this.identityRepository.findOne({
      where: { provider: AuthProvider.GOOGLE, providerSubject: sub },
      relations: { user: { mitraProfile: true } },
    });
  }

  private saveGoogleIdentity(user: User, profile: GoogleProfile) {
    return this.identityRepository.save(
      this.identityRepository.create({
        userId: user.id,
        provider: AuthProvider.GOOGLE,
        providerSubject: profile.sub,
        email: profile.email,
      }),
    );
  }

  private emailAmbiguousError() {
    return new ConflictException({
      statusCode: 409,
      code: AuthErrorCode.EMAIL_AMBIGUOUS,
      message: 'Terdapat lebih dari satu akun dengan email ini. Silakan hubungi tim support SAFO.',
    });
  }

  private googleAlreadyLinkedError() {
    return new ConflictException({
      statusCode: 409,
      code: AuthErrorCode.GOOGLE_ALREADY_LINKED,
      message: 'Akun ini sudah terhubung dengan akun Google lain.',
    });
  }

  async getProfile(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: { mitraProfile: true },
    });

    if (!user) throw new UnauthorizedException();

    const isVip = user.role === UserRole.CUSTOMER ? await this.checkIsVip(userId) : false;

    const { passwordHash, ...userWithoutPassword } = user;
    return {
      user: { ...userWithoutPassword, isVip },
      mitra: user.mitraProfile || null,
    };
  }

  /** DEV ONLY — Reset password by email using bcryptjs hash */
  async devResetPassword(email: string, newPassword: string) {
    const cleanEmail = email.trim().toLowerCase();
    const user = await this.userRepository.findOne({ where: { email: ILike(cleanEmail) } });
    if (!user) throw new UnauthorizedException(`User "${cleanEmail}" tidak ditemukan`);

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.userRepository.update(user.id, { passwordHash });

    console.log(`[DEV] Reset password for "${user.email}" (${user.role}) — new hash: ${passwordHash.substring(0, 7)}...`);
    return { message: `Password berhasil direset untuk ${user.email}`, role: user.role };
  }

  async refreshToken(token: string) {
    try {
      const payload = this.jwtService.verify(token);
      const user = await this.userRepository.findOne({ where: { id: payload.sub } });
      if (!user) throw new UnauthorizedException();

      const newPayload = { sub: user.id, email: user.email, role: user.role };
      const accessToken = this.jwtService.sign(newPayload);
      const refreshToken = this.jwtService.sign(newPayload, { expiresIn: '7d' });

      return {
        tokens: {
          accessToken,
          refreshToken,
        },
      };
    } catch (e) {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }
}

