import {NearbyCases} from './NearbyCases';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles, MapPin, Building2, ArrowRight, AlertCircle, Map } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';
import { saveComplaintDraft } from '../../services/save-complaint-draft';
import { MapPinPicker } from '../capture/MapPinPicker';
import { StationPicker, StationChoice } from './StationPicker';

// TODO: Kannada wording needs native-speaker review

export interface ReviewViewProps {
  initialAnalysis?: {
    category: string | null;
    confidence?: number;
    severity?: string;
    explanation?: string;
    source?: 'model' | 'fallback';
  } | null;
  initialDraft?: any;
  initialEvidence?: {
    locationLat?: number | null;
    locationLng?: number | null;
    locationSource?: 'live_gps' | 'map_pin' | 'unknown';
  } | null;
}

export const ReviewView: React.FC<ReviewViewProps> = ({ initialAnalysis, initialDraft, initialEvidence }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  // Load initial analysis from props or sessionStorage
  const [analysisResult, setAnalysisResult] = useState<any>(() => {
    if (initialAnalysis !== undefined) return initialAnalysis;
    try {
      const stored = sessionStorage.getItem('current_analysis');
      if (stored) return JSON.parse(stored).classification;
    } catch {}
    return {
      category: null,
      confidence: 0,
      severity: 'MEDIUM',
      explanation: 'No analysis completed yet.',
      source: 'fallback',
    };
  });

  // Read location coordinates and source from stored evidence
  const storedEvidence = (() => {
    try {
      const raw = sessionStorage.getItem('current_evidence');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [locationLat, setLocationLat] = useState<number | null>(() =>
    initialEvidence?.locationLat !== undefined ? initialEvidence.locationLat : (storedEvidence?.gpsLat ?? null)
  );
  const [locationLng, setLocationLng] = useState<number | null>(() =>
    initialEvidence?.locationLng !== undefined ? initialEvidence.locationLng : (storedEvidence?.gpsLng ?? null)
  );
  const [locationSource, setLocationSource] = useState<'live_gps' | 'map_pin' | 'unknown'>(() =>
    initialEvidence?.locationSource ?? storedEvidence?.locationSource ?? 'unknown'
  );
  const isLocationConfirmed = locationLat !== null && locationLng !== null && locationSource !== 'unknown';
  const [showMapPicker, setShowMapPicker] = useState(false);

  useEffect(() => {
    if (initialEvidence) {
      if (initialEvidence.locationLat !== undefined) setLocationLat(initialEvidence.locationLat);
      if (initialEvidence.locationLng !== undefined) setLocationLng(initialEvidence.locationLng);
      if (initialEvidence.locationSource !== undefined) setLocationSource(initialEvidence.locationSource);
    }
  }, [initialEvidence]);

  const [categoryCode, setCategoryCode] = useState<string>(() => {
    if (initialAnalysis?.category) return initialAnalysis.category;
    try {
      const stored = sessionStorage.getItem('current_analysis');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.classification?.category) return parsed.classification.category;
      }
    } catch {}
    return '';
  });

  const [draftResult, setDraftResult] = useState<any>(() => {
    if (initialDraft !== undefined) return initialDraft;
    try {
      const stored = sessionStorage.getItem('current_analysis');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.draft) return parsed.draft;
      }
    } catch {}
    return null;
  });

  const [description, setDescription] = useState(() => {
    try {
      const stored = sessionStorage.getItem('current_description');
      if (stored !== null) return stored;
    } catch {}
    return '';
  });

  const [categories, setCategories] = useState<any[]>([]);
  const routingContext = JSON.stringify([categoryCode,locationLat,locationLng,storedEvidence?.timestamp || '']);
  const [routingAnswers, setRoutingAnswers] = useState<{questionId:string;value:string}[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('current_routing_answers') || 'null');
      return saved?.context === routingContext && Array.isArray(saved.answers) ? saved.answers : [];
    } catch { return []; }
  });
  const routingContextRef = useRef(routingContext);
  const [stationChoice,setStationChoice]=useState<StationChoice|null>(()=>{
    try{const saved=JSON.parse(sessionStorage.getItem('current_station_selection')||'null');return saved?.context===routingContext?saved.value:null;}catch{return null;}
  });
  const resolutionContext = JSON.stringify([routingContext,routingAnswers,stationChoice]);
  useEffect(() => {
    if (routingContextRef.current !== routingContext) {
      routingContextRef.current = routingContext;
      setRoutingAnswers([]);
      sessionStorage.removeItem('current_routing_answers');
      setStationChoice(null);sessionStorage.removeItem('current_station_selection');
    }
  }, [routingContext]);
  const [authorityInfo, setAuthorityInfo] = useState<any>(null);
  const [authorityContext, setAuthorityContext] = useState('');
  const [noAuthoritiesConfigured, setNoAuthoritiesConfigured] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [loadingAuthority, setLoadingAuthority] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savedDraftId, setSavedDraftId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [partialPhotoSave, setPartialPhotoSave] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);
  const savingRef = useRef(false);

  // Suggested Address & Citizen Edit States (Reverse Geocoding)
  const [addressText, setAddressText] = useState<string>(() => {
    const address = sessionStorage.getItem('current_draft_address') || '';
    sessionStorage.removeItem('current_draft_address');
    return address;
  });
  const [landmark,setLandmark]=useState(()=>sessionStorage.getItem('current_landmark')||'');
  useEffect(()=>{sessionStorage.setItem('current_landmark',landmark);},[landmark]);
  const [landmarkSuggestions,setLandmarkSuggestions]=useState<{name:string;distanceMeters:number}[]|null>(null);
  const [landmarkSuggestState,setLandmarkSuggestState]=useState<'idle'|'loading'|'failed'>('idle');
  const landmarkRequestRef=useRef(0);
  useEffect(()=>{landmarkRequestRef.current+=1;setLandmarkSuggestions(null);setLandmarkSuggestState('idle');},[locationLat,locationLng,i18n.language]);
  const suggestLandmarks=async()=>{
    if(locationLat===null||locationLng===null)return;
    const id=++landmarkRequestRef.current;setLandmarkSuggestState('loading');
    try{const res=await api.nearbyLandmarks(locationLat,locationLng,i18n.language);if(id!==landmarkRequestRef.current)return;setLandmarkSuggestions(res.data.landmarks);setLandmarkSuggestState('idle');}
    catch{if(id===landmarkRequestRef.current)setLandmarkSuggestState('failed');}
  };
  const [hasCitizenEdited, setHasCitizenEdited] = useState<boolean>(false);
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
        setSuggestedAddress(res.data.formattedAddress);
        setAddressText(res.data.formattedAddress);
      } else {
        setSuggestedAddress(null);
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
      setSuggestedAddress(null);
      setAddressError(t('review.addressLookupFailed'));
    } finally {
      if (activeGeocodeRequestIdRef.current === currentRequestId) {
        setLoadingAddress(false);
      }
    }
  };


  useEffect(() => {
    if (initialAnalysis !== undefined) {
      setAnalysisResult(initialAnalysis);
      if (initialAnalysis?.category !== undefined) {
        setCategoryCode(initialAnalysis?.category || '');
      }
    }
  }, [initialAnalysis]);

  useEffect(() => {
    api.getCategories().then((res) => {
      if (res.data?.categories) setCategories(res.data.categories);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    // Clear previous authority state when category or location changes
    setAuthorityInfo(null);
    setAuthorityContext('');
    setNoAuthoritiesConfigured(false);

    if (!categoryCode || categoryCode === 'other' || locationLat === null || locationLng === null) {
      setLoadingAuthority(false);
      return;
    }

    setLoadingAuthority(true);
    let isCurrent = true;

    const request=stationChoice?api.resolveAuthority(locationLat,locationLng,categoryCode,routingAnswers,stationChoice):api.resolveAuthority(locationLat, locationLng, categoryCode, routingAnswers);
    request
      .then((res) => {
        if (!isCurrent) return;
        setAuthorityContext(resolutionContext);
        if (res.data) {
          setAuthorityInfo(res.data);
        } else {
          setAuthorityInfo(null);
        }
        setLoadingAuthority(false);
      })
      .catch((err: any) => {
        if (!isCurrent) return;
        setAuthorityContext(resolutionContext);
        // On lookup failure, do not retain or submit a previous authority
        setAuthorityInfo(err?.routingResult || null);
        if (err?.code === 'NO_AUTHORITIES_CONFIGURED' || err?.message?.includes('NO_AUTHORITIES_CONFIGURED')) {
          setNoAuthoritiesConfigured(true);
        }
        setLoadingAuthority(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [categoryCode, locationLat, locationLng, JSON.stringify(routingAnswers),JSON.stringify(stationChoice)]);

  const draftRequestRef = useRef(0);
  const handleCategorySelect = async (newCode: string) => {
    const requestId = ++draftRequestRef.current;
    setCategoryCode(newCode);
    setDraftResult(null); // The old draft describes the previous category.

    if (!newCode || newCode === 'other') {
      setLoadingDraft(false);
      return;
    }

    // Trigger draft request for confirmed category
    setLoadingDraft(true);
    try {
      const locationString =
        locationLat !== null && locationLng !== null
          ? `${locationLat.toFixed(5)}, ${locationLng.toFixed(5)}`
          : 'Location unknown';
      const res = await api.draftComplaint({
        category: newCode,
        text: description,
        location: locationString,
        severity: analysisResult?.severity || 'MEDIUM',
      });
      if (res.data?.draft && requestId === draftRequestRef.current) {
        setDraftResult(res.data.draft);
      }
    } catch (err: any) {
      console.warn('Draft generation error:', err.message);
    } finally {
      if (requestId === draftRequestRef.current) setLoadingDraft(false);
    }
  };

  const handlePreparePackage = async (saveOnly = false) => {
    if (!categoryCode || categoryCode === 'other') return;
    if (loadingAuthority || savingRef.current) return;
    if (!isLocationConfirmed || locationLat === null || locationLng === null) {
      alert(t('review.locationRequiredBeforePreparation'));
      return;
    }
    if (description.trim().length < 5) {
      setSaveError(t('review.descriptionTooShort'));
      return;
    }
    savingRef.current = true;
    setSignInRequired(false);
    setPartialPhotoSave(false);
    setSaveError(null);
    setSavedDraftId(null);
    setLoading(true);
    try {
      const matchedCat = categories.find((c) => c.code === categoryCode || c.category_id === categoryCode);
      const categoryId = matchedCat?.category_id || categoryCode;
      const locationAddress = addressText.trim()
        ? addressText.trim()
        : authorityInfo?.ward
        ? `Ward ${authorityInfo.ward.number} (${authorityInfo.ward.name}), ${authorityInfo.local_body?.name || ''}`.trim()
        : `${locationLat.toFixed(5)}, ${locationLng.toFixed(5)}`;

      const complaint = await saveComplaintDraft({
        categoryId, description, landmark:landmark.trim()||null, locationLat, locationLng, locationAddress, routingAnswers,
        ...(stationChoice?{stationCode:stationChoice.stationCode,stationName:stationChoice.stationName,stationConfirmed:true}:{}),
        localBodyId: authorityInfo?.local_body?.id || undefined,
        wardId: authorityInfo?.ward?.id || undefined,
        wardSource: authorityInfo?.ward?.ward_source || 'unknown',
        routingConfidence: authorityInfo?.routing_confidence || 'MANUAL_CHECK',
      }, {
        image: storedEvidence?.image || '',
        isLiveCaptured: storedEvidence?.isLiveCaptured === true,
        locationSource, gpsLat: locationLat, gpsLng: locationLng,
        gpsAccuracy: storedEvidence?.gpsAccuracy ?? null,
      });
      const complaintId = complaint.id;
      if (saveOnly) {
        setSavedDraftId(complaintId);
        return;
      }
      if (!canPrepare) {
        // Viewing assisted options does not assert ownership or change filing status.
        navigate(`/handoff/${complaintId}`);
        return;
      }
      try {
        const prepRes = await api.prepareHandoff(complaintId);
        sessionStorage.setItem('current_handoff', JSON.stringify(prepRes.data));
        navigate(`/handoff/${complaintId}`);
      } catch (prepErr: any) {
        // Phone/WhatsApp channels (e.g. helpline 1533) are offered on the assisted filing page, not by this web-form step.
        if (prepErr?.status === 409 && ['CHANNEL_NOT_VERIFIED', 'AUTHORITY_NOT_VERIFIED'].includes(prepErr?.code)) {
          navigate(`/handoff/${complaintId}`);
          return;
        }
        setSavedDraftId(complaintId);
        setSaveError(t('review.handoffPreparationFailed'));
      }
    } catch (err: any) {
      setPartialPhotoSave(Boolean(err?.complaintId));
      setSignInRequired(err?.status === 401);
      setSaveError(t(err?.status === 401 ? 'review.signInToSave' : err?.complaintId ? (err?.code === 'EVIDENCE_STORAGE_UNAVAILABLE' ? 'review.photoStorageUnavailable' : 'review.photoSaveIncomplete') : 'review.saveDraftFailed'));
    } finally {
      savingRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    setSavedDraftId(null);
    setSaveError(null);
    setPartialPhotoSave(false);
  }, [categoryCode, description, landmark, locationLat, locationLng, addressText, JSON.stringify(routingAnswers),JSON.stringify(stationChoice)]);

  const isFallbackOrNull = !analysisResult?.category || analysisResult?.source === 'fallback';
  const hasCategory = Boolean(categoryCode && categoryCode !== 'other');
  const routingQuestions = authorityInfo?.questions || categories.find(category => category.code === categoryCode)?.routing_questions || [];
  const canPrepare = authorityContext === resolutionContext && authorityInfo?.resolved === true && !authorityInfo?.is_unverified &&
    (authorityInfo?.resolution_type === 'CONFIRMED_AUTHORITY' || authorityInfo?.resolution_type === 'OFFICIAL_INTAKE_CHANNEL');

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <div>
        <h1 className="text-xl font-bold text-[#242424]">{t('review.title')}</h1>
        <p className="text-xs text-[#616161]">
          Verify AI suggestions and confirm responsible civic authority before filing.
        </p>
      </div>

      {/* Notice: Null category or Fallback used */}
      {isFallbackOrNull && (
        <div
          data-testid="photo-analysis-notice"
          className="bg-[#FFF4E5] border border-[#FFE2B8] text-[#8A3B00] p-3 rounded-lg text-xs flex items-center gap-2 shadow-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-[#8A3B00]" />
          <span className="font-medium">{t('review.photoAnalysisFailed')}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left Column: Category Picker & AI Context */}
        <div className="space-y-4">
          <Card className="bg-gradient-to-br from-[#EFF6FC] to-white border-[#C7E0F4]">
            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center text-xs font-semibold text-[#0078D4]">
                <Sparkles className="w-4 h-4 mr-1 text-[#0078D4]" />
                {t('review.aiSection')}
              </span>
              {analysisResult?.category && analysisResult?.source === 'model' && analysisResult?.confidence !== undefined ? (
                <span
                  data-testid="ai-confidence-badge"
                  className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-[#C7E0F4] text-[#0078D4]"
                >
                  {t('review.aiConfidence')}: {Math.round(analysisResult.confidence * 100)}%
                </span>
              ) : analysisResult?.category && analysisResult?.source === 'fallback' ? (
                <span
                  data-testid="suggestion-source-label"
                  className="text-[11px] font-medium bg-[#F3F2F1] text-[#616161] px-2 py-0.5 rounded border border-[#E0E0E0]"
                >
                  {t('review.fallbackSuggestionLabel')}
                </span>
              ) : null}
            </div>

            {analysisResult?.source === 'fallback' && (
              <div
                data-testid="confirm-category-notice"
                className="text-xs text-[#004E8C] bg-[#EFF6FC] p-2 rounded border border-[#C7E0F4] mb-3"
              >
                {t('review.mustConfirmCategory')}
              </div>
            )}

            <p className="text-xs text-[#616161] mb-3">
              {t('review.aiNote')}
            </p>

            {/* Category Picker */}
            <div data-testid="category-picker-section" className="space-y-2">
              <label className="block text-xs font-medium text-[#242424]">
                {t('review.categoryLabel')}
              </label>
              <select
                data-testid="category-select"
                value={categoryCode}
                onChange={(e) => handleCategorySelect(e.target.value)}
                className="w-full text-sm p-2 rounded border border-[#E0E0E0] bg-white focus:ring-2 focus:ring-[#0078D4]"
              >
                <option value="">{t('review.chooseCategoryPlaceholder')}</option>
                {categories.map((c) => (
                  <option key={c.category_id} value={c.code}>
                    {i18n.language === 'kn' ? c.name_kn : c.name_en}
                  </option>
                ))}
                <option value="other">{t('review.otherCategory')}</option>
              </select>
            </div>

            {/* "Other / not sure" Option Notice */}
            {categoryCode === 'other' && (
              <div
                data-testid="other-category-notice"
                className="mt-3 text-xs text-[#D83B01] bg-[#FDF3F2] p-2.5 rounded border border-[#F9D9D6]"
              >
                {t('review.otherNotice')}
              </div>
            )}
          </Card>

          {/* Description Card */}
          <Card>
            <label className="block text-xs font-medium text-[#242424] mb-2">
              {t('review.descriptionLabel')}
            </label>
            <textarea
              data-testid="description-input"
              aria-label={t('review.descriptionLabel')}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
            />
          </Card>

          <Card><label htmlFor="complaint-landmark">{t('landmark.label')}</label><input id="complaint-landmark" value={landmark} maxLength={200} disabled={loading} onChange={e=>setLandmark(e.target.value)} className="w-full border p-2"/><p>{t('landmark.hint')}</p><p>{t('landmark.fact')}</p>
            {locationLat!==null&&locationLng!==null&&<div><Button type="button" variant="secondary" disabled={loading||landmarkSuggestState==='loading'} onClick={suggestLandmarks}>{t(landmarkSuggestState==='loading'?'landmark.suggesting':'landmark.suggest')}</Button>
              {landmarkSuggestState==='failed'&&<p role="alert">{t('landmark.suggestFailed')}</p>}
              {landmarkSuggestions&&landmarkSuggestions.length===0&&<p>{t('landmark.suggestNone')}</p>}
              {landmarkSuggestions&&landmarkSuggestions.length>0&&<><ul className="flex flex-wrap gap-2">{landmarkSuggestions.map(s=><li key={s.name}><Button type="button" variant="secondary" disabled={loading} onClick={()=>setLandmark(t('landmark.near',{name:s.name}))}>{t('landmark.distance',{name:s.name,meters:s.distanceMeters})}</Button></li>)}</ul><p>{t('landmark.suggestSource')}</p></>}
            </div>}</Card>
          {isLocationConfirmed&&<NearbyCases lat={locationLat} lng={locationLng} accuracy={storedEvidence?.gpsAccuracy} excludeId={savedDraftId||undefined}/>}
          {/* Generated Draft Section - ONLY displayed when category exists */}
          {hasCategory && draftResult && (
            <Card data-testid="draft-card" className="border-l-4 border-l-[#0078D4]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#242424]">
                  {t('review.draftSection')}
                </span>
                <span className="text-[11px] font-mono text-[#616161]">
                  {draftResult.source === 'fallback' ? 'deterministic' : 'AI-synthesized'}
                </span>
              </div>
              <div className="text-xs text-[#242424] bg-[#F8F9FA] p-2.5 rounded border border-[#E0E0E0] mb-2">
                {i18n.language === 'kn' ? draftResult.summaryKn : draftResult.summaryEn}
              </div>
              <div className="text-[11px] text-[#616161]">
                <strong>{t('review.actionRequired')}:</strong> {draftResult.actionRequired}
              </div>
            </Card>
          )}

          {loadingDraft && (
            <div data-testid="loading-draft-indicator" className="text-xs text-[#0078D4] animate-pulse">
              Requesting draft for selected category...
            </div>
          )}
        </div>

        {/* Right Column: Location & Routed Authority */}
        <div className="space-y-4">
          {/* Location Card */}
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
                  onChange={(newLat, newLng) => {
                    setLocationLat(newLat);
                    setLocationLng(newLng);
                    setLocationSource('map_pin');
                    try {
                      const raw = sessionStorage.getItem('current_evidence');
                      const ev = raw ? JSON.parse(raw) : {};
                      ev.gpsLat = newLat;
                      ev.gpsLng = newLng;
                      ev.locationSource = 'map_pin';
                      ev.gpsAccuracy = null;
                      sessionStorage.setItem('current_evidence', JSON.stringify(ev));
                    } catch {}
                  }}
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
                ? `Ward ${authorityInfo.ward.number} (${authorityInfo.ward.name}) • ${authorityInfo.local_body?.name || ''}`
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
                    onClick={handleSuggestAddress}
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
                onChange={(e) => {
                  activeGeocodeRequestIdRef.current += 1;
                  editVersionRef.current += 1;
                  hasCitizenEditedRef.current = true;
                  setHasCitizenEdited(true);
                  setLoadingAddress(false);
                  setAddressText(e.target.value);
                }}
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
                    Powered by{' '}
                    <a
                      href="https://www.geoapify.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline text-[#0078D4] hover:text-[#004578]"
                    >
                      Geoapify
                    </a>
                  </span>
                  <span>|</span>
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-[#0078D4] hover:text-[#004578]"
                  >
                    © OpenStreetMap contributors
                  </a>
                </div>
              )}
            </div>
          </Card>

          {/* Routed Authority Card */}
          {routingQuestions.length > 0 && <Card>
            <p className="text-xs mb-3">{t('routing.citizenFacts')}</p>
            <p className="text-xs mb-3">{t('handoff.hazardSafety')}</p>
            {routingQuestions.slice(0,2).map((question: any) => <label key={question.id} className="block text-xs mb-3">
              {question.text[i18n.language.startsWith('kn') ? 'kn' : 'en']}
              <select data-testid={`routing-question-${question.id}`} className="block w-full border rounded p-2 mt-1"
                value={routingAnswers.find(answer => answer.questionId === question.id)?.value || ''}
                onChange={event => {
                  const values = routingAnswers.filter(answer => answer.questionId !== question.id);
                  if (event.target.value) values.push({questionId:question.id,value:event.target.value});
                  values.sort((a,b) => a.questionId.localeCompare(b.questionId));
                  setRoutingAnswers(values);
                  setStationChoice(null);sessionStorage.removeItem('current_station_selection');
                  sessionStorage.setItem('current_routing_answers',JSON.stringify({context:routingContext,answers:values}));
                }}>
                <option value="">{t('routing.chooseAnswer')}</option>
                {question.options.map((option: any) => <option key={option.value} value={option.value}>{option[i18n.language.startsWith('kn') ? 'kn' : 'en']}</option>)}
              </select>
            </label>)}
            {routingQuestions.some((question:any)=>question.options.some((option:any)=>option.requires_station_confirmation&&routingAnswers.some(answer=>answer.questionId===question.id&&answer.value===option.value)))&&
              <details><summary className="text-xs cursor-pointer underline">{t('review.optionalStationLookup')}</summary>
                <p className="text-xs mt-2">{t('review.optionalStationHelp')}</p>
                <StationPicker key={routingContext} value={stationChoice} onChange={value=>{setStationChoice(value);sessionStorage.setItem('current_station_selection',JSON.stringify({context:routingContext,value}));}}/>
              </details>}
          </Card>}
          <Card className={noAuthoritiesConfigured || (authorityInfo && !authorityInfo.resolved) ? "border-l-4 border-l-[#D83B01] bg-[#FFFBF8]" : "border-l-4 border-l-[#107C10]"}>
            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center text-xs font-semibold text-[#242424]">
                <Building2 className={`w-4 h-4 mr-1.5 ${noAuthoritiesConfigured ? 'text-[#D83B01]' : 'text-[#107C10]'}`} />
                <span>{t(authorityInfo?.resolution_type === 'OFFICIAL_INTAKE_CHANNEL' ? 'routing.intakeTitle' : authorityInfo?.resolution_type === 'CONFIRMED_AUTHORITY' ? 'routing.authorityTitle' : 'routing.manualTitle')}</span>
              </span>
              <Badge status={noAuthoritiesConfigured ? 'NEEDS MANUAL CHECK' : loadingAuthority ? 'RESOLVING' : (authorityInfo?.routing_confidence || (hasCategory ? 'PENDING RESOLUTION' : 'PENDING CATEGORY'))} />
            </div>

            {noAuthoritiesConfigured ? (
              <div data-testid="no-authorities-configured-notice" className="space-y-2 mt-1">
                <div className="text-sm font-bold text-[#A80000]">
                  {t('review.noAuthoritiesTitle')}
                </div>
                <p className="text-xs text-[#616161] leading-relaxed">
                  {t('review.noAuthoritiesDesc')}
                </p>
                <div className="bg-[#FFF4E5] border border-[#FFE2B8] text-[#8A3B00] text-[11px] p-2 rounded">
                  {i18n.language === 'kn'
                    ? "ಗಮನಿಸಿ: ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಅಧಿಕೃತ ನಾಗರಿಕ ಸಂಸ್ಥೆಗಳ ಪರಿಶೀಲಿಸಿದ ಪಟ್ಟಿಯನ್ನು ಲೋಡ್ ಮಾಡಬೇಕಾಗಿದೆ."
                    : "Note: Verified authority directory must be seeded into the database before assisted filing can route."}
                </div>
              </div>
            ) : hasCategory ? (
              <>
                {authorityInfo?.is_unverified && (
                  <div
                    data-testid="authority-unverified-notice"
                    className="mb-2.5 bg-[#FFF4E5] border border-[#FFE2B8] text-[#8A3B00] text-xs px-2.5 py-1.5 rounded flex items-center gap-1.5"
                  >
                    <span>ℹ️</span>
                    <span className="font-medium">{t('review.detailsBeingVerified')}</span>
                  </div>
                )}

                <div className="text-sm font-bold text-[#242424]" data-testid="routed-authority-name">
                  {authorityInfo?.intake_organisation?.name || authorityInfo?.authority?.name || t('review.authorityNeedsCheck')}
                </div>
                <div className="text-xs text-[#616161] mt-0.5" data-testid="routed-department-name">
                  {authorityInfo?.resolution_type==='OFFICIAL_INTAKE_CHANNEL'?t('station.ownerUnconfirmed'):authorityInfo?.department?.name || t('review.departmentNeedsCheck')}
                </div>

                <div className="mt-3 bg-[#F8F9FA] p-2.5 rounded border border-[#E0E0E0]">
                  <div className="text-xs font-semibold text-[#242424] mb-1">
                    {t('review.routingWhy')}
                  </div>
                  <p className="text-xs text-[#616161] leading-relaxed" data-testid="routing-explanation">
                    {authorityInfo?.explanation_i18n?.[i18n.language.startsWith('kn') ? 'kn' : 'en'] || authorityInfo?.explanation ||
                      (authorityInfo?.resolved
                        ? 'Resolved based on verified municipal jurisdiction boundary.'
                        : 'Coverage could not be verified; routing needs manual checking.')}
                  </p>
                </div>
                {authorityInfo?.evidence?.length > 0 && <details className="text-xs mt-2">
                  <summary>{t('routing.evidenceTitle')}</summary>
                  {authorityInfo.evidence.map((record: any, index: number) => <p key={`${record.record_id}-${index}`}>
                    {record.record_type}: {record.record_id} — {t('routing.reviewDate')}: {record.verification_date || t('routing.notReviewed')}
                    {record.source_date && <span> · {t('routing.sourceDate')}: {record.source_date}</span>}
                    {typeof record.source === 'string' && /^https:\/\//i.test(record.source) && <a className="underline ml-1" href={record.source} target="_blank" rel="noopener noreferrer">{t('routing.source')}</a>}
                  </p>)}
                </details>}
              </>
            ) : (
              <div className="text-xs text-[#616161] italic p-2">
                {t('review.chooseCategoryToResolve')}
              </div>
            )}
          </Card>
        </div>
      </div>

      {saveError && <p role="alert" className="text-sm text-[#A80000]">{saveError}</p>}
      {signInRequired && <Button variant="outline" onClick={() => {
        sessionStorage.setItem('current_description', description);
        sessionStorage.setItem('current_analysis', JSON.stringify({classification:{...analysisResult,category:categoryCode},draft:draftResult}));
        sessionStorage.setItem('current_evidence', JSON.stringify({...storedEvidence,gpsLat:locationLat,gpsLng:locationLng,locationSource}));
        sessionStorage.setItem('current_draft_address', addressText);
        navigate('/login', {state:{resumeReview:true}});
      }}>{t('auth.submitLogin')}</Button>}
      {savedDraftId && <p role="status" data-testid="saved-draft-notice" className="text-sm">{t('review.draftSavedNeedsVerification')} <button className="underline" onClick={() => navigate(`/handoff/${savedDraftId}`)}>{t('handoff.resumeAssisted')}</button></p>}
      {/* Action Footer */}
      <div className="flex flex-wrap gap-3 justify-between items-center pt-4 border-t border-[#E0E0E0]">
        <Button variant="subtle" onClick={() => navigate('/capture')}>
          {t('common.back')}
        </Button>
        <Button
          data-testid="save-draft-button"
          variant="outline"
          onClick={() => handlePreparePackage(true)}
          disabled={loading || loadingAuthority || !hasCategory || !isLocationConfirmed}
        >{t(partialPhotoSave ? 'review.retryPhotoSave' : 'review.saveDraft')}</Button>
        <Button
          data-testid="prepare-package-button"
          onClick={() => handlePreparePackage()}
          disabled={loading || loadingAuthority || !hasCategory || !isLocationConfirmed}
        >
          <span>{loading || loadingAuthority ? t('common.loading') : t('review.proceedHandoff')}</span>
          <ArrowRight className="w-4 h-4 ml-1.5" />
        </Button>
      </div>
    </div>
  );
};
