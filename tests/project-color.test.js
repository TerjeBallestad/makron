// A project's colour and its text class (client/src/projectColor.ts, DD-037). A step whose class
// reads another variable would draw the code and the dot of one project in two colours.
import { describe, it, expect } from 'vitest';
import { projectClass, projectColor } from '../client/src/projectColor.ts';

const projects = Array.from({ length: 9 }, (_, i) => ({ id: 'p' + i }));

describe('project colours', () => {
  it('the text class reads the same step as the colour, also for an unknown project', () => {
    for (const id of [...projects.map((project) => project.id), 'nope'])
      expect(projectColor(projects, id)).toBe(`var(--${projectClass(projects, id).replace('text-', '')})`);
    expect(projectClass(projects, 'nope')).toBe('text-gray-8');
  });
  it('seven colours, then again from the first', () => {
    const classes = projects.map(({ id }) => projectClass(projects, id));
    expect(new Set(classes).size).toBe(7);
    expect(classes[7]).toBe(classes[0]);
  });
  it('a project keeps its colour when a later one is added, in whatever order the list comes', () => {
    const before = projectClass(projects.slice(0, 3), 'p1');
    expect(projectClass([...projects].reverse(), 'p1')).toBe(before);
  });
});
