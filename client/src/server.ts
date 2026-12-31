// Every call to the server goes through here, on the types generated from its contract (DD-043).
import createClient from 'openapi-fetch';
import { MutationCache, QueryCache, QueryClient, queryOptions } from '@tanstack/react-query';
import type { components, paths } from './api-types';

type Schemas = components['schemas'];
export type Me = Schemas['MeDto'];
export type Project = Schemas['ProjectDto'];
export type Client = Schemas['ClientDto'];
export type Member = Schemas['MemberDto'];
export type Assignment = Schemas['AssignmentDto'];
export type Template = Schemas['TemplateDto'];
export type Role = Schemas['Role'];

const http = createClient<paths>();

/** A refusal from the server: its status, and its reason when it gave one. */
export class ServerError extends Error {
  status: number;
  constructor(status: number, reason?: string) {
    super(reason ?? `The server answered ${status}`);
    this.status = status;
  }
}

// A refusal is problem details: `errors` names the fields of a bad request, `detail` is the rest.
function reasonIn(body: unknown): string | undefined {
  const { errors, detail } = (body ?? {}) as { errors?: Record<string, string[]>; detail?: string };
  return Object.values(errors ?? {})[0]?.[0] ?? detail;
}

/** The answer's body, or a ServerError. */
async function answer<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) throw new ServerError(response.status, reasonIn(error));
  return data as T;
}

const hasStatus = (err: unknown, status: number) => err instanceof ServerError && err.status === status;

/** The server looked at the request and said no. Anything else is trouble on the way: no connection,
 *  or a 5xx, which is also what a proxy answers while the server behind it is down. */
export const isRefusal = (err: unknown) => err instanceof ServerError && err.status < 500;

// The session can end at any time: it expired, or an admin deactivated the person. Any call can be
// the first to notice.
const onError = (err: unknown) => {
  if (hasStatus(err, 401)) signedInAs(null);
};

export const queries = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A refusal stays a refusal. A server that is down or restarting comes back.
      retry: (_, err) => !isRefusal(err),
      retryDelay: 3000,
    },
  },
});

/** Who is logged in, or null. */
export const meQuery = queryOptions({
  queryKey: ['me'],
  // Without a session this is a 401, and onError makes that null.
  queryFn: async (): Promise<Me | null> => signedInAs(await answer(http.GET('/api/me'))),
  // Coming back to the tab always checks who it is: another tab can have changed it.
  staleTime: 0,
});

/** Changes when what the screens show can no longer be trusted. */
export const sessionKey = (me: Me | null | undefined) => (me ? [me.id, me.companyId, me.role].join() : '');

// Everything loaded belongs to one person, in one company and one role, so none of it may outlive
// them.
function signedInAs(me: Me | null) {
  if (sessionKey(me) !== sessionKey(queries.getQueryData<Me | null>(['me'])))
    queries.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  queries.setQueryData(['me'], me);
  return me;
}

export const projectsQuery = queryOptions({
  queryKey: ['projects'],
  queryFn: () => answer(http.GET('/api/projects')),
});

export const clientsQuery = queryOptions({
  queryKey: ['clients'],
  queryFn: () => answer(http.GET('/api/clients')),
});

/** Everybody in the company, for admins. A member's id is not the user's id in Me. */
export const membersQuery = queryOptions({
  queryKey: ['members'],
  queryFn: () => answer(http.GET('/api/members')),
});

/** Who is on which project and at which rates, for admins. */
export const assignmentsQuery = queryOptions({
  queryKey: ['assignments'],
  queryFn: () => answer(http.GET('/api/assignments')),
});

/** The person's own task templates. */
export const templatesQuery = queryOptions({
  queryKey: ['templates'],
  queryFn: () => answer(http.GET('/api/templates')),
});

export async function login(email: string, password: string) {
  await answer(http.POST('/api/login', { body: { email, password } }));
  await queries.fetchQuery(meQuery);
}

export async function logout() {
  await answer(http.POST('/api/logout'));
  signedInAs(null);
}

export async function chooseCompany(companyId: string) {
  await answer(http.POST('/api/session/company', { body: { companyId } }));
  await queries.fetchQuery(meQuery);
}

const byId = (id: string) => ({ params: { path: { id } } });

export const createClientNamed = (name: string) => answer(http.POST('/api/clients', { body: { name } }));
export const editClient = (id: string, body: Schemas['EditClient']) =>
  answer(http.PATCH('/api/clients/{id}', { ...byId(id), body }));

export const createProject = (body: Schemas['NewProject']) => answer(http.POST('/api/projects', { body }));
export const editProject = (id: string, body: Schemas['EditProject']) =>
  answer(http.PATCH('/api/projects/{id}', { ...byId(id), body }));
/** Null is internal work. */
export const setProjectClient = (id: string, clientId: string | null) =>
  answer(http.POST('/api/projects/{id}/client', { ...byId(id), body: { clientId } }));

export const assign = (memberId: string, projectId: string) =>
  answer(http.POST('/api/assignments', { body: { memberId, projectId } }));
export const endAssignment = (id: string) => answer(http.POST('/api/assignments/{id}/end', byId(id)));
export const setRate = (id: string, validFrom: string, rate: number) =>
  answer(http.PUT('/api/assignments/{id}/rates/{validFrom}', { params: { path: { id, validFrom } }, body: { rate } }));
export const deleteRate = (id: string, validFrom: string) =>
  answer(http.DELETE('/api/assignments/{id}/rates/{validFrom}', { params: { path: { id, validFrom } } }));

export const addMember = (body: Schemas['NewMember']) => answer(http.POST('/api/members', { body }));
export const setRole = (id: string, role: Role) =>
  answer(http.POST('/api/members/{id}/role', { ...byId(id), body: { role } }));
export const deactivate = (id: string) => answer(http.POST('/api/members/{id}/deactivate', byId(id)));
export const activate = (id: string) => answer(http.POST('/api/members/{id}/activate', byId(id)));
export const setMemberPassword = (id: string, password: string) =>
  answer(http.POST('/api/members/{id}/password', { ...byId(id), body: { password } }));

export async function changePassword(currentPassword: string, newPassword: string) {
  try {
    await answer(http.POST('/api/me/password', { body: { currentPassword, newPassword } }));
  } catch (err) {
    if (hasStatus(err, 403)) throw new ServerError(403, 'The current password is wrong');
    throw err;
  }
}

export const createTemplate = (body: Schemas['SaveTemplate']) => answer(http.POST('/api/templates', { body }));
export const saveTemplate = (id: string, body: Schemas['SaveTemplate']) =>
  answer(http.PUT('/api/templates/{id}', { ...byId(id), body }));
export const deleteTemplate = (id: string) => answer(http.DELETE('/api/templates/{id}', byId(id)));
