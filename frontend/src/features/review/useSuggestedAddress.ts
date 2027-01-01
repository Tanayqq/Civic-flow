import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';

// The citizen's own wording always wins: a late lookup never replaces text they have edited.
export function useSuggestedAddress(locationLat: number | null, locationLng: number | null) {
  const { t, i18n } = useTranslation();
  const [addressText, setAddressText] = useState<string>(() => {
    const address = sessionStorage.getItem('current_draft_address') || '';
    sessionStorage.removeItem('current_draft_address');
    return address;
  });
  const hasCitizenEditedRef = useRef<boolean>(Boolean(addressText));
  const editVersionRef = useRef<number>(0);
  const [suggestedAddress, setSuggestedAddress] = useState<string | null>(null);
  const [loadingAddress, setLoadingAddress] = useState<boolean>(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const activeGeocodeRequestIdRef = useRef<number>(0);

  // Invalidate any in-flight geocode requests when coordinates, language change, or on unmount
  useEffect(() => {
    activeGeocodeRequestIdRef.current += 1;
    setLoadingAddress(false);
    setAddressError(null);
    setSuggestedAddress(null);
    if (!hasCitizenEditedRef.current) {
      setAddressText('');
    }
    return () => {
      // Invalidate requests on unmount
      activeGeocodeRequestIdRef.current += 1;
    };
  }, [locationLat, locationLng, i18n.language]);

  const handleSuggestAddress = async () => {
    if (locationLat === null || locationLng === null || loadingAddress) return;

    activeGeocodeRequestIdRef.current += 1;
    const currentRequestId = activeGeocodeRequestIdRef.current;
    const currentEditVersion = editVersionRef.current;
    setLoadingAddress(true);
    setAddressError(null);

    try {
      const res = await api.reverseGeocode(locationLat, locationLng, i18n.language);
      if (
        activeGeocodeRequestIdRef.current !== currentRequestId ||
        editVersionRef.current !== currentEditVersion
      ) {
        // Discard outdated/stale response
        return;
      }
      if (res.data?.formattedAddress) {
        hasCitizenEditedRef.current = false; // no longer the citizen's wording, so moving the pin clears it
        setSuggestedAddress(res.data.formattedAddress);
        setAddressText(res.data.formattedAddress);
      } else {
        setAddressError(t('review.addressLookupFailed'));
      }
    } catch {
      if (
        activeGeocodeRequestIdRef.current !== currentRequestId ||
        editVersionRef.current !== currentEditVersion
      ) {
        // Discard outdated/stale response
        return;
      }
      setAddressError(t('review.addressLookupFailed'));
    } finally {
      if (activeGeocodeRequestIdRef.current === currentRequestId) {
        setLoadingAddress(false);
      }
    }
  };

  const editAddress = (text: string) => {
    activeGeocodeRequestIdRef.current += 1;
    editVersionRef.current += 1;
    hasCitizenEditedRef.current = true;
    setLoadingAddress(false);
    setAddressText(text);
  };

  return { addressText, editAddress, suggestAddress: handleSuggestAddress, suggestedAddress, loadingAddress, addressError };
}
