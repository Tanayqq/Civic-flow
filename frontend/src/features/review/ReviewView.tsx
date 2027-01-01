import {NearbyCases} from './NearbyCases';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, AlertCircle } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../services/api';
import { saveComplaintDraft } from '../../services/save-complaint-draft';
import { AuthorityCard } from './AuthorityCard';
import { CategoryCard } from './CategoryCard';
import { DraftCard } from './DraftCard';
import { LandmarkCard } from './LandmarkCard';
import { LocationCard } from './LocationCard';
import { RoutingAnswer, RoutingQuestionsCard } from './RoutingQuestionsCard';
import { StationChoice } from './StationPicker';
import { useSuggestedAddress } from './useSuggestedAddress';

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
  const { t } = useTranslation();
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
  const [routingAnswers, setRoutingAnswers] = useState<RoutingAnswer[]>(() => {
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

  const address = useSuggestedAddress(locationLat, locationLng);
  const { addressText } = address;
  const [landmark,setLandmark]=useState(()=>sessionStorage.getItem('current_landmark')||'');
  useEffect(()=>{sessionStorage.setItem('current_landmark',landmark);},[landmark]);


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

  const handlePinChange = (newLat: number, newLng: number) => {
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
  };

  const handleAnswersChange = (answers: RoutingAnswer[]) => {
    setRoutingAnswers(answers);
    setStationChoice(null);
    sessionStorage.removeItem('current_station_selection');
    sessionStorage.setItem('current_routing_answers', JSON.stringify({ context: routingContext, answers }));
  };

  const handleStationChange = (value: StationChoice | null) => {
    setStationChoice(value);
    sessionStorage.setItem('current_station_selection', JSON.stringify({ context: routingContext, value }));
  };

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
          <CategoryCard analysisResult={analysisResult} categories={categories} categoryCode={categoryCode} onSelect={handleCategorySelect} />

          {/* Description Card */}
          <Card>
            <label className="block text-xs font-medium text-[#242424] mb-2">
              {t('review.descriptionLabel')}
            </label>
            <textarea
              data-testid="description-input"
              aria-label={t('review.descriptionLabel')}
              rows={4}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
            />
          </Card>

          <LandmarkCard landmark={landmark} setLandmark={setLandmark} locationLat={locationLat} locationLng={locationLng} loading={loading} />
          {isLocationConfirmed&&<NearbyCases lat={locationLat} lng={locationLng} accuracy={storedEvidence?.gpsAccuracy} excludeId={savedDraftId||undefined}/>}
          {/* Generated Draft Section - ONLY displayed when category exists */}
          {hasCategory && draftResult && <DraftCard draftResult={draftResult} />}

          {loadingDraft && (
            <div data-testid="loading-draft-indicator" className="text-xs text-[#0078D4] animate-pulse">
              Requesting draft for selected category...
            </div>
          )}
        </div>

        {/* Right Column: Location & Routed Authority */}
        <div className="space-y-4">
          <LocationCard
            locationLat={locationLat}
            locationLng={locationLng}
            locationSource={locationSource}
            isLocationConfirmed={isLocationConfirmed}
            authorityInfo={authorityInfo}
            address={address}
            onPinChange={handlePinChange}
          />
          {routingQuestions.length > 0 && (
            <RoutingQuestionsCard
              routingQuestions={routingQuestions}
              routingAnswers={routingAnswers}
              onAnswersChange={handleAnswersChange}
              routingContext={routingContext}
              stationChoice={stationChoice}
              onStationChange={handleStationChange}
            />
          )}
          <AuthorityCard
            authorityInfo={authorityInfo}
            noAuthoritiesConfigured={noAuthoritiesConfigured}
            loadingAuthority={loadingAuthority}
            hasCategory={hasCategory}
          />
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
