import crypto from 'node:crypto';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  SignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { config } from '../config/env.js';
import type { IRepository } from '../db/repository.js';
import { signLocalToken, toPublicUser } from '../middleware/auth.js';
import { AppError } from '../middleware/validate.js';
import type { PublicUser, UserRecord, UserRole } from '../types/domain.js';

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
  }): Promise<{ token: string; user: PublicUser; authMode: string }> {
    const cognito = this.getCognitoClient();
    if (cognito && config.cognitoClientId) {
      await cognito.send(
        new SignUpCommand({
          ClientId: config.cognitoClientId,
          Username: input.email.toLowerCase(),
          Password: input.password,
          UserAttributes: [
            { Name: 'email', Value: input.email.toLowerCase() },
            { Name: 'name', Value: input.name },
            { Name: 'custom:role', Value: input.role },
          ],
        })
      );
    }

    const now = new Date().toISOString();
    const record: UserRecord = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: hashPassword(input.password),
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

    const token = signLocalToken({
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
        mode: 'local',
      }),
      authMode: cognito ? 'cognito' : 'local-jwt',
    };
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ token: string; user: PublicUser; authMode: string }> {
    const emailLower = input.email.toLowerCase();
    const cognito = this.getCognitoClient();

    if (cognito && config.cognitoClientId) {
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
      const idToken = authRes.AuthenticationResult?.IdToken;
      if (!idToken) {
        throw new AppError(
          401,
          'AUTH_FAILED',
          'Cognito authentication did not return an ID token'
        );
      }
      const user = await this.repo.getUserByEmail(emailLower);
      if (!user) {
        throw new AppError(
          404,
          'USER_PROFILE_MISSING',
          'User authenticated in Cognito but profile is missing in DynamoDB'
        );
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
    };
  }
}
