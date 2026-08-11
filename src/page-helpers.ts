import type { Locator, Page } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ROOT } from './config.js';

/** Returns the first candidate selector that resolves to a visible element. */
export async function findVisible(
  page: Page,
  candidates: readonly string[],
  timeoutMs = 5_000,
): Promise<Locator | null> {
  const deadline = Date.now() + timeoutMs;
  do {
    for (const selector of candidates) {
      const locator = page.locator(selector).first();
      if (await locator.isVisible().catch(() => false)) {
        return locator;
      }
    }
    await page.waitForTimeout(250);
  } while (Date.now() < deadline);
  return null;
}

export async function textOf(page: Page, candidates: readonly string[]): Promise<string | null> {
  const locator = await findVisible(page, candidates, 1_500);
  if (!locator) return null;
  const text = await locator.innerText().catch(() => null);
  return text?.trim() || null;
}

export function matchesAny(text: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

/**
 * True when the first matching candidate exists and is disabled. A missing
 * element returns false so callers can distinguish "not actionable" from
 * "not present" via findVisible.
 */
export async function isDisabled(page: Page, candidates: readonly string[]): Promise<boolean> {
  for (const selector of candidates) {
    const locator = page.locator(selector).first();
    if ((await locator.count().catch(() => 0)) === 0) continue;
    return await locator.isDisabled().catch(() => false);
  }
  return false;
}

export async function captureArtifacts(page: Page, label: string): Promise<string> {
  const dir = resolve(PROJECT_ROOT, 'screenshots');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = resolve(dir, `${label}-${stamp}`);

  await page.screenshot({ path: `${base}.png`, fullPage: true }).catch(() => undefined);
  const html = await page.content().catch(() => '');
  if (html) {
    writeFileSync(`${base}.html`, html, 'utf8');
  }
  return `${base}.png`;
}
