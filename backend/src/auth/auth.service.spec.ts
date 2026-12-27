import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Order } from '../database/entities/order.entity';
import { MitraProfile } from '../database/entities/mitra-profile.entity';
import { User, UserRole, UserStatus } from '../database/entities/user.entity';
import { UserIdentity } from '../database/entities/user-identity.entity';
import { AuthErrorCode, AuthService } from './auth.service';
import { GoogleTokenVerifier } from './google-token.verifier';
import {
    createRepositoryMock,
    createSeedUser,
    RepositoryMock,
    TEST_PASSWORD,
} from './test-fixtures';

describe('AuthService', () => {
  let service: AuthService;
  let userRepository: RepositoryMock<User>;
  let mitraProfileRepository: RepositoryMock<MitraProfile>;
  let orderRepository: RepositoryMock<Order>;
  let identityRepository: RepositoryMock<UserIdentity>;
  let jwtService: { sign: jest.Mock; verify: jest.Mock };
  let googleVerifier: { verify: jest.Mock };

  beforeEach(async () => {
    userRepository = createRepositoryMock<User>();
    mitraProfileRepository = createRepositoryMock<MitraProfile>();
    orderRepository = createRepositoryMock<Order>();
    orderRepository.count = jest.fn().mockResolvedValue(0);
    identityRepository = createRepositoryMock<UserIdentity>();
    jwtService = { sign: jest.fn(), verify: jest.fn() };
    googleVerifier = { verify: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: userRepository },
        {
          provide: getRepositoryToken(MitraProfile),
          useValue: mitraProfileRepository,
        },
        { provide: getRepositoryToken(Order), useValue: orderRepository },
        {
          provide: getRepositoryToken(UserIdentity),
          useValue: identityRepository,
        },
        { provide: JwtService, useValue: jwtService },
        { provide: GoogleTokenVerifier, useValue: googleVerifier },
        { provide: DataSource, useValue: { createQueryRunner: jest.fn() } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('logs in a seeded user and never returns passwordHash', async () => {
    const user = await createSeedUser();
    userRepository.findOne.mockResolvedValue(user);
    jwtService.sign
      .mockReturnValueOnce('access-token')
      .mockReturnValueOnce('refresh-token');

    const result = await service.login({
      email: user.email,
      password: TEST_PASSWORD,
    });

    expect(result.tokens).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user.email).toBe(user.email);
  });

  it('rejects an invalid password', async () => {
    const user = await createSeedUser();
    userRepository.findOne.mockResolvedValue(user);

    await expect(
      service.login({ email: user.email, password: 'wrong-password' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('registers a new customer with a hashed password', async () => {
    userRepository.find.mockResolvedValue([]);
    userRepository.create.mockImplementation((value) => ({
      id: 'new-user-1',
      ...value,
    }));
    userRepository.save.mockResolvedValue(undefined);
    jwtService.sign
      .mockReturnValueOnce('access-token')
      .mockReturnValueOnce('refresh-token');

    const result = await service.registerCustomer({
      name: 'Customer Test',
      email: '  New.Customer@Test.SAFO.local ',
      password: TEST_PASSWORD,
      phone: '081111111111',
    });

    expect(result.message).toBe('Registrasi berhasil');
    expect(result.tokens).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user).toMatchObject({
      id: 'new-user-1',
      email: 'new.customer@test.safo.local',
      role: 'customer',
      isVip: false,
    });
    expect(result.mitra).toBeNull();
    const createdUser = userRepository.create.mock.calls[0][0];
    expect(createdUser.email).toBe('new.customer@test.safo.local');
    expect(createdUser.passwordHash).not.toBe(TEST_PASSWORD);
    expect(createdUser.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(userRepository.save).toHaveBeenCalled();
  });

  it('rejects registration when the email already exists (case-insensitive)', async () => {
    userRepository.find.mockResolvedValue([await createSeedUser()]);

    await expect(
      service.registerCustomer({
        name: 'Customer Test',
        email: 'CUSTOMER@test.safo.local',
        password: TEST_PASSWORD,
        phone: '081111111111',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('tells Google-only accounts to use Google instead of a password', async () => {
    userRepository.findOne.mockResolvedValue(
      await createSeedUser({ passwordHash: null }),
    );

    await expect(
      service.login({ email: 'customer@test.safo.local', password: 'anything' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: AuthErrorCode.PASSWORD_NOT_SET }),
    });
  });

  describe('Google OAuth', () => {
    const profile = {
      sub: 'google-sub-123',
      email: 'customer@test.safo.local',
      name: 'Google Customer',
    };

    beforeEach(() => {
      googleVerifier.verify.mockResolvedValue(profile);
      jwtService.sign.mockReturnValue('signed-token');
      identityRepository.create.mockImplementation((value) => value);
      identityRepository.save.mockImplementation(async (value) => value);
      identityRepository.findOne.mockResolvedValue(null);
    });

    it('logs in the user already linked to the Google identity', async () => {
      const user = await createSeedUser();
      identityRepository.findOne.mockResolvedValue({ userId: user.id, user });

      const result = await service.loginWithGoogle('id-token');

      expect(googleVerifier.verify).toHaveBeenCalledWith('id-token');
      expect(result.user.id).toBe(user.id);
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.tokens.accessToken).toBe('signed-token');
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('rejects a suspended linked user', async () => {
      const user = await createSeedUser({ status: UserStatus.SUSPENDED });
      identityRepository.findOne.mockResolvedValue({ userId: user.id, user });

      await expect(service.loginWithGoogle('id-token')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('never auto-links an existing password account: requires linking', async () => {
      userRepository.find.mockResolvedValue([
        await createSeedUser({ email: 'Customer@Test.SAFO.local' }),
      ]);

      await expect(service.loginWithGoogle('id-token')).rejects.toMatchObject({
        response: expect.objectContaining({
          code: AuthErrorCode.ACCOUNT_LINK_REQUIRED,
        }),
      });
      expect(identityRepository.save).not.toHaveBeenCalled();
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('refuses to guess when several accounts share the email by case', async () => {
      userRepository.find.mockResolvedValue([
        await createSeedUser({ id: 'a', email: 'customer@test.safo.local' }),
        await createSeedUser({ id: 'b', email: 'Customer@test.safo.local' }),
      ]);

      await expect(service.loginWithGoogle('id-token')).rejects.toMatchObject({
        response: expect.objectContaining({ code: AuthErrorCode.EMAIL_AMBIGUOUS }),
      });
    });

    it('creates a passwordless customer for a new email and links the identity', async () => {
      userRepository.create.mockImplementation((value) => ({ id: 'new-google-user', ...value }));
      userRepository.save.mockResolvedValue(undefined);

      const result = await service.loginWithGoogle('id-token');

      const created = userRepository.create.mock.calls[0][0];
      expect(created).toMatchObject({
        email: profile.email,
        name: profile.name,
        passwordHash: null,
        role: UserRole.CUSTOMER,
      });
      expect(identityRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'new-google-user',
          provider: 'google',
          providerSubject: profile.sub,
        }),
      );
      expect(result.user.id).toBe('new-google-user');
      expect(result.tokens.refreshToken).toBe('signed-token');
    });

    it('links a Google-only account whose identity row is missing', async () => {
      const user = await createSeedUser({ passwordHash: null });
      userRepository.find.mockResolvedValue([user]);

      const result = await service.loginWithGoogle('id-token');

      expect(identityRepository.save).toHaveBeenCalled();
      expect(result.user.id).toBe(user.id);
    });

    it('links Google to an existing account after the password is verified', async () => {
      const user = await createSeedUser();
      userRepository.find.mockResolvedValue([user]);

      const result = await service.linkGoogle('id-token', TEST_PASSWORD);

      expect(identityRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ userId: user.id, providerSubject: profile.sub }),
      );
      expect(result.user.id).toBe(user.id);
      expect(result.user.role).toBe(user.role);
    });

    it('does not link when the password is wrong', async () => {
      userRepository.find.mockResolvedValue([await createSeedUser()]);

      await expect(service.linkGoogle('id-token', 'wrong-password')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(identityRepository.save).not.toHaveBeenCalled();
    });

    it('does not link a Google identity that belongs to another user', async () => {
      const user = await createSeedUser();
      userRepository.find.mockResolvedValue([user]);
      identityRepository.findOne.mockResolvedValue({ userId: 'someone-else' });

      await expect(service.linkGoogle('id-token', TEST_PASSWORD)).rejects.toMatchObject({
        response: expect.objectContaining({ code: AuthErrorCode.GOOGLE_ALREADY_LINKED }),
      });
      expect(identityRepository.save).not.toHaveBeenCalled();
    });
  });
});
