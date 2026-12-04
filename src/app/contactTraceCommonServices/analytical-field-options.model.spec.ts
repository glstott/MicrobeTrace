import { analyticalFieldGroups, analyticalFieldSearchText } from './analytical-field-options.model';

describe('Analytical field choices', () => {
  const values = (purpose: Parameters<typeof analyticalFieldGroups>[1]) => analyticalFieldGroups(
    ['collectionDate', 'collection_date', 'patient_id', 'sample_id', 'City', 'custom value', 'sequence_id', 'sequence'], purpose);
  it('suggests purpose-specific names while retaining every exact field once', () => {
    expect(values('date')[0].items.map(field => field.value)).toEqual(['collection_date', 'collectionDate']);
    expect(values('cases')[0].items.map(field => field.value)).toEqual(['patient_id']);
    expect(values('specimens')[0].items.map(field => field.value)).toEqual(['sample_id']);
    expect(values('location')[0].items.map(field => field.value)).toEqual(['City']);
    expect(values('sequence')[0].items.map(field => field.value)).toEqual(['sequence']);
    const all = values('date').flatMap(group => group.items.map(field => field.value));
    expect(all.length).toBe(8); expect(new Set(all).size).toBe(8); expect(all).toContain('custom value');
  });
  it('uses configured fields as hints without changing arbitrary field names', () => {
    const fields = [' custom ID ', 'Outcome', 'outcome', 'Outcome'];
    const groups = analyticalFieldGroups(fields, 'general', [' custom ID '], 'Configured fields');
    expect(groups[0].label).toBe('Configured fields'); expect(groups[0].items[0].value).toBe(' custom ID ');
    expect(groups.flatMap(group => group.items).length).toBe(3);
    expect(fields.length).toBe(4);
    expect(analyticalFieldGroups(['Outcome'], 'date')[0].label).toBe('All fields');
  });
  it('supports readable searches across common field-name separators and camel case', () => {
    for (const name of ['Collection Date', 'collection_date', 'collection-date', 'collectionDate']) {
      expect(analyticalFieldSearchText(name)).toBe('collection date');
    }
  });
});
