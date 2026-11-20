import { storageProvider } from '../infrastructure/providers/storage.provider';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../app';
import { prisma } from '../infrastructure/db';
import { errorHandler } from '../middleware/error.middleware';

describe('Auth, Registration Validation & DPDP Consent API', () => {
  const testEmail = `test-user-${Date.now()}@example.com`;
  const validSecurePassword = 'SecureCitizen2026!Pass'; // 22 characters
  let authCookie: string;

  beforeAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { contains: 'test-user-' } },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { contains: 'test-user-' } },
    });
  });

  it('rejects registration if DPDP informed consent is not granted', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: testEmail,
        password: validSecurePassword,
        name: 'Test Citizen',
        consentGiven: false,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('registers user and issues httpOnly cookie without exposing tokens or password hashes', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: testEmail,
        password: validSecurePassword,
        name: 'Test Citizen',
        phone: '9876543210',
        consentGiven: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(testEmail);
    expect(res.body.data.user.consent_version).toBe('dpdp_2023_v1');

    // Phone is normalized and explicitly labeled unverified
    expect(res.body.data.user.phone).toBe('+919876543210');
    expect(res.body.data.user.phone_verified).toBe(false);

    // Requirement 5: Tokens, passwords, and password_hashes are NEVER exposed in response body
    expect(res.body.data.token).toBeUndefined();
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.password_hash).toBeUndefined();

    // Authentication token is delivered exclusively via httpOnly cookie
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const tokenCookie = cookies.find((c: string) => c.includes('token='));
    expect(tokenCookie).toBeDefined();
    expect(tokenCookie).toContain('HttpOnly');
    authCookie = tokenCookie.split(';')[0];
  });

  it('logs in registered user with credentials and returns httpOnly cookie without exposing token in body', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testEmail,
        password: validSecurePassword,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(testEmail);
    expect(res.body.data.user.phone_verified).toBe(false);

    // Token and password hash are not in body
    expect(res.body.data.token).toBeUndefined();
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.password_hash).toBeUndefined();

    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('HttpOnly');
  });

  it('authenticates user session with cookie via GET /api/auth/me', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', authCookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(testEmail);
    expect(res.body.data.user.phone_verified).toBe(false);
    expect(res.body.data.user.password_hash).toBeUndefined();
  });

  // =========================================================================
  // Phone Validation & Normalization Regression Tests (Requirement 1 & 2)
  // =========================================================================
  describe('Indian Mobile Phone Validation & Normalization', () => {
    it('allows registration with optional empty phone number', async () => {
      const email = `test-user-empty-phone-${Date.now()}@example.com`;
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email,
          password: validSecurePassword,
          name: 'No Phone Citizen',
          phone: '',
          consentGiven: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.user.phone).toBeNull();
      expect(res.body.data.user.phone_verified).toBe(false);
    });

    it('normalizes +91 formatted numbers with spaces and hyphens to +91XXXXXXXXXX', async () => {
      const email = `test-user-plus91-${Date.now()}@example.com`;
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email,
          password: validSecurePassword,
          name: 'Plus91 Citizen',
          phone: '+91 98765-43210',
          consentGiven: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.user.phone).toBe('+919876543210');
      expect(res.body.data.user.phone_verified).toBe(false);
    });

    it('rejects mobile numbers not starting with 6, 7, 8, or 9', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-badprefix-${Date.now()}@example.com`,
          password: validSecurePassword,
          name: 'Bad Prefix Citizen',
          phone: '5876543210',
          consentGiven: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.details[0].message).toContain('starting with 6, 7, 8, or 9');
    });

    it('rejects malformed numbers containing non-numeric characters', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-letters-${Date.now()}@example.com`,
          password: validSecurePassword,
          name: 'Letters Citizen',
          phone: '98765abcde',
          consentGiven: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects numbers that are too short or too long', async () => {
      const shortRes = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-short-${Date.now()}@example.com`,
          password: validSecurePassword,
          name: 'Short Citizen',
          phone: '98765432',
          consentGiven: true,
        });
      expect(shortRes.status).toBe(400);

      const longRes = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-long-${Date.now()}@example.com`,
          password: validSecurePassword,
          name: 'Long Citizen',
          phone: '9876543210999',
          consentGiven: true,
        });
      expect(longRes.status).toBe(400);
    });

    it('rejects non-Indian country codes', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-us-${Date.now()}@example.com`,
          password: validSecurePassword,
          name: 'US Number Citizen',
          phone: '+1 9876543210',
          consentGiven: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================================================
  // Password Policy, Blocklist & Bcrypt 72-Byte Limit Tests (Requirement 3 & 4)
  // =========================================================================
  describe('Password Policy & Bcrypt Limits', () => {
    it('rejects passwords shorter than 15 characters', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-shortpwd-${Date.now()}@example.com`,
          password: 'Password12345!', // 14 characters
          name: 'Short Password Citizen',
          consentGiven: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.details[0].message).toContain('at least 15 characters');
    });

    it('rejects common passwords matching the documented blocklist', async () => {
      const blockedPasswords = [
        'passwordpassword',          // 16 chars
        'password1234567',          // 15 chars
        '123456789012345',          // 15 chars
        'correcthorsebatterystaple', // 25 chars
        'bengaluru123456',          // 15 chars
      ];

      for (const pwd of blockedPasswords) {
        const res = await request(app)
          .post('/api/auth/register')
          .send({
            email: `test-user-block-${Date.now()}@example.com`,
            password: pwd,
            name: 'Blocklist Citizen',
            consentGiven: true,
          });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.details[0].message).toContain('too common');
      }
    });

    it('rejects repetitive single-character sequences', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-repeat-${Date.now()}@example.com`,
          password: 'aaaaaaaaaaaaaaaa', // 16 repetitive chars
          name: 'Repetitive Citizen',
          consentGiven: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.details[0].message).toContain('repetitive');
    });

    it('allows long passphrases with spaces (NIST SP 800-63B)', async () => {
      const email = `test-user-spaces-${Date.now()}@example.com`;
      const passphraseWithSpaces = 'bengaluru metro green line transit'; // 34 characters

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email,
          password: passphraseWithSpaces,
          name: 'Passphrase Citizen',
          consentGiven: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      // Verify login works with the exact space-separated passphrase
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email,
          password: passphraseWithSpaces,
        });
      expect(loginRes.status).toBe(200);
    });

    it('rejects passwords exceeding bcrypt 72-byte limit, including multibyte characters without silent truncation', async () => {
      // 25 Kannada characters, each 3 bytes in UTF-8 = 75 bytes (> 72 bytes)
      const multibyteOverLimit = 'ನಾಗರಿಕನೋಂದಣಿಕನ್ನಡಭಾಷೆ೧೨೩೪೫೬೭';
      expect(Buffer.byteLength(multibyteOverLimit, 'utf8')).toBeGreaterThan(72);

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-multibyte-${Date.now()}@example.com`,
          password: multibyteOverLimit,
          name: 'Multibyte Citizen',
          consentGiven: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.details[0].message).toContain('72-byte limit');
    });

    it('rejects passwords with fewer than 15 supplementary Unicode characters despite UTF-16 length >= 15', async () => {
      // 10 emojis: UTF-16 string.length is 20, but Unicode code point count is 10 (< 15)
      const tenEmojis = '😀'.repeat(10);
      expect(tenEmojis.length).toBe(20);
      expect([...tenEmojis].length).toBe(10);

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: `test-user-emojis-${Date.now()}@example.com`,
          password: tenEmojis,
          name: 'Emoji Citizen',
          consentGiven: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.details[0].message).toContain('at least 15 characters');
    });

    it('allows registration with valid multibyte passwords meeting both Unicode length and 72-byte limit', async () => {
      // 16 Unicode code points, UTF-8 byte length is 45 bytes (<= 72 bytes)
      const validKannadaPassword = 'ಕನ್ನಡಭಾಷೆ೧೨೩೪೫೬೭';
      expect([...validKannadaPassword].length).toBeGreaterThanOrEqual(15);
      expect(Buffer.byteLength(validKannadaPassword, 'utf8')).toBeLessThanOrEqual(72);

      const email = `test-user-kannada-valid-${Date.now()}@example.com`;
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email,
          password: validKannadaPassword,
          name: 'Kannada Citizen',
          consentGiven: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      // Verify login works with the multibyte password
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email,
          password: validKannadaPassword,
        });
      expect(loginRes.status).toBe(200);
    });

    it('preserves existing users ability to log in with shorter passwords', async () => {
      const legacyEmail = `test-user-legacy-${Date.now()}@example.com`;
      const legacyShortPassword = 'OldPassword8!'; // 13 chars (< 15 chars)

      // Seed existing legacy user directly in the database
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(legacyShortPassword, salt);

      await prisma.user.create({
        data: {
          email: legacyEmail,
          password_hash: passwordHash,
          name: 'Legacy Citizen',
          role: 'citizen',
          consent_given_at: new Date(),
          consent_version: 'dpdp_2023_v1',
        },
      });

      // Existing user logs in successfully without being blocked by registration min-15 rule
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: legacyEmail,
          password: legacyShortPassword,
        });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.data.user.email).toBe(legacyEmail);
    });

    it('preserves login compatibility for existing accounts whose password exceeds 72 bytes', async () => {
      const legacyLongEmail = `test-user-legacy-long-${Date.now()}@example.com`;
      // 80-character / 80-byte password created before 72-byte registration limit
      const legacyLongPassword = 'A'.repeat(80);
      expect(Buffer.byteLength(legacyLongPassword, 'utf8')).toBe(80);

      // Seed existing legacy user directly in database using native bcrypt hash
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(legacyLongPassword, salt);

      await prisma.user.create({
        data: {
          email: legacyLongEmail,
          password_hash: passwordHash,
          name: 'Legacy Long Password Citizen',
          role: 'citizen',
          consent_given_at: new Date(),
          consent_version: 'dpdp_2023_v1',
        },
      });

      // Legacy account must log in successfully without blanket >72-byte rejection
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: legacyLongEmail,
          password: legacyLongPassword,
        });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.data.user.email).toBe(legacyLongEmail);
    });
  });

  // =========================================================================
  // Simplified Production Error Logging & Secret Redaction (Requirement 3)
  // =========================================================================
  describe('Simplified Production Error Logging & Information Leakage Protection', () => {
    it('logs only fixed event label and allowlisted diagnostic code for 5xx errors; hides unquoted passwords and unfamiliar nested keys from logs and responses', () => {
      const errorLogs: any[] = [];
      const originalConsoleError = console.error;
      console.error = (...args: any[]) => {
        errorLogs.push(args);
      };

      try {
        const unquotedMultiwordPassword = 'unquoted multiword password with spaces & symbols!';
        const rawInternalError = Object.assign(
          new Error(`Fatal system failure involving ${unquotedMultiwordPassword}`),
          {
            statusCode: 500,
            code: 'UNRECOGNIZED_ARBITRARY_CODE_WITH_LEAK', // Unknown code must become INTERNAL_SERVER_ERROR
            unfamiliarNestedKey: {
              unfamiliarSubKey: {
                nestedSecret: 'super-unfamiliar-secret-token-xyz',
                unquotedCredential: unquotedMultiwordPassword,
              },
            },
            arbitraryArray: [
              { customKey: 'another-unfamiliar-secret-999' },
            ],
          }
        );

        let responseStatus = 0;
        let responseJson: any = null;

        const mockRes: any = {
          status: (code: number) => {
            responseStatus = code;
            return {
              json: (data: any) => {
                responseJson = data;
                return mockRes;
              },
            };
          },
        };

        errorHandler(rawInternalError, {} as any, mockRes, () => {});

        // 1. HTTP Response must be a generic public 5xx message without raw error message or secrets
        expect(responseStatus).toBe(500);
        expect(responseJson.success).toBe(false);
        expect(responseJson.error.code).toBe('INTERNAL_SERVER_ERROR');
        expect(responseJson.error.message).toBe('An unexpected internal error occurred. Please try again later.');

        const responseString = JSON.stringify(responseJson);
        expect(responseString).not.toContain(unquotedMultiwordPassword);
        expect(responseString).not.toContain('super-unfamiliar-secret-token-xyz');
        expect(responseString).not.toContain('another-unfamiliar-secret-999');
        expect(responseString).not.toContain('Fatal system failure');

        // 2. Production logs must ONLY contain the fixed event label and an allowlisted diagnostic code.
        // Unknown codes must become INTERNAL_SERVER_ERROR. No stacks, messages, bodies, or nested keys.
        expect(errorLogs).toEqual([
          ['[UNEXPECTED_SERVER_ERROR]', 'INTERNAL_SERVER_ERROR'],
        ]);

        const flattenedLogs = JSON.stringify(errorLogs);
        expect(flattenedLogs).not.toContain(unquotedMultiwordPassword);
        expect(flattenedLogs).not.toContain('super-unfamiliar-secret-token-xyz');
        expect(flattenedLogs).not.toContain('another-unfamiliar-secret-999');
        expect(flattenedLogs).not.toContain('Fatal system failure');
        expect(flattenedLogs).not.toContain('UNRECOGNIZED_ARBITRARY_CODE_WITH_LEAK');
      } finally {
        console.error = originalConsoleError;
      }
    });

    it('logs an allowlisted diagnostic code when present on 5xx error', () => {
      const errorLogs: any[] = [];
      const originalConsoleError = console.error;
      console.error = (...args: any[]) => {
        errorLogs.push(args);
      };

      try {
        const dbError = Object.assign(new Error('Connection dropped'), {
          statusCode: 500,
          code: 'DATABASE_CONNECTION_ERROR',
          arbitraryProp: 'should-not-be-logged',
        });

        const mockRes: any = {
          status: () => mockRes,
          json: () => mockRes,
        };

        errorHandler(dbError, {} as any, mockRes, () => {});

        // Only fixed label and allowlisted code logged
        expect(errorLogs).toEqual([
          ['[UNEXPECTED_SERVER_ERROR]', 'DATABASE_CONNECTION_ERROR'],
        ]);
      } finally {
        console.error = originalConsoleError;
      }
    });
  });

  // =========================================================================
  // Erasure & Deletion
  // =========================================================================
  it('keeps the account and evidence references on storage failure, then removes the photos on retry', async () => {
    const user = await prisma.user.findUniqueOrThrow({where:{email:testEmail}});
    const category = await prisma.issueCategory.findFirstOrThrow();
    const complaint = await prisma.complaint.create({data:{civicflow_id:`ERASE-${user.id}`,user_id:user.id,category_id:category.category_id,description:'Deletion test',location_lat:12,location_lng:77,status:'DRAFT'}});
    const key = `evidence/${complaint.id}-deletion-test.jpeg`;
    const evidence = {complaint_id:complaint.id,file_size:3,mime_type:'image/jpeg',server_sha256:'a'.repeat(64),server_received_at:new Date()};
    await prisma.evidence.createMany({data:[{...evidence,file_path:key},{...evidence,file_path:`${key}.missing`}]});
    await storageProvider.writeBuffer(key,Buffer.from([255,216,255]));
    const remove = () => request(app).delete('/api/me/data').set('Cookie',authCookie).set('X-Requested-With','XMLHttpRequest');
    try {
      const unavailable = vi.spyOn(storageProvider,'deleteFile').mockRejectedValueOnce(new Error('storage unavailable'));
      try { const partial=await remove();expect(partial.status).toBe(503);expect(partial.body.error.code).toBe('ACCOUNT_PHOTO_DELETE_FAILED'); }
      finally { unavailable.mockRestore(); }
      expect(await prisma.user.findUnique({where:{id:user.id}})).not.toBeNull();
      expect(await prisma.evidence.count({where:{complaint_id:complaint.id}})).toBe(2);
      expect(await storageProvider.getFileBuffer(key)).not.toBeNull();
      const deleted = await remove();
      expect(deleted.status).toBe(200);
      expect(deleted.headers['set-cookie']?.[0]).toMatch(/^token=;/);
      expect(await prisma.user.findUnique({where:{id:user.id}})).toBeNull();
      expect(await prisma.evidence.count({where:{complaint_id:complaint.id}})).toBe(0);
      await expect(storageProvider.getFileBuffer(key)).rejects.toMatchObject({code:'ENOENT'});
      expect((await remove()).status).toBe(200);
    } finally { await storageProvider.deleteFile(key); }
  });

  it('deletes existing photos before opening the database transaction, so a timeout cannot roll back after files are gone', async () => {
    const email = `test-user-erase-order-${Date.now()}@example.com`;
    const reg = await request(app).post('/api/auth/register').send({ email, password: validSecurePassword, name: 'Order Citizen', consentGiven: true });
    const cookie = reg.headers['set-cookie'].find((c: string) => c.startsWith('token=')).split(';')[0];
    const category = await prisma.issueCategory.findFirstOrThrow();
    const complaint = await prisma.complaint.create({data:{civicflow_id:`ERASE-ORDER-${reg.body.data.user.id}`,user_id:reg.body.data.user.id,category_id:category.category_id,description:'Order test',location_lat:12,location_lng:77,status:'DRAFT'}});
    await prisma.evidence.create({data:{complaint_id:complaint.id,file_path:`evidence/${complaint.id}-order.jpeg`,file_size:3,mime_type:'image/jpeg',server_sha256:'b'.repeat(64),server_received_at:new Date()}});
    let inTransaction = false;
    const original = prisma.$transaction.bind(prisma) as any;
    const tx = vi.spyOn(prisma, '$transaction').mockImplementation((async (...args: any[]) => { inTransaction = true; try { return await original(...args); } finally { inTransaction = false; } }) as any);
    const calls: boolean[] = [];
    const del = vi.spyOn(storageProvider, 'deleteFile').mockImplementation(async () => { calls.push(inTransaction); });
    try {
      const res = await request(app).delete('/api/me/data').set('Cookie', cookie).set('X-Requested-With', 'XMLHttpRequest');
      expect(res.status).toBe(200);
      expect(calls).toEqual([false]);
      expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    } finally { tx.mockRestore(); del.mockRestore(); }
  });
});
