/** www.zenhr.com is the marketing site; the application itself lives here. */
export const DEFAULT_BASE_URL = 'https://app.zenhr.com';

/**
 * Every ZenHR DOM hook lives here. ZenHR's markup is not publicly documented and
 * varies by tenant, so each entry is a list of candidates tried in order — run
 * `npm run status` to dump the live DOM and prune/correct these against it.
 */

export const LOGIN = {
  /**
   * Verified against app.zenhr.com on 2026-08-11:
   * - /en/users/sign_in renders both fields at once (user[login] + user[password]).
   * - /en/users/pre_login is a two-step flow (email -> "Continue" -> password),
   *   which some tenants are redirected into; both shapes are handled.
   */
  emailInput: [
    'input#user_login',
    'input[name="user[login]"]',
    'input#email',
    'input[name="email"]',
    'input[type="email"]',
  ],
  passwordInput: [
    'input#user_password',
    'input[name="user[password]"]',
    'input[type="password"]',
  ],
  /** Advances the pre_login (email-only) step. */
  continueButton: ['button#submit-email', 'button[type="submit"]:has-text("Continue")'],
  submitButton: [
    'form.login-form button[type="submit"]',
    'button[type="submit"]:has-text("Login")',
    'button[type="submit"]',
    'input[type="submit"]',
  ],
  errorMessage: [
    '.alert-danger',
    '.alert-error',
    '[role="alert"]',
    '.error-message',
    '.flash-error',
    '.help-block',
  ],
} as const;

/** Presence of any of these means we are past the login wall. */
export const AUTHENTICATED_MARKERS = [
  'a[href*="/sign_out"]',
  'a[href*="/logout"]',
  '[data-testid="user-menu"]',
  '.navbar .user-name',
  '.user-menu',
] as const;

/**
 * Verified against the live app.zenhr.com dashboard on 2026-08-11. The clocking
 * card is a form of two submit buttons; ZenHR marks the action that has already
 * happened today with the `disabled` attribute rather than hiding it.
 */
export const ATTENDANCE = {
  widget: ['.clocking-card', '.clocking-glass-card', '.clocking-card-checking'],
  clockInButton: [
    '.clocking-card-checking__button:has-text("Clock-In")',
    'button[name="action_type"]:has-text("Clock-In")',
    'button:has-text("Clock In")',
  ],
  clockOutButton: [
    '.clocking-card-checking__button:has-text("Clock-Out")',
    'button[name="action_type"]:has-text("Clock-Out")',
    'button:has-text("Clock Out")',
  ],
  /** Rendered as "Clock-In: 09:07 AM" once the action is recorded. */
  clockInTimeLabel: ['.clocking-card-checking__in'],
  clockOutTimeLabel: ['.clocking-card-checking__out'],
  /** Confirmation dialog some tenants show after pressing a clock button. */
  confirmButton: [
    '.modal button:has-text("Confirm")',
    '.modal button:has-text("Yes")',
    '.swal2-confirm',
    'button:has-text("Confirm")',
  ],
} as const;

/** Widgets outside the clocking card that report today's leave/holiday state. */
export const DAY_CONTEXT = {
  calendar: ['.calendar-card', '.dashboard-calendar', '.upcoming-holidays'],
  timeOffBanner: ['.timeoff-banner', '.clocking-card-functions-list', '.empty-state-card__title'],
} as const;

/**
 * Text patterns scraped from the clocking card and day-context widgets.
 * Deliberately narrow: the dashboard renders strings like "No upcoming holidays",
 * so a bare /holiday/ match would skip every working day.
 */
export const TEXT_PATTERNS = {
  holiday: [/today is a (?:public |official |company )?holiday/i, /holiday today/i],
  onLeave: [/you are on leave/i, /on leave today/i, /(?:annual|sick|unpaid) leave today/i],
  weekend: [/today is a weekend/i, /weekend day off/i],
  /** Matches "09:34 AM", "9:34", "09:34:12". */
  time: /\b(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM|am|pm)?)\b/,
} as const;

export const PATHS = {
  signIn: '/en/users/sign_in',
  preLogin: '/en/users/pre_login',
  dashboard: '/en/dashboard',
} as const;
