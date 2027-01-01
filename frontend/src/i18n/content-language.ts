// Server records and AI drafts carry English and Kannada text side by side; this picks which one to show.
export const contentLanguage = (language: string): 'en' | 'kn' => language.startsWith('kn') ? 'kn' : 'en';
