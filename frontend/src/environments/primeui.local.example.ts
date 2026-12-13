/**
 * Template for local-only PrimeUI Community License configuration.
 *
 * Setup:
 * 1. Copy this file to `src/environments/primeui.local.ts` (gitignored by `src/environments/*.local.ts`).
 * 2. Paste your free PrimeUI Community License key into `license`.
 * 3. Run `npm run start:licensed` (or `npx ng serve --configuration=development,local-license`).
 *
 * NEVER commit `primeui.local.ts` or any real license key to Git.
 */
export const PRIMEUI_CONFIG: { readonly license: string } = {
  license: '',
};
