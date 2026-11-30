// A segment's state as one of Bob's drawn status shapes (DD-042), as Linear draws an issue's state:
//
//   open       a `ring` with no fill, in the meta grey: the hours are still the user's to change.
//   committed  a `ring` three quarters full, in green: handed in and waiting for an admin, as
//              Linear's "In review".
//   locked     the `done` disc with its cut-out check, in the accent: an admin approved it.
//
// Week's and Review's segment chips both draw it, so each state has one shape across the app.
import type { StatusShape } from '@terjeballestad/bob';

export interface SegmentStatus {
  shape: StatusShape;
  progress?: number;
  /** Set only where the shape's own colour is not the state's: Bob draws a ring in the meta grey. */
  color?: string;
}

export function segmentStatus(seg: { committed: boolean; locked: boolean }): SegmentStatus {
  if (seg.locked) return { shape: 'done' };
  if (seg.committed) return { shape: 'ring', progress: 0.75, color: 'var(--bg-green)' };
  return { shape: 'ring', progress: 0 };
}
