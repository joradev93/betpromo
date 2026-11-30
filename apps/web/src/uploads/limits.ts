// Upload limits, in one module with no imports so `next.config.ts` and client code can read them.
// Owner decision 2026-11-30: 5 MB per file, at most 5 files (was 20 MB and 10).
export const MAX_UPLOAD_MB = 5;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const MAX_UPLOAD_FILES = 5;
/** Room for the multipart envelope around a file of the maximum size. */
export const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024;
/** The refusal text for a file over the size limit. */
export const TOO_LARGE_MESSAGE = `This file is larger than ${String(MAX_UPLOAD_MB)} MB.`;
