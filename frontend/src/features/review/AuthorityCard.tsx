import { Building2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { contentLanguage } from '../../i18n/content-language';

interface AuthorityCardProps {
  authorityInfo: any;
  noAuthoritiesConfigured: boolean;
  loadingAuthority: boolean;
  hasCategory: boolean;
}

export function AuthorityCard({ authorityInfo, noAuthoritiesConfigured, loadingAuthority, hasCategory }: AuthorityCardProps) {
  const { t, i18n } = useTranslation();
  return (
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
            {contentLanguage(i18n.language) === 'kn'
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
              {authorityInfo?.explanation_i18n?.[contentLanguage(i18n.language)] || authorityInfo?.explanation ||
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
  );
}
