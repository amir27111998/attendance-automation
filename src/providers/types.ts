import type { BrowserContext, Page } from 'playwright';
import type { ClockAction, DayStatus, ProviderCredentials, RunContext } from '../types.js';

/**
 * Contract every attendance platform implements. Adding a platform means adding
 * one directory under src/providers/ that exports an AttendanceProvider — the
 * runner, scheduling, logging, and skip logic stay untouched.
 */
export interface AttendanceProvider {
  /** Stable identifier, used for the session file name and log lines. */
  readonly name: string;

  /** Where the browser should land before anything else. */
  readonly baseUrl: string;

  /** True when the current page is past the platform's login wall. */
  isAuthenticated(page: Page): Promise<boolean>;

  /** Authenticate. Called only when isAuthenticated returns false. */
  login(page: Page, credentials: ProviderCredentials, ctx: RunContext): Promise<void>;

  /** Read today's clock-in/out state without mutating anything. */
  readDayStatus(page: Page, ctx: RunContext): Promise<DayStatus>;

  /** Perform the clock action and return the recorded time if the platform reports one. */
  performAction(page: Page, action: ClockAction, ctx: RunContext): Promise<string | null>;

  /**
   * Optional hook for platform-specific browser setup, e.g. injecting cookies or
   * headers that the platform requires before the first navigation.
   */
  prepareContext?(context: BrowserContext, ctx: RunContext): Promise<void>;
}

export type ProviderFactory = (baseUrl: string | undefined) => AttendanceProvider;
