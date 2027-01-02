import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '../i18n';
import { LoginView } from '../features/auth/LoginView';
import { api } from '../services/api';

const share = `/shared/${'a1'.repeat(32)}`;
const open = (state?: object) => {
  const onLoginSuccess = vi.fn();
  render(<MemoryRouter initialEntries={[{ pathname: '/login', state }]}><Routes>
    <Route path="/login" element={<LoginView onLoginSuccess={onLoginSuccess} />} />
    <Route path="/review" element={<p>review screen</p>} />
    <Route path="/reports" element={<p>reports screen</p>} />
    <Route path="/shared/:token" element={<p>shared screen</p>} />
    <Route path="/" element={<p>home screen</p>} />
  </Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'asha@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'made-up passphrase' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
  return onLoginSuccess;
};

describe('signing in', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it.each([
    ['home', undefined, 'home screen'], ['the unfinished report', { resumeReview: true }, 'review screen'],
    ['My Reports', { resumeReports: true }, 'reports screen'],
    ['the shared report they came from', { resumeShare: share }, 'shared screen'],
    ['home when the return address is not one of ours', { resumeShare: '//evil.example/shared' }, 'home screen'],
    ['home when a share link is malformed', { resumeShare: `${share}/../../login` }, 'home screen'],
  ])('sends the citizen to %s', async (_name, state, destination) => {
    const login = vi.spyOn(api, 'login').mockResolvedValue({ data: { user: { id: 'u1' } } });
    const onLoginSuccess = open(state);
    expect(await screen.findByText(destination)).toBeInTheDocument();
    expect(login).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'made-up passphrase' });
    expect(onLoginSuccess).toHaveBeenCalledWith({ id: 'u1' });
  });

  it('shows why it failed, stays on the page and lets the citizen try again', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(new Error('Invalid email or password.'));
    const onLoginSuccess = open();
    expect(screen.getByRole('button', { name: 'Loading...' })).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeEnabled();
    expect(onLoginSuccess).not.toHaveBeenCalled();
  });
});
