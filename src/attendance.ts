import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ROOT, isWeekend, loadConfig, parseAction } from './config.js';
import { captureArtifacts } from './page-helpers.js';
import { debugLog, writeWideEvent } from './logger.js';
import { login, pressClockButton, readDayStatus } from './zenhr.js';
import type { Action, AppConfig, DayStatus, Outcome } from './types.js';

const STATE_DIR = resolve(PROJECT_ROOT, 'state');
const STATE_FILE = resolve(STATE_DIR, 'storageState.json');

async function openBrowser(config: AppConfig): Promise<{
  browser: Browser;
  context: BrowserContext;
  page: Page;
}> {
  const browser = await chromium.launch({
    headless: !config.debug,
    slowMo: config.debug ? 250 : 0,
  });

  const context = await browser.newContext({
    storageState: existsSync(STATE_FILE) ? STATE_FILE : undefined,
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    timezoneId: config.timezone,
    geolocation: config.geo,
    permissions: ['geolocation'],
  });
  context.setDefaultTimeout(30_000);

  return { browser, context, page: await context.newPage() };
}

function decideSkip(action: Action, status: DayStatus): Outcome | null {
  if (status.isHoliday) {
    return { kind: 'skipped', reason: 'holiday' };
  }
  if (status.isOnLeave) {
    return { kind: 'skipped', reason: 'on-leave' };
  }
  if (action === 'clockin' && status.clockInTime) {
    return { kind: 'skipped', reason: 'already-clocked-in', detail: status.clockInTime };
  }
  if (action === 'clockout' && status.clockOutTime) {
    return { kind: 'skipped', reason: 'already-clocked-out', detail: status.clockOutTime };
  }
  if (action === 'clockout' && !status.clockInTime) {
    return { kind: 'skipped', reason: 'not-clocked-in' };
  }
  return null;
}

async function run(action: Action, config: AppConfig): Promise<Outcome> {
  if (action !== 'status' && isWeekend(config.timezone, new Date())) {
    return { kind: 'skipped', reason: 'weekend' };
  }

  mkdirSync(STATE_DIR, { recursive: true });
  const { browser, context, page } = await openBrowser(config);

  try {
    await login(page, config);
    await context.storageState({ path: STATE_FILE });

    const status = await readDayStatus(page, config);
    debugLog(config.debug, `Day status: ${JSON.stringify({ ...status, rawWidgetText: undefined })}`);

    if (action === 'status') {
      const artifact = await captureArtifacts(page, 'status');
      debugLog(config.debug, `Dashboard snapshot written to ${artifact}`);
      process.stdout.write(`\n--- widget text ---\n${status.rawWidgetText}\n--- end ---\n\n`);
      return { kind: 'done', recordedTime: status.clockInTime };
    }

    const skip = decideSkip(action, status);
    if (skip) return skip;

    if (config.dryRun) {
      return { kind: 'skipped', reason: 'dry-run' };
    }

    const recordedTime = await pressClockButton(page, config, action);
    return { kind: 'done', recordedTime };
  } finally {
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}

function describe(outcome: Outcome): string {
  switch (outcome.kind) {
    case 'done':
      return 'done';
    case 'skipped':
      return `skipped:${outcome.reason}`;
    case 'error':
      return 'error';
  }
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  const argv = process.argv.slice(2);
  let action: Action = 'status';

  try {
    action = parseAction(argv);
    const config = loadConfig(argv);
    const outcome = await run(action, config);

    writeWideEvent({
      timestamp: new Date().toISOString(),
      action,
      outcome: describe(outcome),
      recordedTime: outcome.kind === 'done' ? outcome.recordedTime : null,
      detail: outcome.kind === 'skipped' ? outcome.detail : undefined,
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    writeWideEvent({
      timestamp: new Date().toISOString(),
      action,
      outcome: 'error',
      detail: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startedAt,
    });
    process.exitCode = 1;
  }
}

await main();
