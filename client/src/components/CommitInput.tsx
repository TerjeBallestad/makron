import React from 'react';
import { Input } from '@terjeballestad/bob';
import { isRefusal } from '../server';

interface CommitInputProps {
  /** The stored value. */
  value: string;
  /** Saves. The promise ends when the new stored value has arrived. */
  onCommit: (next: string) => Promise<unknown>;
  label: string;
  className?: string;
  placeholder?: string;
}

/**
 * A field that saves when the person leaves it or presses Enter, not on each key. Escape, or an
 * empty field, goes back to the stored value.
 *
 * What was typed shows until the save has an answer, and then the stored value shows, whatever it
 * is: a refused name must not stay on the screen as if it was saved. Only when the server was not
 * reached does the text stay, to be saved by leaving the field again.
 */
export function CommitInput({ value, onCommit, label, className, placeholder }: CommitInputProps) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const cancelled = React.useRef(false);
  const commit = async () => {
    const next = draft?.trim();
    if (cancelled.current || !next || next === value) {
      cancelled.current = false;
      setDraft(null);
      return;
    }
    // Somebody who typed on during the save keeps what they typed.
    const done = () => setDraft((now) => (now === draft ? null : now));
    try {
      await onCommit(next);
      done();
    } catch (err) {
      if (isRefusal(err)) done();
    }
  };
  return (
    <Input
      aria-label={label}
      value={draft ?? value}
      placeholder={placeholder}
      className={className}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        cancelled.current = e.key === 'Escape';
        e.currentTarget.blur();
      }}
    />
  );
}
