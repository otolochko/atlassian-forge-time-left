import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import DeadlinePanel from './panel/DeadlinePanel';
import ProjectSettings from './settings/ProjectSettings';
import AdminPage from './admin/AdminPage';
import { moduleFor } from './modules';
import './App.css';

const PAGES = { panel: DeadlinePanel, settings: ProjectSettings, admin: AdminPage };

async function start() {
  const context = await view.getContext();
  // Enable Atlassian design tokens (light/dark) before the first render
  await view.theme.enable().catch(() => {});

  const Module = PAGES[moduleFor(context)];
  createRoot(document.getElementById('root')).render(<Module context={context} />);
}

start();
