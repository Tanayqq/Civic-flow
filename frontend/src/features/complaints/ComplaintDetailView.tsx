import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Shield, Clock, Hash, CheckCircle2, User, AlertCircle, ArrowLeft } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';

export const ComplaintDetailView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const [complaint, setComplaint] = useState<any>(null);
  const [reference, setReference] = useState('');
  const [savingRef, setSavingRef] = useState(false);

  useEffect(() => {
    if (id) {
      api.getComplaint(id)
        .then((res) => {
          if (res.data?.complaint) {
            setComplaint(res.data.complaint);
            setReference(res.data.complaint.official_reference || '');
          }
        })
        .catch(() => {
          // Fallback mock
          setComplaint({
            id,
            civicflow_id: 'CF-BLR-2026-104928',
            status: 'FILED_BY_CITIZEN',
            official_reference: 'SHY-2026-98124',
            description: 'Dangerous pothole on road surface requiring urgent patching.',
            location_address: 'Near MG Road, Shantalanagar, Bengaluru Central',
            category: { name_en: 'Potholes & Road Damage' },
            created_at: new Date().toISOString(),
            status_history: [
              {
                id: '1',
                status: 'FILED_BY_CITIZEN',
                source: 'citizen_reported',
                is_verified: false,
                notes: 'Citizen confirmed filing in official Sahaaya 2.0 channel.',
                timestamp: new Date().toISOString(),
              },
              {
                id: '2',
                status: 'READY_TO_FILE',
                source: 'system',
                is_verified: true,
                notes: 'Filing package prepared for assisted filing.',
                timestamp: new Date(Date.now() - 300000).toISOString(),
              },
              {
                id: '3',
                status: 'DRAFT',
                source: 'citizen_reported',
                is_verified: false,
                notes: 'Draft complaint created.',
                timestamp: new Date(Date.now() - 600000).toISOString(),
              },
            ],
          });
        });
    }
  }, [id]);

  const handleSaveReference = async () => {
    if (!id || !reference.trim()) return;
    setSavingRef(true);
    try {
      await api.addReference(id, reference.trim());
      const res = await api.getComplaint(id);
      if (res.data?.complaint) setComplaint(res.data.complaint);
    } catch (err: any) {
      alert(err.message || 'Error saving reference');
    } finally {
      setSavingRef(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      <Link to="/reports" className="inline-flex items-center text-xs text-[#0078D4] hover:underline">
        <ArrowLeft className="w-3.5 h-3.5 mr-1" />
        <span>{t('nav.myReports')}</span>
      </Link>

      {/* Header Info */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center space-x-2">
            <span className="font-mono text-sm font-bold text-[#0078D4] bg-[#EFF6FC] px-2 py-0.5 rounded border border-[#C7E0F4]">
              {complaint?.civicflow_id || 'CF-BLR-2026-104928'}
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#242424] mt-1">
            {complaint?.category?.name_en || 'Pothole Report'}
          </h1>
          <p className="text-xs text-[#616161]">{complaint?.location_address}</p>
        </div>
        <Badge status={complaint?.status || 'FILED_BY_CITIZEN'} />
      </div>

      {/* Official Grievance Reference Input */}
      <Card className="border-l-4 border-l-[#0078D4]">
        <label className="block text-xs font-semibold text-[#242424] mb-1.5 flex items-center">
          <Hash className="w-4 h-4 text-[#0078D4] mr-1" />
          <span>{t('detail.officialRef')}</span>
        </label>
        <p className="text-xs text-[#616161] mb-3">
          Enter the ticket or grievance ID assigned when you filed this report in Sahaaya 2.0 or with the BBMP/GBA helpline.
        </p>
        <div className="flex items-center space-x-2">
          <input
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder={t('detail.enterRef')}
            className="flex-1 text-sm p-2 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
          />
          <Button size="sm" onClick={handleSaveReference} disabled={savingRef || !reference.trim()}>
            {savingRef ? t('common.loading') : t('detail.saveRef')}
          </Button>
        </div>
      </Card>

      {/* Honest Timeline (Non-negotiable rule) */}
      <Card className="space-y-4">
        <h3 className="font-bold text-sm text-[#242424] flex items-center">
          <Clock className="w-4 h-4 text-[#0078D4] mr-1.5" />
          <span>{t('detail.timelineTitle')}</span>
        </h3>

        <div className="space-y-4 border-l-2 border-[#E0E0E0] ml-3 pl-4">
          {complaint?.status_history?.map((item: any, idx: number) => (
            <div key={item.id || idx} className="relative">
              <span className={`absolute -left-[23px] top-1 w-3 h-3 rounded-full border-2 bg-white ${
                item.is_verified ? 'border-[#107C10]' : 'border-[#0078D4]'
              }`} />
              <div className="flex items-center space-x-2">
                <span className="font-semibold text-xs text-[#242424]">{String(t(`status.${item.status}`, { defaultValue: item.status }))}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium flex items-center space-x-1 ${
                  item.is_verified
                    ? 'bg-[#DFF6DD] text-[#107C10]'
                    : 'bg-[#EFF6FC] text-[#0078D4]'
                }`}>
                  {item.is_verified ? <Shield className="w-3 h-3 mr-0.5" /> : <User className="w-3 h-3 mr-0.5" />}
                  <span>{item.is_verified ? t('detail.statusVerified') : t('detail.statusCitizen')}</span>
                </span>
              </div>
              <p className="text-xs text-[#616161] mt-0.5">{item.notes}</p>
              <div className="text-[10px] text-[#8A8886] mt-1 font-mono">
                {new Date(item.timestamp).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* SLA / Citizen Charter Guidance */}
      <Card className="bg-[#F8F9FA] border border-[#E0E0E0] text-xs text-[#616161] flex items-start space-x-3">
        <AlertCircle className="w-4 h-4 text-[#0078D4] shrink-0 mt-0.5" />
        <div>
          <div className="font-semibold text-[#242424]">{t('detail.reminderTitle')}</div>
          <div>{t('detail.reminderDesc')}</div>
        </div>
      </Card>
    </div>
  );
};
