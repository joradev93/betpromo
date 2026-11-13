/**
 * Vitest setup file for the corpus project. Corpus tests run offline (AGENTS.md test policy):
 * a corpus test that reaches a real site is a probe, not a test. Every outbound path is
 * replaced with a function that throws.
 */
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';

const MESSAGE = 'network is disabled in corpus tests';

function refuse(): never {
  throw new Error(MESSAGE);
}

const rejectAsync = (): Promise<never> => Promise.reject(new Error(MESSAGE));

/** Replace methods without fighting their overloaded type signatures. */
function disable(target: object, keys: readonly string[], replacement: () => unknown): void {
  for (const key of keys) {
    Object.defineProperty(target, key, { value: replacement, writable: true, configurable: true });
  }
}

disable(globalThis, ['fetch'], rejectAsync);
disable(net, ['connect', 'createConnection'], refuse);
disable(net.Socket.prototype, ['connect'], refuse);
disable(dns, ['lookup', 'resolve', 'resolve4', 'resolve6'], refuse);
disable(dns.promises, ['lookup', 'resolve', 'resolve4', 'resolve6'], rejectAsync);

// Make named ESM imports (`import { connect } from 'node:net'`) see the replacements too.
syncBuiltinESMExports();
