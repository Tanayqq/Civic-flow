import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import { ComplaintDetailView } from '../features/complaints/ComplaintDetailView';
import { api } from '../services/api';

const complaint = { id: 'draft-1', civicflow_id: 'CF-1', status: 'DRAFT', evidence: [], status_history: [] };
const show = (changes = {}) => render(<MemoryRouter><ComplaintDetailView initialComplaint={{ ...complaint, ...changes }} /></MemoryRouter>);

describe('Complaint detail evidence and truthful filing controls', () => {
  beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); vi.stubGlobal('crypto', { subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array([1, 2]).buffer) } }); });
  it.each(['DRAFT', 'READY_TO_FILE'])('does not invite reference entry or invent repair promises for %s', status => {
    show({ status });
    expect(screen.queryByRole('textbox',{name:'Official Grievance Reference'})).not.toBeInTheDocument();
    expect(screen.queryByText(/7 business days|Sahaaya|BBMP\/GBA/i)).not.toBeInTheDocument();
  });
  it('allows reference entry after citizen filing', () => {
    show({ status: 'FILED_BY_CITIZEN' });
    expect(screen.getByRole('textbox',{name:'Official Grievance Reference'})).toBeInTheDocument();
  });
  it('does not load arbitrary stored evidence URLs', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: { code: 'EVIDENCE_NOT_VERIFIED' } }) } as Response);
    show({ evidence: [{ id: 'photo-1', file_path: 'https://private.example/secret' }] });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(String(fetcher.mock.calls[0][0])).toMatch(/\/api\/evidence\/photo-1\/content$/);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
  it('loads verified photo via credentialed content endpoint and revokes its local URL', async () => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn().mockReturnValue('blob:private-preview') });
    const revoke = vi.fn();
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
    const fetcher = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }), blob: async () => new Blob(['photo'], { type: 'image/jpeg' }) } as Response);
    const view = show({ evidence: [{ id: 'photo-1' }] });
    await waitFor(() => expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:private-preview'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
    expect(String(fetcher.mock.calls[0][0])).toMatch(/\/api\/evidence\/photo-1\/content$/);
    view.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:private-preview');
  });
  it.each([
    [409, 'EVIDENCE_NOT_VERIFIED', 'detail.evidencePending', false],
    [409, 'EVIDENCE_UNAVAILABLE', 'detail.evidenceMissing', false],
    [409, 'SOMETHING_ELSE', 'detail.evidenceLoadError', true],
    [404, 'NOT_FOUND', 'detail.evidenceLoadError', true],
    [401, 'UNAUTHORIZED', 'detail.evidenceLoadError', true],
  ])('tells the citizen why a photo is not shown (%s %s)', async (status, code, text, canRetry) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status, headers: new Headers(), json: async () => ({ error: { code } }) } as Response);
    show({ evidence: [{ id: 'photo-1' }] });
    expect(await screen.findByText(i18n.t(text))).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(Boolean(screen.queryByRole('button', { name: i18n.t('detail.reloadPhoto') }))).toBe(canRetry);
  });
  it('does not describe a failed status request as verified', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('private storage failure'));
    show({ evidence: [{ id: 'photo-1' }] });
    await waitFor(() => expect(screen.getByRole('button')).toBeInTheDocument());
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText(/private storage failure/)).not.toBeInTheDocument();
  });
  it('offers recovery only for matching locally retained draft and signed-in owner', async () => {
    sessionStorage.setItem('pending_draft', JSON.stringify({ complaintId: 'draft-1', userId: 'citizen-1', photoHash: '0102' }));
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,AAAA' }));
    vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'citizen-1' } } });
    show();
    await waitFor(() => expect(screen.getByRole('link', { name: /Return to review|detail.resumeDraft/ })).toHaveAttribute('href', '/review'));
  });
  it('does not resume a different citizen or another locally retained complaint', async () => {
    sessionStorage.setItem('pending_draft', JSON.stringify({ complaintId: 'draft-1', userId: 'other-citizen', photoHash: '0102' }));
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,AAAA' }));
    const identity = vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'citizen-1' } } });
    show();
    await waitFor(() => expect(identity).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: /Return to review|detail.resumeDraft/ })).not.toBeInTheDocument();
  });
  it('does not offer recovery when the currently retained photo differs', async () => {
    sessionStorage.setItem('pending_draft', JSON.stringify({ complaintId: 'draft-1', userId: 'citizen-1', photoHash: 'different' }));
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,AAAA' }));
    const identity = vi.spyOn(api, 'getMe');
    show();
    await waitFor(() => expect(crypto.subtle.digest).toHaveBeenCalled());
    expect(identity).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /Return to review|detail.resumeDraft/ })).not.toBeInTheDocument();
  });
  it('restores the pending location and draft snapshot before returning to review', async () => {
    const metadata = { locationSource: 'map_pin', gpsLat: 13.1, gpsLng: 77.1 };
    const analysis = { classification: { category: 'cat-manhole' } };
    sessionStorage.setItem('pending_draft', JSON.stringify({ complaintId: 'draft-1', userId: 'citizen-1', photoHash: '0102',
      payload: { description: 'Original description', categoryId: 'cat-manhole', locationAddress: 'Citizen landmark' }, evidenceMetadata: metadata, analysis }));
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,AAAA', gpsLat: 14 }));
    vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'citizen-1' } } });
    show();
    const link = await screen.findByRole('link', { name: /Return to review|detail.resumeDraft/ });
    fireEvent.click(link);
    await waitFor(() => expect(sessionStorage.getItem('current_description')).toBe('Original description'));
    expect(JSON.parse(sessionStorage.getItem('current_evidence')!)).toMatchObject(metadata);
    expect(JSON.parse(sessionStorage.getItem('current_analysis')!)).toEqual({classification:{category:'cat-manhole',source:'fallback'}});
    expect(sessionStorage.getItem('current_draft_address')).toBe('Citizen landmark');
  });
  it.each([['Gate 2', 'Gate 2'], [null, '']])('restores the saved landmark %s on resume, not the older pending one', async (saved, expected) => {
    sessionStorage.setItem('pending_draft', JSON.stringify({ complaintId: 'draft-1', userId: 'citizen-1', photoHash: '0102', payload: { description: 'd', landmark: 'Gate 1' } }));
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,AAAA' }));
    vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'citizen-1' } } });
    show({ landmark: saved });
    fireEvent.click(await screen.findByRole('link', { name: /Return to review|detail.resumeDraft/ }));
    await waitFor(() => expect(sessionStorage.getItem('current_landmark')).toBe(expected));
    expect(JSON.parse(sessionStorage.getItem('pending_draft')!)).toMatchObject({ complaintId: 'draft-1', photoHash: '0102', payload: { description: 'd', landmark: expected } });
  });
});
