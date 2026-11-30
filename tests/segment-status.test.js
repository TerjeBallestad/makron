// DD-042: a segment's state is one of Bob's drawn status shapes (client/src/segmentStatus.ts).
// Week and Review both draw it, so this mapping is the one place that says which shape a state
// takes. The browser rung (tests-browser/icons-and-shapes.test.js) sees the shapes on screen.
//
// ## Verified red-green: 2026-12-01 — with the `locked` line removed, a locked segment fell through
//   to the committed ring and the 'locked' case failed.
import { describe, it, expect } from 'vitest';
import { segmentStatus } from '../client/src/segmentStatus.ts';

describe('segment status shapes', () => {
  it('open is an empty ring in the meta grey', () => {
    expect(segmentStatus({ committed: false, locked: false })).toEqual({ shape: 'ring', progress: 0 });
  });
  it('committed is a ring three quarters full, in green', () => {
    expect(segmentStatus({ committed: true, locked: false })).toEqual({
      shape: 'ring',
      progress: 0.75,
      color: 'var(--bg-green)',
    });
  });
  it('locked is the done mark, in the accent Bob gives it', () => {
    // A locked segment is also committed: the lock wins.
    expect(segmentStatus({ committed: true, locked: true })).toEqual({ shape: 'done' });
  });
});
