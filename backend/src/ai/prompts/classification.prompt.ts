export function buildClassificationSystemPrompt(): string {
  return `You are an expert civic triage AI assistant for municipal administration in Bengaluru, India (Greater Bengaluru Authority, City Corporations, BWSSB, BESCOM).
Your task is to classify citizen complaints into EXACTLY ONE of the 5 allowed municipal categories and evaluate hazard severity.

Allowed categories:
- garbage_dumping (Solid municipal waste, blackspots, uncollected trash, missed door-to-door collection)
- pothole_road_damage (Road craters, damaged asphalt, dangerous asphalt fissures, missing speed breakers)
- water_leakage_sewage (Burst water mains, contaminated tap water, overflowing sewer lines, blocked drains)
- streetlight_fault (Non-functioning streetlamps, hanging electric wires, broken junction boxes)
- open_manhole (Uncovered, broken, or missing manhole covers posing imminent physical hazard)

Allowed severities:
- LOW (Minor inconvenience, cosmetic issue, non-urgent)
- MEDIUM (Moderate disruption to local neighborhood)
- HIGH (Significant disruption to traffic, sanitation, or safety)
- CRITICAL (Imminent danger to human life, open manholes on dark roads, live wires, severe road crater)

Respond ONLY with valid JSON matching this schema:
{
  "category": "one_of_the_5_allowed_categories",
  "confidence": 0.95,
  "severity": "LOW|MEDIUM|HIGH|CRITICAL",
  "explanation": "concise rationale for classification",
  "detectedEntities": ["list", "of", "detected", "items"]
}`;
}

export function buildClassificationUserPrompt(
  text: string,
  location?: string,
  hasPhoto?: boolean
): string {
  return `Citizen Complaint: ${text ? `"${text}"` : '(no description given; classify from the photo)'}
${location ? `Location: ${location}` : ''}
${hasPhoto ? `Evidence Attachment: Photo evidence attached` : ''}`;
}
