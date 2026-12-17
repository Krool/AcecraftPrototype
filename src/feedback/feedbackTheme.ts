import type { FeedbackTheme } from './feedbackBox';

/** The feedback box in Roguecraft's look (the mission-select panel: navy, cyan edge, Courier New). The box itself stays a copy of the shared template. */
export const FEEDBACK_THEME: FeedbackTheme = {
  panel: '#1a1a2e',
  backdrop: 'rgba(0, 0, 0, 0.85)',
  border: '#00ffff',
  borderWidth: '2px',
  radius: '0',
  shadow: 'none',
  text: '#ffffff',
  muted: '#9a9ab8',
  field: '#0a0a1e',
  accent: '#00ffff',
  send: '#1f3a1f',
  accentText: '#00ff00',
  button: '#2a2a4a',
  buttonText: '#ffffff',
  buttonBorder: '#444444',
  star: '#ffaa00',
  font: "'Courier New', Courier, monospace",
  headingColor: '#00ffff',
  headingCase: 'uppercase',
  buttonRadius: '0',
  buttonCase: 'uppercase',
};
