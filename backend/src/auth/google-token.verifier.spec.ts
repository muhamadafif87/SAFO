import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import { GoogleTokenVerifier } from './google-token.verifier';

describe('GoogleTokenVerifier', () => {
  const config = (ids?: string) =>
    ({ get: jest.fn().mockReturnValue(ids) }) as unknown as ConfigService;

  const mockPayload = (payload: Record<string, unknown> | undefined) =>
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue({ getPayload: () => payload } as never);

  afterEach(() => jest.restoreAllMocks());

  it('returns a normalized profile for a valid, verified token', async () => {
    const spy = mockPayload({
      sub: 'sub-1',
      email: ' User@Gmail.com ',
      email_verified: true,
      name: 'User Name',
    });
    const verifier = new GoogleTokenVerifier(config('web-id, android-id'));

    await expect(verifier.verify('token')).resolves.toEqual({
      sub: 'sub-1',
      email: 'user@gmail.com',
      name: 'User Name',
    });
    expect(spy).toHaveBeenCalledWith({
      idToken: 'token',
      audience: ['web-id', 'android-id'],
    });
  });

  it('rejects tokens whose email is not verified by Google', async () => {
    mockPayload({ sub: 'sub-1', email: 'a@b.com', email_verified: false });
    const verifier = new GoogleTokenVerifier(config('web-id'));

    await expect(verifier.verify('token')).rejects.toThrow(UnauthorizedException);
  });

  it('rejects tokens that fail signature/audience verification', async () => {
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockRejectedValue(new Error('Wrong recipient') as never);
    const verifier = new GoogleTokenVerifier(config('web-id'));

    await expect(verifier.verify('token')).rejects.toThrow(UnauthorizedException);
  });

  it('fails closed when no client ID is configured', async () => {
    const verifier = new GoogleTokenVerifier(config(undefined));

    await expect(verifier.verify('token')).rejects.toThrow(ServiceUnavailableException);
  });
});
