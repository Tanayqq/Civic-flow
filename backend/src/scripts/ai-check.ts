import { aiService } from '../ai';
import { env } from '../config/env';

async function runAiCheck() {
  console.log('====================================================');
  console.log('       CIVICFLOW AI LAYER DIAGNOSTIC CHECK          ');
  console.log('====================================================');

  const config = aiService.getModelsConfig();
  console.log('\n[1] CONFIGURATION:');
  console.log(`  - Base URL:     ${config.baseUrl}`);
  console.log(`  - Fast Model:   ${config.fastModel}`);
  console.log(`  - Draft Model:  ${config.draftModel}`);
  console.log(`  - Vision Model: ${config.visionModel}`);
  console.log(`  - API Key:      ${config.hasApiKey ? 'Configured (Active)' : 'Not Set (Using Deterministic Fallback)'}`);

  // Step 1: List Models
  console.log('\n[2] FETCHING AVAILABLE MODELS:');
  try {
    const models = await aiService.listModels();
    console.log(`  Total Models Found: ${models.length}`);
    if (models.length > 0) {
      console.log('  Available model IDs (sample):');
      models.slice(0, 8).forEach((m) => console.log(`    * ${m}`));
      if (models.length > 8) {
        console.log(`    ... and ${models.length - 8} more`);
      }
    }
  } catch (err: any) {
    console.error(`  Failed to list models: ${err.message}`);
  }

  // Step 2: Test Classification
  console.log('\n[3] TESTING FAST CLASSIFICATION:');
  const sampleIssueText =
    'Severe road damage and deep pothole on 100 Feet Road, Indiranagar near 12th Main signal. Two-wheelers are skidding and traffic is heavily congested.';
  const sampleLocation = '100 Feet Road, Indiranagar, Bengaluru';
  console.log(`  Input Text: "${sampleIssueText}"`);
  console.log(`  Location:   "${sampleLocation}"`);

  const startTime = Date.now();
  const classification = await aiService.classifyIssue(sampleIssueText, {
    location: sampleLocation,
    hasPhoto: false,
  });
  const classifyDuration = Date.now() - startTime;

  console.log(`  Execution Time: ${classifyDuration}ms`);
  console.log('  Result:');
  console.log(`    - Category:          ${classification.category}`);
  console.log(`    - Confidence:        ${classification.confidence}`);
  console.log(`    - Severity:          ${classification.severity}`);
  console.log(`    - Detected Entities: ${JSON.stringify(classification.detectedEntities)}`);
  console.log(`    - Explanation:       ${classification.explanation}`);

  // Step 3: Test Drafting
  console.log('\n[4] TESTING COMPLAINT DRAFTING:');
  const draftStartTime = Date.now();
  const draft = await aiService.draftComplaint(
    classification.category,
    sampleIssueText,
    sampleLocation,
    classification.severity
  );
  const draftDuration = Date.now() - draftStartTime;

  console.log(`  Execution Time: ${draftDuration}ms`);
  console.log('  Draft Result:');
  console.log(`    - English Summary:   ${draft.summaryEn}`);
  console.log(`    - Kannada Summary:   ${draft.summaryKn}`);
  console.log(`    - Hindi Summary:     ${draft.summaryHi}`);
  console.log(`    - Action Required:   ${draft.actionRequired}`);
  console.log(`    - Urgency Rationale: ${draft.urgencyRationale}`);

  console.log('\n====================================================');
  console.log('       AI LAYER DIAGNOSTIC CHECK COMPLETED          ');
  console.log('====================================================\n');
}

runAiCheck().catch((err) => {
  console.error('[AI Check Error]:', err);
  process.exit(1);
});
