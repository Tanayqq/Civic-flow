import fs from 'fs';
import path from 'path';
import { prisma } from '../infrastructure/db';
import { questionSchema } from '../modules/authority/routing-contract';

export function readRoutingQuestions() {
  const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../authority-data/routing-questions.json'), 'utf8'));
  if (!Array.isArray(data) || new Set(data.map(entry => entry.category_code)).size !== data.length) throw new Error('Invalid question catalog');
  return data.map(entry => ({category_code: String(entry.category_code), questions: questionSchema.parse(entry.questions)}));
}

export async function loadRoutingQuestions(apply = false) {
  const entries = readRoutingQuestions();
  const categories = await prisma.issueCategory.findMany({select:{code:true}});
  if (entries.some(entry => !categories.some(category => category.code === entry.category_code))) throw new Error('Unknown category in question catalog');
  if (!apply) return {applied:false,categoryCount:entries.length};
  await prisma.$transaction(entries.map(entry => prisma.issueCategory.update({where:{code:entry.category_code},data:{routing_questions:entry.questions}})));
  return {applied:true,categoryCount:entries.length};
}
if (require.main === module) {
  loadRoutingQuestions(process.argv.includes('--apply')).then(result => console.log(result))
    .catch(() => {console.error('Routing question import failed; check category data and migration.');process.exitCode=1;})
    .finally(() => prisma.$disconnect());
}
