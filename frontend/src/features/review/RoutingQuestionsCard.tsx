import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';
import { contentLanguage } from '../../i18n/content-language';
import { StationPicker, StationChoice } from './StationPicker';

export type RoutingAnswer = { questionId: string; value: string };

interface RoutingQuestionsCardProps {
  routingQuestions: any[];
  routingAnswers: RoutingAnswer[];
  onAnswersChange: (answers: RoutingAnswer[]) => void;
  routingContext: string;
  stationChoice: StationChoice | null;
  onStationChange: (station: StationChoice | null) => void;
}

export function RoutingQuestionsCard({ routingQuestions, routingAnswers, onAnswersChange, routingContext, stationChoice, onStationChange }: RoutingQuestionsCardProps) {
  const { t, i18n } = useTranslation();
  return (
    <Card>
      <p className="text-xs mb-3">{t('routing.citizenFacts')}</p>
      <p className="text-xs mb-3">{t('handoff.hazardSafety')}</p>
      {routingQuestions.slice(0,2).map((question: any) => <label key={question.id} className="block text-xs mb-3">
        {question.text[contentLanguage(i18n.language)]}
        <select data-testid={`routing-question-${question.id}`} className="block w-full border rounded p-2 mt-1"
          value={routingAnswers.find(answer => answer.questionId === question.id)?.value || ''}
          onChange={event => {
            const values = routingAnswers.filter(answer => answer.questionId !== question.id);
            if (event.target.value) values.push({questionId:question.id,value:event.target.value});
            values.sort((a,b) => a.questionId.localeCompare(b.questionId));
            onAnswersChange(values);
          }}>
          <option value="">{t('routing.chooseAnswer')}</option>
          {question.options.map((option: any) => <option key={option.value} value={option.value}>{option[contentLanguage(i18n.language)]}</option>)}
        </select>
      </label>)}
      {routingQuestions.some((question:any)=>question.options.some((option:any)=>option.requires_station_confirmation&&routingAnswers.some(answer=>answer.questionId===question.id&&answer.value===option.value)))&&
        <details><summary className="text-xs cursor-pointer underline">{t('review.optionalStationLookup')}</summary>
          <p className="text-xs mt-2">{t('review.optionalStationHelp')}</p>
          <StationPicker key={routingContext} value={stationChoice} onChange={onStationChange}/>
        </details>}
    </Card>
  );
}
