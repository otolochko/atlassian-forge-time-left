import { useEffect, useState } from 'react';
import { searchProjects, writeAvailability } from '../lib/availability';
import { APP_NAME } from '../appInfo';
import Message from '../ui/Message';
import { LIST_LOADING, clearConfirmedErrors, confirmedEnabled, createProjectList, rowError, saveError } from './adminRows';

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 300;

/** Jira admin page: turn the app on or off per project. Projects are off until turned on. */
export default function AdminPage() {
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState(''); // debounced query
  const [list, setList] = useState(LIST_LOADING);
  const [saved, setSaved] = useState({}); // id -> { enabled, at }, confirmed by Jira in this session
  const [rows, setRows] = useState({}); // id -> { saving, error, target, done }
  const [projects] = useState(() =>
    createProjectList(({ query: q, startAt }) => searchProjects({ query: q, startAt, maxResults: PAGE_SIZE }), setList)
  );

  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // First page for the current search; the list ignores responses for older searches
  useEffect(() => {
    projects.search(term);
  }, [projects, term]);

  // A listing that confirms what a failed save asked for clears that error for good
  useEffect(() => {
    setRows((r) => clearConfirmedErrors(r, list.projects, saved));
  }, [list.projects, saved]);

  const retryList = () => projects.search(term, { retry: true });

  const save = async (project, enabled) => {
    const { id } = project;
    if (rows[id]?.saving) return;
    setRows((r) => ({ ...r, [id]: { saving: true, error: '', target: enabled } }));
    try {
      await writeAvailability(id, enabled);
      const at = projects.stamp();
      setSaved((s) => ({ ...s, [id]: { enabled, at } }));
      setRows((r) => ({ ...r, [id]: { saving: false, error: '', target: enabled, done: true } }));
    } catch (e) {
      setRows((r) => ({ ...r, [id]: { saving: false, error: saveError(e), target: enabled } }));
    }
  };

  // Try again unmounts with the error, so focus goes back to the row's switch
  const retrySave = (project, enabled) => {
    document.getElementById(`project-switch-${project.id}`)?.focus();
    save(project, enabled);
  };

  // Results belong to an earlier search: a newer one is running, or the box differs from the listed term
  const searching = list.status === 'loading' || list.pending || list.term !== query.trim();
  const count = list.projects.length;

  return (
    <main className="admin">
      <h1>{APP_NAME}</h1>
      <p className="intro">
        Turn {APP_NAME} on for the projects that should have it. Projects are off until you turn them on, and new projects start off.
      </p>
      <p className="intro">
        When a project is off, the countdown panel and the {APP_NAME} page in its project settings are hidden. Turning a project off keeps its settings.
        After you turn a project on, open its project settings and save the {APP_NAME} settings: the panel appears once they are saved.
      </p>

      <div className="admin-search">
        <label htmlFor="project-search">Find projects</label>
        <input id="project-search" type="search" placeholder="Project name or key"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div role="status" className="admin-status">
        {searching && !count && <p className="muted">Loading projects…</p>}
        {!searching && list.status === 'ready' && !count && (
          <p className="muted">{list.term ? 'No matching projects. Try another name or key.' : 'There are no projects you can manage.'}</p>
        )}
        {list.status === 'ready' && count > 0 && (
          <span className="muted">
            Showing {count.toLocaleString()} of {Math.max(list.total, count).toLocaleString()} {list.total === 1 ? 'project' : 'projects'}{searching ? ', searching…' : ''}
          </span>
        )}
      </div>
      {!searching && list.status === 'error' && (
        <Message appearance="danger" role="alert" title="Couldn't load projects">
          <p>Try again. If it keeps failing, reload the page.</p>
          <p><button type="button" onClick={retryList}>Try again</button></p>
        </Message>
      )}

      {count > 0 && list.status !== 'error' && (
        <table className="projects">
          <caption className="sr-only">{APP_NAME} per project</caption>
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col" className="c-key">Key</th>
              <th scope="col" className="c-state">{APP_NAME}</th>
            </tr>
          </thead>
          <tbody>
            {list.projects.map((p) => {
              const on = confirmedEnabled(p, saved);
              const row = rows[p.id];
              const error = rowError(row, on);
              const statusId = `project-status-${p.id}`;
              return (
                <tr key={p.id}>
                  <th scope="row">{p.name}</th>
                  <td className="c-key">{p.key}</td>
                  <td className="c-state">
                    {/* aria-disabled keeps focus on the switch while it saves */}
                    <label className="switch-label">
                      <input type="checkbox" role="switch" className="switch" id={`project-switch-${p.id}`} checked={on}
                        aria-disabled={row?.saving || undefined} aria-label={`${APP_NAME} in ${p.name}`} aria-describedby={statusId}
                        onChange={() => save(p, !on)} />
                      <span aria-hidden="true">{on ? 'On' : 'Off'}</span>
                    </label>
                    <div id={statusId} className="row-status">
                      <span aria-live="polite" className="muted">
                        {row?.saving ? (row.target ? 'Turning on…' : 'Turning off…') : row?.done && row.target === on ? (row.target ? 'Turned on' : 'Turned off') : ''}
                      </span>
                      {error && (
                        <span className="text-danger" role="alert">
                          {error} <button type="button" className="link" onClick={() => retrySave(p, row.target)}>Try again</button>
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {!searching && list.status === 'ready' && !list.isLast && (
        <div className="admin-more">
          <button type="button" onClick={() => projects.more()} aria-disabled={list.more.busy || undefined}>
            {list.more.busy ? 'Loading…' : 'Show more projects'}
          </button>
          {list.more.error && <span className="text-danger" role="alert">Couldn&apos;t load more projects. Try again.</span>}
        </div>
      )}
    </main>
  );
}
