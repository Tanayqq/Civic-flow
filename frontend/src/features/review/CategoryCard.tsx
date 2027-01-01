import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';
import { contentLanguage } from '../../i18n/content-language';

interface CategoryCardProps {
  analysisResult: any;
  categories: any[];
  categoryCode: string;
  onSelect: (code: string) => void;
}

export function CategoryCard({ analysisResult, categories, categoryCode, onSelect }: CategoryCardProps) {
  const { t, i18n } = useTranslation();
  return (
    <Card className="bg-gradient-to-br from-[#EFF6FC] to-white border-[#C7E0F4]">
      <div className="flex items-center justify-between mb-2">
        <span className="flex items-center text-xs font-semibold text-[#0078D4]">
          <Sparkles className="w-4 h-4 mr-1 text-[#0078D4]" />
          {t('review.aiSection')}
        </span>
        {analysisResult?.category && analysisResult?.source === 'model' && analysisResult?.confidence !== undefined ? (
          <span
            data-testid="ai-confidence-badge"
            className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-[#C7E0F4] text-[#0078D4]"
          >
            {t('review.aiConfidence')}: {Math.round(analysisResult.confidence * 100)}%
          </span>
        ) : analysisResult?.category && analysisResult?.source === 'fallback' ? (
          <span
            data-testid="suggestion-source-label"
            className="text-[11px] font-medium bg-[#F3F2F1] text-[#616161] px-2 py-0.5 rounded border border-[#E0E0E0]"
          >
            {t('review.fallbackSuggestionLabel')}
          </span>
        ) : null}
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
        <label htmlFor="review-category" className="block text-xs font-medium text-[#242424]">
          {t('review.categoryLabel')}
        </label>
        <select
          id="review-category"
          data-testid="category-select"
          value={categoryCode}
          onChange={(e) => onSelect(e.target.value)}
          className="w-full text-sm p-2 rounded border border-[#E0E0E0] bg-white focus:ring-2 focus:ring-[#0078D4]"
        >
          <option value="">{t('review.chooseCategoryPlaceholder')}</option>
          {categories.map((c) => (
            <option key={c.category_id} value={c.code}>
              {contentLanguage(i18n.language) === 'kn' ? c.name_kn : c.name_en}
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
  );
}
