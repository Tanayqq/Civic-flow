import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, apiRequest } from '../services/api';

const answer = (status: number, body: string) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(body, { status }));

describe('talking to the server', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('sends the session cookie and the anti-forgery header, and keeps them when a call adds its own header', async () => {
    const fetcher = answer(201, '{"data":1}');
    await expect(api.createComplaint({ a: 1 }, 'key-1')).resolves.toEqual({ data: 1 });
    expect(fetcher).toHaveBeenCalledWith('/api/complaints', expect.objectContaining({
      method: 'POST', credentials: 'include', body: '{"a":1}',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'Idempotency-Key': 'key-1' },
    }));
  });

  it.each([
    ['a normal error', 409, '{"error":{"code":"CONFLICT","message":"Try again"}}', { status: 409, code: 'CONFLICT', message: 'Try again' }],
    ['plain text from a busy host', 429, 'Too many requests', { status: 429, code: undefined, message: 'API request failed' }],
    ['an empty error', 503, '', { status: 503, code: undefined, message: 'API request failed' }],
  ])('turns %s into an error that keeps the status', async (_name, status, body, expected) => {
    answer(status, body);
    await expect(apiRequest('/x')).rejects.toMatchObject(expected);
  });

  it('does not treat a broken success reply, or no connection, as success', async () => {
    answer(200, '<html>not the API</html>');
    await expect(apiRequest('/x')).rejects.toThrow();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(apiRequest('/x')).rejects.toThrow('Failed to fetch');
  });

  it('escapes what the citizen typed, so it cannot change the request', async () => {
    const fetcher = answer(200, '{}');
    await api.searchPlaces('MG Road & lang=kn#1');
    await api.getHandoff('a/../b?x', 'c&d');
    expect(fetcher.mock.calls.map(call => call[0])).toEqual([
      '/api/location/search?q=MG%20Road%20%26%20lang%3Dkn%231&lang=en', '/api/complaints/a%2F..%2Fb%3Fx/handoff?lang=en&channelId=c%26d']);
  });
});
