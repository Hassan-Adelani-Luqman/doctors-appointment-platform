import { useState } from "react";
import { toast } from "sonner";

/**
 * Calls a server action and tracks its loading / data / error state.
 *
 * Mutating server actions return `{ success: false, error }` instead of
 * throwing (Next.js hides thrown messages in production), so such results are
 * treated as errors: the message is shown in a toast and `data` is left as is.
 */
const useFetch = (cb) => {
  const [data, setData] = useState(undefined);
  const [loading, setLoading] = useState(null);
  const [error, setError] = useState(null);

  const fn = async (...args) => {
    setLoading(true);
    setError(null);

    try {
      const response = await cb(...args);

      if (response?.success === false) {
        const actionError = new Error(
          response.error || "Something went wrong. Please try again."
        );
        setError(actionError);
        toast.error(actionError.message);
      } else {
        setData(response);
        setError(null);
      }
    } catch (error) {
      setError(error);
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  return { data, loading, error, fn, setData };
};

export default useFetch;
