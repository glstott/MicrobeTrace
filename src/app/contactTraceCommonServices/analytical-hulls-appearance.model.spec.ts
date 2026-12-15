import { DEFAULT_HULL_POLYGON_APPEARANCE, normalizeHullPolygonAppearance } from './analytical-hulls-appearance.model';

describe('Analytical group appearance', () => {
  it('preserves legacy appearance when a saved session has no styling or malformed values', () => {
    expect(normalizeHullPolygonAppearance(undefined)).toEqual(DEFAULT_HULL_POLYGON_APPEARANCE);
    expect(normalizeHullPolygonAppearance({ fillOpacity: null, borderWidth: '', color: 'url(unsafe)', borderColor: 'red' }))
      .toEqual(DEFAULT_HULL_POLYGON_APPEARANCE);
  });
  it('keeps deliberate zeros, clamps numeric inputs and accepts valid session color overrides', () => {
    expect(normalizeHullPolygonAppearance({ fillOpacity: 0, borderOpacity: 2, borderWidth: -2, padding: '90',
      colorMode: 'custom', color: '#ff0000', borderColor: '#000000' })).toEqual({
      fillOpacity: 0, borderOpacity: 1, borderWidth: 0, padding: 60, colorMode: 'custom', color: '#ff0000', borderColor: '#000000',
    });
  });
});
