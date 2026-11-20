import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import '../i18n';
import { CaptureView } from '../features/capture/CaptureView';
import { api } from '../services/api';

const photo = 'data:image/jpeg;base64,/9j/sameLandmarkPhoto';
describe('landmark across Back from review', () => {
  beforeEach(() => {
    vi.restoreAllMocks(); sessionStorage.clear();
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: photo, isLiveCaptured: false, locationSource: 'map_pin', gpsLat: 12.95, gpsLng: 77.55, gpsAccuracy: null, timestamp: '2026-10-19T10:00:00Z' }));
    sessionStorage.setItem('current_description', 'Pothole near market entrance');
    sessionStorage.setItem('current_landmark', 'Opposite the temple');
    vi.spyOn(api, 'analyzeComplaint').mockResolvedValue({ data: { classification: { category: 'pothole_road_damage' } } });
  });
  const proceed = async () => {
    render(<BrowserRouter><CaptureView /></BrowserRouter>);
    await waitFor(() => expect(screen.getByTestId('proceed-review-button')).toBeEnabled());
    fireEvent.click(screen.getByTestId('proceed-review-button'));
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem('current_evidence')!).timestamp).not.toBe('2026-10-19T10:00:00Z'));
  };
  it('keeps the landmark when the same photo comes back', async () => {
    await proceed();
    expect(sessionStorage.getItem('current_landmark')).toBe('Opposite the temple');
  });
  it('clears the landmark when the photo is different', async () => {
    render(<BrowserRouter><CaptureView /></BrowserRouter>);
    await waitFor(() => expect(screen.getByTestId('proceed-review-button')).toBeEnabled());
    // The stored evidence now describes an earlier, different photo than the one on screen.
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'data:image/jpeg;base64,/9j/otherPhoto', timestamp: '2026-10-19T10:00:00Z' }));
    fireEvent.click(screen.getByTestId('proceed-review-button'));
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem('current_evidence')!).image).toBe(photo));
    expect(sessionStorage.getItem('current_landmark')).toBeNull();
  });
});
