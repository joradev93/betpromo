/**
 * Confirms the Playwright browser this repo needs is already installed,
 * so nothing is ever downloaded. Exits non-zero with instructions otherwise.
 */
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';

const executable = chromium.executablePath();

if (!existsSync(executable)) {
  console.error(`Chromium for this Playwright version is not installed: ${executable}`);
  console.error(
    'Point PLAYWRIGHT_BROWSERS_PATH at an existing install, or align the pinned @playwright/test version with the installed browser revision.',
  );
  process.exit(1);
}

console.log(`Playwright chromium present: ${executable}`);
