import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles, MapPin, Building2, ArrowRight, AlertCircle } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';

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
}

export const ReviewView: React.FC<ReviewViewProps> = ({ initialAnalysis, initialDraft }) => {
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
      explanation: 'No automated analysis completed yet.',
      source: 'fallback',
    };
  });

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
    return i18n.language === 'kn'
      ? 'ರಸ್ತೆಯ ಮೇಲ್ಮೈಯಲ್ಲಿ ಅಪಾಯಕಾರಿ ಗುಂಡಿ ಬಿದ್ದಿದ್ದು ತುರ್ತು ದುರಸ್ತಿ ಅಗತ್ಯವಿದೆ.'
      : 'Dangerous pothole on road surface requiring urgent asphalt patching.';
  });

  const [categories, setCategories] = useState<any[]>([]);
  const [authorityInfo, setAuthorityInfo] = useState<any>(null);
  const [noAuthoritiesConfigured, setNoAuthoritiesConfigured] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getCategories().then((res) => {
      if (res.data?.categories) setCategories(res.data.categories);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!categoryCode || categoryCode === 'other') {
      setAuthorityInfo(null);
      return;
    }

    setNoAuthoritiesConfigured(false);
    api.resolveAuthority(12.9716, 77.5946, categoryCode)
      .then((res) => {
        if (res.data) setAuthorityInfo(res.data);
      })
      .catch((err: any) => {
        if (err.code === 'NO_AUTHORITIES_CONFIGURED' || err.message?.includes('NO_AUTHORITIES_CONFIGURED')) {
          setNoAuthoritiesConfigured(true);
        }
      });
  }, [categoryCode]);

  const handleCategorySelect = async (newCode: string) => {
    setCategoryCode(newCode);

    if (!newCode || newCode === 'other') {
      setDraftResult(null);
      return;
    }

    // Trigger draft request for confirmed category
    setLoadingDraft(true);
    try {
      const res = await api.draftComplaint({
        category: newCode,
        text: description,
        location: 'Near MG Road, Shantalanagar, Bengaluru Central',
        severity: analysisResult?.severity || 'MEDIUM',
      });
      if (res.data?.draft) {
        setDraftResult(res.data.draft);
      }
    } catch (err: any) {
      console.warn('Draft generation error:', err.message);
    } finally {
      setLoadingDraft(false);
    }
  };

  const handlePreparePackage = async () => {
    if (!categoryCode || categoryCode === 'other') return;
    setLoading(true);
    try {
      const matchedCat = categories.find((c) => c.code === categoryCode);
      const compRes = await api.createComplaint({
        categoryId: matchedCat?.category_id || 'cat-pothole',
        description,
        locationLat: 12.9716,
        locationLng: 77.5946,
        locationAddress: 'Near MG Road, Shantalanagar, Bengaluru Central',
        localBodyId: 'lb-blr-central',
        wardId: 'ward-blr-111',
        wardSource: 'citizen_selected',
        routingConfidence: 'HIGH',
      });

      const complaintId = compRes.data.complaint.id;
      const prepRes = await api.prepareHandoff(complaintId);
      sessionStorage.setItem('current_handoff', JSON.stringify(prepRes.data));
      navigate(`/handoff/${complaintId}`);
    } catch (err: any) {
      alert(err.message || 'Error preparing filing package');
    } finally {
      setLoading(false);
    }
  };

  const isFallbackOrNull = !analysisResult?.category || analysisResult?.source === 'fallback';
  const hasCategory = Boolean(categoryCode && categoryCode !== 'other');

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
              {analysisResult?.source === 'fallback' ? (
                <span
                  data-testid="suggestion-source-label"
                  className="text-[11px] font-medium bg-[#F3F2F1] text-[#616161] px-2 py-0.5 rounded border border-[#E0E0E0]"
                >
                  {t('review.fallbackSuggestionLabel')}
                </span>
              ) : (
                <span className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-[#C7E0F4] text-[#0078D4]">
                  {t('review.aiConfidence')}: {Math.round((analysisResult?.confidence || 0.9) * 100)}%
                </span>
              )}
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
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
            />
          </Card>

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
            <div className="flex items-center space-x-2 text-xs font-semibold text-[#242424] mb-2">
              <MapPin className="w-4 h-4 text-[#0078D4]" />
              <span>{t('review.locationSection')}</span>
            </div>
            <div className="text-sm font-medium text-[#242424]">
              Near MG Road, Shantalanagar, Ward 111
            </div>
            <div className="text-xs text-[#616161] mt-1">
              Bengaluru Central City Corporation (GBA)
            </div>
            <div className="mt-3 flex items-center justify-between text-xs bg-[#F8F9FA] p-2 rounded border border-[#E0E0E0]">
              <span className="text-[#616161]">{t('review.wardSource')}</span>
              <span className="font-medium text-[#242424]">citizen_selected</span>
            </div>
          </Card>

          {/* Routed Authority Card */}
          <Card className={noAuthoritiesConfigured ? "border-l-4 border-l-[#D83B01] bg-[#FFFBF8]" : "border-l-4 border-l-[#107C10]"}>
            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center text-xs font-semibold text-[#242424]">
                <Building2 className={`w-4 h-4 mr-1.5 ${noAuthoritiesConfigured ? 'text-[#D83B01]' : 'text-[#107C10]'}`} />
                <span>{t('review.authoritySection')}</span>
              </span>
              <Badge status={noAuthoritiesConfigured ? 'NEEDS MANUAL CHECK' : (authorityInfo?.routing_confidence || (hasCategory ? 'HIGH' : 'PENDING CATEGORY'))} />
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
                    : "Note: Verified authority directory must be seeded into the database before automated filing can route."}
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

                <div className="text-sm font-bold text-[#242424]">
                  {authorityInfo?.authority?.name || 'Bengaluru Central City Corporation'}
                </div>
                <div className="text-xs text-[#616161] mt-0.5">
                  {authorityInfo?.department?.name || 'Road Infrastructure & Engineering Department'}
                </div>

                <div className="mt-3 bg-[#F8F9FA] p-2.5 rounded border border-[#E0E0E0]">
                  <div className="text-xs font-semibold text-[#242424] mb-1">
                    {t('review.routingWhy')}
                  </div>
                  <p className="text-xs text-[#616161] leading-relaxed">
                    Civic issues on municipal jurisdiction are governed by the local executive engineer under GBA 2024 Act.
                  </p>
                </div>
              </>
            ) : (
              <div className="text-xs text-[#616161] italic p-2">
                Choose a category to resolve the responsible civic authority.
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex justify-between items-center pt-4 border-t border-[#E0E0E0]">
        <Button variant="subtle" onClick={() => navigate('/capture')}>
          {t('common.back')}
        </Button>
        <Button
          onClick={handlePreparePackage}
          disabled={loading || !hasCategory || noAuthoritiesConfigured}
        >
          <span>{loading ? t('common.loading') : t('review.proceedHandoff')}</span>
          <ArrowRight className="w-4 h-4 ml-1.5" />
        </Button>
      </div>
    </div>
  );
};
