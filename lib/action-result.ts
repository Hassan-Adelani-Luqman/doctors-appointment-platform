/**
 * Shared error handling for server actions.
 *
 * Next.js replaces the message of any error thrown from a server action with a
 * generic one in production builds, so actions called from the client must
 * return their errors instead of throwing them.
 *
 * Throw an ActionError for expected, user-facing failures ("Insufficient
 * credits"); its message is shown to the user. Anything else is treated as
 * unexpected: it is logged and the user sees only the generic fallback, so
 * internal details (e.g. database errors) never leak.
 */

/** What a server action returns when it fails. */
export type ActionFailure = { success: false; error: string };

export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionError";
  }
}

/** Convert an error caught in a server action into a result object. */
export function actionError(error: unknown, fallbackMessage: string): ActionFailure {
  if (error instanceof ActionError) {
    return { success: false, error: error.message };
  }

  console.error(`${fallbackMessage}:`, error);
  return { success: false, error: fallbackMessage };
}

/**
 * Read a text field from FormData: trimmed, or "" if missing or not a string
 * (FormData values can also be File objects).
 */
export function formString(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** The message of an unknown thrown value, for logs and internal errors. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
