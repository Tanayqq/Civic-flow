import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import '../i18n';
import { ReviewView } from '../features/review/ReviewView';
import { api } from '../services/api';

describe('nearby landmark suggestions on review', () => {
  beforeEach(() => {
    vi.restoreAllMocks(); sessionStorage.clear();
    sessionStorage.setItem('current_description', 'Garbage piled near the corner');
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,/9j/AA==', isLiveCaptured: false, gpsLat: 12.9716, gpsLng: 77.5946, locationSource: 'map_pin' }));
    vi.spyOn(api, 'getCategories').mockResolvedValue({ data: { categories: [{ category_id: 'cat-garbage', code: 'garbage_dumping', name_en: 'Garbage', name_kn: 'Garbage' }] } });
    vi.spyOn(api, 'resolveAuthority').mockRejectedValue(Object.assign(new Error('unavailable'), { code: 'NO_AUTHORITIES_CONFIGURED' }));
  });
  const renderReview = () => render(<BrowserRouter><ReviewView initialAnalysis={{ category: 'garbage_dumping', source: 'model' }} /></BrowserRouter>);

  it('fills the landmark only when the citizen picks a suggestion, and keeps it editable', async () => {
    const spy = vi.spyOn(api, 'nearbyLandmarks').mockResolvedValue({ success: true, data: { landmarks: [{ name: 'City Bus Stop', distanceMeters: 44 }], attribution: 'OSM' } });
    renderReview();
    const input = screen.getByLabelText('Nearby landmark (optional)') as HTMLInputElement;
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest nearby landmarks' }));
    const chip = await screen.findByRole('button', { name: 'City Bus Stop · 44 m' });
    expect(spy).toHaveBeenCalledWith(12.9716, 77.5946, 'en');
    expect(input.value).toBe('');
    expect(screen.getByText(/Suggestions from OpenStreetMap/)).toBeInTheDocument();
    fireEvent.click(chip);
    expect(input.value).toBe('Near City Bus Stop');
    await waitFor(() => expect(sessionStorage.getItem('current_landmark')).toBe('Near City Bus Stop'));
    fireEvent.change(input, { target: { value: 'Near City Bus Stop, gate 2' } });
    expect(input.value).toBe('Near City Bus Stop, gate 2');
  });

  it('says so when nothing is nearby or the lookup fails, without touching the landmark', async () => {
    const spy = vi.spyOn(api, 'nearbyLandmarks').mockResolvedValueOnce({ success: true, data: { landmarks: [], attribution: 'OSM' } }).mockRejectedValueOnce(new Error('down'));
    renderReview();
    const button = await screen.findByRole('button', { name: 'Suggest nearby landmarks' });
    fireEvent.click(button);
    expect(await screen.findByText(/No named places found nearby/)).toBeInTheDocument();
    fireEvent.click(button);
    expect(await screen.findByText(/Could not load suggestions/)).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
    expect((screen.getByLabelText('Nearby landmark (optional)') as HTMLInputElement).value).toBe('');
  });
});
