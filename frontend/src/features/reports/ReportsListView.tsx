import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileText, ArrowRight, PlusCircle } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';
import { contentLanguage } from '../../i18n/content-language';

export const ReportsListView: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [reports, setReports] = useState<any[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'signedOut'>('loading');

  const load = () => {
    setState('loading');
    api.listComplaints()
      .then((res) => {
        if (res.data?.complaints) setReports(res.data.complaints);
        setState('ready');
      })
      .catch((error) => {
        // Neither an expired session nor a failure may look like an empty list.
        setState(error?.status === 401 ? 'signedOut' : 'failed');
      });
  };
  useEffect(load, []);

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#242424]">{t('reports.title')}</h1>
          <p className="text-xs text-[#616161]">Track your reported grievances and verified timeline updates.</p>
        </div>
        <Link to="/capture">
          <Button size="sm">
            <PlusCircle className="w-4 h-4 mr-1.5" />
            <span>{t('nav.report')}</span>
          </Button>
        </Link>
      </div>

      {state === 'loading' ? (
        <p role="status" className="text-sm text-[#616161]">{t('common.loading')}</p>
      ) : state === 'failed' ? (
        <Card className="text-center py-10 space-y-3">
          <p role="alert" className="text-sm text-[#616161]">{t('reports.loadFailed')}</p>
          <Button size="sm" onClick={load}>{t('handoff.retry')}</Button>
        </Card>
      ) : state === 'signedOut' ? (
        <Card className="text-center py-10 space-y-3">
          <p role="alert" className="text-sm text-[#616161]">{t('reports.signedOut')}</p>
          <Link to="/login" state={{ resumeReports: true }} className="text-sm text-[#0078D4] underline">{t('nav.login')}</Link>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="text-center py-10 space-y-3">
          <FileText className="w-12 h-12 text-[#8A8886] mx-auto" />
          <p className="text-sm text-[#616161]">{t('reports.noReports')}</p>
          <Link to="/capture">
            <Button size="sm">{t('nav.report')}</Button>
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {reports.map((report) => (
            <Link key={report.id} to={`/complaints/${report.id}`}>
              <Card hoverable className="flex items-center justify-between p-4">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-xs font-semibold text-[#0078D4]">
                      {report.civicflow_id}
                    </span>
                    <Badge status={report.status} />
                  </div>
                  <h3 className="font-semibold text-sm text-[#242424]">
                    {(contentLanguage(i18n.language) === 'kn' && report.category?.name_kn) || report.category?.name_en || t('detail.grievance')}
                  </h3>
                  <p className="text-xs text-[#616161] line-clamp-1">{report.description}</p>
                  <div className="text-[11px] text-[#8A8886]">{report.location_address}</div>
                  {report.followup_reminder_opt_in && report.followup_due_at &&
                    Number.isFinite(Date.parse(report.followup_due_at)) && Date.parse(report.followup_due_at) <= Date.now() &&
                    <p className="text-xs text-[#A15C00]" data-testid="followup-reminder">{t('reports.followupReminder')}</p>}
                </div>
                <ArrowRight className="w-4 h-4 text-[#8A8886] shrink-0 ml-4" />
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
