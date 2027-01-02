import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../i18n';
import { App } from '../app/App';
import { CaptureView } from '../features/capture/CaptureView';
import { ComplaintDetailView } from '../features/complaints/ComplaintDetailView';
import { ReportsListView } from '../features/reports/ReportsListView';
import { ReviewView } from '../features/review/ReviewView';
import { api, apiRequest } from '../services/api';

beforeEach(() => { sessionStorage.clear(); i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });

describe('photo evidence', () => {
  it('never offers "Take photo" without a working camera, so no placeholder can be saved as a real photo', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')) }, configurable: true,
    });
    render(<MemoryRouter><CaptureView /></MemoryRouter>);
    await screen.findByTestId('permission-denied-notice');
    expect(screen.getByTestId('capture-photo-button')).toBeDisabled();
    expect(screen.getByTestId('photo-file-input')).toBeEnabled();
  });
});

describe('logging out', () => {
  it('removes the unsaved photo and text from the browser tab', async () => {
    vi.spyOn(api, 'checkHealth').mockResolvedValue(true);
    vi.spyOn(api, 'getMe').mockResolvedValue({ data: { user: { id: 'u1', name: 'Asha', role: 'citizen' } } });
    vi.spyOn(api, 'logout').mockResolvedValue({ success: true });
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,AAAA' }));
    sessionStorage.setItem('current_description', 'Outside my house');
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('nav.logout') }));
    await waitFor(() => expect(sessionStorage.getItem('current_evidence')).toBeNull());
    expect(sessionStorage.getItem('current_description')).toBeNull();
  });
});

describe('server replies that are not JSON', () => {
  it('keeps the HTTP status so screens can react to it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Too many requests, please try again later.', { status: 429 })));
    await expect(apiRequest('/complaints')).rejects.toMatchObject({ status: 429 });
  });
});

describe('reports list', () => {
  const show = () => render(<MemoryRouter><ReportsListView /></MemoryRouter>);
  it('does not claim there are no reports when loading them failed, and can retry', async () => {
    const list = vi.spyOn(api, 'listComplaints').mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: { complaints: [{ id: '1', civicflow_id: 'CF-SAMPLE', status: 'DRAFT', description: 'SAMPLE', category: { name_en: 'SAMPLE issue' } }] } });
    show();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('reports.noReports'))).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: i18n.t('handoff.retry') }));
    expect(await screen.findByText('CF-SAMPLE')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });
  it('shows loading first, then asks a signed-out visitor to sign in', async () => {
    vi.spyOn(api, 'listComplaints').mockRejectedValue(Object.assign(new Error('sign in'), { status: 401 }));
    show();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText(i18n.t('reports.signedOut'))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('reports.noReports'))).not.toBeInTheDocument();
  });
});

describe('complaint page', () => {
  it('shows loading, not "Report not found", while the complaint is on its way', async () => {
    let finish: (value: any) => void = () => {};
    vi.spyOn(api, 'getComplaint').mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<MemoryRouter initialEntries={['/complaints/1']}><Routes><Route path="/complaints/:id" element={<ComplaintDetailView />} /></Routes></MemoryRouter>);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('detail.notFound'))).not.toBeInTheDocument();
    finish({ data: {} });
    expect(await screen.findByText(i18n.t('detail.notFound'))).toBeInTheDocument();
  });
});

describe('review draft', () => {
  it('ignores a slow draft for a category the citizen has already changed', async () => {
    vi.spyOn(api, 'getCategories').mockResolvedValue({ data: { categories: [
      { category_id: 'a', code: 'a', name_en: 'SAMPLE A' }, { category_id: 'b', code: 'b', name_en: 'SAMPLE B' }] } });
    const pending: Record<string, (value: any) => void> = {};
    vi.spyOn(api, 'draftComplaint').mockImplementation(({ category }) => new Promise(resolve => { pending[category] = resolve; }));
    render(<MemoryRouter><ReviewView initialAnalysis={{ category: null, source: 'fallback' }} /></MemoryRouter>);
    await screen.findByText(/SAMPLE B/);
    const select = screen.getByTestId('category-select');
    fireEvent.change(select, { target: { value: 'a' } });
    fireEvent.change(select, { target: { value: 'b' } });
    const draft = (summaryEn: string) => ({ data: { draft: { summaryEn, summaryKn: '', actionRequired: '', urgencyRationale: '', source: 'model' } } });
    pending.b(draft('Draft for B'));
    expect(await screen.findByText(/Draft for B/)).toBeInTheDocument();
    pending.a(draft('Draft for A'));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText(/Draft for A/)).not.toBeInTheDocument();
  });
});
