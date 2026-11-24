import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app';
import { env } from '../config/env';
import { GeoapifyLocationProvider, DisabledLocationProvider, setLocationProviderForTesting } from '../infrastructure/providers/location.provider';

const cookie = `token=${jwt.sign({ userId: 'landmark-citizen', email: 'l@example.test', role: 'citizen' }, env.JWT_SECRET)}`;
const place = (name: unknown, lat: number, lon: number) => ({ type: 'Feature', properties: { name, lat, lon } });

function mockPlaces(features: unknown[]) {
  let captured = '';
  const original = globalThis.fetch;
  globalThis.fetch = vi.fn(async (input: any) => { captured = String(input); return new Response(JSON.stringify({ features }), { status: 200 }); }) as any;
  return { url: () => new URL(captured), restore: () => { globalThis.fetch = original; } };
}

describe('nearby landmark suggestions', () => {
  afterEach(() => { setLocationProviderForTesting(null); vi.restoreAllMocks(); });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/location/nearby-landmarks?lat=12.97&lng=77.59')).status).toBe(401);
  });

  it('returns 503 when geocoding is disabled', async () => {
    setLocationProviderForTesting(new DisabledLocationProvider());
    const res = await request(app).get('/api/location/nearby-landmarks?lat=12.97&lng=77.59').set('Cookie', cookie);
    expect(res.status).toBe(503);
  });

  it('returns nearby named places sorted by distance, deduplicated and cleaned, with OSM attribution', async () => {
    const m = mockPlaces([
      place('Far Temple', 12.9740, 77.5946), // ~265 m, outside radius
      place('City Bus Stop', 12.9720, 77.5946), // ~44 m
      place('city bus stop', 12.9721, 77.5946), // duplicate name
      place('<script>', 12.9717, 77.5946),
      place('', 12.9717, 77.5946),
      place(42, 12.9717, 77.5946),
      place('Bad Coordinates', 372.9716, 77.5946),
      place('Govt School', 12.9717, 77.5946), // ~11 m
    ]);
    try {
      setLocationProviderForTesting(new GeoapifyLocationProvider('test-key'));
      const res = await request(app).get('/api/location/nearby-landmarks?lat=12.9716&lng=77.5946&lang=kn').set('Cookie', cookie);
      expect(res.status).toBe(200);
      expect(res.body.data.landmarks.map((l: any) => l.name)).toEqual(['Govt School', 'City Bus Stop']);
      expect(res.body.data.landmarks[0].distanceMeters).toBeLessThan(20);
      expect(res.body.data.attribution).toContain('OpenStreetMap');
      const url = m.url();
      expect(url.pathname).toBe('/v2/places');
      expect(url.searchParams.get('filter')).toBe('circle:77.5946,12.9716,250');
      expect(url.searchParams.get('lang')).toBe('kn');
      expect(String(url)).not.toContain('landmark-citizen');
    } finally { m.restore(); }
  });

  it('rejects invalid coordinates before calling upstream', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    setLocationProviderForTesting(new GeoapifyLocationProvider('test-key'));
    const res = await request(app).get('/api/location/nearby-landmarks?lat=200&lng=77.59').set('Cookie', cookie);
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
