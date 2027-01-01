// i18n — English (default) + Norwegian. Keys are the English strings.
// Overrides the date formatters on the shared MK singleton with language-aware ones.
import MK from '../../shared/core.js';

const NO: Record<string, string> = {
  Today: 'I dag',
  'This week': 'Denne uken',
  Reports: 'Rapporter',
  Invoice: 'Faktura',
  Settings: 'Innstillinger',
  Projects: 'Prosjekter',
  Tasks: 'Oppgaver',
  Clients: 'Kunder',
  General: 'Generelt',
  // The English side is server/src/index.js's FIRST_RUN_CLOSED VERBATIM, because the key IS the
  // English string: if you edit one, edit the other in the same commit or the Norwegian falls
  // through untranslated. (This used to cite the capability refusals above it as the same
  // discipline; SB-181 removed every one of them, so the rule is stated here instead.)
  'the first run is over: this install has already answered it':
    'førstegangsoppsettet er over: denne installasjonen har allerede svart på det',
  // DD-024 clause 3 / SB-159: the demo step. Opt-in, off by default, and the button says which of
  // the two things it is about to do (DD-018 ruling 5) — never `OK`, which would make a person
  // re-read the checkbox to find out what they just agreed to.
  'Start with something in it?': 'Starte med noe i den?',
  'Add a few example clients, projects and a week of logged hours, so the app has something in it while you look around. You can delete them.':
    'Legg inn et par eksempelkunder, prosjekter og en uke med førte timer, så appen har noe i seg mens du ser deg om. Du kan slette dem.',
  'Add the example hours and start': 'Legg inn eksempeltimene og start',
  'Start with an empty timesheet': 'Start med en tom timeliste',
  // DD-024 clause 2: the starting-password note on the login screen. The first run sits in front
  // of the login, so a person who finishes it meets a wall holding a credential nobody showed them.
  'This install still has its starting password. Sign in as':
    'Denne installasjonen har fortsatt startpassordet sitt. Logg inn som',
  'and change it under Settings → Password. This note disappears when you do.':
    'og bytt det under Innstillinger → Passord. Denne meldingen forsvinner når du gjør det.',
  time: 'tid',
  task: 'oppgave',
  note: 'notat',
  bill: 'fakt',
  hours: 'timer',
  h: 't',
  count: 'antall',
  sum: 'sum',
  billable: 'fakturerbart',
  week: 'uke',
  Week: 'Uke',
  today: 'i dag',
  stop: 'stopp',
  timer: 'tidtaker',
  removed: 'slettet',
  '+ add': '+ ny',
  'task…': 'oppgave…',
  'search or create task…': 'søk eller opprett oppgave…',
  'create task': 'opprett oppgave',
  'New task': 'Ny oppgave',
  'Task name *': 'Oppgavenavn *',
  Project: 'Prosjekt',
  cancel: 'avbryt',
  'Billable by default': 'Fakturerbart som standard',
  'e.g. Checkout flow': 'f.eks. Utsjekk-flyt',
  'no project': 'uten prosjekt',
  'no client': 'uten kunde',
  'unrecognized — try 12:00-13:00, 12:30→ or 1h30m': 'ukjent format — prøv 12:00-13:00, 12:30→ eller 1h30m',
  'Timer started': 'Tidtaker startet',
  'Timer stopped': 'Tidtaker stoppet',
  'Entry removed': 'Rad slettet',
  'Task created': 'Oppgave opprettet',
  'Task removed': 'Oppgave slettet',
  'Project created': 'Prosjekt opprettet',
  'Client removed': 'Kunde slettet',
  'time formats — ': 'tidsformater — ',
  range: 'intervall',
  'running timer': 'løpende tidtaker',
  'duration.': 'varighet.',
  'Overnight ranges roll to the next day. ': 'Intervaller over midnatt går til neste dag. ',
  adds: 'legger til',
  moves: 'flytter',
  'on empty deletes.': 'på tom rad sletter.',
  'by project': 'per prosjekt',
  'by client': 'per kunde',
  'this week': 'denne uken',
  'this month': 'denne måneden',
  all: 'alt',
  project: 'prosjekt',
  client: 'kunde',
  amount: 'beløp',
  total: 'totalt',
  date: 'dato',
  'Nothing tracked in this period.': 'Ingenting ført i denne perioden.',
  'Loading…': 'Laster…',
  'by person': 'per person',
  person: 'person',
  me: 'meg',
  team: 'team',
  'copy as markdown': 'kopier som markdown',
  ' in ': ' i ',
  'Project not found — it may have been removed.': 'Fant ikke prosjektet — det kan være slettet.',
  name: 'navn',
  rounding: 'avrunding',
  'default rate': 'standard timepris',
  code: 'kode',
  rate: 'timepris',
  'No clients yet.': 'Ingen kunder ennå.',
  'No tasks yet — create one from the time grid.': 'Ingen oppgaver ennå — opprett fra timelisten.',
  'New client': 'Ny kunde',
  'New project': 'Nytt prosjekt',
  'client rate': 'kundens pris',
  Currency: 'Valuta',
  Language: 'Språk',
  'rounding — billed time per entry is rounded up to this increment.':
    'avrunding — fakturert tid per rad rundes opp til dette intervallet.',
  'rate — overrides the client default. Empty falls back to the client rate.':
    'timepris — overstyrer kundens standard. Tom bruker kundens pris.',
  'entries link to a task; the task carries the project (and through it, client, rate and rounding).':
    'rader knyttes til en oppgave; oppgaven eier prosjektet (og dermed kunde, timepris og avrunding).',
  // Settings
  Restore: 'Gjenopprett',
  Archived: 'Arkivert',
  archived: 'arkivert',
  restored: 'gjenopprettet',
  'Client archived': 'Kunde arkivert',
  'Client restored': 'Kunde gjenopprettet',
  'Create client': 'Opprett kunde',
  'Create project': 'Opprett prosjekt',
  Code: 'Kode',
  People: 'Personer',
  Person: 'Person',
  Add: 'Legg til',
  Save: 'Lagre',
  From: 'Fra',
  from: 'fra',
  ended: 'avsluttet',
  'Rate from': 'Timepris fra',
  'New rate': 'Ny timepris',
  'Delete rate': 'Slett timepris',
  'Rate per hour': 'Timepris',
  'kr per hour': 'kr per time',
  'No rate: new hours are not billable.': 'Ingen timepris: nye timer er ikke fakturerbare.',
  'Take off the project': 'Ta av prosjektet',
  'Nobody is on this project yet.': 'Ingen er på prosjektet ennå.',
  'Somebody must be on a project to log hours on it.': 'Man må være på et prosjekt for å føre timer på det.',
  'A new rate counts from its date. Approved hours keep the rate they were approved with.':
    'En ny timepris gjelder fra datoen sin. Godkjente timer beholder timeprisen de ble godkjent med.',
  'Write the rate as a number, such as 1200': 'Skriv timeprisen som et tall, for eksempel 1200',
  Deactivate: 'Deaktiver',
  Activate: 'Aktiver',
  deactivated: 'deaktivert',
  'can no longer log in to this company and is taken off every project. The hours stay.':
    'kan ikke lenger logge inn i dette firmaet og tas av alle prosjekter. Timene blir værende.',
  'Somebody who already has a login keeps their own name and password: write only the email.':
    'En som allerede har innlogging, beholder navnet og passordet sitt: skriv bare e-posten.',
  'ended project': 'avsluttet prosjekt',
  'No tasks yet.': 'Ingen oppgaver ennå.',
  'A task is your own shortcut: a name and a project. Logging an hour copies both.':
    'En oppgave er din egen snarvei: et navn og et prosjekt. Når du fører en time, kopieres begge.',
  'Archived clients and projects stay in old reports and invoices. They are only hidden from new work.':
    'Arkiverte kunder og prosjekter blir værende i gamle rapporter og fakturaer. De er bare skjult for nytt arbeid.',
  'The name cannot be empty': 'Navnet kan ikke være tomt',
  'The code cannot be empty': 'Koden kan ikke være tom',
  'An active client already has this name': 'En aktiv kunde har allerede dette navnet',
  'An active project already has this code': 'Et aktivt prosjekt har allerede denne koden',
  'An email address is required': 'Skriv en e-postadresse',
  'The password needs at least 8 characters': 'Passordet må ha minst 8 tegn',
  'The current password is wrong': 'Det nåværende passordet er feil',
  'This person is already in the company': 'Personen er allerede i firmaet',
  'This person is already on the project': 'Personen er allerede på prosjektet',
  'This person is deactivated': 'Personen er deaktivert',
  'This project is archived': 'Prosjektet er arkivert',
  'This person also belongs to another company': 'Personen hører også til et annet firma',
  'The company needs at least one active admin': 'Firmaet må ha minst én aktiv admin',
  'The rate is zero or more, with at most two decimals': 'Timeprisen er null eller mer, med høyst to desimaler',
  'Someone else set a rate for this date just now': 'Noen andre satte en timepris for denne datoen akkurat nå',
  // Today and Week
  'New row': 'Ny rad',
  'not saved: needs a project': 'ikke lagret: mangler prosjekt',
  'Hours submitted': 'Timer sendt inn',
  'Open for changes again': 'Åpen for endringer igjen',
  'Less than a minute: nothing was saved': 'Under ett minutt: ingenting ble lagret',
  'Some rows have no project and are not saved. Give them one or delete them first':
    'Noen rader mangler prosjekt og er ikke lagret. Gi dem et prosjekt eller slett dem først',
  open: 'åpen',
  submitted: 'sendt inn',
  approved: 'godkjent',
  submit: 'send inn',
  withdraw: 'trekk tilbake',
  'approved by admin': 'godkjent av admin',
  'read-only — withdraw it at the top of the week': 'kan ikke endres — trekk den tilbake øverst i uken',
  'read-only — an admin can release it': 'kan ikke endres — en admin kan åpne den igjen',
  edited: 'endret',
  'edited by admin': 'endret av admin',
  'This is not here any more': 'Dette finnes ikke lenger',
  'This assignment has ended or its project is archived': 'Du er tatt av prosjektet, eller det er arkivert',
  'A timer is already running': 'En tidtaker går allerede',
  'A timer is running in this week. Stop it first': 'En tidtaker går i denne uken. Stopp den først',
  'The start is within the last 24 hours': 'Starten må være innenfor de siste 24 timene',
  'The stop is after the start and not in the future': 'Slutten må være etter starten og ikke fram i tid',
  'The timer has run for more than 24 hours. Give the time it should have stopped':
    'Tidtakeren har gått i over 24 timer. Skriv når den skulle ha stoppet',
  'These hours are submitted. Withdraw them first': 'Timene er sendt inn. Trekk dem tilbake først',
  'These hours are approved. An admin must release them first': 'Timene er godkjent. En admin må åpne dem igjen først',
  // Review, Reports, Invoice and the project page
  'correct and approve submitted hours': 'rett og godkjenn innsendte timer',
  'Pick a person to review their hours.': 'Velg en person for å se gjennom timene.',
  waiting: 'venter',
  'No hours': 'Ingen timer',
  'Show earlier months': 'Vis tidligere måneder',
  Approve: 'Godkjenn',
  Release: 'Åpne igjen',
  'Hours approved': 'Timer godkjent',
  'Open for corrections': 'Åpen for rettelser',
  'These are your own hours. Withdraw them under This week to change them.':
    'Dette er dine egne timer. Trekk dem tilbake under Denne uken for å endre dem.',
  'Corrections are marked “edited by admin”. Approved hours cannot change until you release them.':
    'Rettelser merkes «endret av admin». Godkjente timer kan ikke endres før du åpner dem igjen.',
  'Write the time as 9-10:30 or 1h30m': 'Skriv tiden som 9-10:30 eller 1h30m',
  'no rate': 'mangler timepris',
  'These hours are not submitted': 'Timene er ikke sendt inn',
  'Some billable hours have no rate on their date': 'Noen fakturerbare timer mangler timepris på datoen sin',
  'The amount includes hours that are not approved yet. They follow the rates as they are now.':
    'Beløpet tar med timer som ikke er godkjent ennå. De følger timeprisene slik de er nå.',
  'Invoice basis': 'Fakturagrunnlag',
  Client: 'Kunde',
  'Previous month': 'Forrige måned',
  'Next month': 'Neste måned',
  'Not complete: these billable hours are not approved, and are not in the total.':
    'Ikke komplett: disse fakturerbare timene er ikke godkjent, og er ikke med i summen.',
  'No approved billable hours for ': 'Ingen godkjente fakturerbare timer for ',
  'Copied as markdown': 'Kopiert som markdown',
  'The browser did not allow copying': 'Nettleseren tillot ikke kopiering',
  'You have no hours on this project yet.': 'Du har ingen timer på prosjektet ennå.',
  'Older hours are not listed here, but they are in the total.': 'Eldre timer vises ikke her, men er med i totalen.',
  // auth & users
  'Wrong email or password': 'Feil e-post eller passord',
  'Too many attempts. Wait a while and try again.': 'For mange forsøk. Vent litt og prøv igjen.',
  'Cannot reach the server. Try again.': 'Får ikke kontakt med serveren. Prøv igjen.',
  'Cannot reach the server. Trying again…': 'Får ikke kontakt med serveren. Prøver igjen…',
  'Which company are you working in?': 'Hvilket firma jobber du i nå?',
  Company: 'Firma',
  'No projects yet': 'Ingen prosjekter ennå',
  'Sign in': 'Logg inn',
  Email: 'E-post',
  Password: 'Passord',
  'Signing in…': 'Logger inn…',
  'Sign out': 'Logg ut',
  Users: 'Brukere',
  role: 'rolle',
  'New user': 'Ny bruker',
  admin: 'admin',
  employee: 'ansatt',
  'Add user': 'Legg til bruker',
  Name: 'Navn',
  'Create user': 'Opprett bruker',
  'User created': 'Bruker opprettet',
  'User removed': 'Bruker slettet',
  password: 'passord',
  'Current password': 'Nåværende passord',
  'New password': 'Nytt passord',
  'Repeat new password': 'Gjenta nytt passord',
  'Change password': 'Endre passord',
  'Password changed': 'Passord endret',
  'The new passwords do not match': 'De nye passordene er ikke like',
  'Set password': 'Sett passord',
  'New password for ': 'Nytt passord for ',
  'Password updated': 'Passord oppdatert',
  'saving…': 'lagrer…',
  synced: 'synkronisert',
  'offline — retrying': 'frakoblet — prøver igjen',
  'someone else saved first — reloaded': 'noen andre lagret først — hentet på nytt',
  saved: 'lagret',
  // The names of the icon buttons (Bob 2.1's IconButton requires one).
  Archive: 'Arkiver',
  'Delete task': 'Slett oppgave',
  'Delete user': 'Slett bruker',
  'Delete entry': 'Slett rad',
  'Previous week': 'Forrige uke',
  'Next week': 'Neste uke',
};

