import type { Page } from 'playwright';
import {
  ATTENDANCE,
  AUTHENTICATED_MARKERS,
  DAY_CONTEXT,
  DEFAULT_BASE_URL,
  LOGIN,
  PATHS,
  TEXT_PATTERNS,
} from './selectors.js';
import {
  captureArtifacts,
  findVisible,
  isDisabled,
  matchesAny,
  textOf,
} from '../../page-helpers.js';
import type { AttendanceProvider } from '../types.js';
import type { ClockAction, DayStatus, ProviderCredentials, RunContext } from '../../types.js';

const LOGIN_URL_PATTERN = /log-?in|sign-?in|sign_in|pre_login|users\/identify/i;
const SELECTORS_FILE = 'src/providers/zenhr/selectors.ts';

function extractTime(text: string | null): string | null {
  if (!text) return null;
  const match = text.match(TEXT_PATTERNS.time);
  return match?.[1] ?? null;
}

export class ZenHrProvider implements AttendanceProvider {
  readonly name = 'zenhr';

  readonly baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = (baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
  }

  async isAuthenticated(page: Page): Promise<boolean> {
    if (LOGIN_URL_PATTERN.test(page.url())) return false;
    if (/\/dashboard/i.test(page.url())) return true;
    return (await findVisible(page, AUTHENTICATED_MARKERS, 3_000)) !== null;
  }

  async login(page: Page, credentials: ProviderCredentials, ctx: RunContext): Promise<void> {
    await page.goto(`${this.baseUrl}${PATHS.dashboard}`, { waitUntil: 'domcontentloaded' });

    if (await this.isAuthenticated(page)) {
      ctx.debug('Existing session is still valid; skipping login.');
      return;
    }

    ctx.debug('No valid session; performing login.');
    await page.goto(`${this.baseUrl}${PATHS.signIn}`, { waitUntil: 'domcontentloaded' });

    const emailField = await findVisible(page, LOGIN.emailInput, 15_000);
    if (!emailField) {
      await captureArtifacts(page, 'zenhr-login-form-not-found');
      throw new Error(`Login email field not found. Update LOGIN.emailInput in ${SELECTORS_FILE}.`);
    }
    await emailField.fill(credentials.username);

    /*
     * Some tenants are redirected to the pre_login flow, where the password field
     * only appears after the email is submitted via "Continue".
     */
    let passwordField = await findVisible(page, LOGIN.passwordInput, 2_000);
    if (!passwordField) {
      const continueButton = await findVisible(page, LOGIN.continueButton, 3_000);
      if (!continueButton) {
        await captureArtifacts(page, 'zenhr-login-password-step-not-found');
        throw new Error(
          `Password field and Continue button both missing. Update ${SELECTORS_FILE}.`,
        );
      }
      ctx.debug('Two-step login detected; submitting email first.');
      await continueButton.click();
      await page.waitForLoadState('networkidle').catch(() => undefined);
      passwordField = await findVisible(page, LOGIN.passwordInput, 15_000);
    }

    if (!passwordField) {
      await captureArtifacts(page, 'zenhr-login-password-not-found');
      throw new Error(`Password field not found. Update LOGIN.passwordInput in ${SELECTORS_FILE}.`);
    }
    await passwordField.fill(credentials.password);

    const submit = await findVisible(page, LOGIN.submitButton, 5_000);
    if (!submit) {
      await captureArtifacts(page, 'zenhr-login-submit-not-found');
      throw new Error(`Login submit button not found. Update LOGIN in ${SELECTORS_FILE}.`);
    }

    await submit.click();
    await page.waitForLoadState('networkidle').catch(() => undefined);

    if (!(await this.isAuthenticated(page))) {
      const errorText = await textOf(page, LOGIN.errorMessage);
      await captureArtifacts(page, 'zenhr-login-failed');
      throw new Error(`Login failed${errorText ? `: ${errorText}` : '. Check credentials in .env.'}`);
    }
    ctx.debug('Login succeeded.');
  }

  async readDayStatus(page: Page, _ctx: RunContext): Promise<DayStatus> {
    await page.goto(`${this.baseUrl}${PATHS.dashboard}`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const widget = await findVisible(page, ATTENDANCE.widget, 10_000);
    if (!widget) {
      await captureArtifacts(page, 'zenhr-clocking-card-not-found');
      throw new Error(`Clocking card not found. Update ATTENDANCE.widget in ${SELECTORS_FILE}.`);
    }

    /*
     * Scoped to the clocking card plus the leave/holiday widgets: matching
     * holiday and leave keywords against the whole page produces false positives
     * from the calendar and navigation.
     */
    const parts = [(await widget.innerText().catch(() => '')) || ''];
    for (const candidates of [DAY_CONTEXT.timeOffBanner, DAY_CONTEXT.calendar]) {
      const extra = await textOf(page, candidates);
      if (extra) parts.push(extra);
    }
    const rawWidgetText = parts.join('\n').trim();

    const clockInLabel = await textOf(page, ATTENDANCE.clockInTimeLabel);
    const clockOutLabel = await textOf(page, ATTENDANCE.clockOutTimeLabel);

    /*
     * ZenHR keeps both submit buttons in the DOM and marks the action that already
     * happened today as `disabled`, so button state is the authoritative signal —
     * the time labels are only rendered after the corresponding action.
     */
    const clockInDone = await isDisabled(page, ATTENDANCE.clockInButton);
    const clockOutDone = await isDisabled(page, ATTENDANCE.clockOutButton);

    const clockInTime = extractTime(clockInLabel) ?? (clockInDone ? 'recorded' : null);
    const clockOutTime = extractTime(clockOutLabel) ?? (clockOutDone ? 'recorded' : null);

    /*
     * On a leave or holiday day ZenHR disables both buttons while showing no
     * recorded time. That combination is a stronger signal than the banner text,
     * which varies by tenant and language.
     */
    const bothBlocked = clockInDone && clockOutDone && !extractTime(clockInLabel);

    return {
      clockInTime,
      clockOutTime,
      isHoliday: matchesAny(rawWidgetText, TEXT_PATTERNS.holiday),
      isOnLeave: matchesAny(rawWidgetText, TEXT_PATTERNS.onLeave) || bothBlocked,
      rawWidgetText,
    };
  }

  async performAction(page: Page, action: ClockAction, ctx: RunContext): Promise<string | null> {
    const candidates = action === 'clockin' ? ATTENDANCE.clockInButton : ATTENDANCE.clockOutButton;

    const button = await findVisible(page, candidates, 10_000);
    if (!button) {
      await captureArtifacts(page, `zenhr-${action}-button-not-found`);
      throw new Error(`${action} button not found. Update ATTENDANCE in ${SELECTORS_FILE}.`);
    }

    await button.click();

    const confirm = await findVisible(page, ATTENDANCE.confirmButton, 3_000);
    if (confirm) {
      ctx.debug('Confirmation dialog detected; confirming.');
      await confirm.click();
    }

    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(2_000);

    const status = await this.readDayStatus(page, ctx);
    return action === 'clockin' ? status.clockInTime : status.clockOutTime;
  }
}
