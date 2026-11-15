import type { ESLint } from 'eslint';
import { noZeroFallback } from './no-zero-fallback.ts';

/** Project ESLint rules (plugin prefix `betpromo`). */
const plugin: ESLint.Plugin = {
  meta: { name: 'eslint-plugin-betpromo' },
  rules: { 'no-zero-fallback': noZeroFallback },
};

export default plugin;
