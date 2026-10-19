import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Copy, ExternalLink, Phone, CheckCircle, AlertTriangle } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';

interface HandoffViewProps {
  handoffPackage?: {
    channelUrl?: string | null;
    channelEndpoint?: string;
    channelVerified?: boolean;
    resolutionType?: string;
    authorityName?: string;
    phoneChannel?: {
      endpoint_ref?: string;
      verification_status?: string;
    } | null;
    instructions?: string[];
  };
  channel?: {
    endpoint_ref?: string;
    verification_status?: string;
    method?: string;
  };
  phoneChannel?: {
    endpoint_ref?: string;
    verification_status?: string;
  } | null;
  isProduction?: boolean;
}

const toKannadaDigits = (str: string): string => {
  const digits = ['೦', '೧', '೨', '೩', '೪', '೫', '೬', '೭', '೮', '೯'];
  return str.replace(/[0-9]/g, (d) => digits[parseInt(d, 10)]);
};

export const HandoffView: React.FC<HandoffViewProps> = ({
  handoffPackage: initialPackage,
  channel: initialChannel,
  phoneChannel: initialPhoneChannel,
  isProduction: isProductionProp,
}) => {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [complaint, setComplaint] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [storedPackage, setStoredPackage] = useState<any>(null);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('current_handoff');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.handoffPackage) {
          setStoredPackage(parsed.handoffPackage);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (id) {
      api.getComplaint(id)
        .then((res) => {
          if (res.data?.complaint) setComplaint(res.data.complaint);
        })
        .catch(() => {
          setComplaint(null);
        });
    }
  }, [id]);

  const pkg = initialPackage || storedPackage;
  const channelUrl =
    pkg?.channelUrl ||
    (typeof pkg?.channelEndpoint === 'string' && /^https?:\/\//i.test(pkg.channelEndpoint) ? pkg.channelEndpoint : '') ||
    (typeof initialChannel?.endpoint_ref === 'string' && /^https?:\/\//i.test(initialChannel.endpoint_ref) ? initialChannel.endpoint_ref : '');

  const isVerified = Boolean(pkg?.channelVerified || initialChannel?.verification_status === 'VERIFIED');
  const isProd = isProductionProp !== undefined ? isProductionProp : Boolean(import.meta.env.PROD);
  const shouldRenderLink = Boolean(channelUrl && (!isProd || isVerified));

  // Matching phone channel resolution
  const phoneRecord =
    initialPhoneChannel !== undefined
      ? initialPhoneChannel
      : (pkg?.phoneChannel || (initialChannel?.method === 'phone' ? initialChannel : null));

  const rawPhone = phoneRecord?.endpoint_ref
    ? phoneRecord.endpoint_ref.replace(/^tel:/, '').trim()
    : '';

  const isPhoneVerified = phoneRecord?.verification_status === 'VERIFIED';
  const shouldRenderPhone = Boolean(rawPhone && (!isProd || isPhoneVerified));
  const showPhoneUnverifiedNotice = Boolean(!isProd && rawPhone && !isPhoneVerified);

  const displayNumber =
    i18n.language === 'kn' ? toKannadaDigits(rawPhone) : rawPhone;

  const summaryText = complaint
    ? `Civic Issue Report [${complaint.civicflow_id}]
Category: ${complaint.category?.name_en || 'Civic Grievance'}
Location: ${complaint.location_address || 'Location unknown'}
Description: ${complaint.description}
Reported via: CivicFlow (Bengaluru Pilot)`
    : '';

  const handleCopy = () => {
    navigator.clipboard.writeText(summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleConfirmFiling = async () => {
    if (!id) return;
    setLoading(true);
    try {
      await api.markFiled(id);
      navigate(`/complaints/${id}`);
    } catch (err: any) {
      alert(err.message || 'Error updating status');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#242424]">{t('handoff.title')}</h1>
          <p className="text-xs text-[#616161]">{t('handoff.subtitle')}</p>
        </div>
        <Badge status={complaint?.status || 'READY_TO_FILE'} />
      </div>

      {/* Step by Step Checklist Card */}
      {pkg?.resolutionType==='OFFICIAL_INTAKE_CHANNEL'&&<Card className="space-y-2" data-testid="intake-handoff-notice">
        <h2 className="text-sm font-semibold">{t('routing.intakeTitle')}: {pkg.authorityName}</h2>
        <p className="text-xs">{t('station.ownerUnconfirmed')}</p>
        <p className="text-xs">{t('station.manualSteps')}</p>
      </Card>}
      <Card className="border-t-4 border-t-[#0078D4] space-y-4">
        <h3 className="font-semibold text-sm text-[#242424]">
          {t('handoff.instructionsTitle')}
        </h3>
        <ol className="space-y-3 text-xs text-[#242424]">
          <li className="flex items-start space-x-2">
            <span className="w-5 h-5 rounded-full bg-[#EFF6FC] text-[#0078D4] font-bold flex items-center justify-center shrink-0">1</span>
            <span className="pt-0.5">{t('handoff.instructions.0')}</span>
          </li>
          <li className="flex items-start space-x-2">
            <span className="w-5 h-5 rounded-full bg-[#EFF6FC] text-[#0078D4] font-bold flex items-center justify-center shrink-0">2</span>
            <span className="pt-0.5">{t('handoff.instructions.1')}</span>
          </li>
          <li className="flex items-start space-x-2">
            <span className="w-5 h-5 rounded-full bg-[#EFF6FC] text-[#0078D4] font-bold flex items-center justify-center shrink-0">3</span>
            <span className="pt-0.5">{t('handoff.instructions.2')}</span>
          </li>
          <li className="flex items-start space-x-2">
            <span className="w-5 h-5 rounded-full bg-[#EFF6FC] text-[#0078D4] font-bold flex items-center justify-center shrink-0">4</span>
            <span className="pt-0.5">{t('handoff.instructions.3')}</span>
          </li>
        </ol>

        {/* Formatted Text Box */}
        <div className="bg-[#F8F9FA] p-3 rounded border border-[#E0E0E0] font-mono text-xs text-[#242424] whitespace-pre-wrap">
          {summaryText}
        </div>

        <div className="flex flex-wrap gap-2.5 pt-2">
          <Button variant="secondary" size="sm" onClick={handleCopy}>
            <Copy className="w-4 h-4 mr-1.5" />
            <span>{copied ? t('handoff.summaryCopied') : t('handoff.copySummary')}</span>
          </Button>
          {shouldRenderLink && (
            <a
              href={channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="handoff-channel-link"
              className="inline-flex items-center px-4 py-2 text-sm font-medium rounded bg-[#0078D4] text-white hover:bg-[#106EBE]"
            >
              <ExternalLink className="w-4 h-4 mr-1.5" />
              <span>{t('handoff.openOfficialChannel')}</span>
            </a>
          )}
          {shouldRenderPhone && (
            <a
              href={`tel:${rawPhone}`}
              data-testid="handoff-call-button"
              className="inline-flex items-center px-4 py-2 text-sm font-medium rounded border border-[#8A8886] text-[#242424] hover:bg-[#F3F2F1]"
            >
              <Phone className="w-4 h-4 mr-1.5" />
              <span>{t('handoff.callHelpline', { number: displayNumber })}</span>
            </a>
          )}
        </div>

        {showPhoneUnverifiedNotice && (
          <div
            data-testid="authority-unverified-notice"
            className="mt-2 bg-[#FFF4E5] border border-[#FFE2B8] text-[#8A3B00] text-xs px-2.5 py-1.5 rounded flex items-center gap-1.5"
          >
            <span>ℹ️</span>
            <span className="font-medium">{t('review.detailsBeingVerified')}</span>
          </div>
        )}
      </Card>

      {/* Non-negotiable confirmation warning and action */}
      <Card className="bg-[#FFF4CE]/40 border-[#FCE183] space-y-4">
        <div className="flex items-start space-x-2.5 text-xs text-[#797673]">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{t('handoff.filingWarning')}</span>
        </div>

        <div className="flex justify-end">
          <Button
            onClick={handleConfirmFiling}
            disabled={loading}
            className="bg-[#107C10] hover:bg-[#0E6A0E] text-white"
          >
            <CheckCircle className="w-4 h-4 mr-2" />
            <span>{loading ? t('common.loading') : t('handoff.confirmFiling')}</span>
          </Button>
        </div>
      </Card>
    </div>
  );
};
