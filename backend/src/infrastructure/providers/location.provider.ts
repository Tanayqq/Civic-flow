import { env } from '../../config/env';

export interface GeocodeResult {
  formattedAddress: string | null;
  suburb?: string;
  city?: string;
  postcode?: string;
  attribution?: string;
}

export interface PlaceSearchResult {
  label: string;
  lat: number;
  lng: number;
}

export interface NearbyLandmark {
  name: string;
  distanceMeters: number;
}

export interface LocationProvider {
  searchPlaces?(query: string, lang?: string): Promise<PlaceSearchResult[]>;
  nearbyLandmarks?(lat: number, lng: number, lang?: string): Promise<NearbyLandmark[]>;
  reverseGeocode(lat: number, lng: number, lang?: string): Promise<GeocodeResult>;
}

export class GeocodingDisabledError extends Error {
  readonly code = 'GEOCODING_DISABLED';
  readonly statusCode = 503;
  constructor(message = 'Geocoding service is disabled') {
    super(message);
    this.name = 'GeocodingDisabledError';
  }
}

export class GeocodingRateLimitError extends Error {
  readonly code = 'RATE_LIMIT_EXCEEDED';
  readonly statusCode = 429;
  constructor(message = 'Upstream geocoding rate limit exceeded. Please try again later.') {
    super(message);
    this.name = 'GeocodingRateLimitError';
  }
}

export class GeocodingServiceError extends Error {
  readonly code = 'GEOCODING_SERVICE_ERROR';
  readonly statusCode = 502;
  constructor(message = 'Geocoding service failed') {
    super(message);
    this.name = 'GeocodingServiceError';
  }
}

export class GeocodingTimeoutError extends Error {
  readonly code = 'GEOCODING_TIMEOUT';
  readonly statusCode = 504;
  constructor(message = 'Geocoding request timed out') {
    super(message);
    this.name = 'GeocodingTimeoutError';
  }
}

export class DisabledLocationProvider implements LocationProvider {
  async searchPlaces(): Promise<PlaceSearchResult[]> { throw new GeocodingDisabledError(); }

  async reverseGeocode(_lat: number, _lng: number, _lang?: string): Promise<GeocodeResult> {
    throw new GeocodingDisabledError();
  }
}

export class MockLocationProvider implements LocationProvider {
  constructor(private customResult?: Partial<GeocodeResult>) {}

  async reverseGeocode(lat: number, lng: number, _lang?: string): Promise<GeocodeResult> {
    return {
      formattedAddress: this.customResult?.formattedAddress ?? `Coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      suburb: this.customResult?.suburb ?? 'Mock Suburb',
      city: this.customResult?.city ?? 'Bengaluru',
      postcode: this.customResult?.postcode ?? '560001',
      attribution: 'Powered by MockLocationProvider',
    };
  }
}

const LANDMARK_RADIUS_METERS = 250;

function distanceInMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

interface CacheEntry {
  result: GeocodeResult;
  timestamp: number;
}

/**
 * In-memory Bounded Cache and Rate Limiter for Geoapify
 * NOTE: Geoapify terms of service explicitly permit storing and caching reverse geocoding results.
 * CAUTION: This cache and rate limiter are in-memory; they reset on process restart and do NOT
 * coordinate across multiple clustered application instances or horizontally scaled containers.
 * For scaled multi-instance production, a shared Redis store or PostgreSQL cache table should be used.
 */
export class GeoapifyLocationProvider implements LocationProvider {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly maxCacheEntries: number;
  private readonly cacheTtlMs: number;
  // Free tier sliding window rate limiter: max 5 requests per second
  private requestTimestamps: number[] = [];
  private readonly maxRequestsPerSecond: number;
  private readonly maxResponseBytes: number;

  constructor(
    private readonly apiKey: string,
    options?: {
      baseUrl?: string;
      timeoutMs?: number;
      maxCacheEntries?: number;
      cacheTtlMs?: number;
      maxRequestsPerSecond?: number;
      maxResponseBytes?: number;
    }
  ) {
    this.baseUrl = options?.baseUrl || 'https://api.geoapify.com/v1/geocode/reverse';
    this.timeoutMs = options?.timeoutMs || 5000;
    this.maxCacheEntries = options?.maxCacheEntries || 500;
    this.cacheTtlMs = options?.cacheTtlMs || 24 * 60 * 60 * 1000; // 24 hours
    this.maxRequestsPerSecond = options?.maxRequestsPerSecond || 5;
    this.maxResponseBytes = options?.maxResponseBytes || 64 * 1024; // 64 KB limit
  }

  async reverseGeocode(lat: number, lng: number, lang: string = 'en'): Promise<GeocodeResult> {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new Error('Latitude must be a valid finite number between -90 and 90');
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error('Longitude must be a valid finite number between -180 and 180');
    }

    const safeLang = lang === 'kn' ? 'kn' : 'en';
    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}:${safeLang}`;

    // 1. Check in-memory cache
    const cached = this.cache.get(cacheKey);
    const now = Date.now();
    if (cached && now - cached.timestamp < this.cacheTtlMs) {
      return cached.result;
    }

    const url = new URL(this.baseUrl);
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lng));
    url.searchParams.set('lang', safeLang);
    url.searchParams.set('limit', '1');
    const data = await this.requestJson(url);

