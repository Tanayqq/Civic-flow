import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../../infrastructure/db';
import { env } from '../../config/env';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';

const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  phone: z.string().optional(),
  consentGiven: z.literal(true, {
    errorMap: () => ({ message: 'DPDP consent must be accepted to register' }),
  }),
});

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

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(validated.password, salt);

    const user = await prisma.user.create({
      data: {
        email: validated.email.toLowerCase(),
        password_hash: passwordHash,
        name: validated.name,
        phone: validated.phone,
        consent_given_at: new Date(),
        consent_version: 'dpdp_2023_v1',
      },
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

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Configurable production cookie settings (Item 5)
    res.cookie('token', token, getAuthCookieOptions());

    return res.status(201).json({
      success: true,
      data: {
        user,
        token, // Included for cross-environment testing
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const validated = loginSchema.parse(req.body);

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

    // Configurable production cookie settings (Item 5)
    res.cookie('token', token, getAuthCookieOptions());

    return res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          phone: user.phone,
          role: user.role,
          consent_given_at: user.consent_given_at,
          consent_version: user.consent_version,
        },
        token,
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
      data: { user },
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
