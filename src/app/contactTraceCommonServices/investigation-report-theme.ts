/** Shared by the offline HTML record and its PDF rendering. */
export const INVESTIGATION_REPORT_COLORS = {
  text: '#203345', background: '#f3f6f8', heading: '#173d55', white: '#ffffff',
  headerText: '#e1edf2', eyebrow: '#c1dfeb', muted: '#536a79', link: '#145976',
  border: '#d9e3e8', tableHeader: '#edf3f6', tableHeaderText: '#254658',
  subheading: '#29546a', statistic: '#164b60', statisticLabel: '#4b6272',
  noteBackground: '#f7fafb', noteBorder: '#5592a7',
  warningBackground: '#fff8ed', warningBorder: '#bd852f',
  completed: { text: '#165b46', background: '#e5f3ec' },
  stale: { text: '#815119', background: '#fff0d8' },
  neutral: { text: '#536675', background: '#edf1f4' },
} as const;
