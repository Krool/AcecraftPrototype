/**
 * "Send feedback": a small box any game opens from its menu. It sends the words, an optional 1 to 5 rating,
 * and the game's id, version and platform to the shared feedback server (Kroolsight, cloud/feedback in
 * kroolworld-data), which turns each message into an item in the owner's inbox. Nothing else is sent: no
 * name, email, player or device id. The server keeps messages six months.
 *
 * Canonical copy: krool-agents/templates/feedback-box.ts. A game copies it whole (src/feedback/feedbackBox.ts
 * or its own place) and changes nothing in it: the game's look goes in `theme` (colours, fonts, corners), passed
 * from the game's own code. Fix a bug here first, then in every copy.
 *
 *   if (feedbackAvailable()) menu.add('Feedback', () => openFeedback({ game: 'war-game', version: VERSION, theme: FEEDBACK_THEME }));
 *
 * - `game` is the game's Kroolsight project key; the server refuses any other.
 * - Hidden in a native app shell (Capacitor) until that app's store privacy answers list "other user
 *   content" (App Store) / "messages" (Play Data safety): pass `allowNative: true` only once they do.
 * - The box stops keys from reaching the game while it is open (a game that captures Space or arrows on
 *   window would otherwise eat them), and gives focus back when it closes. A game that runs on its own
 *   clock should pause while it is open: `onOpen` / `onClose`.
 * - The page's Content-Security-Policy, if it has one, needs FEEDBACK_ORIGIN in connect-src. Its style-src
 *   can stay 'self': the box's styles are an adopted stylesheet, not inline (see injectStyle).
 */

export const FEEDBACK_ORIGIN = 'https://kw-feedback.junk797.workers.dev';
export const FEEDBACK_MAX = 1000;

export interface FeedbackOptions {
  /** The game's Kroolsight project key, e.g. 'war-game'. */
  game: string;
  /** The build's version, e.g. '1.0.2' (letters, digits, . + - _ only; anything else is dropped by the server). */
  version?: string;
  /** Shown in the box's heading, e.g. 'Warlike'. */
  title?: string;
  /** Show the box inside a native app shell too (see above). */
  allowNative?: boolean;
  /** The game's look. Anything left out keeps the plain dark default. */
  theme?: FeedbackTheme;
  onOpen?: () => void;
  onClose?: (sent: boolean) => void;
}

/** Colours are any CSS colour; fonts any font-family list the page already loads; sizes any CSS length. */
export interface FeedbackTheme {
  /** The panel's background (a colour or a gradient). */
  panel?: string;
  /** What dims the game behind the panel. */
  backdrop?: string;
  border?: string;
  /** Panel border width, e.g. '2px'. */
  borderWidth?: string;
  /** Panel corner radius, e.g. '0' for square. */
  radius?: string;
  /** Extra shadow or glow round the panel. */
  shadow?: string;
  text?: string;
  muted?: string;
  /** The text field's background. */
  field?: string;
  /** Focus ring and the text field's edge when focused (a colour); Send's fill unless `send` is given. */
  accent?: string;
  /** Send's fill (a colour or a gradient). */
  send?: string;
  /** Text on the Send button. */
  accentText?: string;
  /** The Cancel button's fill (a colour or a gradient). */
  button?: string;
  /** Text on the Cancel button. */
  buttonText?: string;
  /** Both buttons' edge colour. */
  buttonBorder?: string;
  /** Both buttons' shadow. */
  buttonShadow?: string;
  /** A lit star. */
  star?: string;
  font?: string;
  headingFont?: string;
  headingColor?: string;
  /** Heading case and letter spacing, e.g. 'uppercase' and '0.04em'. */
  headingCase?: 'none' | 'uppercase';
  headingSpacing?: string;
  /** Heading and button font weights, e.g. '400' for a single-weight display face. */
  headingWeight?: string;
  buttonWeight?: string;
  /** Button corner radius. */
  buttonRadius?: string;
  /** Button label case and spacing, e.g. 'uppercase' and '0.06em'. */
  buttonCase?: 'none' | 'uppercase';
  buttonSpacing?: string;
  buttonFont?: string;
}

