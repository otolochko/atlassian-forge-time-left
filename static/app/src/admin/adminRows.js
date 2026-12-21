/**
 * Pure state helpers for the admin page (same design as Jira Worklog Reports).
 * `saved` maps project ID -> { enabled, at } for writes confirmed in this session, where `at` comes from
 * the list's clock. A listed project carries `fetchedAt`, the clock value when its request started.
 * The write wins only over a project whose request started before the write was confirmed; a later
 * response is newer than the write, so Jira's value wins (for example after another admin's change).
 */
export function confirmedEnabled(project, saved) {
  const write = Object.hasOwn(saved, project.id) ? saved[project.id] : null;
  return write && write.at > project.fetchedAt ? write.enabled : project.enabled;
}

const IDLE = { busy: false, error: false };
export const LIST_LOADING = { status: 'loading', term: '', projects: [], total: 0, isLast: true, nextStartAt: 0, more: IDLE, pending: false };

/**
 * The admin project list. `searchPage({ query, startAt })` returns a `searchProjects` page; `onChange`
 * gets every new state. One clock orders requests and confirmed writes (`stamp()`). Each response,
 * success or failure, first checks that its search is still the latest: a newer search or Try again
 * makes every earlier first page and Show more page stale, and a stale response changes nothing.
 * While a search is `pending`, the list on screen belongs to an older search, so Show more does nothing:
 * it would load the next page of the old search and append it to the new one.
 */
export function createProjectList(searchPage, onChange) {
  let clock = 0;
  let current = 0; // request ID of the latest search
  let state = LIST_LOADING;
  const set = (patch) => {
    state = { ...state, ...patch };
    onChange(state);
  };
  const stamped = (projects, at) => projects.map((p) => ({ ...p, fetchedAt: at }));
  const paging = (page) => ({ total: page.total, isLast: page.isLast, nextStartAt: page.nextStartAt });

  return {
    stamp: () => ++clock,
    search(term, { retry = false } = {}) {
      const id = (current = ++clock);
      set(retry ? { status: 'loading', pending: true } : { pending: true });
      return searchPage({ query: term, startAt: 0 }).then(
        (page) => {
          if (id === current) set({ status: 'ready', term, projects: stamped(page.projects, id), ...paging(page), more: IDLE, pending: false });
        },
        () => {
          if (id === current) set({ ...LIST_LOADING, status: 'error', term });
        },
      );
    },
    more() {
      if (state.status !== 'ready' || state.pending || state.isLast || state.more.busy) return Promise.resolve();
      const search = current;
      const id = ++clock;
      set({ more: { busy: true, error: false } });
      return searchPage({ query: state.term, startAt: state.nextStartAt }).then(
        (page) => {
          if (search === current) set({ projects: appendPage(state.projects, stamped(page.projects, id)), ...paging(page), more: IDLE });
        },
        () => {
          if (search === current) set({ more: { busy: false, error: true } });
        },
      );
    },
  };
}

/** Appends a page to a list without repeating projects that shifted between pages. */
export function appendPage(projects, page) {
  const seen = new Set(projects.map((p) => p.id));
  return [...projects, ...page.filter((p) => !seen.has(p.id))];
}

/**
 * The save error to show in a row, or ''. A listing that already shows the state the save asked for (the write
 * went through after all, or another admin made it) makes the error stale; `clearConfirmedErrors` then drops it.
 */
export function rowError(row, on) {
  return row?.error && row.target !== on ? row.error : '';
}

/**
 * Drops the save errors that the listed projects have confirmed for good, so a later change by someone else
 * (on, then off again) does not bring an old error back. Returns `rows` itself when nothing changes.
 */
export function clearConfirmedErrors(rows, projects, saved) {
  let next = rows;
  for (const p of projects) {
    const row = rows[p.id];
    if (row?.error && row.target === confirmedEnabled(p, saved)) {
      if (next === rows) next = { ...rows };
      next[p.id] = { ...row, error: '' };
    }
  }
  return next;
}

/** Text for a failed availability write. */
export function saveError(e) {
  // A missing manage:jira-project scope also answers 401: the installation was not upgraded
  if (e?.status === 401) return "Couldn't save: the app is missing permission to change projects. Ask a site admin to update the app and approve its permissions.";
  if (e?.status === 403) return "Couldn't save: you need the Administer Jira permission, or Administer projects for this project.";
  if (e?.status === 404) return "Couldn't save: the project no longer exists.";
  return "Couldn't save. Try again.";
}
