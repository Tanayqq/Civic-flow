export interface AiClassificationResult {
  predictedCategory: string;
  confidence: number;
  explanation: string;
  suggestedDescriptionEn: string;
  suggestedDescriptionKn: string;
}

export interface AiProvider {
  classifyIssue(imageBase64: string): Promise<AiClassificationResult>;
}

export class MockAiProvider implements AiProvider {
  async classifyIssue(_imageBase64: string): Promise<AiClassificationResult> {
    return {
      predictedCategory: 'pothole_road_damage',
      confidence: 0.94,
      explanation: 'Detected large asphalt surface crater in roadway lanes posing traffic hazard.',
      suggestedDescriptionEn: 'Dangerous pothole on road surface requiring urgent patching.',
      suggestedDescriptionKn: 'ರಸ್ತೆಯ ಮೇಲ್ಮೈಯಲ್ಲಿ ಅಪಾಯಕಾರಿ ಗುಂಡಿ ಬಿದ್ದಿದ್ದು ತುರ್ತು ದುರಸ್ತಿ ಅಗತ್ಯವಿದೆ.',
    };
  }
}
