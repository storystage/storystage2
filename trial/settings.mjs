import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const { APP, OUT } = process.env;
mkdirSync(OUT, { recursive: true });
const FOLDER = 'C:\\ProgramData\\StoryStage';
const FILE = `${FOLDER}\\policy.properties`;
const word = `Aa1!${randomUUID().replaceAll('-', '').slice(0, 20)}`;

function ps(code) {
  const text = `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; ${code}`;
  const given = Buffer.from(text, 'utf16le').toString('base64');
  const env = { ...process.env, WORD: word };
  const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', given], {
    encoding: 'utf8',
    env,
  });
  if (ran.status !== 0) throw new Error(`${code}\n${ran.stdout}${ran.stderr}`);
  return ran.stdout.trim();
}
const CLEAR = `if (Test-Path '${FOLDER}') { Remove-Item -Recurse -Force '${FOLDER}' }`;
const MAKE = (lines) =>
  `New-Item -ItemType Directory '${FOLDER}' | Out-Null; Set-Content '${FILE}' @(${lines.map((l) => `'${l}'`).join(',')})`;
const byAdmin = (lines) => ps(`${CLEAR}; ${MAKE(lines)}`);
function byLearner(lines) {
  const inner = Buffer.from(MAKE(lines), 'utf16le').toString('base64');
  ps(`${CLEAR}; $who = [pscredential]::new("$env:COMPUTERNAME\\learner", (ConvertTo-SecureString $env:WORD -AsPlainText -Force));
$p = Start-Process powershell.exe -Credential $who -WorkingDirectory C:\\Windows -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${inner}' -PassThru -Wait;
if (-not (Test-Path '${FILE}')) { throw "The learner made no file ($($p.ExitCode))" }`);
}

const running = () => spawnSync('tasklist', ['/FI', 'IMAGENAME eq storystage-desktop.exe'], { encoding: 'utf8' }).stdout.includes('storystage-desktop');
async function until(what, test, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500)) {
    const got = await Promise.resolve().then(test).catch(() => null);
    if (got) return got;
  }
  throw new Error(`Not in time: ${what}`);
}

async function report(name) {
  spawn(APP, [], { detached: true, stdio: 'ignore' }).unref();
  const browser = await until('the app', () => chromium.connectOverCDP('http://127.0.0.1:9223'));
  const page = await until('its page', () => browser.contexts()[0]?.pages()[0]);
  try {
    const settings = page.getByRole('button', { name: 'Settings', exact: true }).first();
    const study = page.getByText('Is this learner taking part in the study?');
    await settings.waitFor({ timeout: 90_000 });
    // Asked at each start once a trusted file turns the study on.
    const asked = await study.waitFor({ timeout: 15_000 }).then(() => true, () => false);
    if (asked) await page.getByRole('button', { name: 'No', exact: true }).click();
    await settings.click({ timeout: 90_000 });
    await page.getByRole('heading', { name: 'Report a problem' }).waitFor({ timeout: 60_000 });
    const talk = await page.getByRole('heading', { name: 'Talk to type', exact: true }).count();
    await page.getByRole('button', { name: 'Make the report' }).click();
    const text = await page.getByLabel('Problem report', { exact: true }).textContent({ timeout: 300_000 });
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('Set by:'));
    const part = lines.slice(from - 1, lines.findIndex((l, i) => i > from && l.startsWith('==')));
    const owner = existsSync(FILE) ? ps(`(Get-Acl '${FOLDER}').Owner + ' / ' + (Get-Acl '${FILE}').Owner`) : 'no file';
    const said = [`### ${name}`, `owner of the folder / file: ${owner}`, ...part, `Settings has a Talk to type card: ${talk > 0 ? 'yes' : 'no'}`, `Asked about the study: ${asked ? 'yes' : 'no'}`].join('\n');
    console.log(`${said}\n`);
    writeFileSync(join(OUT, `${name}.txt`), said);
  } finally {
    await page.screenshot({ path: join(OUT, `${name}.png`) }).catch(() => undefined);
    await browser.close().catch(() => undefined);
    spawnSync('taskkill', ['/IM', 'storystage-desktop.exe']);
    await until('the app has closed', () => !running());
  }
}

const GOOD = [
  'prompter.enabled=true', 'prompter.explainOnly=false', 'prompter.planOnly=true',
  'prompter.voiceInput=false', 'prompter.dailyCap=20', 'prompter.capAction=off',
  'speech.dictation=true', 'storyboard.allowImportedWithoutStoryboard=true',
  'editor.default=tiles', 'editor.locked=true', 'study.enabled=false', 'backstage.import=off',
  'backstage.search=false', 'update.channel=stable', 'update.automatic=false', 'update.pin=0.1.2',
];
const LEARNERS = ['prompter.explainOnly=true', 'speech.dictation=true', 'editor.default=tiles', 'editor.locked=true', 'study.enabled=true', 'update.channel=pilot'];

ps(`New-LocalUser learner -Password (ConvertTo-SecureString $env:WORD -AsPlainText -Force) | Out-Null; Add-LocalGroupMember -SID S-1-5-32-545 -Member learner`);
ps(CLEAR);
byLearner(LEARNERS);
await report('4 a file an ordinary account made');
byAdmin(LEARNERS);
await report('4b the folder deleted, and both made again by an administrator');
// Written on the administrator's own desktop, say, then dragged in: a move keeps its owner.
const DRAFT = 'C:\\Users\\Public\\policy.properties';
ps(`${CLEAR}; New-Item -ItemType Directory '${FOLDER}' | Out-Null; Set-Content '${DRAFT}' @(${LEARNERS.map((l) => `'${l}'`).join(',')}); icacls '${DRAFT}' /setowner $env:USERNAME | Out-Null; Move-Item '${DRAFT}' '${FILE}'`);
await report('5 an administrator own draft, moved there');
ps(CLEAR);
