import '@storystage/ui/fonts';
import '@storystage/ui/styles.css';
import './shell/shell.css';
import './storyboard/storyboard.css';
import './production/production.css';
import './prompter/prompter.css';
import './study/study.css';
import './lesson/lesson.css';
import './settings/settings.css';
import { StrictMode } from 'react';
import { createRoot, type RootOptions } from 'react-dom/client';
import { demoProduction } from '@storystage/production';
import { App } from './App.tsx';
import { faultSaid } from './shell/StageGuard.tsx';
import { startHost } from './startHost.ts';
import { startProblemLog } from '@storystage/diagnostics';
import { startAacFallback } from './aacFallback.ts';

// Report a problem's recent problems, kept in memory from the start (WP18.5).
startProblemLog();
// Sound in films on a browser without AAC, in the browser version only (WP11.5, decision 0094).
startAacFallback();

const root = document.getElementById('root');
if (!root) throw new Error('StoryStage could not find its page.');

// `?example` opens the demo production (the example, playable on a real stage), unsaved, for the
// end-to-end tests. Otherwise a lesson starts: the name page, or the device's own films (07-ux 9.1).
const start = new URLSearchParams(location.search).has('example') ? demoProduction() : undefined;

/** A stage or an editor that couldn't be drawn, said for Report a problem without its own words. */
const onCaughtError: RootOptions['onCaughtError'] = (error, info) => {
  console.error(faultSaid(error, info));
  // Whole, for whoever is building it: never in a release.
  if (import.meta.env.DEV) console.info(error);
};

// The apps' native layer inside Tauri, the browser version's otherwise (decision 0003).
void startHost().then((host) =>
  createRoot(root, { onCaughtError }).render(
    <StrictMode>
      <App start={start} host={host} />
    </StrictMode>,
  ),
);
