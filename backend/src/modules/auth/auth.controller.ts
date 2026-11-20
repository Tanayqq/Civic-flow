import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../../infrastructure/db';
import { env } from '../../config/env';
import { randomUUID } from 'crypto';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';

import { validateAndNormalizeIndianPhone } from './phone-validator';
import { validateNewPassword } from './password-validator';

const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().superRefine((val, ctx) => {
    const result = validateNewPassword(val);
    if (!result.isValid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: result.error,
      });
    }
  }),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  phone: z.string().optional().nullable().superRefine((val, ctx) => {
    if (val !== undefined && val !== null && val.trim() !== '') {
      const result = validateAndNormalizeIndianPhone(val);
      if (!result.isValid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: result.error,
        });
      }
    }
  }),
  consentGiven: z.literal(true, {
    errorMap: () => ({ message: 'DPDP consent must be accepted to register' }),
  }),
});

const GUEST_ROLE = 'guest';
const userSelect = { id: true, email: true, name: true, phone: true, role: true, consent_given_at: true, consent_version: true, created_at: true } as const;

function hasCsrfHeader(req: Request) {
  const h = req.headers['x-csrf-token'] || req.headers['x-requested-with'] || req.headers['x-csrf-protection'];
  return typeof h === 'string' && h.trim() !== '';
}

function guestUserId(req: Request): string | null {
  const token = req.cookies?.token;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as { userId?: string; role?: string };
    return payload.role === GUEST_ROLE && payload.userId ? payload.userId : null;
  } catch { return null; }
}

const guestSchema = z.object({
  consentGiven: z.literal(true, { errorMap: () => ({ message: 'DPDP consent must be accepted to continue' }) }),
});

/** Starts a no-signup session: a guest account the citizen can later upgrade by registering. */
export async function startGuest(req: Request, res: Response, next: NextFunction) {
  try {
    guestSchema.parse(req.body);
    const user = await prisma.user.create({
      data: {
        email: `guest-${randomUUID()}@guest.invalid`,
        // Random secret nobody knows, so the guest record can never be logged into by password.
        password_hash: await bcrypt.hash(randomUUID(), 10),
        name: 'Guest',
        role: GUEST_ROLE,
        consent_given_at: new Date(),
        consent_version: 'dpdp_2023_v1',
      },
      select: userSelect,
    });
    const token = jwt.sign({ userId: user.id, email: user.email, role: user.role }, env.JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, getAuthCookieOptions());
    return res.status(201).json({ success: true, data: { user: { ...user, phone_verified: false } } });
  } catch (err) {
    return next(err);
  }
}

function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.NODE_ENV === 'production',
    sameSite: env.COOKIE_SAME_SITE as 'lax' | 'strict' | 'none',
    domain: env.COOKIE_DOMAIN || undefined,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const validated = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { email: validated.email.toLowerCase() },
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'USER_EXISTS',
          message: 'An account with this email already exists.',
        },
      });
    }

    const normalizedPhone = validateAndNormalizeIndianPhone(validated.phone).normalized ?? null;

    const guestId = guestUserId(req);
    // The register path is CSRF-exempt, so taking over a guest's reports must prove same-site intent.
    if (guestId && !hasCsrfHeader(req)) {
      return res.status(403).json({ success: false, error: { code: 'CSRF_PROTECTION_REQUIRED', message: 'Upgrading a guest session requires a CSRF protection header.' } });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(validated.password, salt);

    const data = {
      email: validated.email.toLowerCase(),
      password_hash: passwordHash,
      name: validated.name,
      phone: normalizedPhone,
      role: 'citizen',
      consent_given_at: new Date(),
      consent_version: 'dpdp_2023_v1',
    };
    // A guest who registers keeps their drafts: the guest record becomes the account.
    // Conditioned on role so only one concurrent registration can claim the guest; a loser creates a fresh account.
    const claimed = guestId ? (await prisma.user.updateMany({ where: { id: guestId, role: GUEST_ROLE }, data })).count === 1 : false;
    const user = claimed
      ? await prisma.user.findUniqueOrThrow({ where: { id: guestId! }, select: userSelect })
      : await prisma.user.create({ data, select: userSelect });

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Secure authentication cookie
    res.cookie('token', token, getAuthCookieOptions());

    // Token and password hash are not exposed in response body
    return res.status(201).json({
      success: true,
      data: {
        user: {
          ...user,
          phone_verified: false,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const validated = loginSchema.parse(req.body);

    // Legacy Bcrypt Account Compatibility:
    // Bcrypt natively processes the first 72 bytes of password key material.
    // Legacy accounts that registered with passwords longer than 72 bytes had their
    // hashes generated based on this initial 72-byte segment. To preserve existing users'
    // ability to log in without locking them out or silently altering stored hashes,
    // we do not reject longer inputs at login; verification is delegated directly to
    // bcrypt.compare. New registrations remain strictly guarded to <= 72 bytes.
    const user = await prisma.user.findUnique({
      where: { email: validated.email.toLowerCase() },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        },
      });
    }

    const isValidPassword = await bcrypt.compare(validated.password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        },
      });
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Secure authentication cookie
    res.cookie('token', token, getAuthCookieOptions());

    // Token and password hash are not exposed in response body
    return res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          phone: user.phone,
          phone_verified: false,
          role: user.role,
          consent_given_at: user.consent_given_at,
          consent_version: user.consent_version,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function logout(_req: Request, res: Response) {
  const { maxAge, ...clearOptions } = getAuthCookieOptions();
  res.clearCookie('token', clearOptions);
  return res.json({
    success: true,
    data: { message: 'Logged out successfully.' },
  });
}

export async function getMe(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        role: true,
        consent_given_at: true,
        consent_version: true,
        created_at: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'User not found' },
      });
    }

    return res.json({
      success: true,
      data: {
        user: {
          ...user,
          phone_verified: false,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

// Requirement (7): Deletion-ready schema & DPDP Right to Erasure
export async function deleteMyData(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.userId;

    // Delete user (cascades to complaints, evidence, notifications, audit logs)
    await prisma.user.delete({
      where: { id: userId },
    });

    res.clearCookie('token');
    return res.json({
      success: true,
      data: { message: 'Account and associated personal data deleted successfully per DPDP compliance.' },
    });
  } catch (err) {
    return next(err);
  }
}
