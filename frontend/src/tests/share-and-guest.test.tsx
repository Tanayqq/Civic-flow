import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../i18n';
import { HandoffView, xPostText } from '../features/handoff/HandoffView';
import { GuestStart } from '../features/auth/GuestStart';
import { Navbar } from '../components/ui/Navbar';
import { api } from '../services/api';

const pkg = { channelId: null, canOpen: false, method: 'manual', fullText: 'Pothole near 5th Cross\n\nMap: https://www.google.com/maps/search/?api=1&query=12.9,77.6', resolutionType: 'NEEDS_MANUAL_CHECK', instructions: [] };

describe('share to WhatsApp and X', () => {
  beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); i18n.changeLanguage('en'); });

  it('shares exactly the prepared complaint text, opening in a new tab', async () => {
    vi.spyOn(api, 'getHandoff').mockResolvedValue({ success: true, data: { complaintStatus: 'READY_TO_FILE', handoffOpened: false, handoffPackage: pkg, channels: [] } });
    render(<MemoryRouter initialEntries={['/handoff/SAMPLE']}><Routes><Route path="/handoff/:id" element={<HandoffView />} /></Routes></MemoryRouter>);
    const wa = await screen.findByRole('link', { name: 'Share on WhatsApp' });
    expect(wa).toHaveAttribute('href', `https://wa.me/?text=${encodeURIComponent(pkg.fullText)}`);
    expect(wa).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'Post on X' })).toHaveAttribute('href', `https://x.com/intent/post?text=${encodeURIComponent(pkg.fullText)}`);
  });

  it('keeps X posts within the limit without splitting Kannada characters', () => {
    expect(xPostText('short')).toBe('short');
    const long = 'ರಸ್ತೆ'.repeat(100); // Kannada weighs 1 per code point
    const out = xPostText(long);
    expect([...out].length).toBe(279);
    expect(out.endsWith('…')).toBe(true);
    expect(long.startsWith(out.slice(0, -1))).toBe(true);
  });

  it('counts a short link as 23 like X does', () => {
    const text = 'a'.repeat(260) + ' https://x.com';
    expect(xPostText(text)).not.toBe(text);
    expect(xPostText('a'.repeat(250) + ' https://x.com')).toBe('a'.repeat(250) + ' https://x.com');
  });

  it('counts emoji as 2 so the post still fits', () => {
    const out = xPostText('🚧'.repeat(200));
    expect([...out].length).toBe(140); // 139 emoji (278) + ellipsis
    expect(xPostText('🚧'.repeat(140))).toBe('🚧'.repeat(140));
  });
});

describe('no-signup guest start', () => {
  beforeEach(() => { vi.restoreAllMocks(); i18n.changeLanguage('en'); });

  it('needs the consent tick before starting, then hands back the guest user', async () => {
    const guest = { id: 'g1', role: 'guest', name: 'Guest' };
    vi.spyOn(api, 'startGuest').mockResolvedValue({ success: true, data: { user: guest } });
    const onStarted = vi.fn();
    render(<MemoryRouter><GuestStart onStarted={onStarted} /></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Continue without an account' });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(button);
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(guest));
  });

  it('shows an error and stays put when the guest session fails', async () => {
    vi.spyOn(api, 'startGuest').mockRejectedValue(new Error('down'));
    const onStarted = vi.fn();
    render(<MemoryRouter><GuestStart onStarted={onStarted} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue without an account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not start a guest session');
    expect(onStarted).not.toHaveBeenCalled();
  });
});

describe('guest navbar', () => {
  it('offers saving reports while keeping sign out available', () => {
    i18n.changeLanguage('en');
    const onLogout = vi.fn();
    render(<MemoryRouter><Navbar user={{ id: 'g1', role: 'guest', name: 'Guest' }} onLogout={onLogout} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Save my reports' })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Sign Out'));
    expect(onLogout).toHaveBeenCalled();
  });
});

describe('one-tap WhatsApp filing to a verified official number', () => {
  it('opens the official number with the complaint text typed in', async () => {
    vi.restoreAllMocks(); sessionStorage.clear(); i18n.changeLanguage('en');
    const waPkg = { channelId: 'wa', channelName: 'SAMPLE water board', authorityName: 'SAMPLE water board', method: 'whatsapp', canOpen: true, channelVerified: true, identityStatus: 'VERIFIED', intakeScopeStatus: 'VERIFIED', ownershipStatus: 'NOT_ESTABLISHED', demoData: false, channelUrl: 'https://wa.me/919800000000', fullText: 'Water leak near 5th Cross', resolutionType: 'OFFICIAL_INTAKE_CHANNEL', instructions: [] };
    vi.spyOn(api, 'getHandoff').mockResolvedValue({ success: true, data: { complaintStatus: 'READY_TO_FILE', handoffOpened: false, handoffPackage: waPkg, channels: [] } });
    render(<MemoryRouter initialEntries={['/handoff/SAMPLE']}><Routes><Route path="/handoff/:id" element={<HandoffView isProduction />} /></Routes></MemoryRouter>);
    expect(await screen.findByTestId('handoff-channel-link')).toHaveAttribute('href', `https://wa.me/919800000000?text=${encodeURIComponent('Water leak near 5th Cross')}`);
  });

  it('refuses anything that is not a bare wa.me number', async () => {
    vi.restoreAllMocks(); sessionStorage.clear();
    vi.spyOn(api, 'getHandoff').mockResolvedValue({ success: true, data: { complaintStatus: 'READY_TO_FILE', handoffOpened: false, handoffPackage: { channelId: 'wa', method: 'whatsapp', canOpen: true, identityStatus: 'VERIFIED', intakeScopeStatus: 'VERIFIED', demoData: false, channelUrl: 'https://evil.invalid/919800000000', fullText: 'x', resolutionType: 'OFFICIAL_INTAKE_CHANNEL', instructions: [] }, channels: [] } });
    render(<MemoryRouter initialEntries={['/handoff/SAMPLE']}><Routes><Route path="/handoff/:id" element={<HandoffView isProduction />} /></Routes></MemoryRouter>);
    await screen.findByRole('textbox', { name: 'Complaint text' });
    expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();
  });
});
