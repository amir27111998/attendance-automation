/** Actions that mutate attendance state. */
export type ClockAction = 'clockin' | 'clockout';

/** Everything the CLI accepts, including the read-only inspection mode. */
export type Action = ClockAction | 'status';

export type SkipReason =
  | 'non-working-day'
  | 'holiday'
  | 'on-leave'
  | 'already-clocked-in'
  | 'already-clocked-out'
  | 'not-clocked-in'
  | 'dry-run';

export type Outcome =
  | { kind: 'done'; recordedTime: string | null }
  | { kind: 'skipped'; reason: SkipReason; detail?: string }
  | { kind: 'error'; message: string };

export interface ProviderCredentials {
  username: string;
  password: string;
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

/** Times are "HH:MM" in 24-hour form; workDays are 0=Sunday .. 6=Saturday. */
export interface ScheduleConfig {
  clockInTime: string;
  clockOutTime: string;
  workDays: readonly number[];
  jitterMinutes: number;
}

/** Scheduled Mac wake ahead of clock-in; disabled when leadMinutes is zero. */
export interface WakeConfig {
  enabled: boolean;
  leadMinutes: number;
}

export interface AppConfig {
  provider: string;
  credentials: ProviderCredentials;
  baseUrl: string | undefined;
  geo: GeoCoordinates;
  timezone: string;
  schedule: ScheduleConfig;
  dryRun: boolean;
  debug: boolean;
}

/** Passed to provider methods so they can log and honour dry-run/debug flags. */
export interface RunContext {
  config: AppConfig;
  debug(message: string): void;
}

/** What a provider reports about the current day. */
export interface DayStatus {
  clockInTime: string | null;
  clockOutTime: string | null;
  isHoliday: boolean;
  isOnLeave: boolean;
  /** Raw scraped text, kept for logging and selector debugging. */
  rawWidgetText: string;
}

export interface LogEntry {
  timestamp: string;
  provider: string;
  action: Action;
  outcome: string;
  recordedTime?: string | null;
  detail?: string;
  durationMs: number;
}
