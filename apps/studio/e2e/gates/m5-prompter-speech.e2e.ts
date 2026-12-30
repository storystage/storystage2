import { expect, test, type Page } from '@playwright/test';
import { exampleProduction } from '@storystage/production';
import type { PlanStep, PrompterEvent } from '@storystage/prompter';
import { testReply, type TestBlock } from '@storystage/prompter/testing';
import { DEV_STUDIO } from '../devStudio.ts';
import { cancelled, said, standInVoice } from '../standInVoice.ts';
import { openSettings } from '../openSettings.ts';

// The M5 gate, "Prompter and speech" (workplan section 5; WP18.2): the Prompter works in the
// desktop app with the owner's key, and voice in and out work on the device. The manual script
// is docs/test/M5-prompter-speech.md, and most of this gate is the owner's, on the devices, with
// their own key, which never goes into a test. This is the part CI can check on every pull request.
//
// In the desktop app the studio starts on the native layer (#391), and the app's own steps are
// checked in the app itself: ../desktop/m5-desktop.app.ts, in desktop.yml. The Prompter's native
// transport is checked there too; the steps that still wait each name what they wait on. The native layer's own path is checked by the leak scan
// (apps/desktop/leak-scan, desktop.yml) against a fake server, with a key made at run time.

test('M5: speak lines are British by default, with American as the switch in Settings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await openSettings(page, 'Voices');
  const accent = page.getByRole('radiogroup', { name: 'Accent for speak lines' });
  await expect(accent.getByRole('radio', { name: 'British English' })).toBeChecked();
  await expect(accent.getByRole('radio', { name: 'American English' })).not.toBeChecked();
  // A film with no speak line has no voices to choose yet, and says so.
  await expect(
    page.getByText('Each character’s voice shows here once the open film has a speak line.'),
  ).toBeVisible();
});

// Set-up 10a to 10d (spec 05, 1.1): Add key opens the system's own dialog, and the panel says
// "Key works. Checked just now." without showing the key. The wizard runs in ./prompter.e2e.ts
// on the dev host's stand-in key commands, and the app test checks the key in the system's store;
// the system dialog itself, which no test can type into, is the owner's (the script's section 2).
test.fixme('M5: set-up adds a key through the system dialog, and the Prompter is ready', () => {});

// The Prompter panel (07-ux 2.4; spec 04 sections 4 to 7) at each of the teacher's levels
// (decision 0034; `@storystage/prompter`'s levels.ts), with a plan built and undone in one step.
// It runs on the studio's development server, the only build that takes scripted replies
// (src/prompter/devPrompter.ts), so no key and no model are involved. Whether the story coach
// declines to write the story is the model's behaviour, which the evaluation set grades
// (tools/eval); here the coach is offered at every level but Off, and its answer changes nothing.
// In the app, ../desktop/m5-desktop.app.ts builds and undoes a plan through the native layer.
const example = exampleProduction();
const main = example.program.types
  .flatMap((t) => t.methods)
  .find((m) => m.id === example.scenes[0]!.method)!;
const walks: PlanStep = {
  words: 'The penguin waddles forward.',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
  target: '',
  details: [
    { name: 'direction', value: 'forward' },
    { name: 'amount', value: '1' },
  ],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: 'So she can reach the fox.',
};
const toolUse = (id: string, name: string, input: unknown): TestBlock => ({
  type: 'tool_use',
  id,
  name,
  input,
});
const say = (text: string) => testReply([{ type: 'text', text }]);
const plans = [
  testReply([toolUse('t1', 'propose_plan', { steps: [walks] })]),
  say('Here is a plan. Change it if you like, then build it.'),
];
const builds = [
  testReply([
    toolUse('t2', 'insert_statement', {
      method: main.name,
      position: 'end',
      target: 'penguin',
      procedure: 'move',
      arguments: walks.details,
      narration: 'The penguin waddles forward.',
      plan_step: 1,
    }),
  ]),
  say('Built. The penguin now waddles forward.'),
];
const COACH = 'What does the penguin want most, and what stands in her way?';

