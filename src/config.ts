import { config as loadEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Action, AppConfig, ScheduleConfig, WakeConfig } from './types.js';

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const VALID_ACTIONS: readonly Action[] = ['clockin', 'clockout', 'status'];

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function parseAction(argv: readonly string[]): Action {
  const raw = argv.find((arg) => !arg.startsWith('--'));
  if (!raw || !VALID_ACTIONS.includes(raw as Action)) {
    throw new Error(
      `Usage: tsx src/attendance.ts <${VALID_ACTIONS.join('|')}> [--debug] [--dry-run]`,
    );
  }
  return raw as Action;
}

export function loadEnvFile(): void {
  loadEnv({ path: resolve(PROJECT_ROOT, '.env'), quiet: true });
}

function requireEnv(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required env var ${key}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

function numberFromEnv(key: string, fallback: number): number {
  const raw = process.env[key]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`Env var ${key} must be a number, got "${raw}".`);
  }
  return parsed;
}

/** Accepts "HH:MM" in 24-hour form and rejects anything the scheduler could not honour. */
export function parseTimeOfDay(key: string, raw: string): { hour: number; minute: number } {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    throw new Error(`Env var ${key} must look like "HH:MM" (24-hour), got "${raw}".`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    throw new Error(`Env var ${key} is outside 00:00-23:59, got "${raw}".`);
  }
  return { hour, minute };
}

/**
 * Accepts day names or numbers: "mon-fri", "mon,tue,wed", "1-5", "0,6".
 * Returns unique day numbers where 0 = Sunday.
 */
export function parseWorkDays(raw: string): number[] {
  const days = new Set<number>();

  for (const token of raw.split(',').map((part) => part.trim()).filter(Boolean)) {
    const range = token.match(/^(.+?)\s*-\s*(.+)$/);
    if (range) {
      const start = dayToNumber(range[1] ?? '');
      const end = dayToNumber(range[2] ?? '');
      // Wraps around Sunday so ranges like "fri-mon" stay valid.
      for (let day = start; ; day = (day + 1) % 7) {
        days.add(day);
        if (day === end) break;
      }
      continue;
    }
    days.add(dayToNumber(token));
  }

  if (days.size === 0) {
    throw new Error('WORK_DAYS resolved to no days. Use e.g. "mon-fri" or "0,1,2".');
  }
  return [...days].sort((a, b) => a - b);
}

function dayToNumber(token: string): number {
  const value = token.trim().toLowerCase();
  if (/^\d$/.test(value)) {
    const numeric = Number(value);
    if (numeric <= 6) return numeric;
  }
  const index = DAY_NAMES.indexOf(value.slice(0, 3) as (typeof DAY_NAMES)[number]);
  if (index === -1) {
    throw new Error(`Unrecognised day "${token}" in WORK_DAYS. Use mon-fri, 1-5, or names.`);
  }
  return index;
}

export function loadSchedule(): ScheduleConfig {
  const clockInTime = process.env.CLOCK_IN_TIME?.trim() || '09:30';
  const clockOutTime = process.env.CLOCK_OUT_TIME?.trim() || '19:00';

  // Validated here so a bad value fails at load time, not at 9:30 AM.
  parseTimeOfDay('CLOCK_IN_TIME', clockInTime);
  parseTimeOfDay('CLOCK_OUT_TIME', clockOutTime);

  const jitterMinutes = numberFromEnv('JITTER_MINUTES', 10);
  if (jitterMinutes < 0) {
    throw new Error(`JITTER_MINUTES must be zero or positive, got ${jitterMinutes}.`);
  }

  return {
    clockInTime,
    clockOutTime,
    workDays: parseWorkDays(process.env.WORK_DAYS?.trim() || 'mon-fri'),
    jitterMinutes,
  };
}

export function loadWakeConfig(): WakeConfig {
  const leadMinutes = numberFromEnv('WAKE_LEAD_MINUTES', 5);
  if (leadMinutes < 0 || !Number.isInteger(leadMinutes)) {
    throw new Error(`WAKE_LEAD_MINUTES must be a whole number >= 0, got ${leadMinutes}.`);
  }
  return { enabled: leadMinutes > 0, leadMinutes };
}

export function loadConfig(argv: readonly string[]): AppConfig {
  loadEnvFile();

  return {
    provider: process.env.PROVIDER?.trim() || 'zenhr',
    credentials: {
      username: requireEnv('ATTENDANCE_USERNAME'),
      password: requireEnv('ATTENDANCE_PASSWORD'),
    },
    baseUrl: process.env.ATTENDANCE_BASE_URL?.trim() || undefined,
    geo: {
      latitude: numberFromEnv('GEO_LAT', 24.86),
      longitude: numberFromEnv('GEO_LNG', 67.01),
    },
    timezone: process.env.TIMEZONE?.trim() || 'Asia/Karachi',
    schedule: loadSchedule(),
    dryRun: process.env.DRY_RUN === '1' || argv.includes('--dry-run'),
    debug: argv.includes('--debug'),
  };
}

/** Day of week in the configured timezone: 0 = Sunday .. 6 = Saturday. */
export function weekdayInTimezone(timezone: string, now: Date): number {
  const label = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(
    now,
  );
  const index = DAY_NAMES.indexOf(label.toLowerCase() as (typeof DAY_NAMES)[number]);
  if (index === -1) {
    throw new Error(`Could not resolve weekday for timezone "${timezone}".`);
  }
  return index;
}

export function isWorkingDay(config: AppConfig, now: Date): boolean {
  return config.schedule.workDays.includes(weekdayInTimezone(config.timezone, now));
}
