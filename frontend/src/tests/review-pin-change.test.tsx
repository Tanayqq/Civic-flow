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

  it('clears a suggested address when the pin moves, even if the citizen had typed one before asking', async () => {
    vi.spyOn(api, 'reverseGeocode').mockResolvedValue({ data: { formattedAddress: 'Old Place Road' } } as any);
    open();
    const address = screen.getByTestId('citizen-address-input');
    fireEvent.change(address, { target: { value: 'my words' } });
    fireEvent.click(screen.getByTestId('suggest-address-button'));
    await waitFor(() => expect(address).toHaveValue('Old Place Road'));
    movePin();
    expect(address).toHaveValue('');
    fireEvent.change(address, { target: { value: 'my words' } });
    fireEvent.click(screen.getByText('move pin'));
    expect(address).toHaveValue('my words');
  });

  it.each([['fails', () => Promise.reject(new Error('down'))], ['finds nothing', () => Promise.resolve({ data: {} })]])(
    'keeps crediting the map provider while its address is shown and a second lookup %s', async (_name, second) => {
      vi.spyOn(api, 'reverseGeocode').mockResolvedValueOnce({ data: { formattedAddress: 'Old Place Road' } } as any).mockImplementationOnce(second as any);
      open();
      fireEvent.click(screen.getByTestId('suggest-address-button'));
      await waitFor(() => expect(screen.getByTestId('citizen-address-input')).toHaveValue('Old Place Road'));
      fireEvent.click(screen.getByTestId('suggest-address-button'));
      expect(await screen.findByTestId('address-error-notice')).toBeInTheDocument();
      expect(screen.getByTestId('citizen-address-input')).toHaveValue('Old Place Road');
      expect(screen.getByTestId('geocoding-attribution')).toHaveTextContent('Geoapify');
    });

  it('names the category picker for screen readers', () => {
    open();
    expect(screen.getByRole('combobox', { name: 'Confirmed Category' })).toBe(screen.getByTestId('category-select'));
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
