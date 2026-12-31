import { useMutation } from '@tanstack/react-query';
import MK from './i18n';
import { isRefusal, queries } from './server';
import { toast } from './toast';

/** An error in the person's language. */
export const messageOf = (err: Error): string =>
  MK.t(isRefusal(err) ? err.message : 'Cannot reach the server. Try again.');

/**
 * One change on the server. When it is done, everything on the screen is loaded again, and only
 * then does the promise end: a change can show in more places than the one it was made in. A
 * refusal loads too, because it often means that the screen was out of date.
 *
 * `quiet` is for a form that shows the error itself.
 */
export function useSave<Args, Result>(change: (args: Args) => Promise<Result>, { quiet = false } = {}) {
  return useMutation({
    mutationFn: change,
    onSuccess: () => queries.invalidateQueries(),
    onError: async (err: Error) => {
      if (!quiet) toast(messageOf(err));
      if (isRefusal(err)) await queries.invalidateQueries();
    },
  });
}
