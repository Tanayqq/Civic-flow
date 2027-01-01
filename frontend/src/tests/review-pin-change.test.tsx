import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import '../i18n';
import { ReviewView } from '../features/review/ReviewView';
import { api } from '../services/api';
vi.mock('../features/capture/MapPinPicker', () => ({ MapPinPicker: ({ onChange }: any) => <button onClick={() => onChange(13.1, 77.2)}>move pin</button> }));

describe('moving the pin on the review screen', () => {
  beforeEach(() => {
    vi.restoreAllMocks(); sessionStorage.clear();
    sessionStorage.setItem('current_evidence', JSON.stringify({ image: 'photo', gpsLat: 12.9716, gpsLng: 77.5946, gpsAccuracy: 8, locationSource: 'live_gps' }));
    vi.spyOn(api, 'getCategories').mockResolvedValue({ data: { categories: [] } });
    vi.spyOn(api, 'resolveAuthority').mockResolvedValue({ data: { resolved: false } });
  });
  const open = () => { render(<BrowserRouter><ReviewView initialAnalysis={{ category: 'garbage_dumping', source: 'model' }} /></BrowserRouter>); };
  const movePin = () => { fireEvent.click(screen.getByTestId('toggle-review-map-pin-button')); fireEvent.click(screen.getByText('move pin')); };

  it('updates the place, looks up the authority again and keeps the photo', async () => {
    open(); movePin();
    expect(screen.getByTestId('location-coordinates')).toHaveTextContent('13.10000° N, 77.20000° E');
    expect(JSON.parse(sessionStorage.getItem('current_evidence')!)).toEqual({ image: 'photo', gpsLat: 13.1, gpsLng: 77.2, gpsAccuracy: null, locationSource: 'map_pin' });
    await waitFor(() => expect(api.resolveAuthority).toHaveBeenLastCalledWith(13.1, 77.2, 'garbage_dumping', []));
  });

  it('drops landmark suggestions that arrive for the old place', async () => {
    let answer!: (value: any) => void;
    vi.spyOn(api, 'nearbyLandmarks').mockReturnValue(new Promise(resolve => { answer = resolve; }) as any);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Suggest nearby landmarks' }));
    movePin();
    await act(async () => answer({ data: { landmarks: [{ name: 'Old Stop', distanceMeters: 5 }] } }));
    expect(screen.queryByText(/Old Stop/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suggest nearby landmarks' })).toBeEnabled();
  });
});
