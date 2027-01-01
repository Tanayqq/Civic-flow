import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Map, MapPin } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { MapPinPicker } from '../capture/MapPinPicker';
import type { useSuggestedAddress } from './useSuggestedAddress';

interface LocationCardProps {
  locationLat: number | null;
  locationLng: number | null;
  locationSource: 'live_gps' | 'map_pin' | 'unknown';
  isLocationConfirmed: boolean;
  authorityInfo: any;
  address: ReturnType<typeof useSuggestedAddress>;
  onPinChange: (lat: number, lng: number) => void;
}

export function LocationCard({ locationLat, locationLng, locationSource, isLocationConfirmed, authorityInfo, address, onPinChange }: LocationCardProps) {
  const { t } = useTranslation();
  const [showMapPicker, setShowMapPicker] = useState(false);
  const { addressText, editAddress, suggestAddress, suggestedAddress, loadingAddress, addressError } = address;
  return (
    <Card>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center space-x-2 text-xs font-semibold text-[#242424]">
          <MapPin className="w-4 h-4 text-[#0078D4]" />
          <span>{t('review.locationSection')}</span>
        </div>
        <Button
          variant="subtle"
          size="sm"
          data-testid="toggle-review-map-pin-button"
          onClick={() => setShowMapPicker((prev) => !prev)}
          className="text-xs text-[#0078D4]"
        >
          <Map className="w-3.5 h-3.5 mr-1" />
          <span>
            {showMapPicker
              ? t('capture.closeMap')
              : isLocationConfirmed
              ? t('capture.useMapPin')
              : t('capture.setPinOnMap')}
          </span>
        </Button>
      </div>

      {showMapPicker && (
        <div className="mb-3 space-y-2 pt-1 border-b border-[#E0E0E0] pb-3" data-testid="review-map-picker-wrapper">
          <p className="text-xs text-[#616161]">{t('capture.pinLocation')}</p>
          <MapPinPicker
            selectedLat={locationLat}
            selectedLng={locationLng}
            initialCenterLat={locationLat ?? 12.9716}
            initialCenterLng={locationLng ?? 77.5946}
            onChange={onPinChange}
          />
        </div>
      )}

      <div className="text-sm font-medium text-[#242424]" data-testid="location-coordinates">
        {locationLat !== null && locationLng !== null
          ? `${locationLat.toFixed(5)}° N, ${locationLng.toFixed(5)}° E`
          : t('review.locationUnknown')}
      </div>
      <div className="text-xs text-[#616161] mt-1" data-testid="location-ward-jurisdiction">
        {authorityInfo?.ward
          ? `${t('review.ward')} ${authorityInfo.ward.number} (${authorityInfo.ward.name}) • ${authorityInfo.local_body?.name || ''}`
          : authorityInfo?.explanation
          ? authorityInfo.explanation
          : t('review.jurisdictionUnknown')}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs bg-[#F8F9FA] p-2 rounded border border-[#E0E0E0]">
        <span className="text-[#616161]">
          {locationSource === 'live_gps'
            ? t('review.locationSourceGps')
            : locationSource === 'map_pin'
            ? t('review.locationSourcePin')
            : t('review.locationSourceUnknown')}
        </span>
        <span className="font-medium text-[#242424]" data-testid="ward-source-label">
          {authorityInfo?.ward?.ward_source === 'official_polygon' ? t('review.wardFromBoundary') : t('review.wardNotVerified')}
        </span>
      </div>
      {!isLocationConfirmed && (
        <div
          data-testid="location-unconfirmed-notice"
          className="mt-2 text-xs text-[#A80000] bg-[#FDF3F2] p-2 rounded border border-[#F9D9D6]"
        >
          {t('review.locationRequiredNotice')}
        </div>
      )}

      {/* Optional Reverse Geocoded Address / Citizen Landmark Input */}
      <div className="mt-4 pt-3 border-t border-[#E0E0E0] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#242424]">{t('review.addressLabel')}</span>
          {isLocationConfirmed && (
            <button
              type="button"
              data-testid="suggest-address-button"
              onClick={suggestAddress}
              disabled={loadingAddress}
              className="text-xs text-[#0078D4] hover:underline font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loadingAddress ? t('review.suggestingAddress') : t('review.suggestAddress')}
            </button>
          )}
        </div>

        {/* Bilingual Geoapify Coordinate Transmission Disclosure */}
        <p className="text-[11px] text-[#616161] leading-relaxed" data-testid="geocoding-disclosure">
          {t('review.addressDisclosure')}
        </p>

        {/* Citizen-editable address field */}
        <textarea
          data-testid="citizen-address-input"
          rows={2}
          value={addressText}
          maxLength={1000}
          onChange={(e) => editAddress(e.target.value)}
          placeholder={t('review.addressPlaceholder')}
          className="w-full text-xs p-2 rounded border border-[#E0E0E0] focus:ring-1 focus:ring-[#0078D4] focus:outline-none resize-none"
        />

        {/* Address Lookup Error Notice */}
        {addressError && (
          <div
            data-testid="address-error-notice"
            className="text-[11px] text-[#8A3B00] bg-[#FFF4E5] p-2 rounded border border-[#FFE2B8]"
          >
            {addressError}
          </div>
        )}

        {/* Required Linked Attribution when suggested address is active */}
        {suggestedAddress && (
          <div data-testid="geocoding-attribution" className="text-[10px] text-[#616161] flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-[#242424]">{t('review.suggestedAddressNotice')}:</span>
            <span>
              <a
                href="https://www.geoapify.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[#0078D4] hover:text-[#004578]"
              >
                {t('review.poweredByGeoapify')}
              </a>
            </span>
            <span>|</span>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-[#0078D4] hover:text-[#004578]"
            >
              {t('review.osmContributors')}
            </a>
          </div>
        )}
      </div>
    </Card>
  );
}
