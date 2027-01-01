import MK from '../../shared/core.js';
import type { Catalog, ProjectColorStep } from '../../shared/types';

// DD-037: a project's colour is a class from a fixed list, not an inline style. MK.projColor
// picks the palette step (a CSS variable, as Bob's StatusDot and ProgressBar take it); this maps
// each step to the Tailwind class that reads it. The class names are written out in full so that
// Tailwind's build finds them. The Record over ProjectColorStep makes a missing step a type error;
// tests/project-color.test.js checks that MK.projColor returns only these steps.
export const PROJECT_TEXT: Record<ProjectColorStep, string> = {
  'var(--indigo-9)': 'text-indigo-9',
  'var(--blue-9)': 'text-blue-9',
  'var(--green-9)': 'text-green-9',
  'var(--orange-9)': 'text-orange-9',
  'var(--purple-9)': 'text-purple-9',
  'var(--yellow-9)': 'text-yellow-9',
  'var(--gold-9)': 'text-gold-9',
  // The no-project grey: gray-8 equals --text-muted in Bob 2.0 and must follow it if that changes.
  'var(--gray-8)': 'text-gray-8',
};

/** The text colour class of a project's code, as MK.projColor colours it. */
export const projectText = (state: Catalog, code: string | null): string => PROJECT_TEXT[MK.projColor(state, code)];

/** The colour of one of the .NET server's projects. A project's id tells when it was made, so in
 *  that order a new project does not change the colour of the others. */
export const projectColor = (projects: { id: string }[], id: string): ProjectColorStep => {
  const catalog = { projects: projects.map((project) => ({ code: project.id })) };
  catalog.projects.sort((a, b) => (a.code < b.code ? -1 : 1));
  return MK.projColor(catalog as Catalog, id);
};

/** The same as a text colour class. */
export const projectClass = (projects: { id: string }[], id: string): string =>
  PROJECT_TEXT[projectColor(projects, id)];
