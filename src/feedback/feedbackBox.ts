/**
 * "Send feedback": a small box any game opens from its menu. It sends the words, an optional 1 to 5 rating,
 * and the game's id, version and platform to the shared feedback server (Kroolsight, cloud/feedback in
 * kroolworld-data), which turns each message into an item in the owner's inbox. Nothing else is sent: no
 * name, email, player or device id. The server keeps messages six months.
 *
 * Canonical copy: krool-agents/templates/feedback-box.ts. A game copies it whole (src/feedback/feedbackBox.ts
 * or its own place) and changes nothing but, if it must, the look (the CSS block at the end). Fix a bug here
 * first, then in every copy.
 *
 *   if (feedbackAvailable()) menu.add('Feedback', () => openFeedback({ game: 'war-game', version: VERSION }));
 *
 * - `game` is the game's Kroolsight project key; the server refuses any other.
 * - Hidden in a native app shell (Capacitor) until that app's store privacy answers list "other user
 *   content" (App Store) / "messages" (Play Data safety): pass `allowNative: true` only once they do.
 * - The box stops keys from reaching the game while it is open (a game that captures Space or arrows on
 *   window would otherwise eat them), and gives focus back when it closes. A game that runs on its own
 *   clock should pause while it is open: `onOpen` / `onClose`.
 * - The page's Content-Security-Policy, if it has one, needs FEEDBACK_ORIGIN in connect-src.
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
  onOpen?: () => void;
  onClose?: (sent: boolean) => void;
}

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
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'kwfb-title');
  const panel = el('form', 'kwfb-panel');
  panel.noValidate = true;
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

  const close = (): void => {
    if (!openBox) return;
    root.remove();
    openBox = null;
    document.removeEventListener('keydown', onDocKey, true);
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
  text.focus();
}

function injectStyle(): void {
  if (document.getElementById('kwfb-style')) return;
  const s = document.createElement('style');
  s.id = 'kwfb-style';
  s.textContent = `
.kwfb { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center;
  padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  background: rgba(0, 0, 0, 0.6); font: 15px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #f2f2f2; }
.kwfb-panel { width: min(440px, 100%); max-height: 100%; overflow: auto; box-sizing: border-box; padding: 18px; border-radius: 14px;
  background: #1d1f24; border: 1px solid #3a3d45; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5); }
.kwfb-title { margin: 0 0 4px; font-size: 19px; font-weight: 700; }
.kwfb-lead, .kwfb-note { margin: 0 0 10px; color: #b9bcc4; font-size: 14px; }
.kwfb-note { margin: 8px 0 0; font-size: 12px; }
.kwfb-stars { display: flex; gap: 4px; margin: 0 0 10px; }
.kwfb-star { width: 44px; height: 44px; font-size: 26px; line-height: 1; border: 0; border-radius: 8px; background: transparent; color: #555a66; cursor: pointer; }
.kwfb-star.on { color: #ffc94a; }
.kwfb-star:focus-visible, .kwfb-btn:focus-visible, .kwfb-text:focus-visible { outline: 2px solid #7fb2ff; outline-offset: 2px; }
.kwfb-text { display: block; width: 100%; box-sizing: border-box; min-height: 110px; resize: vertical; padding: 10px; border-radius: 10px;
  border: 1px solid #3a3d45; background: #121418; color: inherit; font-family: inherit; font-size: 16px; line-height: 1.4; }
.kwfb-count { margin-top: 4px; text-align: right; font-size: 12px; color: #8a8e98; }
.kwfb-trap { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.kwfb-status { min-height: 1.4em; margin: 8px 0 0; font-size: 14px; color: #b9bcc4; }
.kwfb-status.ok { color: #7ee0a1; }
.kwfb-status.bad { color: #ff9b8f; }
.kwfb-row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
.kwfb-btn { min-width: 96px; min-height: 44px; padding: 0 16px; border-radius: 10px; border: 1px solid #3a3d45; background: #2a2d34; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.kwfb-send { background: #3b6fd8; border-color: #3b6fd8; color: #fff; }
.kwfb-btn:disabled { opacity: 0.5; cursor: default; }
@media (prefers-reduced-motion: no-preference) { .kwfb-panel { animation: kwfb-in 160ms ease-out; } }
@keyframes kwfb-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;
  document.head.append(s);
}
