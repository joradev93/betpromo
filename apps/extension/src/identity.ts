/** Chrome's extension id for a pinned public key: sha256 of the DER key, 32 hex digits as a-p. */
import { createHash } from 'node:crypto';

export function extensionIdOf(publicKeyBase64: string): string {
  const hex = createHash('sha256').update(Buffer.from(publicKeyBase64, 'base64')).digest('hex');
  return [...hex.slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}