MK.lang = 'en';
MK.t = (s) => (MK.lang === 'no' && NO[s] !== undefined ? NO[s] : s);

/** A column head: the key translated, then in sentence case (DD-039). The keys stay lowercase
 *  because other places use them mid-sentence, and the capital comes after the lookup so that the
 *  Norwegian is capitalised too. */
export const head = (key: string): string => {
  const text = MK.t(key);
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// The server stores no language, so it is this browser's choice (DD-054).
const LANG_KEY = 'mk_lang';
const OLD_LANG_KEY = 'tt_lang'; // From when Makron was Time Turtle.
const listeners = new Set<() => void>();

/** The chosen language, or else the browser's own. Makron has two: nb, nn and no are Norwegian. */
export function language(): string {
  const chosen = localStorage.getItem(LANG_KEY) ?? localStorage.getItem(OLD_LANG_KEY);
  return chosen ?? (/^(nb|nn|no)\b/i.test(navigator.language) ? 'no' : 'en');
}

export function setLanguage(next: string) {
  localStorage.setItem(LANG_KEY, next);
  for (const listener of listeners) listener();
}

export function onLanguage(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const DAYS: Record<string, string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  no: ['Søndag', 'Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag'],
};
const MON: Record<string, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  no: ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'],
};
MK.fmtDayLong = (s) => {
  const d = MK.parseDate(s);
  return DAYS[MK.lang][d.getDay()] + ' ' + d.getDate() + ' ' + MON[MK.lang][d.getMonth()];
};
MK.fmtDayShort = (s) => {
  const d = MK.parseDate(s);
  return DAYS[MK.lang][d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MON[MK.lang][d.getMonth()];
};
MK.fmtMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return MON[MK.lang][m - 1] + ' ' + y;
};

export default MK;
