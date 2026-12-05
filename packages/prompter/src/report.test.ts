import { describe, expect, it } from 'vitest';
import { REPORT_MAILTO_MAX, reportEmail, reportMailtoLength } from './report.ts';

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

  const mailto = (email: { subject: string; body: string }) =>
    reportMailtoLength(email.subject, email.body);

  it('keeps a reply whole when the address fits', () => {
    const text = 'Your penguin could slide down the hill. What do you think is at the bottom?';
    const email = reportEmail({ ...base, text });
    expect(email.body).toContain(text);
    expect(email.body).not.toContain('shortened');
    expect(mailto(email)).toBeLessThanOrEqual(REPORT_MAILTO_MAX);
  });

  it('shortens a long reply so the whole address fits in 2,000 characters, and Copy keeps all of it', () => {
    const long = 'Your penguin could slide down the hill and wonder what’s at the bottom. '
      .repeat(30)
      .trim();
    const email = reportEmail({ ...base, text: long, version: null });
    expect(email.body).toContain('… (shortened: the whole reply is in Copy)');
    expect(email.body).not.toContain(long);
    // As long as it can be: one more character wouldn't fit.
    expect(mailto(email)).toBeLessThanOrEqual(REPORT_MAILTO_MAX);
    expect(mailto(email)).toBeGreaterThan(REPORT_MAILTO_MAX - 12);
    // The safeguarding line, at the end, is always there.
    expect(email.body).toMatch(/safeguarding lead too\.$/);
    expect(email.copy).toContain(long);
    expect(email.copy).toContain('StoryStage version: development build');
  });

  it('cuts sooner for letters beyond ASCII, which take more room once encoded', () => {
    const plain = reportEmail({ ...base, text: 'a'.repeat(3000) }).body;
    const accented = reportEmail({ ...base, text: 'é'.repeat(3000) }).body;
    expect(
      mailto({ subject: 'Report: a reply from the Prompter', body: accented }),
    ).toBeLessThanOrEqual(REPORT_MAILTO_MAX);
    expect(accented.match(/é/g)!.length).toBeLessThan(plain.match(/a/g)!.length / 4);
  });

  it('never splits an emoji at the cut, so the address can be encoded (S5’s finding)', () => {
    const email = reportEmail({ ...base, text: `a${'😀'.repeat(400)}` });
    expect(() => encodeURIComponent(email.body)).not.toThrow();
    expect(email.body).toContain('😀… (shortened');
    expect(mailto(email)).toBeLessThanOrEqual(REPORT_MAILTO_MAX);
  });

  it('leaves out control characters the apps would refuse, keeping line breaks and tabs', () => {
    const { body, copy } = reportEmail({
      ...base,
      text: 'one\r\ntwo\rthree\tfour\u0000\u0007five',
    });
    expect(body).toContain('one\ntwo\nthree\tfourfive');
    expect(copy).toContain('one\ntwo\nthree\tfourfive');
  });
});

describe('reportMailtoLength', () => {
  // The native layer's address (report_email.rs): CRLF line breaks, and everything but RFC 3986's
  // unreserved characters percent-encoded as UTF-8. Worked out here another way, to check it.
  const address = (subject: string, body: string) => {
    const encode = (s: string) =>
      encodeURIComponent(s).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      );
    return `mailto:feedback@storystage.org?subject=${encode(subject)}&body=${encode(
      body.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n'),
    )}`;
  };

  it('measures the address as the apps write it', () => {
    // The Rust tests' own address.
    expect(reportMailtoLength('A Prompter reply', 'It said something odd.')).toBe(
      'mailto:feedback@storystage.org?subject=A%20Prompter%20reply&body=It%20said%20something%20odd.'
        .length,
    );
    for (const [subject, body] of [
      ['Report', 'one\ntwo\r\nthree\rfour'],
      ['Café', 'naïve “quotes” 🙂 (it’s *fine*!)'],
      ['Report: a reply from the Prompter', 'tab\there ~ a.b_c-d'],
    ] as const) {
      expect(reportMailtoLength(subject, body)).toBe(address(subject, body).length);
    }
  });
});
