import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

/**
 * The .msi is built from our copy of Tauri's template, which changes only the folder it goes in
 * (WP15.13; spec 05, section 6.7). When this fails after Tauri's CLI is updated, take the new
 * version's template (crates/tauri-bundler/src/bundle/windows/msi/main.wxs in Tauri's repository, at
 * the CLI's tag), put our marked parts into it, and change the version, the hash and, if it has
 * changed, the part of theirs kept below. Change the version in tools/repo/notice-header.txt too.
 */
const TAURI_CLI = '2.12.3';
const THEIRS_SHA256 = 'e371a01628a06730828f9bd24111feacb8bec53c250ccec4b46df756fe0a0198';

/** The part of theirs that our first marked part stands in for. */
const THEIR_SEARCH = `        <!-- NOTE: The order of RegistrySearch elements below matters. In WIX, when multiple
             RegistrySearch elements are listed under a single Property, the LAST successful
             match wins. We list the NSIS default-key search first and the MSI InstallDir
             search second so that the MSI-specific path takes priority when both keys exist. -->
        <Property Id="INSTALLDIR">
          <!-- First attempt: Search for the default key value (this is how the nsis installer stores the path) -->
          <RegistrySearch Id="PrevInstallDirNoName" Root="HKCU" Key="Software\\\\{{manufacturer}}\\\\{{product_name}}" Type="raw" />

          <!-- Second attempt: Search for "InstallDir" which takes priority if found (this is how the msi installer stores the path) -->
          <RegistrySearch Id="PrevInstallDirWithName" Root="HKCU" Key="Software\\\\{{manufacturer}}\\\\{{product_name}}" Name="InstallDir" Type="raw" />
        </Property>
`;

const read = (path) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const template = read('../src-tauri/windows/main.wxs');
const OURS = /^ *<!-- StoryStage begins.*?<!-- StoryStage ends -->\n/gms;

describe('the template the .msi is built from', () => {
  test('is the one from the version of Tauri’s CLI that builds it', () => {
    const cli = JSON.parse(read('../node_modules/@tauri-apps/cli/package.json'));
    expect(cli.version).toBe(TAURI_CLI);
  });

  test('is Tauri’s own, but for our marked parts', () => {
    let first = true;
    const theirs = template.replace(OURS, () => {
      const part = first ? THEIR_SEARCH : '';
      first = false;
      return part;
    });
    expect(createHash('sha256').update(theirs).digest('hex')).toBe(THEIRS_SHA256);
  });

  test('is the one the build uses', () => {
    const config = JSON.parse(read('../src-tauri/tauri.conf.json'));
    expect(config.bundle.windows.wix.template).toBe('windows/main.wxs');
  });

  test('never takes the folder the setup .exe wrote down', () => {
    // The setup .exe writes its folder as the key's unnamed value; ours always ask by name.
    const searches = template.match(/<RegistrySearch Id="PrevInstallDir[^>]*>/g);
    expect(searches).toHaveLength(2);
    for (const search of searches) expect(search).toContain('Name="InstallDir"');
  });

  test('keeps the folder somebody picks who isn’t an administrator', () => {
    expect(template.match(OURS)[0]).toContain('<Property Id="INSTALLDIR" Secure="yes" />');
  });
});
