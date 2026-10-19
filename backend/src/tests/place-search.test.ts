import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app';
import { env } from '../config/env';
import { DisabledLocationProvider, GeoapifyLocationProvider, setLocationProviderForTesting } from '../infrastructure/providers/location.provider';

const cookie = () => `token=${jwt.sign({ userId: 'place-search-test', email: 'search@example.com', role: 'citizen' }, env.JWT_SECRET)}`;
const search = (query: string) => request(app).get(`/api/location/search?${query}`).set('Cookie', cookie()).set('X-Requested-With', 'XMLHttpRequest');
afterEach(() => { vi.restoreAllMocks(); setLocationProviderForTesting(null); });

describe('Place search contract', () => {
  it('requires authentication', async () => {
    expect((await request(app).get('/api/location/search?q=Tumkur')).status).toBe(401);
  });
  it('rejects blank, short, oversized, array and unsupported-language query values', async () => {
    for (const query of ['q=%20%20', 'q=ab', `q=${'x'.repeat(201)}`, 'q=Tumkur&q=Bengaluru', 'q=Tumkur&lang=xx']) {
      expect((await search(query)).status).toBe(400);
    }
  });
  it('fails safely when disabled', async () => {
    setLocationProviderForTesting(new DisabledLocationProvider());
    expect((await search('q=Tumkur')).status).toBe(503);
  });
  it('requests India only, validates result types and shares the bounded cache', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ features: [
      { properties: { formatted: 'Tumkur, Karnataka, India', country_code: 'in', lat: 13.34, lon: 77.1 } },
      { properties: { formatted: 'Wrong country', country_code: 'us', lat: 13, lon: 77 } },
      { properties: { formatted: 'Invalid coordinates', country_code: 'in', lat: '13', lon: 77 } },
    ] })));
    setLocationProviderForTesting(new GeoapifyLocationProvider('mock-key'));
    const response = await search('q=Tumkur&lang=kn');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([{ label: 'Tumkur, Karnataka, India', lat: 13.34, lng: 77.1 }]);
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe('https://api.geoapify.com/v1/geocode/search');
    expect(url.searchParams.get('filter')).toBe('countrycode:in');
    expect(url.searchParams.get('lang')).toBe('kn');
    expect(url.searchParams.get('limit')).toBe('5');
    expect([...url.searchParams.keys()].sort()).toEqual(['apiKey', 'filter', 'lang', 'limit', 'text']);
    await search('q=Tumkur&lang=kn');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('returns an empty result list without fabricating a location', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response('{"features":[]}'));
    setLocationProviderForTesting(new GeoapifyLocationProvider('mock-key'));
    expect((await search('q=Unknown%20place')).body.data).toEqual([]);
  });
  it('shares provider rate limiting between reverse and forward lookups', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response('{"features":[]}'));
    const provider = new GeoapifyLocationProvider('mock-key', { maxRequestsPerSecond: 1 });
    await provider.reverseGeocode(13, 77);
    await expect(provider.searchPlaces('Tumkur')).rejects.toMatchObject({ code: 'RATE_LIMIT_EXCEEDED' });
  });
  it('enforces streamed byte limits for search too', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response('x'.repeat(100)));
    const provider = new GeoapifyLocationProvider('mock-key', { maxResponseBytes: 20 });
    await expect(provider.searchPlaces('Tumkur')).rejects.toMatchObject({ code: 'GEOCODING_SERVICE_ERROR' });
  });
});
