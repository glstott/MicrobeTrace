export type AnalyticalFieldPurpose = 'date' | 'location' | 'cases' | 'specimens' | 'sequences' | 'records' | 'kind' | 'parent' | 'distance' | 'sequence' | 'general';
export interface AnalyticalFieldOption { label: string; value: string; search: string; disabled?: boolean; }
export interface AnalyticalFieldGroup { label: string; items: AnalyticalFieldOption[]; }

/** Search aliases never change the exact field name saved in the configuration. */
export function analyticalFieldSearchText(field: string): string {
  return field.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
}

function likelyField(field: string, purpose: AnalyticalFieldPurpose): boolean {
  const words = analyticalFieldSearchText(field).split(' ');
  const has = (...values: string[]) => values.some(value => words.includes(value));
  switch (purpose) {
    case 'date': return has('date', 'datetime', 'timestamp', 'collected', 'onset');
    case 'location': return has('location', 'country', 'state', 'province', 'county', 'city', 'region', 'district', 'facility', 'hospital', 'geography', 'latitude', 'longitude');
    case 'cases': return has('case', 'patient', 'person', 'subject') && has('id', 'identifier');
    case 'specimens': return has('specimen', 'sample') && has('id', 'identifier');
    case 'sequences': return has('sequence', 'seq', 'isolate', 'accession') && has('id', 'identifier', 'accession');
    case 'records': return has('id', 'identifier');
    case 'kind': return has('type', 'kind');
    case 'parent': return has('parent');
    case 'distance': return has('distance', 'snp', 'snps', 'tn93', 'allelic');
    case 'sequence': return has('sequence', 'seq', 'fasta', 'nucleotides', 'alignment') && !has('id', 'identifier');
    default: return false;
  }
}

/** Suggestions are hints based on names/configured inputs, never inferred mappings. */
export function analyticalFieldGroups(fields: readonly string[], purpose: AnalyticalFieldPurpose,
  suggestedFields: readonly string[] = [], suggestedLabel = 'Suggested fields'): AnalyticalFieldGroup[] {
  const suggested = new Set(suggestedFields.filter(Boolean));
  const options = [...new Set(fields.filter(field => typeof field === 'string' && field.length > 0))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }) || a.localeCompare(b))
    .map(value => ({ label: value, value, search: value.toLocaleLowerCase() + ' ' + analyticalFieldSearchText(value) }));
  const matches = (option: AnalyticalFieldOption) => suggested.has(option.value) || likelyField(option.value, purpose);
  const first = options.filter(matches), other = options.filter(option => !matches(option));
  return [...(first.length ? [{ label: suggestedLabel, items: first }] : []),
    ...(other.length ? [{ label: first.length ? 'Other fields' : 'All fields', items: other }] : [])];
}
