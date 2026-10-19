import { fireEvent, render, screen, waitFor, act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapPinPicker } from '../features/capture/MapPinPicker';
import { PlaceSearch } from '../features/capture/PlaceSearch';
import { api } from '../services/api';
import i18n from '../i18n';

const leaflet = vi.hoisted(() => {
  const marker = { addTo: vi.fn().mockReturnThis(), on: vi.fn(), getLatLng: vi.fn(() => ({ lat: 13, lng: 77 })), setLatLng: vi.fn(), remove: vi.fn() };
  const map = { setView: vi.fn().mockReturnThis(), on: vi.fn(), remove: vi.fn() };
  return { marker, map, createMarker: vi.fn(() => marker) };
});
vi.mock('leaflet', () => ({ default: {
  Icon: { Default: Object.assign(function () {}, { mergeOptions: vi.fn() }) },
  map: vi.fn(() => leaflet.map), marker: leaflet.createMarker,
  tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
} }));

vi.mock('../services/api' , () => ({ api: { searchPlaces: vi.fn() } }));
const place = { label: 'Tumkur, Karnataka, India', lat: 13.34, lng: 77.1 };
const setup = () => {
 const onPreview = vi.fn(), onConfirm = vi.fn();
 const view = render(<PlaceSearch lat={null} lng={null} onPreview={onPreview} onConfirm={onConfirm} />);
 return { ...view, onPreview, onConfirm };
};
beforeEach(() => { i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Place search confirmation', () => {
 it('sends no request while typing, previews then requires explicit confirmation', async () => {
  vi.mocked(api.searchPlaces).mockResolvedValue({ success: true, data: [place] });
  const { onPreview, onConfirm } = setup();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tumkur' } });
  expect(api.searchPlaces).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('button', { name: place.label }));
  expect(onPreview).toHaveBeenCalledWith(place.lat, place.lng);
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm this issue location' }));
  expect(onConfirm).toHaveBeenCalledWith(place.lat, place.lng);
 });
 it('ignores outdated results after text changes', async () => {
  let resolve!: (value: any) => void;
  vi.mocked(api.searchPlaces).mockReturnValue(new Promise((r) => { resolve = r; }));
  setup();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tumkur' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Bengaluru' } });
  await act(async () => resolve({ success: true, data: [place] }));
  expect(screen.queryByRole('button', { name: place.label })).not.toBeInTheDocument();
 });
 it('aborts pending lookup on unmount', async () => {
  vi.mocked(api.searchPlaces).mockReturnValue(new Promise(() => {}));
  const view = setup();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tumkur' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  const signal = vi.mocked(api.searchPlaces).mock.calls[vi.mocked(api.searchPlaces).mock.calls.length - 1][2]!;
  view.unmount();
  expect(signal.aborted).toBe(true);
 });
 it('discards pending results when the confirmed coordinates change', async () => {
  let resolve!: (value: any) => void;
  vi.mocked(api.searchPlaces).mockReturnValue(new Promise((r) => { resolve = r; }));
  const { rerender, onPreview, onConfirm } = setup();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tumkur' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  rerender(<PlaceSearch lat={12} lng={77} onPreview={onPreview} onConfirm={onConfirm} />);
  await act(async () => resolve({ success: true, data: [place] }));
  expect(screen.queryByRole('button', { name: place.label })).not.toBeInTheDocument();
 });
 it('discards pending results when the language changes', async () => {
  let resolve!: (value: any) => void;
  vi.mocked(api.searchPlaces).mockReturnValue(new Promise((r) => { resolve = r; }));
  setup();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tumkur' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await act(async () => { await i18n.changeLanguage('kn'); });
  await act(async () => resolve({ success: true, data: [place] }));
  expect(screen.queryByRole('button', { name: place.label })).not.toBeInTheDocument();
 });
 it('shows recoverable errors without confirming coordinates', async () => {
  vi.mocked(api.searchPlaces).mockRejectedValue(new Error('unavailable'));
  const { onConfirm } = setup();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tumkur' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Place search is unavailable'));
  expect(onConfirm).not.toHaveBeenCalled();
 });
});

describe('Map selected-marker reset', () => {
 it('removes an old marker when the confirmed location becomes unknown', () => {
  const onChange = vi.fn();
  const { rerender } = render(<MapPinPicker lat={13} lng={77} onChange={onChange} />);
  expect(leaflet.createMarker).toHaveBeenCalled();
  rerender(<MapPinPicker lat={null} lng={null} onChange={onChange} />);
  expect(leaflet.marker.remove).toHaveBeenCalledTimes(1);
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByTestId('map-pin-unselected')).toBeInTheDocument();
 });
});