    // 7. Handle malformed field types safely
    const safeString = (val: unknown): string | null => {
      if (typeof val === 'string') {
        const trimmed = val.trim();
        return trimmed.length > 0 ? trimmed : null;
      }
      return null;
    };

    const features = Array.isArray(data?.features) ? data.features : [];
    if (features.length === 0) {
      const emptyResult: GeocodeResult = {
        formattedAddress: null,
        attribution: 'Powered by Geoapify | © OpenStreetMap contributors',
      };
      this.setCache(cacheKey, emptyResult);
      return emptyResult;
    }

    const firstFeature = (typeof features[0] === 'object' && features[0] !== null) ? features[0] : null;
    const props = (typeof firstFeature?.properties === 'object' && firstFeature?.properties !== null)
      ? firstFeature.properties
      : {};

    let formattedAddress: string | null = safeString(props.formatted);
    if (!formattedAddress) {
      const line1 = safeString(props.address_line1);
      const line2 = safeString(props.address_line2);
      const lines = [line1, line2].filter((l): l is string => Boolean(l));
      if (lines.length > 0) {
        formattedAddress = lines.join(', ');
      }
    }

    const suburb = safeString(props.suburb) || safeString(props.district) || safeString(props.subdistrict) || undefined;
    const city = safeString(props.city) || safeString(props.town) || safeString(props.county) || undefined;
    const postcode = safeString(props.postcode) || undefined;

    const result: GeocodeResult = {
      formattedAddress,
      suburb,
      city,
      postcode,
      attribution: 'Powered by Geoapify | © OpenStreetMap contributors',
    };