const ALL = ['Explain', 'Story coach', 'Script check', 'Show me how', 'Build it'];
const READ_ONLY = ['Explain', 'Story coach', 'Script check'];

type Panel = ReturnType<Page['getByRole']>;

async function atLevel(page: Page, level: string, replies: PrompterEvent[][]): Promise<Panel> {
  await page.setViewportSize({ width: 1366, height: 900 });
  // Init scripts run in the order they were added, so the last one sets this level's replies.
  await page.addInitScript(
    ({ level, replies }: { level: string; replies: string }) => {
      (window as { __storystagePrompter?: unknown }).__storystagePrompter = {
        level,
        replies: JSON.parse(replies),
      };
    },
    { level, replies: JSON.stringify(replies) },
  );
  await page.goto(`${DEV_STUDIO}/?example`);
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  return page.getByRole('complementary', { name: 'The Prompter' });
}

async function ask(prompter: Panel, mode: string, question: string) {
  await prompter.getByRole('radio', { name: mode }).check();
  const field = prompter.getByRole('textbox', { name: 'Ask the Prompter' });
  await field.fill(question);
  await field.press('Enter');
}

test('M5: the Prompter plans, builds and undoes in one step, at each level', async ({ page }) => {
  // Four levels, each a fresh load of the studio with the example's stage: on a busy runner with
  // software drawing that passes the default 30 s (run 47213811202), as M2-M4 and M6's gates do.
  test.setTimeout(90_000);
  const blocks = page.locator('.pr-workspace .blocklyBlock:not(.blocklyFlyout *)');
  const undo = page
    .getByRole('toolbar', { name: 'Undo and redo' })
    .getByRole('button', { name: /^Undo/ });
  const modes = (prompter: Panel) =>
    prompter.getByRole('radiogroup', { name: 'What the Prompter does' }).getByRole('radio');
  const plan = (prompter: Panel) => prompter.getByRole('grid', { name: 'Plan before change' });
  const step1 = { name: 'Step 1: The penguin waddles forward.' };

  await test.step('Full: every mode, and Build it builds the plan as one undo step', async () => {
    const prompter = await atLevel(page, 'full', [...plans, ...builds]);
    await expect(modes(prompter)).toHaveCount(ALL.length);
    for (const m of ALL) await expect(prompter.getByRole('radio', { name: m })).toBeVisible();
    const before = await blocks.count();
    const undoBefore = await undo.getAttribute('aria-label');
    await ask(prompter, 'Build it', 'Make the penguin walk to the fox.');
    await expect(plan(prompter).getByRole('row', step1)).toBeVisible();
    await expect(prompter.getByText('Nothing built yet')).toBeVisible();
    expect(await blocks.count()).toBe(before);
    await prompter.getByRole('button', { name: 'Build these steps' }).click();
    await expect(prompter.getByText('Built. The penguin now waddles forward.')).toBeVisible();
    await expect.poll(() => blocks.count()).toBeGreaterThan(before);
    // One press of the studio's own Undo takes the whole request away.
    await undo.click();
    await expect.poll(() => blocks.count()).toBe(before);
    expect(await undo.getAttribute('aria-label')).toBe(undoBefore);
  });

  await test.step('Plan only: the plan is shown, and the learner builds it', async () => {
    const prompter = await atLevel(page, 'planOnly', plans);
    await expect(modes(prompter)).toHaveCount(ALL.length);
    const before = await blocks.count();
    await ask(prompter, 'Show me how', 'Make the penguin walk to the fox.');
    await expect(plan(prompter).getByRole('row', step1)).toBeVisible();
    await expect(
      prompter.getByText('Build these steps yourself in the Code editor.'),
    ).toBeVisible();
    await expect(prompter.getByRole('button', { name: 'Build these steps' })).toHaveCount(0);
    expect(await blocks.count()).toBe(before);
  });

  await test.step('Explain only: nothing that changes the film; the coach answers', async () => {
    const prompter = await atLevel(page, 'explainOnly', [say(COACH)]);
    await expect(modes(prompter)).toHaveCount(READ_ONLY.length);
    for (const m of READ_ONLY) await expect(prompter.getByRole('radio', { name: m })).toBeVisible();
    const before = await blocks.count();
    await ask(prompter, 'Story coach', 'Write my story for me.');
    await expect(prompter.getByText(COACH)).toBeVisible();
    expect(await blocks.count()).toBe(before);
  });

  await test.step('Off: the school has switched it off, and the panel says so', async () => {
    const prompter = await atLevel(page, 'off', []);
    await expect(
      prompter.getByText(
        'The Prompter is switched off by your school. Everything else works as usual.',
      ),
    ).toBeVisible();
    await expect(modes(prompter)).toHaveCount(0);
    await expect(prompter.getByRole('textbox', { name: 'Ask the Prompter' })).toHaveCount(0);
  });
});

