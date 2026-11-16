# Extension key

`apps/extension/manifest.json` pins a **development** public key (`key`). It fixes the extension
id (`cdojlkamdiiglgiphkdcfdepddabhcgi`) for unpacked installs, so the web app can ping the
extension (`apps/web/src/lib/extension-id.ts`, checked by `src/identity.unit.test.ts`).

The matching private key was not kept: an unpacked install does not need it.

The production signing key is a human task under gate G8 (`docs/distribution.md`, "Open items for
a human"). When it exists, replace `key` with its public part and update the id in the web app.
Never commit a private key.
