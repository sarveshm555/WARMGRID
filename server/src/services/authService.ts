import crypto from 'node:crypto';
import {
  AdminConfirmSignUpCommand,
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  SignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { config } from '../config/env.js';
import type { IRepository } from '../db/repository.js';
import {
  signLocalToken,
  toPublicUser,
  verifyAuthToken,
} from '../middleware/auth.js';
import { AppError } from '../middleware/validate.js';
import type { PublicUser, UserRecord, UserRole } from '../types/domain.js';
import { telemetryService } from './telemetryService.js';

function mapCognitoError(err: unknown): AppError {
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name: unknown }).name)
      : '';
  const message =
    err instanceof Error ? err.message : 'Authentication service error';

  switch (name) {
    case 'UserNotFoundException':
      return new AppError(
        401,
        'INVALID_CREDENTIALS',
        'No account exists for this email in Amazon Cognito. Please register an account first.'
      );
    case 'NotAuthorizedException':
      return new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email or password.'
      );
    case 'UserNotConfirmedException':
      return new AppError(
        403,
        'USER_NOT_CONFIRMED',
        'Your Cognito account is not confirmed yet.'
      );
    case 'PasswordResetRequiredException':
      return new AppError(
        403,
        'PASSWORD_RESET_REQUIRED',
        'A password reset is required before signing in.'
      );
    case 'UsernameExistsException':
      return new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email already exists.'
      );
    case 'InvalidPasswordException':
      return new AppError(
        400,
        'INVALID_PASSWORD',
        'Password must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.'
      );
    case 'InvalidParameterException':
      return new AppError(400, 'VALIDATION_ERROR', message);
    case 'TooManyRequestsException':
    case 'LimitExceededException':
      return new AppError(
        429,
        'RATE_LIMITED',
        'Too many authentication attempts. Please wait a minute and retry.'
      );
    default:
      telemetryService.logError('COGNITO_AUTH_ERROR', message, { name });
      return new AppError(
        502,
        'COGNITO_SERVICE_ERROR',
        'Authentication service could not complete the request. Please try again.'
      );
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export class AuthService {
  private cognitoClient: CognitoIdentityProviderClient | null = null;

  constructor(private readonly repo: IRepository) {}

  private getCognitoClient(): CognitoIdentityProviderClient | null {
    if (config.mode === 'aws' && config.cognitoClientId) {
      if (!this.cognitoClient) {
        this.cognitoClient = new CognitoIdentityProviderClient({
          region: config.awsRegion,
        });
      }
      return this.cognitoClient;
    }
    return null;
  }

  async register(input: {
    name: string;
    email: string;
    password: string;
    role: Exclude<UserRole, 'ADMIN'>;
    city: string;
    phone?: string;
    vehicleType?: string;
    organizationId?: string;
  }): Promise<{
    token: string;
    user: PublicUser;
    authMode: string;
    mode: 'local' | 'aws';
  }> {
    const emailLower = input.email.toLowerCase();
    const existing = await this.repo.getUserByEmail(emailLower);
    if (existing) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email already exists'
      );
    }

    const cognito = this.getCognitoClient();
    let userId = `usr-${crypto.randomUUID().slice(0, 8)}`;
    let issuedToken: string | null = null;

    if (cognito && config.cognitoClientId) {
      try {
        const signUpRes = await cognito.send(
          new SignUpCommand({
            ClientId: config.cognitoClientId,
            Username: emailLower,
            Password: input.password,
            UserAttributes: [
              { Name: 'email', Value: emailLower },
              { Name: 'name', Value: input.name },
              { Name: 'custom:role', Value: input.role },
            ],
          })
        );
        if (signUpRes.UserSub) {
          userId = signUpRes.UserSub;
        }
        if (!signUpRes.UserConfirmed && config.cognitoUserPoolId) {
          await cognito.send(
            new AdminConfirmSignUpCommand({
              UserPoolId: config.cognitoUserPoolId,
              Username: emailLower,
            })
          );
        }
        const authRes = await cognito.send(
          new InitiateAuthCommand({
            AuthFlow: 'USER_PASSWORD_AUTH',
            ClientId: config.cognitoClientId,
            AuthParameters: {
              USERNAME: emailLower,
              PASSWORD: input.password,
            },
          })
        );
        issuedToken = authRes.AuthenticationResult?.IdToken ?? null;
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw mapCognitoError(err);
      }

      if (!issuedToken) {
        throw new AppError(
          502,
          'COGNITO_TOKEN_ERROR',
          'Cognito user created but ID token issuance failed'
        );
      }
    }

    const now = new Date().toISOString();
    const record: UserRecord = {
      id: userId,
      name: input.name,
      email: emailLower,
      passwordHash: cognito ? 'COGNITO_MANAGED' : hashPassword(input.password),
      role: input.role,
      city: input.city,
      phone: input.phone,
      vehicleType: input.vehicleType,
      organizationId: input.organizationId,
      active: true,
      isSimulated: false,
      createdAt: now,
      updatedAt: now,
    };

    const created = await this.repo.createUser(record);
    await this.repo.addAuditEvent({
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      actorUserId: created.id,
      actorRole: created.role,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: created.id,
      summary: `Registered ${created.role} account for ${created.name} (${created.city})`,
      createdAt: now,
    });

    const token =
      issuedToken ??
      signLocalToken({
        sub: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        organizationId: created.organizationId,
      });

    return {
      token,
      user: toPublicUser(created, {
        sub: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        mode: cognito ? 'cognito' : 'local',
      }),
      authMode: cognito ? 'cognito' : 'local-jwt',
      mode: config.mode,
    };
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<{
    token: string;
    user: PublicUser;
    authMode: string;
    mode: 'local' | 'aws';
  }> {
    const emailLower = input.email.toLowerCase();
    const cognito = this.getCognitoClient();

    if (cognito && config.cognitoClientId) {
      let idToken: string | undefined;
      try {
        const authRes = await cognito.send(
          new InitiateAuthCommand({
            AuthFlow: 'USER_PASSWORD_AUTH',
            ClientId: config.cognitoClientId,
            AuthParameters: {
              USERNAME: emailLower,
              PASSWORD: input.password,
            },
          })
        );
        idToken = authRes.AuthenticationResult?.IdToken;
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw mapCognitoError(err);
      }

      if (!idToken) {
        throw new AppError(
          401,
          'AUTH_FAILED',
          'Cognito authentication did not return an ID token'
        );
      }

      let user = await this.repo.getUserByEmail(emailLower);
      if (!user) {
        // Sync DynamoDB profile if user was provisioned directly in Cognito Console
        const verified = await verifyAuthToken(idToken);
        const now = new Date().toISOString();
        user = await this.repo.createUser({
          id: verified.sub,
          name: verified.name || emailLower.split('@')[0],
          email: emailLower,
          passwordHash: 'COGNITO_MANAGED',
          role: verified.role,
          city: 'Unassigned',
          organizationId: verified.organizationId,
          active: true,
          isSimulated: false,
          createdAt: now,
          updatedAt: now,
        });
      }
      if (!user.active) {
        throw new AppError(403, 'ACCOUNT_DISABLED', 'User account is disabled');
      }
      return {
        token: idToken,
        user: toPublicUser(user, {
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          mode: 'cognito',
        }),
        authMode: 'cognito',
        mode: config.mode,
      };
    }

    const user = await this.repo.getUserByEmail(emailLower);
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email or password'
      );
    }
    if (!user.active) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'User account is disabled');
    }

    const token = signLocalToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: user.organizationId,
    });

    return {
      token,
      user: toPublicUser(user, {
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        mode: 'local',
      }),
      authMode: 'local-jwt',
      mode: config.mode,
    };
  }
}
