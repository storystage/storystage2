import type { PanelEntry } from '@storystage/prompter';
import { words } from '../strings.ts';

/** The app's own line when the mode stopped a plan or a change (spec 04, section 1.6). */
export const notHereWords = ({ mode, canBuild }: Extract<PanelEntry, { kind: 'notHere' }>) =>
  words.t(canBuild ? 'prompter.notHere' : 'prompter.notHereAtAll', {
    mode: words.t(`prompter.mode.${mode}`),
  });
