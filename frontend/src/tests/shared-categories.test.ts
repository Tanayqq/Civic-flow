import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A fresh copy of the module per test, because the shared answer lives inside it.
const load = async () => { vi.resetModules(); return (await import('../services/api')).api; };
const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => body }) as Response;

describe('requests shared between screens', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('asks for the public category list once, even when two screens ask at the same time, and again after five minutes', async () => {
    const api = await load(), fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply({ data: { categories: ['a'] } }));
    const [first, second] = await Promise.all([api.getCategories(), api.getCategories()]);
    expect([first, second]).toEqual([{ data: { categories: ['a'] } }, { data: { categories: ['a'] } }]);
    await api.getCategories();
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await api.getCategories();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not remember a failure', async () => {
    const api = await load(), fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply({}, false)).mockResolvedValue(reply({ data: { categories: [] } }));
    await expect(api.getCategories()).rejects.toThrow();
    await expect(api.getCategories()).resolves.toEqual({ data: { categories: [] } });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('never shares account data: reports and identity are always asked for again', async () => {
    const api = await load(), fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => reply({ data: {} }));
    for (const ask of [api.listComplaints, api.getMe, () => api.getComplaint('c1')]) { await ask(); await ask(); }
    expect(fetcher).toHaveBeenCalledTimes(6);
  });
});