    this.setCache(cacheKey, result);
    return result;
  }

  private readonly searchCache = new Map<string, { result: PlaceSearchResult[]; timestamp: number }>();

  async searchPlaces(query: string, lang = 'en'): Promise<PlaceSearchResult[]> {
    const text = query.trim();
    if (text.length < 3 || text.length > 200 || /[\u0000-\u001f\u007f]/.test(text)) {
      throw new GeocodingServiceError('Invalid place search');
    }
    const safeLang = lang === 'kn' ? 'kn' : 'en';
    const key = `${text.toLowerCase()}:${safeLang}`;
    const cached = this.searchCache.get(key);
    if (cached && Date.now() - cached.timestamp < this.cacheTtlMs) return cached.result;
    const url = new URL('https://api.geoapify.com/v1/geocode/search');
    url.searchParams.set('text', text);
    url.searchParams.set('lang', safeLang);
    url.searchParams.set('limit', '5');
    url.searchParams.set('filter', 'countrycode:in');
    const data = await this.requestJson(url);
    const features = Array.isArray(data?.features) ? data.features : [];
    const result: PlaceSearchResult[] = [];
    for (const feature of features.slice(0, 5)) {
      const props = feature?.properties;
      if (typeof props?.formatted !== 'string' || !props.formatted.trim() || props.formatted.length > 1000) continue;
      if (props.country_code !== 'in') continue;
      const lat = props.lat, lng = props.lon;
      if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
          typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) continue;
      result.push({ label: props.formatted.trim(), lat, lng });
    }
    if (this.searchCache.size >= this.maxCacheEntries) this.searchCache.delete(this.searchCache.keys().next().value!);
    this.searchCache.set(key, { result, timestamp: Date.now() });
    return result;
  }

  private readonly landmarkCache = new Map<string, { result: NearbyLandmark[]; timestamp: number }>();

  // Named OpenStreetMap places (via Geoapify Places) a citizen can say "near" for the landmark field.
  async nearbyLandmarks(lat: number, lng: number, lang = 'en'): Promise<NearbyLandmark[]> {
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
      throw new GeocodingServiceError('Invalid coordinates');
    }
    const safeLang = lang === 'kn' ? 'kn' : 'en';
    // Exact coordinates: cached distances are only valid for the same point.
    const key = `${lat},${lng}:${safeLang}`;
    const cached = this.landmarkCache.get(key);
    if (cached && Date.now() - cached.timestamp < this.cacheTtlMs) return cached.result;
    const url = new URL('https://api.geoapify.com/v2/places');
    url.searchParams.set('categories', 'public_transport,education,healthcare,religion,leisure.park,commercial.shopping_mall,commercial.supermarket,tourism.sights');
    url.searchParams.set('filter', `circle:${lng},${lat},${LANDMARK_RADIUS_METERS}`);
    url.searchParams.set('bias', `proximity:${lng},${lat}`);
    url.searchParams.set('lang', safeLang);
    url.searchParams.set('limit', '10');
    const data = await this.requestJson(url);
    const features = Array.isArray(data?.features) ? data.features : [];
    const seen = new Set<string>();
    const result: NearbyLandmark[] = [];
    for (const feature of features) {
      const props = feature?.properties;
      const name = typeof props?.name === 'string' ? props.name.trim() : '';
      if (!name || name.length > 120 || /[\u0000-\u001f\u007f<>]/.test(name) || seen.has(name.toLowerCase())) continue;
      if (typeof props.lat !== 'number' || typeof props.lon !== 'number' || !Number.isFinite(props.lat) || !Number.isFinite(props.lon) || Math.abs(props.lat) > 90 || Math.abs(props.lon) > 180) continue;
      const distanceMeters = Math.round(distanceInMeters(lat, lng, props.lat, props.lon));
      if (distanceMeters > LANDMARK_RADIUS_METERS) continue;
      seen.add(name.toLowerCase());
      result.push({ name, distanceMeters });
    }
    result.sort((a, b) => a.distanceMeters - b.distanceMeters);
    const top = result.slice(0, 5);
    if (this.landmarkCache.size >= this.maxCacheEntries) this.landmarkCache.delete(this.landmarkCache.keys().next().value!);
    this.landmarkCache.set(key, { result: top, timestamp: Date.now() });
    return top;
  }

  private async requestJson(url: URL): Promise<any> {
    const now = Date.now();
    // 2. Free-tier in-memory rate limiting check (max 5 requests per second)
    this.requestTimestamps = this.requestTimestamps.filter((t) => now - t < 1000);
    if (this.requestTimestamps.length >= this.maxRequestsPerSecond) {
      throw new GeocodingRateLimitError(
        'Upstream geocoding rate limit reached (free tier cap). Please try again in a few moments.'
      );
    }
    this.requestTimestamps.push(now);

    url.searchParams.set('apiKey', this.apiKey);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await fetch(url.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
      } catch (err: any) {
        if (controller.signal.aborted || err.name === 'AbortError' || err.code === 'ABORT_ERR') {
          throw new GeocodingTimeoutError();
        }
        throw new GeocodingServiceError('Failed to communicate with geocoding provider');
      }

      // 4. Handle HTTP status codes
      if (response.status === 429) {
        throw new GeocodingRateLimitError();
      }
      if (response.status === 401 || response.status === 403) {
        throw new GeocodingServiceError('Geocoding provider authentication failure');
      }
      if (!response.ok) {
        throw new GeocodingServiceError(`Geocoding provider error (${response.status})`);
      }

      // Check Content-Length header upfront if present
      const contentLengthHeader = response.headers?.get ? response.headers.get('content-length') : null;
      if (contentLengthHeader) {
        const contentLength = parseInt(contentLengthHeader, 10);
        if (Number.isFinite(contentLength) && contentLength > this.maxResponseBytes) {
          controller.abort();
          throw new GeocodingServiceError('Geocoding response body exceeded maximum allowed size');
        }
      }

      // 5. Read response body stream with byte limit (timeout remains active through body reading)
      if (!response.body || typeof (response.body as any).getReader !== 'function') {
        throw new GeocodingServiceError('Invalid response stream from geocoding provider');
      }

      const reader = (response.body as any).getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      const readWithAbort = async (): Promise<{ done: boolean; value?: Uint8Array }> => {
        if (controller.signal.aborted) {
          throw new GeocodingTimeoutError();
        }
        return new Promise<{ done: boolean; value?: Uint8Array }>((resolve, reject) => {
          let settled = false;
          const onAbort = () => {
            if (settled) return;
            settled = true;
            try { reader.cancel('Geocoding request aborted').catch(() => {}); } catch {}
            reject(new GeocodingTimeoutError());
          };
          if (controller.signal.aborted) {
            onAbort();
            return;
          }
          controller.signal.addEventListener('abort', onAbort, { once: true });
          reader.read().then(
            (res: { done: boolean; value?: Uint8Array }) => {
              if (settled) return;
              settled = true;
              controller.signal.removeEventListener('abort', onAbort);
              resolve(res);
            },
            (err: any) => {
              if (settled) return;
              settled = true;
              controller.signal.removeEventListener('abort', onAbort);
              reject(err);
            }
          );
        });
      };

      try {
        while (true) {
          const { done, value } = await readWithAbort();
          if (done) break;
          if (value) {
            const byteLen = value.byteLength || (value as any).length || 0;
            totalBytes += byteLen;
            if (totalBytes > this.maxResponseBytes) {
              controller.abort();
              try {
                reader.cancel('Response body exceeded maximum allowed size').catch(() => {});
              } catch {}
              throw new GeocodingServiceError('Geocoding response body exceeded maximum allowed size');
            }
            chunks.push(value);
          }
        }
      } catch (streamErr: any) {
        if (streamErr instanceof GeocodingServiceError) {
          throw streamErr;
        }
        if (streamErr instanceof GeocodingTimeoutError || controller.signal.aborted || streamErr.name === 'AbortError' || streamErr.code === 'ABORT_ERR') {
          throw new GeocodingTimeoutError();
        }
        throw streamErr;
      }

      const totalBuffer = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        totalBuffer.set(chunk, offset);
        offset += (chunk.byteLength || (chunk as any).length || 0);
      }
      const rawText = new TextDecoder('utf-8').decode(totalBuffer);

      // 6. Parse response safely
      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new GeocodingServiceError('Invalid JSON response from geocoding provider');
      }

      return data;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private setCache(key: string, result: GeocodeResult) {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { result, timestamp: Date.now() });
  }

  clearCacheForTesting() {
    this.cache.clear();
    this.searchCache.clear();
    this.landmarkCache.clear();
    this.requestTimestamps = [];
  }
}

let activeProvider: LocationProvider | null = null;

export function getLocationProvider(): LocationProvider {
  if (activeProvider) return activeProvider;

  const providerType = env.GEOCODING_PROVIDER || 'disabled';
  if (providerType === 'geoapify') {
    if (!env.GEOAPIFY_API_KEY) {
      console.warn('[LocationProvider] GEOCODING_PROVIDER=geoapify configured without GEOAPIFY_API_KEY. Defaulting to disabled.');
      return new DisabledLocationProvider();
    }
    activeProvider = new GeoapifyLocationProvider(env.GEOAPIFY_API_KEY);
    return activeProvider;
  }

  return new DisabledLocationProvider();
}

export function setLocationProviderForTesting(provider: LocationProvider | null) {
  activeProvider = provider;
}
