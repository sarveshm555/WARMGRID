import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { config } from '../config/env.js';
import type {
  AuthTokenPayload,
  PublicUser,
  UserRecord,
  UserRole,
} from '../types/domain.js';
import { AppError } from '../middleware/validate.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}

let cognitoVerifier: ReturnType<typeof CognitoJwtVerifier.create> | null = null;

function getCognitoVerifier() {
  if (
    config.mode === 'aws' &&
    config.cognitoUserPoolId &&
    config.cognitoClientId
  ) {
    if (!cognitoVerifier) {
      cognitoVerifier = CognitoJwtVerifier.create({
        userPoolId: config.cognitoUserPoolId,
        tokenUse: 'id',
        clientId: config.cognitoClientId,
      });
    }
    return cognitoVerifier;
  }
  return null;
}

export function signLocalToken(payload: Omit<AuthTokenPayload, 'mode'>): string {
  return jwt.sign(
    { ...payload, mode: 'local' },
    config.jwtSecret,
    { expiresIn: '24h', issuer: 'warmgrid-local' }
  );
}

export async function verifyAuthToken(token: string): Promise<AuthTokenPayload> {
  const verifier = getCognitoVerifier();
  if (verifier) {
    try {
      const verified = await verifier.verify(token);
      const groups = Array.isArray(verified['cognito:groups'])
        ? verified['cognito:groups'].map((g) => String(g).toUpperCase())
        : [];
      const customRole = verified['custom:role']
        ? String(verified['custom:role']).toUpperCase()
        : undefined;
      // Prevent self-asserted custom:role=ADMIN unless user belongs to Cognito ADMIN group
      const rawRole = groups.includes('ADMIN')
        ? 'ADMIN'
        : customRole && customRole !== 'ADMIN'
          ? customRole
          : groups[0] ?? 'VOLUNTEER';
      const role = normalizeRole(rawRole);
      return {
        sub: String(verified.sub),
        email: String(verified.email ?? ''),
        name: String(verified.name ?? verified['cognito:username'] ?? 'User'),
        role,
        organizationId: verified['custom:organizationId']
          ? String(verified['custom:organizationId'])
          : undefined,
        mode: 'cognito',
      };
    } catch {
      // Do not silently accept forged tokens in AWS mode when Cognito is configured
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired Cognito token');
    }
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as AuthTokenPayload;
    return {
      sub: decoded.sub,
      email: decoded.email,
      name: decoded.name,
      role: normalizeRole(decoded.role),
      organizationId: decoded.organizationId,
      mode: 'local',
    };
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token');
  }
}

function normalizeRole(role: string): UserRole {
  const upper = role.toUpperCase();
  if (
    upper === 'ADMIN' ||
    upper === 'SHELTER_COORDINATOR' ||
    upper === 'COLLECTION_MANAGER' ||
    upper === 'VOLUNTEER'
  ) {
    return upper;
  }
  return 'VOLUNTEER';
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(
      new AppError(401, 'UNAUTHORIZED', 'Missing Bearer authorization token')
    );
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Empty authorization token'));
  }

  try {
    req.user = await verifyAuthToken(token);
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          `Role ${req.user.role} is not authorized for this operation`
        )
      );
    }
    return next();
  };
}

export function maskPhone(phone?: string): string | undefined {
  if (!phone) return undefined;
  if (phone.length <= 4) return '****';
  return `${'*'.repeat(Math.max(2, phone.length - 4))}${phone.slice(-4)}`;
}

export function toPublicUser(
  user: UserRecord,
  viewer?: AuthTokenPayload
): PublicUser {
  const showPhone =
    viewer && (viewer.role === 'ADMIN' || viewer.sub === user.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    organizationId: user.organizationId,
    phoneMasked: showPhone ? user.phone : maskPhone(user.phone),
    city: user.city,
    vehicleType: user.vehicleType,
    active: user.active,
    isSimulated: user.isSimulated,
    createdAt: user.createdAt,
  };
}
