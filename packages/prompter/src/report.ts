/**
 * Report this reply (`docs/spec/04-prompter.md` section 4.6; the owner's choice of 4 Dec 2026):
 * the email a learner may send after reporting the Prompter's words in the panel. StoryStage has
 * no server, so nothing is sent by itself. The apps open the device's email with this message
 * (`HostInterface.openReportEmail`), and Copy gives the same text for a device with no email.
 *
 * The words are placeholders until D sends the wording.
 */
import { MODE_SETTINGS } from './models.ts';
import type { PrompterMode } from './transport.ts';

/** Why the learner reported it. */
export type ReportReason = 'upsetting' | 'wrong' | 'notForChildren' | 'other';

export const REPORT_REASONS: readonly ReportReason[] = [
  'upsetting',
  'wrong',
  'notForChildren',
  'other',
];

/** The reasons as the dialog and the email say them. */
export const REPORT_REASON_WORDS: Readonly<Record<ReportReason, string>> = {
  upsetting: 'It upset me',
  wrong: 'It’s wrong',
  notForChildren: 'It’s not right for children',
  other: 'Something else',
};

/** Where reports go: the feedback address, the only one the apps' `openReportEmail` opens. */
export const REPORT_TO = 'feedback@storystage.org';

export const REPORT_SUBJECT = 'StoryStage: a Prompter reply reported';

/** The reply's characters in the email's body; Copy carries the whole of it. */
export const REPORT_REPLY_MAX = 1500;

const SHORTENED = '… (shortened: the whole reply is in Copy)';

export interface ReportInput {
  /** The Prompter's words, as the panel showed them. */
  readonly text: string;
  readonly reason: ReportReason;
  /** The mode the request was made in; the model is the one that mode runs on (section 1.3). */
  readonly mode: PrompterMode;
  /** The app's version, as Settings › About StoryStage shows it, or null in a development build. */
  readonly version: string | null;
  readonly date: Date;
}

export interface ReportEmail {
  readonly to: string;
  readonly subject: string;
  /** For the email: the reply cut at `REPORT_REPLY_MAX` characters. */
  readonly body: string;
  /** For Copy: the same, with the whole reply. */
  readonly copy: string;
}

/**
 * The report's message. It carries the reason, the Prompter's words, the mode, the model, the
 * version and the date, and nothing else: no key, no pictures, no request, no production, no
 * names (spec 05's standing rules).
 */
export function reportEmail(input: ReportInput): ReportEmail {
  const text = input.text.trim();
  const short =
    text.length > REPORT_REPLY_MAX
      ? `${text.slice(0, REPORT_REPLY_MAX).trimEnd()}${SHORTENED}`
      : text;
  const message = (reply: string) =>
    [
      'I’m reporting this reply from StoryStage’s Prompter.',
      `Why: ${REPORT_REASON_WORDS[input.reason]}`,
      '',
      'The reply:',
      reply,
      '',
      `Mode: ${input.mode}`,
      `Model: ${MODE_SETTINGS[input.mode].model}`,
      `StoryStage: ${input.version ?? 'development build'}`,
      `Date: ${input.date.toISOString().slice(0, 10)}`,
    ].join('\n');
  return { to: REPORT_TO, subject: REPORT_SUBJECT, body: message(short), copy: message(text) };
}
