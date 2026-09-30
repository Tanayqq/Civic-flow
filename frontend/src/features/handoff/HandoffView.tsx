import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Copy, ExternalLink, Phone, CheckCircle, AlertTriangle } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';

export const HandoffView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [complaint, setComplaint] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (id) {
      api.getComplaint(id)
        .then((res) => {
          if (res.data?.complaint) setComplaint(res.data.complaint);
        })
        .catch(() => {
          // Fallback mock
          setComplaint({
            id,
            civicflow_id: 'CF-BLR-2026-104928',
            status: 'READY_TO_FILE',
            description: 'Dangerous pothole on road surface requiring urgent patching.',
            location_address: 'Near MG Road, Shantalanagar, Bengaluru Central',
            category: { name_en: 'Potholes & Road Damage' },
          });
        });
    }
  }, [id]);

  const summaryText = complaint
    ? `Civic Issue Report [${complaint.civicflow_id}]
Category: ${complaint.category?.name_en || 'Potholes & Road Damage'}
Location: ${complaint.location_address || 'MG Road, Bengaluru'}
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
          <a
            href="https://sahaaya.bbmp.gov.in"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center px-4 py-2 text-sm font-medium rounded bg-[#0078D4] text-white hover:bg-[#106EBE]"
          >
            <ExternalLink className="w-4 h-4 mr-1.5" />
            <span>{t('handoff.openOfficialChannel')}</span>
          </a>
          <a
            href="tel:1533"
            className="inline-flex items-center px-4 py-2 text-sm font-medium rounded border border-[#8A8886] text-[#242424] hover:bg-[#F3F2F1]"
          >
            <Phone className="w-4 h-4 mr-1.5" />
            <span>{t('handoff.callHelpline')}</span>
          </a>
        </div>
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
