import React from 'react';

/** The page's title. The running timer and today's hours come with the Today screen (SB-198). */
export function TopBar({ title }: { title: string }) {
  return (
    // BOB GAP: Bob's --topbar-h token has no Tailwind class, so the height reads the token.
    <header className="flex h-(--topbar-h) shrink-0 items-center gap-3 border-b border-subtle px-5">
      <span className="text-heading text-primary">{title}</span>
    </header>
  );
}
