export function reportLanguage(value?: string): string {
  if (value === undefined || value === '') return 'en';
  if (typeof value !== 'string') throw new Error('Enter a language code such as en, es or fr.');
  try { return Intl.getCanonicalLocales(value.trim())[0] || 'en'; }
  catch { throw new Error('Enter a valid language code such as en, es or fr.'); }
}
export function validReportLanguage(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== 'string' || !value.trim()) return false;
  try { reportLanguage(value); return true; } catch { return false; }
}
