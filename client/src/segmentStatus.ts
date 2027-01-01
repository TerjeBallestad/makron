// A segment's state, and how Week and Review both draw it, so each state looks the same across the app.
// Its shape is one of Bob's status shapes (DD-042), as Linear draws an issue's state:
//
//   open       a `ring` with no fill, in the meta grey: the hours are still the person's to change.
//   submitted  a `ring` three quarters full, in green: handed in and waiting for an admin, as
//              Linear's "In review".
//   approved   the `done` disc with its cut-out check, in the accent: an admin approved it.
import type { StatusShape } from '@terjeballestad/bob';
import MK from './i18n';
import type { Segment } from './server';

export type SegmentState = 'open' | 'submitted' | 'approved';

export const stateOf = ({ submittedAt, approvedAt }: Pick<Segment, 'submittedAt' | 'approvedAt'>): SegmentState =>
  approvedAt ? 'approved' : submittedAt ? 'submitted' : 'open';

export interface SegmentStatus {
  shape: StatusShape;
  progress?: number;
  /** Set only where the shape's own colour is not the state's: Bob draws a ring in the meta grey. */
  color?: string;
}

const STATUS: Record<SegmentState, SegmentStatus> = {
  open: { shape: 'ring', progress: 0 },
  submitted: { shape: 'ring', progress: 0.75, color: 'var(--bg-green)' },
  approved: { shape: 'done' },
};
export const segmentStatus = (state: SegmentState) => STATUS[state];

/** The Chip's tone. */
export const SEGMENT_TONE = { open: 'neutral', submitted: 'green', approved: 'accent' } as const;
/** The border is see-through green or indigo over what is under it (DD-038). */
export const SEGMENT_BORDER: Record<SegmentState, string> = {
  open: 'border-subtle',
  submitted: 'border-green-9/40',
  approved: 'border-indigo-9/45',
};

/** "28–31 Dec". A segment lives inside one month, and can be a single day. */
export function segmentRange({ start, end }: Pick<Segment, 'start' | 'end'>): string {
  const [first, last] = [start, end].map((date) => Number(date.slice(8)));
  const month = MK.fmtMonth(start.slice(0, 7)).split(' ')[0];
  return (first === last ? first : first + '–' + last) + ' ' + month;
}
