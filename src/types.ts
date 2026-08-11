export type Action = 'clockin' | 'clockout' | 'status';

export type SkipReason =
  | 'weekend'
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

export interface AppConfig {
  email: string;
  password: string;
  baseUrl: string;
  geo: { latitude: number; longitude: number };
  timezone: string;
  dryRun: boolean;
  debug: boolean;
}

/** What the ZenHR dashboard reports about the current day. */
export interface DayStatus {
  clockInTime: string | null;
  clockOutTime: string | null;
  isHoliday: boolean;
  isOnLeave: boolean;
  /** Raw text scraped from the attendance widget, kept for logging and selector debugging. */
  rawWidgetText: string;
}

export interface LogEntry {
  timestamp: string;
  action: Action;
  outcome: string;
  recordedTime?: string | null;
  detail?: string;
  durationMs: number;
}
