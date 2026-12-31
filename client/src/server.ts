// Every call to the server goes through here, on the types generated from its contract (DD-043).
import createClient from 'openapi-fetch';
import { MutationCache, QueryCache, QueryClient, queryOptions } from '@tanstack/react-query';
import type { components, paths } from './api-types';

type Schemas = components['schemas'];
export type Me = Schemas['MeDto'];
export type Project = Schemas['ProjectDto'];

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
      retry: (_, err) => !(err instanceof ServerError) || err.status >= 500,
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