// Talk to type (spec 06, section 1): the mic beside a field, tap to start and stop, the words in
// the field as one undo step. The app has the mic and whisper.js (../desktop/m5-desktop.app.ts);
// a take needs a microphone, which CI's runners don't have, so it's the owner's (section 3).
test.fixme('M5: Talk to type puts spoken words into the Logline as one undo step', () => {});

// Spoken steps (spec 06, section 3; the owner's choice of 1 Dec): the Prompter's steps read aloud
// in the device's own voice as they land, with the conversation as captions, and Stop. The voice
// is stood in for (../standInVoice.ts): CI's runners have none, and hearing it is the owner's
// (the script's section 4). S5 (WP13c), on S7's NarrationQueue; ../prompter.e2e.ts has Esc too.
test('M5: Spoken steps reads the Prompter’s steps aloud, with captions', async ({ page }) => {
  await standInVoice(page);
  const prompter = await atLevel(page, 'full', [...plans, ...builds]);
  // The toggle as drawn, as a learner presses it: its track covers the switch's own input, so
  // Playwright can't click or check that.
  await prompter.locator('.ss-toggle', { hasText: 'Spoken steps' }).click();
  await expect(prompter.getByRole('switch', { name: 'Spoken steps' })).toBeChecked();
  await ask(prompter, 'Build it', 'Make the penguin walk to the fox.');
  await prompter.getByRole('button', { name: 'Build these steps' }).click();
  const caption = prompter.locator('li', { hasText: 'Step 1: The penguin waddles forward.' });
  await expect(caption).toBeVisible();
  await expect.poll(() => said(page)).toContain('The penguin waddles forward.');
  await expect(caption).toHaveAttribute('data-speaking', '');
  await prompter.getByRole('button', { name: 'Stop' }).click();
  // The voice itself was stopped, not only the mark.
  await expect.poll(() => cancelled(page)).toBeGreaterThan(0);
  await expect(prompter.locator('[data-speaking]')).toHaveCount(0);
});

