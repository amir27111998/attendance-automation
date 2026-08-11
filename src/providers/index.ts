import { ZenHrProvider } from './zenhr/zenhr.js';
import type { AttendanceProvider, ProviderFactory } from './types.js';

/**
 * Register a new platform by adding one entry here and one directory alongside
 * zenhr/. Nothing else in the codebase needs to change.
 */
const REGISTRY: Readonly<Record<string, ProviderFactory>> = {
  zenhr: (baseUrl) => new ZenHrProvider(baseUrl),
};

export function availableProviders(): string[] {
  return Object.keys(REGISTRY);
}

export function createProvider(name: string, baseUrl: string | undefined): AttendanceProvider {
  const factory = REGISTRY[name.toLowerCase()];
  if (!factory) {
    throw new Error(
      `Unknown provider "${name}". Available: ${availableProviders().join(', ')}. ` +
        'Set PROVIDER in .env.',
    );
  }
  return factory(baseUrl);
}

export type { AttendanceProvider, ProviderFactory } from './types.js';
