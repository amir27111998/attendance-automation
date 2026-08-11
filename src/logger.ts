import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ROOT } from './config.js';
import type { LogEntry } from './types.js';

const LOG_DIR = resolve(PROJECT_ROOT, 'logs');
const LOG_FILE = resolve(LOG_DIR, 'attendance.log');

/**
 * One wide event per run: everything needed to diagnose a day's outcome lands on
 * a single line, so tailing the log answers "what happened at 9:30" directly.
 */
export function writeWideEvent(entry: LogEntry): void {
  mkdirSync(LOG_DIR, { recursive: true });
  const line = JSON.stringify(entry);
  appendFileSync(LOG_FILE, `${line}\n`, 'utf8');
  process.stdout.write(`${line}\n`);
}

export function debugLog(enabled: boolean, message: string): void {
  if (enabled) {
    process.stdout.write(`[debug] ${message}\n`);
  }
}
