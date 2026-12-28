/**
 * The browser version's number, for About StoryStage and a problem report. It's built into the page,
 * so a tab left open says the version it's running, not the newest one. The apps ask their host
 * (`HostInterface.version`), which stays `null` in the browser version.
 */
export { version as BROWSER_VERSION } from '../../desktop/src-tauri/tauri.conf.json';
