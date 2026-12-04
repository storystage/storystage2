/**
 * Report this reply (`docs/spec/04-prompter.md` section 4.6; the owner's choice of 4 Dec 2026):
 * the email a grown-up may send after a learner reports the Prompter's words in the panel.
 * StoryStage has no server, so nothing is sent by itself. The apps open the device's email with
 * this message (`HostInterface.openReportEmail`), and Copy gives the same text for a device with
 * no email. The words are D's (4 Dec), from `docs/feedback.md` section 7.
 */
import { MODE_SETTINGS } from './models.ts';
import type { PrompterMode } from './transport.ts';

/** Why the learner reported it. */
export type ReportReason = 'upsetting' | 'unkind' | 'notForChildren' | 'wrong' | 'other';

/** The reasons, in the dialog's order. */
export const REPORT_REASONS: readonly ReportReason[] = [
  'upsetting',
  'unkind',
  'notForChildren',
  'wrong',
  'other',
];

/** The reasons as the dialog and the email say them (D's words). */
export const REPORT_REASON_WORDS: Readonly<Record<ReportReason, string>> = {
  upsetting: 'It upset me or scared me',
  unkind: 'It’s unkind or rude',
  notForChildren: 'It’s not right for children',
  wrong: 'It’s wrong or makes no sense',
  other: 'Something else',
};

/** The modes by the names the panel shows, for the email a grown-up reads. */
const MODE_NAMES: Readonly<Record<PrompterMode, string>> = {
  explain: 'Explain',
  storyCoach: 'Story coach',
  scriptCheck: 'Script check',
  showMeHow: 'Show me how',
  buildIt: 'Build it',
};

/** Where reports go: the feedback address, the only one the apps' `openReportEmail` opens. */
export const REPORT_TO = 'feedback@storystage.org';

export const REPORT_SUBJECT = 'Report: a reply from the Prompter';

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
  /** For Copy: the address and subject first, then the body with the whole reply. */
  readonly copy: string;
}

/**
 * The report's message. It carries the reason, the Prompter's words, the version, the mode, its
 * model and the date, and nothing else: no key, no pictures, no request, no production, no names
 * (spec 05's standing rules). It ends by asking the sender not to add a child's details, and to
 * tell the school's safeguarding lead if a child was upset (D, from `docs/feedback.md` section 7).
 */
export function reportEmail(input: ReportInput): ReportEmail {
  const text = input.text.trim();
  // Cut by character, not UTF-16 unit, so an emoji is never split: a lone surrogate would make
  // the `mailto:` address fail to encode, and the native call refuse it.
  const chars = Array.from(text);
  const short =
    chars.length > REPORT_REPLY_MAX
      ? `${chars.slice(0, REPORT_REPLY_MAX).join('').trimEnd()}${SHORTENED}`
      : text;
  const message = (reply: string) =>
    [
      'I’m reporting this reply from StoryStage’s Prompter.',
      '',
      `Why: ${REPORT_REASON_WORDS[input.reason]}`,
      `StoryStage version: ${input.version ?? 'development build'}`,
      `Prompter: ${MODE_NAMES[input.mode]}, on ${MODE_SETTINGS[input.mode].model}`,
      `Date: ${input.date.toISOString().slice(0, 10)}`,
      '',
      'The reply:',
      reply,
      '',
      'Please don’t add a child’s name or school. If a child was upset, please tell your ' +
        'school’s safeguarding lead too.',
    ].join('\n');
  return {
    to: REPORT_TO,
    subject: REPORT_SUBJECT,
    body: message(short),
    copy: `To: ${REPORT_TO}\nSubject: ${REPORT_SUBJECT}\n\n${message(text)}`,
  };
}
