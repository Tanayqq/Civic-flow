import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileText, ArrowRight, PlusCircle } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../services/api';

export const ReportsListView: React.FC = () => {
  const { t } = useTranslation();
  const [reports, setReports] = useState<any[]>([]);

  useEffect(() => {
    api.listComplaints()
      .then((res) => {
        if (res.data?.complaints) setReports(res.data.complaints);
      })
      .catch(() => {
        // Fallback sample reports
        setReports([
          {
            id: 'sample-1',
            civicflow_id: 'CF-BLR-2026-104928',
            category: { name_en: 'Potholes & Road Damage' },
            description: 'Dangerous pothole on road surface requiring urgent patching.',
            location_address: 'Near MG Road, Shantalanagar',
            status: 'FILED_BY_CITIZEN',
            created_at: new Date().toISOString(),
          },
          {
            id: 'sample-2',
            civicflow_id: 'CF-BLR-2026-104929',
            category: { name_en: 'Garbage Dumping & Sanitation' },
            description: 'Overflowing blackspot garbage on street corner.',
            location_address: 'Sampangiramnagar, Bengaluru',
            status: 'READY_TO_FILE',
            created_at: new Date(Date.now() - 86400000).toISOString(),
          },
        ]);
      });
  }, []);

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

      {reports.length === 0 ? (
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
                    {report.category?.name_en || 'Civic Grievance'}
                  </h3>
                  <p className="text-xs text-[#616161] line-clamp-1">{report.description}</p>
                  <div className="text-[11px] text-[#8A8886]">{report.location_address}</div>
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
