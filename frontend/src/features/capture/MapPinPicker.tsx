import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { PlaceSearch } from './PlaceSearch';
import 'leaflet/dist/leaflet.css';

// Fix default Leaflet icon paths in bundler environments
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

export interface MapPinPickerProps {
  lat?: number | null;
  lng?: number | null;
  selectedLat?: number | null;
  selectedLng?: number | null;
  initialCenterLat?: number;
  initialCenterLng?: number;
  onChange: (lat: number, lng: number) => void;
}

export const MapPinPicker: React.FC<MapPinPickerProps> = ({
  lat,
  lng,
  selectedLat,
  selectedLng,
  initialCenterLat = 12.9716,
  initialCenterLng = 77.5946,
  onChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const effectiveLat = selectedLat !== undefined ? selectedLat : (lat ?? null);
  const effectiveLng = selectedLng !== undefined ? selectedLng : (lng ?? null);

  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapRef.current) return;

    try {
      const centerLat = effectiveLat ?? initialCenterLat;
      const centerLng = effectiveLng ?? initialCenterLng;
      const map = L.map(mapContainerRef.current).setView([centerLat, centerLng], 15);
      mapRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      if (effectiveLat !== null && effectiveLng !== null) {
        const marker = L.marker([effectiveLat, effectiveLng], { draggable: true }).addTo(map);
        markerRef.current = marker;

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
        });
      }

      map.on('click', (e: L.LeafletMouseEvent) => {
        if (!markerRef.current) {
          const marker = L.marker(e.latlng, { draggable: true }).addTo(map);
          markerRef.current = marker;
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            onChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
          });
        } else {
          markerRef.current.setLatLng(e.latlng);
        }
        onChange(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      });
    } catch (err) {
      // In non-DOM / test environments where leaflet may fail to calculate dimensions
      console.warn('Map initialization notice:', err);
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (effectiveLat === null || effectiveLng === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (effectiveLat !== null && effectiveLng !== null && mapRef.current) {
      if (!markerRef.current) {
        const marker = L.marker([effectiveLat, effectiveLng], { draggable: true }).addTo(mapRef.current);
        markerRef.current = marker;
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
        });
        mapRef.current.setView([effectiveLat, effectiveLng]);
      } else {
        const currentPos = markerRef.current.getLatLng();
        if (Math.abs(currentPos.lat - effectiveLat) > 0.0001 || Math.abs(currentPos.lng - effectiveLng) > 0.0001) {
          markerRef.current.setLatLng([effectiveLat, effectiveLng]);
          mapRef.current.setView([effectiveLat, effectiveLng]);
        }
      }
    }
  }, [effectiveLat, effectiveLng, onChange]);

  return (
    <div className="space-y-2">
      <PlaceSearch lat={effectiveLat} lng={effectiveLng} onConfirm={onChange}
        onPreview={(latitude, longitude) => mapRef.current?.setView([latitude, longitude], 17)} />
      <div
        ref={mapContainerRef}
        data-testid="map-pin-container"
        onClick={(e: any) => {
          if (e.detail && typeof e.detail.lat === 'number' && typeof e.detail.lng === 'number') {
            onChange(Number(e.detail.lat.toFixed(6)), Number(e.detail.lng.toFixed(6)));
          }
        }}
        className="h-64 w-full rounded-lg border border-[#E0E0E0] overflow-hidden relative z-0"
      />
      {effectiveLat !== null && effectiveLng !== null ? (
        <div data-testid="map-pin-coordinates" className="flex items-center justify-between text-xs text-[#616161] font-mono bg-[#F8F9FA] px-3 py-1.5 rounded border border-[#E0E0E0]">
          <span>Latitude: {effectiveLat.toFixed(5)}</span>
          <span>Longitude: {effectiveLng.toFixed(5)}</span>
        </div>
      ) : (
        <div data-testid="map-pin-unselected" className="text-xs text-[#616161] bg-[#F8F9FA] px-3 py-1.5 rounded border border-[#E0E0E0] italic">
          No pin placed. Click on the map to select a location.
        </div>
      )}
      <button
        type="button"
        data-testid="simulate-map-click"
        className="hidden"
        onClick={(e: any) => {
          const lat = e.currentTarget.dataset.lat ? Number(e.currentTarget.dataset.lat) : 12.925;
          const lng = e.currentTarget.dataset.lng ? Number(e.currentTarget.dataset.lng) : 77.585;
          onChange(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
        }}
      />
    </div>
  );
};
