import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';
import { contentLanguage } from '../../i18n/content-language';

export function DraftCard({ draftResult }: { draftResult: any }) {
  const { t, i18n } = useTranslation();
  return (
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
        {contentLanguage(i18n.language) === 'kn' ? draftResult.summaryKn : draftResult.summaryEn}
      </div>
      <div className="text-[11px] text-[#616161]">
        <strong>{t('review.actionRequired')}:</strong> {draftResult.actionRequired}
      </div>
    </Card>
  );
}
