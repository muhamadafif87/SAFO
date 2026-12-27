import { Controller, Post, Body, HttpCode, HttpStatus, Get, Request } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterCustomerDto } from './dto/register-customer.dto';
import { RegisterMitraDto } from './dto/register-mitra.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleAuthDto, GoogleLinkDto } from './dto/google-auth.dto';
import { Public } from './decorators/public.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register/customer')
  registerCustomer(@Body() dto: RegisterCustomerDto) {
    return this.authService.registerCustomer(dto);
  }

  @Public()
  @Post('register/mitra')
  registerMitra(@Body() dto: RegisterMitraDto) {
    return this.authService.registerMitra(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /** Login / daftar via Google ID token. 409 ACCOUNT_LINK_REQUIRED bila email milik akun lama. */
  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  googleAuth(@Body() dto: GoogleAuthDto) {
    return this.authService.loginWithGoogle(dto.idToken);
  }

  /** Tautkan Google ke akun lama setelah verifikasi password, lalu login. */
  @Public()
  @Post('google/link')
  @HttpCode(HttpStatus.OK)
  googleLink(@Body() dto: GoogleLinkDto) {
    return this.authService.linkGoogle(dto.idToken, dto.password);
  }

  @Get('me')
  getProfile(@Request() req) {
    return this.authService.getProfile(req.user.userId ?? req.user.sub);
  }

  @Public()
  @Post('refresh')
  refreshToken(@Body('refreshToken') token: string) {
    return this.authService.refreshToken(token);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout() {
    return { message: 'Logged out successfully' };
  }

  /** DEV ONLY — endpoint sementara untuk reset password mitra/customer via bcryptjs */
  @Public()
  @Post('dev/reset-password')
  @HttpCode(HttpStatus.OK)
  devResetPassword(@Body() body: { email: string; newPassword: string }) {
    if (process.env.NODE_ENV === 'production') {
      return { message: 'Not available in production' };
    }
    return this.authService.devResetPassword(body.email, body.newPassword);
  }
}
