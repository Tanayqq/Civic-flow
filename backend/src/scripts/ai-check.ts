import fs from 'fs';
import path from 'path';
import { aiService, inspectVisionFixture } from '../ai';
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
  console.log(`    - Source:            ${classification.source}`);
  console.log(`    - Confidence:        ${classification.confidence}`);
  console.log(`    - Severity:          ${classification.severity}`);
  console.log(`    - Detected Entities: ${JSON.stringify(classification.detectedEntities)}`);
  console.log(`    - Explanation:       ${classification.explanation}`);

  // Step 3: Test Drafting
  console.log('\n[4] TESTING COMPLAINT DRAFTING:');
  const draftStartTime = Date.now();
  const draft = await aiService.draftComplaint(
    classification.category || 'general_civic_issue',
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

  // Step 4: Test Vision Classification
  console.log('\n[5] TESTING VISION CLASSIFICATION:');
  const fixturePath = path.join(__dirname, 'fixtures', 'sample-debris.jpg');
  console.log(`  Sample Fixture: ${fixturePath}`);

  if (!fs.existsSync(fixturePath)) {
    console.error(`  ERROR: Fixture image not found at ${fixturePath}`);
    console.error('  Refusing to run vision step: fixture image missing.');
    return;
  }

  const imgBuffer = fs.readFileSync(fixturePath);
  try {
    const report = inspectVisionFixture(imgBuffer, fixturePath);
    console.log(
      `  Fixture verified: ${report.sizeBytes} bytes (${report.scanSizeBytes} bytes scan payload, ${report.bytesPerPixel.toFixed(3)} B/px), ${report.width}x${report.height}px, ${report.uniqueBytes}/256 scan unique bytes (${report.diversityMethod}), zero EXIF GPS tags.`
    );
  } catch (fixtureErr: any) {
    console.error(`  FIXTURE VALIDATION FAILED: ${fixtureErr.message}`);
    console.error('  Refusing to run vision step due to fixture check failure.');
    return;
  }

    const photoBase64 = imgBuffer.toString('base64');
    console.log(`  Vision Model Target: ${config.visionModel}`);

    let vResult = null;
    let vError: string | null = null;
    const vStart = Date.now();

    try {
      vResult = await aiService.classifyIssue('Reported pile of bricks and construction rubble dumped by the road', {
        location: sampleLocation,
        hasPhoto: true,
        photoBase64,
      });
    } catch (err: any) {
      vError = err.message;
    }
    const vDuration = Date.now() - vStart;

    if (vResult && vResult.source === 'model' && vResult.category) {
      console.log(`  Vision Call Succeeded (${vDuration}ms):`);
      console.log(`    - Category:          ${vResult.category} (Expected: garbage_dumping / construction debris)`);
      console.log(`    - Source:            ${vResult.source}`);
      console.log(`    - Confidence:        ${vResult.confidence}`);
      console.log(`    - Severity:          ${vResult.severity}`);
      console.log(`    - Detected Entities: ${JSON.stringify(vResult.detectedEntities)}`);
      console.log(`    - Explanation:       ${vResult.explanation}`);
    } else {
      // Never print "Vision Call Succeeded" when fallback was used
      console.log(`  Vision Call Fallback Used (${vDuration}ms):`);
      if (vError) {
        console.log(`    - Error Detail:      ${vError}`);
      } else if (!config.hasApiKey) {
        console.log(`    - Reason:            No AI_API_KEY configured in environment`);
      } else {
        console.log(`    - Reason:            Vision model call did not return a valid model prediction`);
      }
      console.log(`    - Source:            ${vResult?.source || 'fallback'}`);
      console.log(`    - Category Returned: ${vResult?.category ?? 'none (null - manual selection required)'}`);
      console.log(`    - Expected Category: garbage_dumping / construction debris`);
      console.log(`    - Explanation:       ${vResult?.explanation}`);
      console.log('\n  [Vision Fallback Verification]:');
      console.log('  Vision returned no category as intended on failure so the UI asks the citizen to choose manually.');
      console.log('  Available manual categories:');
      console.log('    1. garbage_dumping');
      console.log('    2. pothole_road_damage');
      console.log('    3. water_leakage_sewage');
      console.log('    4. streetlight_fault');
      console.log('    5. open_manhole');
    }

  console.log('\n====================================================');
  console.log('       AI LAYER DIAGNOSTIC CHECK COMPLETED          ');
  console.log('====================================================\n');
}

runAiCheck().catch((err) => {
  console.error('[AI Check Error]:', err);
  process.exit(1);
});
