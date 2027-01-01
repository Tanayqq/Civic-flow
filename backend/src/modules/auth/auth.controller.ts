import { storageProvider } from '../../infrastructure/providers/storage.provider';
import { storageFailureCode } from '../../infrastructure/providers/storage-diagnostics';
import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { prisma } from '../../infrastructure/db';
import { env } from '../../config/env';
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

    const guestId = guestUserId(req);
    // The register path is CSRF-exempt, so taking over a guest's reports must prove same-site intent.
    if (guestId && !hasCsrfHeader(req)) {
      return res.status(403).json({ success: false, error: { code: 'CSRF_PROTECTION_REQUIRED', message: 'Upgrading a guest session requires a CSRF protection header.' } });
    }

    const normalizedPhone = validateAndNormalizeIndianPhone(validated.phone).normalized ?? null;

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
  } catch (err: any) {
    // The same email was registered by a simultaneous request after the check above.
    if (err?.code === 'P2002') {
      return res.status(409).json({ success: false, error: { code: 'USER_EXISTS', message: 'An account with this email already exists.' } });
    }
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

// Removes a user's stored photos, then the user and (by cascade) their reports. Shared by
// self-service deletion and the expired-guest cleanup.
export async function deleteUserAndData(userId: string): Promise<void> {
    const photoPaths = async (db: Pick<typeof prisma, 'evidence'>) =>
      (await db.evidence.findMany({ where: { complaint: { user_id: userId } }, select: { file_path: true } })).map(p => p.file_path);
    const removePhotos = async (paths: string[]) => {
      for (const file_path of paths) {
        try { await storageProvider.deleteFile(file_path); }
        catch (error) {
          console.error('[ACCOUNT_PHOTO_DELETE_FAILED]', storageFailureCode(error));
          throw Object.assign(new Error('Photo cleanup did not finish; retry account deletion.'), {statusCode:503, code:'ACCOUNT_PHOTO_DELETE_FAILED'});
        }
      }
    };

    // Slow storage deletes run outside any transaction, so a timeout can never roll back
    // database work after photos are gone. Deletes are idempotent: a failure leaves the
    // account in place and a retry finishes the job.
    const removed = await photoPaths(prisma);
    await removePhotos(removed);
    await prisma.$transaction(async tx => {
      // Coordinate with in-flight photo uploads before the final check.
      const owner = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
      if (!owner.length) return;
      // Only photos uploaded during the first pass are left (normally none), so the lock is brief.
      const done = new Set(removed);
      await removePhotos((await photoPaths(tx)).filter(p => !done.has(p)));
      await tx.user.delete({ where: { id: userId } });
    }, { timeout: 120_000 });
}

// Requirement (7): Deletion-ready schema & DPDP Right to Erasure
export async function deleteMyData(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await deleteUserAndData(req.user!.userId);

    const { maxAge, ...clearOptions } = getAuthCookieOptions();
    res.clearCookie('token', clearOptions);
    return res.json({
      success: true,
      data: { message: 'Account, associated database records and current stored photos deleted.' },
    });
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ACCOUNT_PHOTO_DELETE_FAILED') {
      return res.status(503).json({success:false,error:{code:'ACCOUNT_PHOTO_DELETE_FAILED',message:'Photo cleanup did not finish; retry account deletion.'}});
    }
    return next(err);
  }
}

export async function exportMyData(req:AuthenticatedRequest,res:Response,next:NextFunction){try{
 const userId=req.user!.userId;
 const user=await prisma.user.findUnique({where:{id:userId},select:{id:true,email:true,name:true,phone:true,role:true,consent_given_at:true,consent_version:true,created_at:true,updated_at:true}});if(!user)return res.status(404).json({success:false});
 const complaints=await prisma.complaint.findMany({where:{user_id:userId},include:{evidence:{select:{id:true,mime_type:true,file_size:true,server_sha256:true,server_received_at:true,is_live_captured:true,captured_at:true,gps_lat:true,gps_lng:true,gps_accuracy:true,location_source:true}},status_history:true}});
 const audit=await prisma.auditLog.findMany({where:{user_id:userId},select:{id:true,action:true,entity:true,entity_id:true,metadata:true,created_at:true}});
 const notifications=await prisma.notification.findMany({where:{user_id:userId}});
 res.set('Cache-Control','private, no-store');return res.json({success:true,data:{exportedAt:new Date().toISOString(),user,complaints,audit,notifications,photoNote:'Photo metadata is included. Download photo bytes separately from your private case pages before deleting your account.'}});
}catch(e){next(e);}}