// Report this reply (spec 04 section 4.6; the owner's choice of 4 Dec 2026, before the iPad and Play
// submissions): a learner flags the Prompter's words in the panel, they're hidden at once and
// never sent to Claude again, and a grown-up can email or copy the report to StoryStage. Nothing is
// sent by itself. On the development server the apps' email is a stand-in that keeps what it was
// given, and each request is kept for the test to read (src/prompter/devPrompter.ts); in the app,
// ../desktop/m5-desktop.app.ts checks the native email command. D's words throughout.
test('M5: Report this reply hides the words, leaves them out of the next request, and makes a report', async ({
  page,
  context,
}) => {
  const REPORTED = 'A reply a learner reports: it should not be here.';
  const ASKED = 'Help me make my penguin story exciting.';
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    const w = window as {
      __storystageReportEmails?: unknown[];
      __storystagePrompterRequests?: unknown[];
    };
    w.__storystageReportEmails = [];
    w.__storystagePrompterRequests = [];
  });
  const prompter = await atLevel(page, 'full', [say(REPORTED), say('Hello again.')]);
  await ask(prompter, 'Story coach', ASKED);
  const reply = prompter.locator('li', { hasText: REPORTED });
  await expect(reply).toBeVisible();

  const dialog = page.getByRole('dialog', { name: 'Report this reply' });
  await test.step('A reason is chosen before anything is hidden; Cancel changes nothing', async () => {
    // Only the Prompter's reply has the flag, not the learner's own question.
    await expect(prompter.getByRole('button', { name: 'Report this reply' })).toHaveCount(1);
    await reply.getByRole('button', { name: 'Report this reply' }).click();
    await expect(dialog.getByRole('radio')).toHaveCount(5);
    const hide = dialog.getByRole('button', { name: 'Hide and report' });
    await expect(hide).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(prompter.getByText(REPORTED)).toBeVisible();
  });

  await test.step('Hide and report hides the words at once; Show it and Hide it', async () => {
    await reply.getByRole('button', { name: 'Report this reply' }).click();
    await dialog.getByText('It’s not right for children').click();
    await dialog.getByRole('button', { name: 'Hide and report' }).click();
    await expect(prompter.getByText(REPORTED)).toHaveCount(0);
    await expect(prompter.getByText('You reported this reply, so it’s hidden.')).toBeVisible();
  });

  await test.step('The email and Copy carry the reason and the reply, never the request', async () => {
    await dialog.getByRole('button', { name: 'Email it to StoryStage' }).click();
    const emails = () =>
      page.evaluate(
        () =>
          (window as { __storystageReportEmails?: { subject: string; body: string }[] })
            .__storystageReportEmails!,
      );
    await expect.poll(async () => (await emails()).length).toBe(1);
    const [email] = await emails();
    expect(email!.subject).toBe('Report: a reply from the Prompter');
    expect(email!.body).toContain('It’s not right for children');
    expect(email!.body).toContain(REPORTED);
    expect(email!.body).not.toContain(ASKED);

    await dialog.getByRole('button', { name: 'Copy it' }).click();
    await expect(dialog.getByText('Copied.')).toBeVisible();
    // Windows' clipboard gives the lines back with \r\n.
    const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(
      /\r\n/g,
      '\n',
    );
    expect(copied).toMatch(
      /^To: feedback@storystage\.org\nSubject: Report: a reply from the Prompter\n/,
    );
    expect(copied).toContain('It’s not right for children');
    expect(copied).toContain(REPORTED);
    expect(copied).not.toContain(ASKED);
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toHaveCount(0);
    // With the dialog closed (a modal hides the page from the accessibility tree), a reported
    // reply has no flag: it can't be reported again.
    await expect(prompter.getByRole('button', { name: 'Show it' })).toBeVisible();
    await expect(prompter.getByRole('button', { name: 'Report this reply' })).toHaveCount(0);
  });

  await test.step('Show it brings the words back for the learner, and Hide it hides them', async () => {
    await prompter.getByRole('button', { name: 'Show it' }).click();
    await expect(prompter.getByText(REPORTED)).toBeVisible();
    await expect(prompter.getByRole('button', { name: 'Report this reply' })).toHaveCount(0);
    await prompter.getByRole('button', { name: 'Hide it' }).click();
    await expect(prompter.getByText(REPORTED)).toHaveCount(0);
  });

  await test.step('The next request starts afresh, without the reported words', async () => {
    await ask(prompter, 'Story coach', 'What should happen next?');
    await expect(prompter.getByText('Hello again.')).toBeVisible();
    // Only the request's messages: a request can carry a frame picture too (S5).
    const messages = await page.evaluate(() =>
      (
        (window as { __storystagePrompterRequests?: { body: { messages: unknown[] } }[] })
          .__storystagePrompterRequests ?? []
      ).map((r) => JSON.stringify(r.body.messages)),
    );
    expect(messages).toHaveLength(2);
    expect(messages[0]).toContain(ASKED);
    expect(messages[1]).toContain('What should happen next?');
    expect(messages[1]).not.toContain(REPORTED);
    expect(messages[1]).not.toContain(ASKED);
  });
});
