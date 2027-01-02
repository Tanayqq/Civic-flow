import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n';
import { App } from '../app/App';
import { api } from '../services/api';

const expired = () => Promise.reject(Object.assign(new Error('Invalid or expired authentication session.'), { status: 401 }));

describe('the session across the whole app', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(api, 'checkHealth').mockResolvedValue(true);
    vi.spyOn(api, 'getCategories').mockResolvedValue({ data: { categories: [] } });
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const open = (path: string) => { window.history.pushState({}, '', path); render(<App />); };

  it.each([['succeeds', () => Promise.resolve({})], ['fails', () => Promise.reject(new Error('offline'))]])(
    'signing out removes the unsaved photo and text even when the request %s', async (_name, logout) => {
      vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'u1', role: 'citizen' } } });
      vi.spyOn(api, 'logout').mockImplementation(logout);
      sessionStorage.setItem('current_evidence', 'private photo');
      open('/');
      fireEvent.click(await screen.findByRole('button', { name: 'Sign Out' }));
      expect(await screen.findByRole('button', { name: 'Sign In' })).toBeInTheDocument();
      expect(sessionStorage.length).toBe(0);
    });

  it('treats an expired session as signed out: the camera stays closed until the citizen starts again', async () => {
    vi.spyOn(api, 'getMe').mockImplementation(expired);
    open('/capture');
    expect(await screen.findByRole('heading', { name: 'Report without an account' })).toBeInTheDocument();
    expect(screen.queryByTestId('capture-photo-button')).not.toBeInTheDocument();
  });

  it('lets a citizen whose session expired mid-report sign in again, instead of sending them home', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'u1', role: 'citizen' } } });
    window.history.pushState({ usr: { resumeReview: true } }, '', '/login');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Sign Out' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Sign In to CivicFlow' })).toBeInTheDocument();
  });

  it('sends a signed-in citizen away from sign-in, and an unknown address to home', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'u1', role: 'citizen' } } });
    open('/login');
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    window.history.pushState({}, '', '/no-such-page'); window.dispatchEvent(new PopStateEvent('popstate'));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });
});
