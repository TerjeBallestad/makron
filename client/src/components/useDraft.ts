import React from 'react';
import { isRefusal } from '../server';

/**
 * The text of a field that is saved when the person leaves it, not on each key.
 *
 * What was typed shows until the save has an answer, and then the stored value shows, whatever it
 * is: a refused name must not stay on the screen as if it was saved. Only when the server was not
 * reached does the text stay, to be saved by leaving the field again.
 */
export function useDraft(stored: string, save: (text: string) => Promise<unknown>) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const saving = React.useRef<string | null>(null);
  return {
    text: draft ?? stored,
    changed: draft !== null && draft !== stored,
    type: (text: string) => setDraft(text),
    /** Back to the stored value. */
    drop: () => setDraft(null),
    commit: async () => {
      if (draft === null || draft === saving.current) return;
      if (draft === stored) return setDraft(null);
      // Somebody who typed on during the save keeps what they typed.
      const done = () => setDraft((now) => (now === draft ? null : now));
      saving.current = draft;
      try {
        await save(draft);
        done();
      } catch (err) {
        if (isRefusal(err)) done();
      }
      if (saving.current === draft) saving.current = null;
    },
  };
}
