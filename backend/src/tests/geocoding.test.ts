import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app';
import { env } from '../config/env';
import {
  GeoapifyLocationProvider,
  DisabledLocationProvider,
  setLocationProviderForTesting,
} from '../infrastructure/providers/location.provider';

describe('Location & Reverse Geocoding Module (Requirements 1-8)', () => {
  let userCounter = 0;
  let authCookie: string;
  let currentUserId: string;
  let currentToken: string;

  beforeEach(() => {
    userCounter += 1;
    currentUserId = `test-citizen-geocoding-${userCounter}`;
    currentToken = jwt.sign(
      { userId: currentUserId, email: `citizen-${userCounter}@example.com`, role: 'citizen' },
      env.JWT_SECRET
    );
    authCookie = `token=${currentToken}`;
  });

  afterEach(() => {
    setLocationProviderForTesting(null);
    vi.restoreAllMocks();
  });

  describe('Authentication and Query Validation', () => {
    it('rejects unauthenticated requests with 401 UNAUTHORIZED', async () => {
      const res = await request(app).get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects missing latitude or longitude with 400 INVALID_QUERY', async () => {
      const res = await request(app)
        .get('/api/location/reverse-geocode?lat=12.9716')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_QUERY');
    });

    it('rejects non-finite coordinates with 400 INVALID_QUERY', async () => {
      const res = await request(app)
        .get('/api/location/reverse-geocode?lat=NaN&lng=77.5946')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_QUERY');
    });

    it('rejects out-of-range coordinates with 400 INVALID_QUERY', async () => {
      const res1 = await request(app)
        .get('/api/location/reverse-geocode?lat=95.0&lng=77.5946')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res1.status).toBe(400);
      expect(res1.body.success).toBe(false);

      const res2 = await request(app)
        .get('/api/location/reverse-geocode?lat=12.9716&lng=185.0')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res2.status).toBe(400);
      expect(res2.body.success).toBe(false);
    });

    it('rejects unsupported language codes with 400 INVALID_QUERY', async () => {
      const res = await request(app)
        .get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946&lang=fr')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_QUERY');
    });

    it('rejects blank and whitespace-only coordinates without coercing to zero', async () => {
      const resEmpty = await request(app)
        .get('/api/location/reverse-geocode?lat=&lng=')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(resEmpty.status).toBe(400);
      expect(resEmpty.body.success).toBe(false);
      expect(resEmpty.body.error.code).toBe('INVALID_QUERY');

      const resWhitespace = await request(app)
        .get('/api/location/reverse-geocode?lat=%20%20&lng=%20%20')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(resWhitespace.status).toBe(400);
      expect(resWhitespace.body.success).toBe(false);
      expect(resWhitespace.body.error.code).toBe('INVALID_QUERY');
    });
  });

  describe('Disabled Provider Configuration', () => {
    it('returns 503 GEOCODING_DISABLED when provider is disabled', async () => {
      setLocationProviderForTesting(new DisabledLocationProvider());

      const res = await request(app)
        .get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('GEOCODING_DISABLED');
    });
  });

  describe('Geoapify Provider Integration & Privacy Guarantees', () => {
    it('successfully reverse geocodes coordinates and validates attribution without leaking citizen identity', async () => {
      let capturedUrl = '';
      let capturedHeaders: any = {};

      const mockFetch = vi.fn().mockImplementation(async (url: string, init: any) => {
        capturedUrl = url;
        capturedHeaders = init?.headers || {};
        return new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {
                  formatted: 'Mahatma Gandhi Rd, Shantala Nagar, Ashok Nagar, Bengaluru, Karnataka 560001, India',
                  address_line1: 'Mahatma Gandhi Rd',
                  address_line2: 'Ashok Nagar, Bengaluru, Karnataka 560001, India',
                  suburb: 'Shantala Nagar',
                  city: 'Bengaluru',
                  postcode: '560001',
                  country: 'India',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946&lang=en')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.formattedAddress).toContain('Mahatma Gandhi Rd');
        expect(res.body.data.suburb).toBe('Shantala Nagar');
        expect(res.body.data.city).toBe('Bengaluru');
        expect(res.body.data.postcode).toBe('560001');
        expect(res.body.data.attribution).toContain('Powered by Geoapify');
        expect(res.body.data.attribution).toContain('© OpenStreetMap contributors');

        // Verify outgoing request URL and parameters
        const parsedUrl = new URL(capturedUrl);
        expect(parsedUrl.origin).toBe('https://api.geoapify.com');
        expect(parsedUrl.pathname).toBe('/v1/geocode/reverse');
        expect(parsedUrl.searchParams.get('lat')).toBe('12.9716');
        expect(parsedUrl.searchParams.get('lon')).toBe('77.5946');
        expect(parsedUrl.searchParams.get('lang')).toBe('en');
        expect(parsedUrl.searchParams.get('apiKey')).toBe('test-geoapify-key');

        // Privacy Guarantee: Outbound request sends NO citizen ID, email, token, cookies, or photo
        expect(capturedUrl).not.toContain(currentUserId);
        expect(capturedUrl).not.toContain('citizen-geocoding@example.com');
        expect(capturedUrl).not.toContain(currentToken);
        expect(capturedHeaders['Cookie']).toBeUndefined();
        expect(capturedHeaders['Authorization']).toBeUndefined();
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('supports Kannada language request parameter', async () => {
      let requestedLang = '';
      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        const u = new URL(url);
        requestedLang = u.searchParams.get('lang') || '';
        return new Response(
          JSON.stringify({
            features: [
              {
                properties: {
                  formatted: 'ಮಹಾತ್ಮ ಗಾಂಧಿ ರಸ್ತೆ, ಶಾಂತಲಾ ನಗರ, ಬೆಂಗಳೂರು',
                  city: 'ಬೆಂಗಳೂರು',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946&lang=kn')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(200);
        expect(res.body.data.formattedAddress).toBe('ಮಹಾತ್ಮ ಗಾಂಧಿ ರಸ್ತೆ, ಶಾಂತಲಾ ನಗರ, ಬೆಂಗಳೂರು');
        expect(requestedLang).toBe('kn');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('returns formattedAddress: null when geocoding returns empty features (e.g. remote area or ocean)', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=0.0&lng=0.0')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.formattedAddress).toBeNull();
        expect(res.body.data.attribution).toContain('Powered by Geoapify');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('handles upstream 429 rate limit exceeded gracefully', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Rate limit exceeded' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(429);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('handles upstream 500 server error safely as 502 GEOCODING_SERVICE_ERROR', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Internal upstream error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(502);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('GEOCODING_SERVICE_ERROR');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('handles timeout as 504 GEOCODING_TIMEOUT', async () => {
      const mockFetch = vi.fn().mockImplementation(async () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key', { timeoutMs: 50 });
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.9716&lng=77.5946')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(504);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('GEOCODING_TIMEOUT');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('uses in-memory cache to prevent duplicate upstream calls for identical rounded coordinates', async () => {
      let callCount = 0;
      const mockFetch = vi.fn().mockImplementation(async () => {
        callCount++;
        return new Response(
          JSON.stringify({
            features: [
              {
                properties: {
                  formatted: 'Cached Location Result',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        // First call
        const res1 = await request(app)
          .get('/api/location/reverse-geocode?lat=12.97161&lng=77.59461')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res1.status).toBe(200);
        expect(callCount).toBe(1);

        // Second call with slightly different precision that rounds to same 4 decimal places
        const res2 = await request(app)
          .get('/api/location/reverse-geocode?lat=12.97164&lng=77.59464')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res2.status).toBe(200);
        expect(res2.body.data.formattedAddress).toBe('Cached Location Result');
        // Upstream fetch was NOT called a second time because cache hit occurred
        expect(callCount).toBe(1);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('enforces in-memory sliding window rate limit of 5 requests per second', async () => {
      const mockFetch = vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            features: [{ properties: { formatted: 'Street' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        // Send 5 rapid requests with distinct coordinates to bypass cache
        for (let i = 0; i < 5; i++) {
          const res = await request(app)
            .get(`/api/location/reverse-geocode?lat=${12.0 + i * 0.1}&lng=77.0`)
            .set('Cookie', authCookie)
            .set('X-Requested-With', 'XMLHttpRequest');
          expect(res.status).toBe(200);
        }

        // 6th request within the same second must be rejected with 429
        const res6 = await request(app)
          .get('/api/location/reverse-geocode?lat=12.999&lng=77.0')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res6.status).toBe(429);
        expect(res6.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('aborts and returns 504 when response body stream stalls past timeout', async () => {
      // Create a mock stream that stalls indefinitely
      let cancelCalled = false;
      const stalledStream = new ReadableStream({
        start() {},
        pull() {
          // Never resolve or return
          return new Promise(() => {});
        },
        cancel() {
          cancelCalled = true;
        },
      });

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: stalledStream,
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        // Fast timeout of 100ms for testing
        const provider = new GeoapifyLocationProvider('test-geoapify-key', { timeoutMs: 100 });
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.91&lng=77.51')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(504);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('GEOCODING_TIMEOUT');
        expect(cancelCalled).toBe(true); // the stalled connection is given up, not left open
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('cancels response and returns 502 when streamed response exceeds byte limit', async () => {
      let cancelCalled = false;
      const chunk1 = new TextEncoder().encode('A'.repeat(800));
      const chunk2 = new TextEncoder().encode('B'.repeat(800));

      let pulled = 0;
      const oversizedStream = new ReadableStream({
        pull(controller) {
          pulled++;
          if (pulled === 1) controller.enqueue(chunk1);
          else controller.enqueue(chunk2);
        },
        cancel() {
          cancelCalled = true;
        },
      });

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: oversizedStream,
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        // Custom provider with 1024-byte limit to test overflow
        const provider = new GeoapifyLocationProvider('test-geoapify-key', { maxResponseBytes: 1024 });
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.92&lng=77.52')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(502);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('GEOCODING_SERVICE_ERROR');
        expect(cancelCalled).toBe(true);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('safely handles malformed address fields (non-string types, malformed properties) without crashing', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: new ReadableStream({
          start(controller) {
            const malformedPayload = JSON.stringify({
              features: [
                {
                  properties: {
                    formatted: 12345, // Number instead of string
                    address_line1: { invalid: 'nested object' }, // Object instead of string
                    address_line2: null,
                    city: ['ArrayCity'], // Array instead of string
                    postcode: false, // Boolean instead of string
                  },
                },
              ],
            });
            controller.enqueue(new TextEncoder().encode(malformedPayload));
            controller.close();
          },
        }),
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.93&lng=77.53')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.formattedAddress).toBeNull();
        expect(res.body.data.city).toBeUndefined();
        expect(res.body.data.postcode).toBeUndefined();
        expect(res.body.data.attribution).toContain('Powered by Geoapify');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('handles missing streamed response body safely without exposing provider details', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: null,
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key');
        setLocationProviderForTesting(provider);

        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.95&lng=77.55')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');

        expect(res.status).toBe(502);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('GEOCODING_SERVICE_ERROR');
        expect(res.body.error.message).toBe('Geocoding service unavailable or failed');
        expect(JSON.stringify(res.body)).not.toContain('geoapify');
        expect(JSON.stringify(res.body)).not.toContain('Geoapify');
        expect(JSON.stringify(res.body)).not.toContain('stream');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('aborts and cancels without awaiting when cancellation never resolves, failing promptly without exposing details', async () => {
      let cancelCalled = false;
      const chunk1 = new TextEncoder().encode('A'.repeat(800));
      const chunk2 = new TextEncoder().encode('B'.repeat(800));

      let pulled = 0;
      const neverResolvingCancelStream = new ReadableStream({
        pull(controller) {
          pulled++;
          if (pulled === 1) controller.enqueue(chunk1);
          else controller.enqueue(chunk2);
        },
        cancel() {
          cancelCalled = true;
          // Return a promise that never resolves
          return new Promise(() => {});
        },
      });

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: neverResolvingCancelStream,
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = mockFetch;

      try {
        const provider = new GeoapifyLocationProvider('test-geoapify-key', { maxResponseBytes: 1024 });
        setLocationProviderForTesting(provider);

        const startTime = Date.now();
        const res = await request(app)
          .get('/api/location/reverse-geocode?lat=12.94&lng=77.54')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest');
        const duration = Date.now() - startTime;

        expect(res.status).toBe(502);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('GEOCODING_SERVICE_ERROR');
        expect(res.body.error.message).toBe('Geocoding service unavailable or failed');
        // Ensure provider details, URLs, or internal errors are never exposed
        expect(JSON.stringify(res.body)).not.toContain('geoapify');
        expect(JSON.stringify(res.body)).not.toContain('Geoapify');
        expect(JSON.stringify(res.body)).not.toContain('stream');
        expect(JSON.stringify(res.body)).not.toContain('byte');
        // Must have invoked cancel
        expect(cancelCalled).toBe(true);
        // Must complete promptly without hanging
        expect(duration).toBeLessThan(1000);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});
