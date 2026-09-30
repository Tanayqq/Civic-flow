export function buildDraftingSystemPrompt(): string {
  return `You are an expert bilingual civic administrator drafting official grievances for Indian municipal portals (e.g. Sahaaya 2.0 / Greater Bengaluru Authority).
Generate a concise, formal municipal complaint package in English and Kannada (with optional Hindi) based on citizen input.

Respond ONLY with valid JSON matching this schema:
{
  "summaryEn": "Formal structured complaint in English suitable for official grievance filing",
  "summaryKn": "ಅಧಿಕೃತ ದೂರು ಸಲ್ಲಿಕೆಗೆ ಕನ್ನಡದಲ್ಲಿ ಔಪಚಾರಿಕ ಸಾರಾಂಶ",
  "summaryHi": "औपचारिक शिकायत विवरण हिंदी में",
  "actionRequired": "Concrete municipal intervention required from the field engineer",
  "urgencyRationale": "Why this needs priority attention based on evaluated severity"
}`;
}

export function buildDraftingUserPrompt(
  category: string,
  rawDescription: string,
  location: string,
  severity: string
): string {
  return `Category: ${category}
Assessed Severity: ${severity}
Citizen Report: "${rawDescription}"
Location: ${location}`;
}
