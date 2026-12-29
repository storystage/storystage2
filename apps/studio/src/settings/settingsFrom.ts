/**
 * Whose settings are in force on this device (spec 05 section 3.9), for the lines that say why
 * something is off. Only `school` may name the school: a learner may have made a file that isn't
 * trusted, and nobody can tell who made one that can't be read.
 */
import type { PolicyInForce } from '@storystage/host';
import { createContext, useContext } from 'react';

export type SettingsFrom = 'school' | 'device' | 'unreadable';

export const settingsFrom = ({ source, trusted }: PolicyInForce): SettingsFrom =>
  source === 'unreadable' ? 'unreadable' : trusted ? 'school' : 'device';

/** `App` gives its host's. A panel on its own, in a test, has a school's. */
export const SettingsFromContext = createContext<SettingsFrom>('school');

export const useSettingsFrom = (): SettingsFrom => useContext(SettingsFromContext);
