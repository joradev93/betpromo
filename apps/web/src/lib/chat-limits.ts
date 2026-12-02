/**
 * Chat limits shared by the browser and the server: the chat input stops at this length and the
 * chat route and store refuse anything longer. A plain constant, so the client imports no server
 * module to read it.
 */

/** The longest chat message accepted, in characters. */
export const MAX_MESSAGE_LENGTH = 2000;
