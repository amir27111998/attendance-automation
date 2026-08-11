import { config as loadEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Action, AppConfig } from './types.js';

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const VALID_ACTIONS: readonly Action[] = ['clockin', 'clockout', 'status'];

export function parseAction(argv: readonly string[]): Action {
  const raw = argv.find((arg) => !arg.startsWith('--'));
  if (!raw || !VALID_ACTIONS.includes(raw as Action)) {
    throw new Error(`Usage: tsx src/attendance.ts <${VALID_ACTIONS.join('|')}> [--debug] [--dry-run]`);
  }
  return raw as Action;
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

export function loadConfig(argv: readonly string[]): AppConfig {
  loadEnv({ path: resolve(PROJECT_ROOT, '.env'), quiet: true });

  return {
    email: requireEnv('ZENHR_EMAIL'),
    password: requireEnv('ZENHR_PASSWORD'),
    baseUrl: (process.env.ZENHR_BASE_URL?.trim() || 'https://app.zenhr.com').replace(/\/$/, ''),
    geo: {
      latitude: numberFromEnv('GEO_LAT', 31.5204),
      longitude: numberFromEnv('GEO_LNG', 74.3587),
    },
    timezone: process.env.TIMEZONE?.trim() || 'Asia/Karachi',
    dryRun: process.env.DRY_RUN === '1' || argv.includes('--dry-run'),
    debug: argv.includes('--debug'),
  };
}

/** Day of week in the configured timezone: 0 = Sunday .. 6 = Saturday. */
export function weekdayInTimezone(timezone: string, now: Date): number {
  const label = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
  const index = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(label);
  if (index === -1) {
    throw new Error(`Could not resolve weekday for timezone "${timezone}".`);
  }
  return index;
}

export function isWeekend(timezone: string, now: Date): boolean {
  const day = weekdayInTimezone(timezone, now);
  return day === 0 || day === 6;
}
