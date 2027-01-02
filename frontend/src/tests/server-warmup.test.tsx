import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import i18n from '../i18n';
import { App } from '../app/App';
import { ServerWarmupNotice } from '../components/ui/ServerWarmupNotice';
import { api } from '../services/api';

describe('api.checkHealth while the backend is asleep', () => {
  // Like real fetch: answers after a delay, but rejects if the caller aborts first.
  const slowFetch = (replyAfterMs: number) =>
    vi.fn((_url: string, init: RequestInit) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve({ ok: true }), replyAfterMs);
      init.signal!.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      });
    }));

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps trying through 429s, with growing gaps, until the server is up', async () => {
    const start = Date.now();
    const calls: number[] = [];
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls.push((Date.now() - start) / 1000);
      return { ok: calls.length === 6 };
    }));

    const result = api.checkHealth();
    await vi.runAllTimersAsync();

    expect(await result).toBe(true);
    expect(calls).toEqual([0, 5, 15, 30, 45, 60]);
  });

  it('asks Render directly first on the live site, then takes turns with the proxy', async () => {
    vi.stubGlobal('location', { hostname: 'civic-flow-wheat.vercel.app' });
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url);
      return { ok: urls.length === 3 };
    }));

    const result = api.checkHealth();
    await vi.runAllTimersAsync();

    expect(await result).toBe(true);
    const direct = 'https://civic-flow-1xrx.onrender.com/health';
    expect(urls).toEqual([direct, '/health', direct]);
  });

  it('never contacts the live server from a local or preview copy', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await api.checkHealth()).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/health', expect.anything());
  });

  it('lets a slow first request finish instead of cutting it off', async () => {
    const fetchMock = slowFetch(50_000);
    vi.stubGlobal('fetch', fetchMock);

    const result = api.checkHealth();
    await vi.runAllTimersAsync();

    expect(await result).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives up after 3 minutes when every request hangs', async () => {
    const start = Date.now();
    vi.stubGlobal('fetch', slowFetch(600_000));

    const result = api.checkHealth();
    await vi.runAllTimersAsync();

    expect(await result).toBe(false);
    expect(Date.now() - start).toBe(180_000);
  });
});

describe('Server Warm-up on Frontend (Requirement 7)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    i18n.changeLanguage('en');
  });

  it('renders bilingual ServerWarmupNotice in English', () => {
    i18n.changeLanguage('en');
    render(<ServerWarmupNotice isBlocking={true} />);

    expect(screen.getByTestId('server-warmup-blocker')).toBeInTheDocument();
    expect(screen.getByText('Waking up the server, this can take up to 3 minutes...')).toBeInTheDocument();
  });

  it('renders bilingual ServerWarmupNotice in Kannada', () => {
    i18n.changeLanguage('kn');
    render(<ServerWarmupNotice isBlocking={true} />);

    expect(screen.getByTestId('server-warmup-blocker')).toBeInTheDocument();
    expect(
      screen.getByText('ಸರ್ವರ್ ಅನ್ನು ಎಚ್ಚರಗೊಳಿಸಲಾಗುತ್ತಿದೆ, ಇದಕ್ಕೆ ಮೂರು ನಿಮಿಷಗಳವರೆಗೆ ತೆಗೆದುಕೊಳ್ಳಬಹುದು...')
    ).toBeInTheDocument();
  });

  it('renders top banner when server is warming up and blocks login/capture', async () => {
    i18n.changeLanguage('en');
    let resolveHealth!: (val: boolean) => void;
    vi.spyOn(api, 'checkHealth').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveHealth = resolve;
        })
    );

    // Set initial route to /login
    window.history.pushState({}, 'Login', '/login');

    render(<App />);

    // While health check is in-flight, warming up state is displayed
    expect(screen.getByTestId('server-warmup-banner')).toBeInTheDocument();
    expect(screen.getAllByText('Waking up the server, this can take up to 3 minutes...').length).toBeGreaterThan(0);

    // Login is blocked by warm-up notice
    expect(screen.getByTestId('server-warmup-blocker')).toBeInTheDocument();
    expect(
      screen.getByText('This action will unlock automatically as soon as the server is ready.')
    ).toBeInTheDocument();

    // Now resolve health check to false (simulating timeout / failure)
    resolveHealth(false);

    await waitFor(() => {
      expect(screen.getAllByText('Server is taking longer than expected to respond').length).toBeGreaterThan(0);
      expect(screen.getByTestId('server-warmup-retry-btn')).toBeInTheDocument();
    });
  });

  it('unblocks login and capture when /health succeeds', async () => {
    i18n.changeLanguage('en');
    // Mock checkHealth to return true (server is healthy)
    vi.spyOn(api, 'checkHealth').mockResolvedValue(true);
    vi.spyOn(api, 'getMe').mockResolvedValue({ success: true, data: { user: null } });

    window.history.pushState({}, 'Login', '/login');

    render(<App />);

    await waitFor(() => {
      expect(screen.queryByTestId('server-warmup-banner')).not.toBeInTheDocument();
    }, { timeout: 4000 });

    // Banner is not displayed
    expect(screen.queryByTestId('server-warmup-banner')).not.toBeInTheDocument();

    // Login view is unlocked and visible
    expect(await screen.findByText('Citizen Portal for Bengaluru Municipal Redressal')).toBeInTheDocument();
    expect(screen.queryByTestId('server-warmup-blocker')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /sign in/i }).length).toBeGreaterThan(0);
  });

  it('renders timeout error state and calls onRetry when clicked', () => {
    const handleRetry = vi.fn();
    render(<ServerWarmupNotice isBlocking={true} isError={true} onRetry={handleRetry} />);

    expect(screen.getByTestId('server-warmup-blocker')).toBeInTheDocument();
    expect(screen.getByText('Server is taking longer than expected to respond')).toBeInTheDocument();
    const retryBtn = screen.getByTestId('server-warmup-retry-btn');
    expect(retryBtn).toBeInTheDocument();
    retryBtn.click();
    expect(handleRetry).toHaveBeenCalledTimes(1);
  });

  it('renders timeout error banner with inline retry button', () => {
    const handleRetry = vi.fn();
    render(<ServerWarmupNotice isBlocking={false} isError={true} onRetry={handleRetry} />);

    expect(screen.getByTestId('server-warmup-banner')).toBeInTheDocument();
    const bannerRetry = screen.getByTestId('server-warmup-retry-banner-btn');
    expect(bannerRetry).toBeInTheDocument();
    bannerRetry.click();
    expect(handleRetry).toHaveBeenCalledTimes(1);
  });
});
