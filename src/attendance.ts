import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ROOT, isWorkingDay, loadConfig, parseAction } from './config.js';
import { captureArtifacts } from './page-helpers.js';
import { writeWideEvent } from './logger.js';
import { createProvider } from './providers/index.js';
import type { AttendanceProvider } from './providers/index.js';
import type { Action, AppConfig, ClockAction, DayStatus, Outcome, RunContext } from './types.js';

const STATE_DIR = resolve(PROJECT_ROOT, 'state');

function sessionFileFor(provider: string): string {
  return resolve(STATE_DIR, `${provider}.session.json`);
}

async function openBrowser(
  config: AppConfig,
  sessionFile: string,
): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
  const browser = await chromium.launch({
    headless: !config.debug,
    slowMo: config.debug ? 250 : 0,
  });

  const context = await browser.newContext({
    storageState: existsSync(sessionFile) ? sessionFile : undefined,
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    timezoneId: config.timezone,
    geolocation: config.geo,
    permissions: ['geolocation'],
  });
  context.setDefaultTimeout(30_000);

  return { browser, context, page: await context.newPage() };
}

function decideSkip(action: ClockAction, status: DayStatus): Outcome | null {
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

async function runStatus(
  page: Page,
  provider: AttendanceProvider,
  ctx: RunContext,
): Promise<Outcome> {
  const status = await provider.readDayStatus(page, ctx);
  const artifact = await captureArtifacts(page, `${provider.name}-status`);

  process.stdout.write(`\n--- ${provider.name} day status ---\n`);
  process.stdout.write(`${JSON.stringify({ ...status, rawWidgetText: undefined }, null, 2)}\n`);
  process.stdout.write(`\n--- scraped text ---\n${status.rawWidgetText}\n--- end ---\n`);
  process.stdout.write(`\nSnapshot: ${artifact}\n\n`);

  return { kind: 'done', recordedTime: status.clockInTime };
}

async function run(action: Action, config: AppConfig): Promise<Outcome> {
  const provider = createProvider(config.provider, config.baseUrl);
  const ctx: RunContext = {
    config,
    debug: (message) => {
      if (config.debug) process.stdout.write(`[debug] ${message}\n`);
    },
  };

  if (action !== 'status' && !isWorkingDay(config, new Date())) {
    return { kind: 'skipped', reason: 'non-working-day' };
  }

  mkdirSync(STATE_DIR, { recursive: true });
  const sessionFile = sessionFileFor(provider.name);
  const { browser, context, page } = await openBrowser(config, sessionFile);

  try {
    await provider.prepareContext?.(context, ctx);
    await provider.login(page, config.credentials, ctx);
    await context.storageState({ path: sessionFile });

    if (action === 'status') {
      return await runStatus(page, provider, ctx);
    }

    const status = await provider.readDayStatus(page, ctx);
    ctx.debug(`Day status: ${JSON.stringify({ ...status, rawWidgetText: undefined })}`);

    const skip = decideSkip(action, status);
    if (skip) return skip;

    if (config.dryRun) {
      return { kind: 'skipped', reason: 'dry-run' };
    }

    return { kind: 'done', recordedTime: await provider.performAction(page, action, ctx) };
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
  let providerName = process.env.PROVIDER?.trim() || 'unknown';

  try {
    action = parseAction(argv);
    const config = loadConfig(argv);
    providerName = config.provider;
    const outcome = await run(action, config);

    writeWideEvent({
      timestamp: new Date().toISOString(),
      provider: providerName,
      action,
      outcome: describe(outcome),
      recordedTime: outcome.kind === 'done' ? outcome.recordedTime : null,
      detail: outcome.kind === 'skipped' ? outcome.detail : undefined,
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    writeWideEvent({
      timestamp: new Date().toISOString(),
      provider: providerName,
      action,
      outcome: 'error',
      detail: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startedAt,
    });
    process.exitCode = 1;
  }
}

await main();