const THEME_VARS: Record<keyof FeedbackTheme, string> = {
  panel: '--kwfb-panel', backdrop: '--kwfb-backdrop', border: '--kwfb-border', borderWidth: '--kwfb-border-width', radius: '--kwfb-radius',
  shadow: '--kwfb-shadow', text: '--kwfb-text', muted: '--kwfb-muted', field: '--kwfb-field', accent: '--kwfb-accent',
  send: '--kwfb-send', accentText: '--kwfb-accent-text', button: '--kwfb-button', buttonText: '--kwfb-button-text',
  buttonBorder: '--kwfb-button-border', buttonShadow: '--kwfb-button-shadow', star: '--kwfb-star', font: '--kwfb-font', headingFont: '--kwfb-heading-font',
  headingColor: '--kwfb-heading-color', headingCase: '--kwfb-heading-case', headingSpacing: '--kwfb-heading-spacing', headingWeight: '--kwfb-heading-weight',
  buttonWeight: '--kwfb-button-weight', buttonRadius: '--kwfb-button-radius', buttonCase: '--kwfb-button-case', buttonSpacing: '--kwfb-button-spacing',
  buttonFont: '--kwfb-button-font',
};

type Platform = 'web' | 'itch' | 'ios' | 'android';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}
const capacitor = (): CapacitorGlobal | undefined => (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
const isNative = (): boolean => capacitor()?.isNativePlatform?.() === true;

/** Whether the game should offer the box here. */
export function feedbackAvailable(allowNative = false): boolean {
  if (typeof document === 'undefined') return false;
  return allowNative || !isNative();
}

function platformNow(): Platform {
  if (isNative()) return capacitor()?.getPlatform?.() === 'android' ? 'android' : 'ios';
  return /(^|\.)itch\.zone$|(^|\.)itch\.io$/.test(location.hostname) ? 'itch' : 'web';
}

let openBox: HTMLElement | null = null;

/** Opens the box (once: a second call while it is open does nothing). */
export function openFeedback(opts: FeedbackOptions): void {
  if (openBox || !feedbackAvailable(opts.allowNative)) return;
  injectStyle();
  const before = document.activeElement as HTMLElement | null;
  let rating = 0;
  let sent = false;
  let busy = false;

  // eslint-disable-next-line no-undef -- DOM type global; the repo's no-undef does not know it
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  const root = el('div', 'kwfb');
  for (const [key, value] of Object.entries(opts.theme ?? {})) {
    const name = THEME_VARS[key as keyof FeedbackTheme];
    if (name && typeof value === 'string' && value) root.style.setProperty(name, value);
  }
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'kwfb-title');
  // An iOS app shell draws the page under the status bar, and a page without viewport-fit=cover reads a
  // safe-area inset of 0 there (Warlike, Lanecraft), so the box keeps a status bar's height clear itself.
  if (platformNow() === 'ios') root.style.setProperty('--kwfb-top', '54px');
  const panel = el('form', 'kwfb-panel');
  panel.noValidate = true;
  panel.tabIndex = -1;
  const title = el('h2', 'kwfb-title', opts.title ? `Feedback on ${opts.title}` : 'Send feedback');
  title.id = 'kwfb-title';
  const lead = el('p', 'kwfb-lead', 'What do you like, what bugs you, what would you add? It goes straight to the developer.');

  const stars = el('div', 'kwfb-stars');
  stars.setAttribute('role', 'radiogroup');
  stars.setAttribute('aria-label', 'Rating (optional)');
  const starButtons: HTMLButtonElement[] = [];
  const paintStars = (): void => starButtons.forEach((b, i) => {
    b.classList.toggle('on', i < rating);
    b.setAttribute('aria-checked', String(i + 1 === rating));
  });
  for (let i = 1; i <= 5; i++) {
    const b = el('button', 'kwfb-star', '★');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', `${i} star${i > 1 ? 's' : ''}`);
    b.addEventListener('click', () => {
      rating = rating === i ? 0 : i;
      paintStars();
    });
    starButtons.push(b);
    stars.append(b);
  }
  paintStars();

  const text = el('textarea', 'kwfb-text');
  text.maxLength = FEEDBACK_MAX;
  text.rows = 5;
  text.placeholder = 'Type here…';
  text.setAttribute('aria-label', 'Your feedback');
  const count = el('div', 'kwfb-count', `0 / ${FEEDBACK_MAX}`);
  // Left empty by people; bots fill every field.
  const trap = el('input', 'kwfb-trap');
  trap.name = 'website';
  trap.tabIndex = -1;
  trap.autocomplete = 'off';
  trap.setAttribute('aria-hidden', 'true');

  const note = el('p', 'kwfb-note', 'Anonymous: only your words, the rating, and this game\'s name and version are sent. Please leave out personal details.');
  const status = el('p', 'kwfb-status');
  status.setAttribute('role', 'status');
  const row = el('div', 'kwfb-row');
  const cancel = el('button', 'kwfb-btn', 'Cancel');
  cancel.type = 'button';
  const send = el('button', 'kwfb-btn kwfb-send', 'Send');
  send.type = 'submit';
  row.append(cancel, send);
  panel.append(title, lead, stars, text, count, trap, note, status, row);
  root.append(panel);

  const sync = (): void => {
    count.textContent = `${text.value.length} / ${FEEDBACK_MAX}`;
    send.disabled = busy || sent || text.value.trim().length < 3;
  };
  text.addEventListener('input', sync);
  sync();

  // Keep the box inside what the player can see. When the iOS keyboard opens, the page scrolls up under it to
  // show the text field, and a layer fixed to the page went with it: the heading sat under the clock in
  // Warlike, Lanecraft and Combo Ace (2026-12-19). The layer follows the visible area instead, and below
  // 600px of it the box drops its lead line and shortens the field.
  const scrollX0 = window.scrollX;
  const scrollY0 = window.scrollY;
  const vv = window.visualViewport;
  const fit = (): void => {
    if (!vv) return;
    Object.assign(root.style, { top: `${vv.offsetTop}px`, left: `${vv.offsetLeft}px`, width: `${vv.width}px`, height: `${vv.height}px`, right: 'auto', bottom: 'auto' });
    root.classList.toggle('kwfb-tight', vv.height < 600);
  };
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);
  fit();

  const close = (): void => {
    if (!openBox) return;
    root.remove();
    openBox = null;
    document.removeEventListener('keydown', onDocKey, true);
    vv?.removeEventListener('resize', fit);
    vv?.removeEventListener('scroll', fit);
    // The keyboard can leave the page scrolled, and the game with it.
    if (window.scrollX !== scrollX0 || window.scrollY !== scrollY0) window.scrollTo(scrollX0, scrollY0);
    before?.focus?.();
    opts.onClose?.(sent);
  };
  // Keys typed in the box are the box's: the game never hears them (it may capture Space or arrows on window).
  for (const type of ['keydown', 'keyup', 'keypress'] as const) root.addEventListener(type, (e) => e.stopPropagation());
  const onDocKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  document.addEventListener('keydown', onDocKey, true);
  // Pointer events stay in the box too; a tap on the backdrop closes it.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel', 'contextmenu'] as const) root.addEventListener(type, (e) => e.stopPropagation());
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === root && !busy) close();
  });
  cancel.addEventListener('click', close);

  panel.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sent) return close();
    const words = text.value.trim();
    if (busy || words.length < 3) return;
    busy = true;
    sync();
    status.className = 'kwfb-status';
    status.textContent = 'Sending…';
    fetch(`${FEEDBACK_ORIGIN}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: opts.game, version: opts.version, platform: platformNow(), rating: rating || undefined, text: words, website: trap.value }),
    })
      .then((r) => {
        if (r.ok) {
          sent = true;
          status.className = 'kwfb-status ok';
          status.textContent = 'Thank you! Sent.';
          text.disabled = true;
          starButtons.forEach((b) => (b.disabled = true));
          cancel.hidden = true;
          send.textContent = 'Close';
          send.disabled = false;
          send.focus();
          return;
        }
        status.className = 'kwfb-status bad';
        status.textContent = r.status === 429 ? 'Too many messages just now. Please try again later.' : 'That did not send. Please try again.';
      })
      .catch(() => {
        status.className = 'kwfb-status bad';
        status.textContent = 'Could not reach the server. Check your connection and try again.';
      })
      .finally(() => {
        busy = false;
        sync();
        if (sent) send.disabled = false;
      });
  });

  document.body.append(root);
  openBox = root;
  opts.onOpen?.();
  // On a touch screen the keyboard waits for a tap in the field, so the whole box shows first.
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  (touch ? panel : text).focus();
}

let styled = false;

/**
 * Adds the box's stylesheet once. It is built in script and adopted, not a <style> element: a CSP of
 * style-src 'self' (Lanecraft's) blocks the element, and the box then opened unstyled, out of sight below the
 * game, so Send feedback looked dead (2026-12-18). An adopted sheet is not inline style, and every current
 * browser applies it. Where there is none (iOS before 16.4, a test DOM), the element is the fallback, which
 * needs 'unsafe-inline' in style-src or no CSP.
 */
function injectStyle(): void {
  if (styled) return;
  styled = true;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return;
  } catch {
    // No constructed stylesheets here: fall through to the element.
  }
  const s = document.createElement('style');
  s.id = 'kwfb-style';
  s.textContent = STYLE;
  document.head.append(s);
}

const STYLE = `
.kwfb { position: fixed; inset: 0; z-index: 2147483000; box-sizing: border-box; display: flex; align-items: center; justify-content: center;
  padding: max(12px, env(safe-area-inset-top), var(--kwfb-top, 0px)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  background: var(--kwfb-backdrop, rgba(0, 0, 0, 0.6)); color: var(--kwfb-text, #f2f2f2);
  font: 15px/1.4 var(--kwfb-font, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif); }
.kwfb *, .kwfb *::before, .kwfb *::after { box-sizing: border-box; text-shadow: none; letter-spacing: normal; text-transform: none; }
.kwfb .kwfb-panel { width: min(440px, 100%); max-height: 100%; overflow: auto; margin: 0; padding: 18px;
  border-radius: var(--kwfb-radius, 14px); background: var(--kwfb-panel, #1d1f24);
  border: var(--kwfb-border-width, 1px) solid var(--kwfb-border, #3a3d45);
  box-shadow: var(--kwfb-shadow, 0 12px 40px rgba(0, 0, 0, 0.5)); color: inherit; font: inherit; }
.kwfb .kwfb-title { margin: 0 0 4px; padding: 0; border: 0; background: none; font-size: 20px; line-height: 1.25; font-weight: var(--kwfb-heading-weight, 700);
  font-family: var(--kwfb-heading-font, var(--kwfb-font, inherit)); color: var(--kwfb-heading-color, var(--kwfb-text, #f2f2f2)); text-align: left;
  text-transform: var(--kwfb-heading-case, none); letter-spacing: var(--kwfb-heading-spacing, normal); }
.kwfb .kwfb-lead, .kwfb .kwfb-note { margin: 0 0 10px; padding: 0; color: var(--kwfb-muted, #b9bcc4); font-size: 14px; text-align: left; }
.kwfb .kwfb-note { margin: 8px 0 0; font-size: 12px; }
.kwfb .kwfb-stars { display: flex; gap: 4px; margin: 0 0 10px; }
.kwfb .kwfb-star { width: 44px; height: 44px; min-width: 0; min-height: 0; margin: 0; padding: 0; font: 26px/1 system-ui, sans-serif; border: 0; border-radius: 8px;
  background: transparent; box-shadow: none; color: var(--kwfb-muted, #8a8e98); opacity: 0.55; cursor: pointer; }
.kwfb .kwfb-star.on { color: var(--kwfb-star, #ffc94a); opacity: 1; }
.kwfb .kwfb-star:focus-visible, .kwfb .kwfb-btn:focus-visible, .kwfb .kwfb-text:focus-visible { outline: 2px solid var(--kwfb-accent, #7fb2ff); outline-offset: 2px; }
.kwfb .kwfb-text { display: block; width: 100%; min-height: 110px; margin: 0; resize: vertical; padding: 10px; border-radius: max(0px, calc(var(--kwfb-radius, 14px) - 4px));
  border: 1px solid var(--kwfb-border, #3a3d45); background: var(--kwfb-field, #121418); color: var(--kwfb-text, #f2f2f2); box-shadow: none;
  font-family: var(--kwfb-font, system-ui, sans-serif); font-size: 16px; line-height: 1.4; }
.kwfb .kwfb-text:focus { border-color: var(--kwfb-accent, #7fb2ff); }
.kwfb .kwfb-text::placeholder { color: var(--kwfb-muted, #8a8e98); opacity: 0.8; }
.kwfb .kwfb-count { margin-top: 4px; text-align: right; font-size: 12px; color: var(--kwfb-muted, #8a8e98); }
.kwfb .kwfb-trap { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.kwfb .kwfb-status { min-height: 1.4em; margin: 8px 0 0; padding: 0; font-size: 14px; color: var(--kwfb-muted, #b9bcc4); text-align: left; }
.kwfb .kwfb-status.ok { color: #7ee0a1; }
.kwfb .kwfb-status.bad { color: #ff9b8f; }
.kwfb .kwfb-row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
.kwfb .kwfb-btn { min-width: 96px; min-height: 44px; margin: 0; padding: 0 16px; border-radius: var(--kwfb-button-radius, 10px);
  border: 1px solid var(--kwfb-button-border, var(--kwfb-border, #3a3d45)); background: var(--kwfb-button, #2a2d34);
  color: var(--kwfb-button-text, var(--kwfb-text, #f2f2f2)); box-shadow: var(--kwfb-button-shadow, none);
  font-family: var(--kwfb-button-font, var(--kwfb-font, inherit)); font-size: 15px; font-weight: var(--kwfb-button-weight, 600); line-height: 1;
  text-transform: var(--kwfb-button-case, none); letter-spacing: var(--kwfb-button-spacing, normal); cursor: pointer; }
.kwfb .kwfb-send { background: var(--kwfb-send, var(--kwfb-accent, #3b6fd8)); border-color: var(--kwfb-button-border, var(--kwfb-accent, #3b6fd8));
  color: var(--kwfb-accent-text, #fff); }
.kwfb .kwfb-btn:disabled { opacity: 0.5; cursor: default; }
.kwfb .kwfb-btn[hidden] { display: none; }
.kwfb .kwfb-panel:focus { outline: none; }
.kwfb.kwfb-tight .kwfb-panel { padding: 12px 16px; }
.kwfb.kwfb-tight .kwfb-lead { display: none; }
.kwfb.kwfb-tight .kwfb-stars { margin-bottom: 4px; }
.kwfb.kwfb-tight .kwfb-text { height: 84px; min-height: 0; }
.kwfb.kwfb-tight .kwfb-status:empty { min-height: 0; margin: 0; }
.kwfb.kwfb-tight .kwfb-row { margin-top: 8px; }
@media (prefers-reduced-motion: no-preference) { .kwfb .kwfb-panel { animation: kwfb-in 160ms ease-out; } }
@keyframes kwfb-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;
