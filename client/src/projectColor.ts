// A project's colour: a Bob scale step as the CSS variable that StatusDot and ProgressBar take, and
// the Tailwind class that reads it (DD-037). The class names are written out in full so that
// Tailwind's build finds them.
const PALETTE = [
  ['var(--indigo-9)', 'text-indigo-9'],
  ['var(--blue-9)', 'text-blue-9'],
  ['var(--green-9)', 'text-green-9'],
  ['var(--orange-9)', 'text-orange-9'],
  ['var(--purple-9)', 'text-purple-9'],
  ['var(--yellow-9)', 'text-yellow-9'],
  ['var(--gold-9)', 'text-gold-9'],
];
// The grey of no known project: gray-8 equals --text-muted in Bob 2.0 and must follow it.
const NONE = ['var(--gray-8)', 'text-gray-8'];

// A project's id tells when it was made, so in that order a new project does not change the colour
// of the others.
const step = (projects: { id: string }[], id: string): string[] => {
  const at = projects
    .map((project) => project.id)
    .sort()
    .indexOf(id);
  return at < 0 ? NONE : PALETTE[at % PALETTE.length];
};

export const projectColor = (projects: { id: string }[], id: string): string => step(projects, id)[0];

/** The same as a text colour class. */
export const projectClass = (projects: { id: string }[], id: string): string => step(projects, id)[1];
