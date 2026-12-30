import { expect, it } from 'vitest';
import { closedWithPlayServices } from './android-app.mjs';

// The first two lines are from the emulator's own log, 30 Dec 2026.
const LOG = `
12-30 14:03:10.170   523  3348 I ActivityManager: Process com.google.android.gms.persistent (pid 1394) has died: fg  BTOP
12-30 14:03:10.171   523  3348 I ActivityManager: Killing 5011:org.storystage.storystage2/u0a192 (adj 0): depends on provider com.google.android.gms/.fonts.provider.FontsProvider in dying proc com.google.android.gms.persistent (adj -10000)
12-30 14:03:31.969   523   905 I ActivityManager: Killing 5661:org.storystage.storystage2/u0a192 (adj 0): stop org.storystage.storystage2 due to from pid 6327
12-30 14:03:32.000   523   905 I ActivityManager: Killing 5700:com.google.android.gms.ui/u0a130 (adj 0): depends on provider com.google.android.gms/.x in dying proc com.google.android.gms
12-30 14:03:33.000   523   905 I ActivityManager: Process org.storystage.storystage2 (pid 5800) has died: fg  TOP
`;

it('knows the app was closed with Play services, and not when it ended in another way', () => {
  expect(closedWithPlayServices(LOG)).toEqual([5011]);
  expect(closedWithPlayServices('')).toEqual([]);
});
