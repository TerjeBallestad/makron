// A segment's state, and the shape that shows it (client/src/segmentStatus.ts, DD-042). Week and
// Review both draw it. tests-browser/every-view.test.js sees the shapes on screen.
import { describe, it, expect } from 'vitest';
import { segmentRange, segmentStatus, stateOf } from '../client/src/segmentStatus.ts';

const AT = '2026-12-01T10:00:00Z';

describe('segment status', () => {
  it('the state: an approval wins over the submit under it, and needs none', () => {
    expect(stateOf({ submittedAt: null, approvedAt: null })).toBe('open');
    expect(stateOf({ submittedAt: AT, approvedAt: null })).toBe('submitted');
    expect(stateOf({ submittedAt: AT, approvedAt: AT })).toBe('approved');
    expect(stateOf({ submittedAt: null, approvedAt: AT })).toBe('approved');
  });
  it('open is an empty ring, submitted a green ring three quarters full, approved the done mark', () => {
    expect(segmentStatus('open')).toEqual({ shape: 'ring', progress: 0 });
    expect(segmentStatus('submitted')).toEqual({ shape: 'ring', progress: 0.75, color: 'var(--bg-green)' });
    expect(segmentStatus('approved')).toEqual({ shape: 'done' });
  });
  it('the days: a range, or a single day', () => {
    expect(segmentRange({ start: '2026-12-28', end: '2026-12-31' })).toBe('28–31 Dec');
    expect(segmentRange({ start: '2026-02-01', end: '2026-02-01' })).toBe('1 Feb');
  });
});
