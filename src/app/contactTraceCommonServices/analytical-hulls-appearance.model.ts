export interface HullPolygonAppearance {
  fillOpacity: number;
  borderOpacity: number;
  borderWidth: number;
  padding: number;
  colorMode: 'group' | 'custom';
  color: string;
  borderColor: string | null;
}

export const DEFAULT_HULL_POLYGON_APPEARANCE: Readonly<HullPolygonAppearance> = {
  fillOpacity: .18, borderOpacity: .65, borderWidth: 1.5, padding: 8,
  colorMode: 'group', color: '#2563eb', borderColor: null,
};

/** Named starting points change only numeric styling; existing colors remain authoritative. */
export const HULL_POLYGON_APPEARANCE_PRESETS = [
  { id: 'subtle', label: 'Subtle', description: 'Light fill and a thin border for dense networks.',
    values: { fillOpacity: .08, borderOpacity: .35, borderWidth: 1, padding: 8 } },
  { id: 'outline', label: 'Outline-only', description: 'Clear borders with no fill for overlapping groups.',
    values: { fillOpacity: 0, borderOpacity: .85, borderWidth: 2, padding: 8 } },
  { id: 'presentation', label: 'Presentation', description: 'Stronger borders and more spacing for sharing a graph.',
    values: { fillOpacity: .22, borderOpacity: 1, borderWidth: 3, padding: 12 } },
] as const;

/** Session styling is independent of analytical inputs, memberships and assessment revisions. */
export function normalizeHullPolygonAppearance(value: unknown): HullPolygonAppearance {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const number = (key: keyof HullPolygonAppearance, maximum: number): number => {
    const raw = source[key];
    return (typeof raw === 'number' || typeof raw === 'string' && raw.trim() !== '') && Number.isFinite(Number(raw))
      ? Math.max(0, Math.min(maximum, Number(raw))) : DEFAULT_HULL_POLYGON_APPEARANCE[key] as number;
  };
  const color = (raw: unknown) => typeof raw === 'string' && /^#[\da-f]{6}$/i.test(raw) ? raw : null;
  return { fillOpacity: number('fillOpacity', 1), borderOpacity: number('borderOpacity', 1),
    borderWidth: number('borderWidth', 10), padding: number('padding', 60),
    colorMode: source.colorMode === 'custom' ? 'custom' : 'group',
    color: color(source.color) || DEFAULT_HULL_POLYGON_APPEARANCE.color, borderColor: color(source.borderColor) };
}
