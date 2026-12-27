import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class GoogleAuthDto {
  /** Google ID token (JWT) dari Google Identity Services (web) / Google Sign-In (Android). */
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  idToken: string;
}

export class GoogleLinkDto extends GoogleAuthDto {
  /** Password akun SAFO yang sudah ada — bukti kepemilikan sebelum Google ditautkan. */
  @IsString()
  @IsNotEmpty()
  password: string;
}
