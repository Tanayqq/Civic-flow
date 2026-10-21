import { z } from 'zod';
import { checkRecordErrors, channelEvidenceGates } from '../../scripts/validate-seed-data';

export type ResolutionType = 'CONFIRMED_AUTHORITY' | 'OFFICIAL_INTAKE_CHANNEL' | 'NEEDS_MANUAL_CHECK';
const text = z.string().trim().min(1).max(500);
export const questionSchema = z.array(z.object({
  id: z.string().regex(/^[a-z_]{1,60}$/),
  text: z.object({ en: text, kn: text }).strict(),
  options: z.array(z.object({ value: z.string().regex(/^[a-z_]{1,60}$/), en: text, kn: text,
    requires_manual_check: z.boolean().default(false), requires_station_confirmation:z.boolean().default(false) }).strict()).min(2).max(10),
}).strict()).max(2).superRefine((questions, ctx) => {
  if (new Set(questions.map(q => q.id)).size !== questions.length) ctx.addIssue({code:'custom',message:'Duplicate question'});
  for (const q of questions) {
    if (new Set(q.options.map(o => o.value)).size !== q.options.length || !q.options.some(o => o.value === 'unsure' && o.requires_manual_check)) {
      ctx.addIssue({code:'custom',message:'Unique choices and an unsure/manual-check option are required'});
    }
  }
});
export const answerSchema = z.array(z.object({ questionId: z.string().max(60), value: z.string().max(60) }).strict()).max(2);
export type RoutingAnswer = z.infer<typeof answerSchema>[number];

export function checkedAnswers(questionData: unknown, answerData: unknown) {
  const questions = questionSchema.parse(questionData ?? []);
  const answers = answerSchema.parse(answerData ?? []).sort((a,b) => a.questionId.localeCompare(b.questionId));
  if (new Set(answers.map(a => a.questionId)).size !== answers.length) throw new Error('INVALID_ROUTING_ANSWERS');
  const snapshots = answers.map(answer => {
    const question = questions.find(q => q.id === answer.questionId);
    const option = question?.options.find(o => o.value === answer.value);
    if (!question || !option) throw new Error('INVALID_ROUTING_ANSWERS');
    return { ...answer, question: question.text, answer: {en:option.en,kn:option.kn}, source:'citizen_reported' as const };
  });
  return { questions, answers, snapshots,
    needsClarification: questions.some(q => !answers.some(a => a.questionId === q.id)),
    needsManualCheck: answers.some(a => questions.find(q => q.id === a.questionId)?.options.find(o => o.value === a.value)?.requires_manual_check),
  };
}

export interface RoutingEvidence {
  record_type: 'coverage' | 'local_body' | 'rule' | 'authority' | 'department' | 'channel' | 'intake_scope' | 'station';
  record_id: string; verification_status: string; source: string; verification_date: string; verified_by: string;
  [key:string]:any;
  source_date?: string;
  valid_until?: string;
}
const wording = {
  CONFIRMED_AUTHORITY: { en:'Verified records identify the responsible authority. Citizen answers are reported by you.', kn:'ಪರಿಶೀಲಿಸಿದ ದಾಖಲೆಗಳು ಜವಾಬ್ದಾರಿಯುತ ಸಂಸ್ಥೆಯನ್ನು ಗುರುತಿಸುತ್ತವೆ. ನಾಗರಿಕರ ಉತ್ತರಗಳು ನೀವು ತಿಳಿಸಿದ ಮಾಹಿತಿ.' },
  OFFICIAL_INTAKE_CHANNEL: { en:'Verified official channel for filing. The channel assigns the complaint; the specific maintenance owner is not confirmed. Nothing has been filed.', kn:'ದೂರು ಸಲ್ಲಿಸಲು ಪರಿಶೀಲಿಸಿದ ಅಧಿಕೃತ ಮಾರ್ಗ. ಈ ಮಾರ್ಗವು ದೂರನ್ನು ಸಂಬಂಧಿತ ವಿಭಾಗಕ್ಕೆ ನಿಯೋಜಿಸುತ್ತದೆ; ನಿರ್ವಹಣೆಯ ಜವಾಬ್ದಾರಿಯ ಸಂಸ್ಥೆ ಖಚಿತವಾಗಿಲ್ಲ. ಇನ್ನೂ ದೂರು ಸಲ್ಲಿಸಿಲ್ಲ.' },
  NEEDS_MANUAL_CHECK: { en:'Responsibility or accepted filing scope could not be verified. Your complaint can be saved as a draft.', kn:'ಜವಾಬ್ದಾರಿ ಅಥವಾ ದೂರು ಸ್ವೀಕರಿಸುವ ವ್ಯಾಪ್ತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಿಲ್ಲ. ನಿಮ್ಮ ದೂರನ್ನು ಕರಡಾಗಿ ಉಳಿಸಬಹುದು.' },
};

// Pure policy boundary: no AI, geocoder, network or database dependency.
export function buildRoutingContract(requested: ResolutionType, evidence: RoutingEvidence[], answers: ReturnType<typeof checkedAnswers>, acceptedIntakeAnswers: RoutingAnswer[] = []) {
  const required = requested === 'CONFIRMED_AUTHORITY' ? ['coverage','rule','authority','department'] : ['intake_scope','rule','authority','channel'];
  const verified = evidence.length > 0 && evidence.every(record => {
    try {
      const url = new URL(record.source);
      const date = new Date(`${record.verification_date}T00:00:00Z`);
      return Boolean(record.record_id?.trim()) && url.protocol === 'https:' && !url.username && !url.password &&
        Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === record.verification_date &&
        record.verification_status === 'VERIFIED' && checkRecordErrors('routing', {...record,verification_status:'VERIFIED'}, 'record_id', true).length === 0;
    } catch { return false; }
  });
  const scopedEvidence=requested==='CONFIRMED_AUTHORITY'?evidence.some(record=>record.record_type==='rule'&&channelEvidenceGates(record).ownership):evidence.some(record=>record.record_type==='intake_scope'&&channelEvidenceGates(record).intakeScope)&&evidence.some(record=>record.record_type==='channel'&&channelEvidenceGates(record).identity);
  const sufficient = required.every(type => evidence.some(record => record.record_type === type));
  const intakeAcceptsAnswers = requested === 'OFFICIAL_INTAKE_CHANNEL' && answers.answers.length > 0 &&
    answers.answers.every(answer => answer.value !== 'unsure' && acceptedIntakeAnswers.some(accepted => accepted.questionId === answer.questionId && accepted.value === answer.value));
  const resolution_type: ResolutionType = requested !== 'NEEDS_MANUAL_CHECK' && verified && sufficient && scopedEvidence &&
    !answers.needsClarification && (!answers.needsManualCheck || intakeAcceptsAnswers) ? requested : 'NEEDS_MANUAL_CHECK';
  return { resolution_type, evidence, citizen_answers: answers.snapshots,
    questions: answers.questions, clarification_required: answers.needsClarification,
    reason_code: answers.needsManualCheck ? 'OWNERSHIP_AMBIGUITY' : answers.needsClarification ? 'NEEDS_CLARIFICATION' : resolution_type === 'NEEDS_MANUAL_CHECK' ? 'INSUFFICIENT_VERIFIED_EVIDENCE' : 'VERIFIED_RECORDS',
    explanation_i18n: wording[resolution_type],
  };
}
