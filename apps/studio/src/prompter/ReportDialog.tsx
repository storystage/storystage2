/**
 * Report this reply (spec 04 section 4.6; 07-ux section 2.4; the owner's choice of 4 Dec 2026): the
 * dialog a learner opens on the Prompter's words in the panel. They pick why; **Hide and report**
 * hides the words at once and ends the conversation (S7's `PrompterPanel.report`), with nothing
 * sent. Then, for a grown-up, **Email it to StoryStage** opens the device's email with the report
 * (S8's `openReportEmail`, only in the apps), and **Copy it** puts it on the clipboard, for a device
 * with no email. The words are D's.
 */
import type { OpenReportEmail } from '@storystage/host';
import {
  REPORT_REASONS,
  type PrompterPanel,
  type ReportEmail,
  type ReportReason,
} from '@storystage/prompter';
import { Button, Dialog, RadioCards } from '@storystage/ui';
import { useRef, useState } from 'react';
import type { StudioSource } from '../studio.ts';
import { words } from '../strings.ts';

type Key = Parameters<typeof words.t>[0];

/** Each reason's words in the dialog: the same as the email's (`REPORT_REASON_WORDS`), tested. */
export const REASON_KEYS: Readonly<Record<ReportReason, Key>> = {
  upsetting: 'prompter.report.upsetting',
  unkind: 'prompter.report.unkind',
  notForChildren: 'prompter.report.notForChildren',
  wrong: 'prompter.report.wrong',
  other: 'prompter.report.other',
};

export interface ReportDialogProps {
  panel: PrompterPanel<StudioSource>;
  /** The entry being reported, by its place in the conversation; null while the dialog is shut. */
  index: number | null;
  /** It's an explanation, not a reply: the title says so (D, 5 Dec 2026). */
  explanation?: boolean;
  onClose: () => void;
  /** Called once the entry is reported: to stop its spoken words and say so. */
  onReported: () => void;
  /** The installed version, for the email; null in a development build. */
  version: string | null;
  /** The host's way to open the device's email; null where there is none. */
  openReportEmail: OpenReportEmail | null;
}

type Note = 'copied' | 'copyFailed' | 'emailFailed' | null;

export function ReportDialog({
  panel,
  index,
  explanation = false,
  onClose,
  onReported,
  version,
  openReportEmail,
}: ReportDialogProps) {
  const [reason, setReason] = useState<ReportReason | ''>('');
  // The report once it's made: the email and Copy's text.
  const [email, setEmail] = useState<ReportEmail | null>(null);
  const [note, setNote] = useState<Note>(null);
  // A new entry starts afresh.
  const [forIndex, setForIndex] = useState(index);
  if (forIndex !== index) {
    setForIndex(index);
    setReason('');
    setEmail(null);
    setNote(null);
  }

  const report = () => {
    if (index === null || reason === '' || !panel.report(index, reason)) return;
    onReported();
    setEmail(panel.reportEmail(index, { version, date: new Date() }));
  };
  // Copy it, for focus when the email wouldn't open (D's check of #1022).
  const copyButton = useRef<HTMLDivElement>(null);
  const send = async () => {
    if (!email || !openReportEmail) return;
    if (await openReportEmail(email.subject, email.body)) return setNote(null);
    setNote('emailFailed');
    copyButton.current?.querySelector('button')?.focus();
  };
  const copy = async () => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email.copy);
      setNote('copied');
    } catch {
      setNote('copyFailed');
    }
  };

  return (
    <Dialog
      isOpen={index !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={words.t(explanation ? 'prompter.report.titleExplain' : 'prompter.report.title')}
      icon="flag"
      width={520}
    >
      {email === null ? (
        <div className="pm-report">
          <RadioCards<ReportReason | ''>
            label={words.t('prompter.report.intro')}
            options={REPORT_REASONS.map((r) => ({ value: r, label: words.t(REASON_KEYS[r]) }))}
            value={reason}
            onChange={setReason}
          />
          {reason === 'upsetting' && (
            <p className="pm-report-help">{words.t('prompter.report.help')}</p>
          )}
          <div className="pm-report-actions">
            <Button variant="secondary" onPress={onClose}>
              {words.t('prompter.report.cancel')}
            </Button>
            <Button variant="primary" icon="flag" isDisabled={reason === ''} onPress={report}>
              {words.t('prompter.report.hide')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="pm-report">
          <p>{words.t('prompter.report.grownUp')}</p>
          <div className="pm-report-send">
            {openReportEmail && (
              <Button variant="primary" icon="mail" onPress={() => void send()}>
                {words.t('prompter.report.email')}
              </Button>
            )}
            <div ref={copyButton} className="pm-report-copy">
              <Button variant="secondary" icon="content_copy" onPress={() => void copy()}>
                {words.t('prompter.report.copy')}
              </Button>
            </div>
          </div>
          {/* The status is always there, empty until something's said, so it's heard when it is. */}
          <div className="pm-report-notes">
            <p className="pm-note">{words.t('prompter.report.noEmail')}</p>
            <p className="pm-report-said" role="status">
              {note === 'copied' && words.t('prompter.report.copied')}
              {note === 'emailFailed' && words.t('prompter.report.emailFailed')}
              {note === 'copyFailed' && words.t('prompter.report.copyFailed')}
            </p>
          </div>
          {note === 'copyFailed' && (
            <textarea
              className="pm-report-text"
              readOnly
              aria-label={words.t('prompter.report.theReport')}
              value={email.copy}
              rows={8}
            />
          )}
          <div className="pm-report-actions">
            <Button variant="secondary" onPress={onClose}>
              {words.t('prompter.report.done')}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
