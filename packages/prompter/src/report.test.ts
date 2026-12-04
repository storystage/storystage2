import { describe, expect, it } from 'vitest';
import { REPORT_REPLY_MAX, reportEmail } from './report.ts';

describe('reportEmail (spec 04, section 4.6)', () => {
  const base = {
    text: 'The reply.',
    reason: 'wrong' as const,
    mode: 'explain' as const,
    version: '2.0.0',
    date: new Date('2026-12-04T10:00:00Z'),
  };

  it('goes to the feedback address with D’s words, the reason, the version, the mode and the reply', () => {
    const email = reportEmail(base);
    expect(email.to).toBe('feedback@storystage.org');
    expect(email.subject).toBe('Report: a reply from the Prompter');
    expect(email.body.split('\n')).toEqual([
      'I’m reporting this reply from StoryStage’s Prompter.',
      '',
      'Why: It’s wrong or makes no sense',
      'StoryStage version: 2.0.0',
      'Prompter: Explain, on claude-haiku-5-5',
      'Date: 2026-12-04',
      '',
      'The reply:',
      'The reply.',
      '',
      'Please don’t add a child’s name or school. If a child was upset, please tell your ' +
        'school’s safeguarding lead too.',
    ]);
    expect(email.copy).toBe(
      `To: feedback@storystage.org\nSubject: Report: a reply from the Prompter\n\n${email.body}`,
    );
  });

  it('shortens a long reply in the email, and Copy keeps the whole of it', () => {
    const long = 'word '.repeat(600).trim();
    const email = reportEmail({ ...base, text: long, version: null });
    expect(email.body).toContain('… (shortened: the whole reply is in Copy)');
    expect(email.body).not.toContain(long);
    expect(email.body.length).toBeLessThan(REPORT_REPLY_MAX + 500);
    expect(email.copy).toContain(long);
    expect(email.copy).toContain('StoryStage version: development build');
  });

  it('never splits an emoji at the cut, so the address can be encoded (S5’s finding)', () => {
    const text = `${'a'.repeat(REPORT_REPLY_MAX - 1)}😀${'b'.repeat(50)}`;
    const { body } = reportEmail({ ...base, text });
    expect(() => encodeURIComponent(body)).not.toThrow();
    expect(body).toContain('a😀… (shortened');
  });
});
