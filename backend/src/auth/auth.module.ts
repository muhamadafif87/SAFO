import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from '../database/entities/user.entity';
import { MitraProfile } from '../database/entities/mitra-profile.entity';
import { Order } from '../database/entities/order.entity';
import { JwtStrategy } from './strategies/jwt.strategy';
import { UserIdentity } from '../database/entities/user-identity.entity';
import { GoogleTokenVerifier } from './google-token.verifier';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, MitraProfile, Order, UserIdentity]),
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'secret'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRATION', '15m') as any },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, GoogleTokenVerifier],
  exports: [AuthService],
})
export class AuthModule {}
