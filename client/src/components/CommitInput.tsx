import React from 'react';
import { Input } from '@terjeballestad/bob';
import { useDraft } from './useDraft';

interface CommitInputProps {
  /** The stored value. */
  value: string;
  /** Saves. The promise ends when the new stored value has arrived. */
  onCommit: (next: string) => Promise<unknown>;
  label: string;
  className?: string;
  placeholder?: string;
  /** An empty field is a value too, and is saved. */
  optional?: boolean;
}

/** A field that saves when the person leaves it or presses Enter. Escape goes back to the
 *  stored value, and so does an empty field that is not optional. */
export function CommitInput({ value, onCommit, label, className, placeholder, optional = false }: CommitInputProps) {
  const draft = useDraft(value, (text) => onCommit(text.trim()));
  const cancelled = React.useRef(false);
  return (
    <Input
      aria-label={label}
      value={draft.text}
      placeholder={placeholder}
      className={className}
      onChange={(e) => draft.type(e.target.value)}
      onBlur={() => {
        const text = draft.text.trim();
        if (cancelled.current || (!text && !optional) || text === value) draft.drop();
        else void draft.commit();
        cancelled.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        cancelled.current = e.key === 'Escape';
        e.currentTarget.blur();
      }}
    />
  );
}
