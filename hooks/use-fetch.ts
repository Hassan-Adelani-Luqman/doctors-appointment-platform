import { useState } from "react";
import { toast } from "sonner";
import type { ActionFailure } from "@/lib/action-result";

/** What an action resolves to when it succeeds. */
type Success<R> = Exclude<R, ActionFailure>;

const isFailure = (value: unknown): value is ActionFailure =>
  typeof value === "object" &&
  value !== null &&
  (value as { success?: unknown }).success === false;

/**
 * Calls a server action and tracks its loading / data / error state.
 *
 * Mutating server actions return `{ success: false, error }` instead of
 * throwing (Next.js hides thrown messages in production), so such results are
 * treated as errors: the message is shown in a toast and `data` is left as is.
 *
 * `fn` resolves to the action's result when it succeeded and to undefined
 * when it failed, so callers can react right after awaiting it.
 */
export default function useFetch<Args extends unknown[], R>(
  cb: (...args: Args) => Promise<R>
) {
  const [data, setData] = useState<Success<R> | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const fn = async (...args: Args): Promise<Success<R> | undefined> => {
    setLoading(true);
    setError(null);

    try {
      const response = await cb(...args);

      if (isFailure(response)) {
        const actionError = new Error(
          response.error || "Something went wrong. Please try again."
        );
        setError(actionError);
        toast.error(actionError.message);
        return undefined;
      }

      const result = response as Success<R>;
      setData(result);
      setError(null);
      return result;
    } catch (caught) {
      const failure = caught instanceof Error ? caught : new Error(String(caught));
      setError(failure);
      toast.error(failure.message);
      return undefined;
    } finally {
      setLoading(false);
    }
  };

  return { data, loading, error, fn, setData };
}
