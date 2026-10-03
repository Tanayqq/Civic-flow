import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles, MapPin, Building2, Check, ArrowRight } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';

export const ReviewView: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [description, setDescription] = useState(
    i18n.language === 'kn'
      ? 'ರಸ್ತೆಯ ಮೇಲ್ಮೈಯಲ್ಲಿ ಅಪಾಯಕಾರಿ ಗುಂಡಿ ಬಿದ್ದಿದ್ದು ತುರ್ತು ದುರಸ್ತಿ ಅಗತ್ಯವಿದೆ.'
      : 'Dangerous pothole on road surface requiring urgent asphalt patching.'
  );

  const [categoryCode, setCategoryCode] = useState('pothole_road_damage');
  const [categories, setCategories] = useState<any[]>([]);
  const [authorityInfo, setAuthorityInfo] = useState<any>(null);
  const [noAuthoritiesConfigured, setNoAuthoritiesConfigured] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getCategories().then((res) => {
      if (res.data?.categories) setCategories(res.data.categories);
    }).catch(() => {});

    // Resolve authority for sample point (MG Road Shantalanagar)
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

  const handlePreparePackage = async () => {
    setLoading(true);
    try {
      // 1. Create draft complaint
      const compRes = await api.createComplaint({
        categoryId: 'cat-pothole',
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

      // 2. Prepare handoff filing package
      const prepRes = await api.prepareHandoff(complaintId);
      sessionStorage.setItem('current_handoff', JSON.stringify(prepRes.data));

      navigate(`/handoff/${complaintId}`);
    } catch (err: any) {
      alert(err.message || 'Error preparing filing package');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <div>
        <h1 className="text-xl font-bold text-[#242424]">{t('review.title')}</h1>
        <p className="text-xs text-[#616161]">
          Verify AI suggestions and confirm responsible civic authority before filing.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left Column: AI Suggestion & Issue Details */}
        <div className="space-y-4">
          {/* AI Suggestion Card */}
          <Card className="bg-gradient-to-br from-[#EFF6FC] to-white border-[#C7E0F4]">
            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center text-xs font-semibold text-[#0078D4]">
                <Sparkles className="w-4 h-4 mr-1 text-[#0078D4]" />
                {t('review.aiSection')}
              </span>
              <span className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-[#C7E0F4] text-[#0078D4]">
                {t('review.aiConfidence')}: 94%
              </span>
            </div>
            <p className="text-xs text-[#616161] mb-3">
              {t('review.aiNote')}
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#242424]">
                {t('review.categoryLabel')}
              </label>
              <select
                value={categoryCode}
                onChange={(e) => setCategoryCode(e.target.value)}
                className="w-full text-sm p-2 rounded border border-[#E0E0E0] bg-white focus:ring-2 focus:ring-[#0078D4]"
              >
                {categories.map((c) => (
                  <option key={c.category_id} value={c.code}>
                    {i18n.language === 'kn' ? c.name_kn : c.name_en}
                  </option>
                ))}
              </select>
            </div>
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
              <Badge status={noAuthoritiesConfigured ? 'NEEDS MANUAL CHECK' : (authorityInfo?.routing_confidence || 'HIGH')} />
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
            ) : (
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
                    Potholes on non-arterial streets within Central Corporation are governed by the local executive engineer under GBA 2024 Act.
                  </p>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex justify-between items-center pt-4 border-t border-[#E0E0E0]">
        <Button variant="subtle" onClick={() => navigate('/capture')}>
          {t('common.back')}
        </Button>
        <Button onClick={handlePreparePackage} disabled={loading}>
          <span>{loading ? t('common.loading') : t('review.proceedHandoff')}</span>
          <ArrowRight className="w-4 h-4 ml-1.5" />
        </Button>
      </div>
    </div>
  );
};
