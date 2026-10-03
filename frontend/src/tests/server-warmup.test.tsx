import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import i18n from '../i18n';
import { App } from '../app/App';
import { ServerWarmupNotice } from '../components/ui/ServerWarmupNotice';
import { api } from '../services/api';

describe('Server Warm-up on Frontend (Requirement 7)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    i18n.changeLanguage('en');
  });

  it('renders bilingual ServerWarmupNotice in English', () => {
    i18n.changeLanguage('en');
    render(<ServerWarmupNotice isBlocking={true} />);

    expect(screen.getByTestId('server-warmup-blocker')).toBeInTheDocument();
    expect(screen.getByText('Waking up the server, this can take up to a minute...')).toBeInTheDocument();
  });

  it('renders bilingual ServerWarmupNotice in Kannada', () => {
    i18n.changeLanguage('kn');
    render(<ServerWarmupNotice isBlocking={true} />);

    expect(screen.getByTestId('server-warmup-blocker')).toBeInTheDocument();
    expect(
      screen.getByText('ಸರ್ವರ್ ಅನ್ನು ಎಚ್ಚರಗೊಳಿಸಲಾಗುತ್ತಿದೆ, ಇದಕ್ಕೆ ಒಂದು ನಿಮಿಷದವರೆಗೆ ತೆಗೆದುಕೊಳ್ಳಬಹುದು...')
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
    expect(screen.getAllByText('Waking up the server, this can take up to a minute...').length).toBeGreaterThan(0);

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
      expect(screen.queryByText('Loading CivicFlow...')).not.toBeInTheDocument();
    });

    // Banner is not displayed
    expect(screen.queryByTestId('server-warmup-banner')).not.toBeInTheDocument();

    // Login view is unlocked and visible
    expect(screen.queryByTestId('server-warmup-blocker')).not.toBeInTheDocument();
    expect(screen.getByText('Citizen Portal for Bengaluru Municipal Redressal')).toBeInTheDocument();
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
