// Signs the Windows app while Tauri builds it (WP15.4, decision 0085, spec 05 section 4.5).
//
// Tauri runs `bundle.windows.signCommand` on every file it makes: the app's .exe, the NSIS
// installer's plugins and uninstaller, the installer, and the MSI. This script fetches SignTool
// and Azure Artifact Signing's client, each checked against its size and SHA-256 pinned in
// src-tauri/signing-tools.json, and writes a Tauri config that signs with them, to pass to
// `tauri build --config`.
//
//   node windows-signing.mjs azure <dir>          Artifact Signing, from ARTIFACT_SIGNING_ENDPOINT,
//                                                 ARTIFACT_SIGNING_ACCOUNT and
//                                                 ARTIFACT_SIGNING_PROFILE; the sign-in is
//                                                 azure/login's, so no secret is stored
//   node windows-signing.mjs test <dir> <sha1>    a throwaway certificate in the user's store, for
//                                                 CI to prove every file is signed
//
// Each prints the config's path. Artifact Signing's certificates last three days, so every
// signature is timestamped; the throwaway certificate's aren't, to keep CI off the network.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchModel } from './fetch-models.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));

export const TIMESTAMP_URL = 'http://timestamp.acs.microsoft.com';

export const readToolPins = () =>
  JSON.parse(readFileSync(join(here, '../src-tauri/signing-tools.json'), 'utf8'));

/** Checks the three Artifact Signing settings, so a typo fails here and not in SignTool. */
export function artifactSigningSettings(env) {
  const endpoint = env.ARTIFACT_SIGNING_ENDPOINT ?? '';
  const account = env.ARTIFACT_SIGNING_ACCOUNT ?? '';
  const profile = env.ARTIFACT_SIGNING_PROFILE ?? '';
  if (!/^https:\/\/[a-z0-9]+\.codesigning\.azure\.net\/?$/.test(endpoint)) {
    throw new Error(`ARTIFACT_SIGNING_ENDPOINT isn't a region's endpoint: "${endpoint}"`);
  }
  for (const [name, value] of [
    ['ARTIFACT_SIGNING_ACCOUNT', account],
    ['ARTIFACT_SIGNING_PROFILE', profile],
  ]) {
    if (!/^[A-Za-z0-9-]{3,100}$/.test(value)) throw new Error(`${name} isn't a name: "${value}"`);
  }
  return { endpoint, account, profile };
}

/** The dlib's metadata.json. Only the Azure CLI sign-in that azure/login leaves is tried. */
export function artifactSigningMetadata({ endpoint, account, profile }) {
  return {
    Endpoint: endpoint,
    CodeSigningAccountName: account,
    CertificateProfileName: profile,
    ExcludeCredentials: [
      'EnvironmentCredential',
      'WorkloadIdentityCredential',
      'ManagedIdentityCredential',
      'SharedTokenCacheCredential',
      'VisualStudioCredential',
      'VisualStudioCodeCredential',
      'AzurePowerShellCredential',
      'AzureDeveloperCliCredential',
      'InteractiveBrowserCredential',
    ],
  };
}

/** Tauri's config: SignTool with the dlib, SHA-256 and Microsoft's timestamp. */
export function artifactSigningConfig({ signtool, dlib, metadata }) {
  return signCommand(signtool, [
    'sign',
    '/v',
    '/fd',
    'SHA256',
    '/tr',
    TIMESTAMP_URL,
    '/td',
    'SHA256',
    '/dlib',
    dlib,
    '/dmdf',
    metadata,
    '%1',
  ]);
}

/** Tauri's config for CI's throwaway certificate, found by its thumbprint. */
export function testSigningConfig({ signtool, thumbprint }) {
  if (!/^[0-9A-Fa-f]{40}$/.test(thumbprint)) throw new Error(`not a thumbprint: "${thumbprint}"`);
  return signCommand(signtool, [
    'sign',
    '/v',
    '/fd',
    'SHA256',
    '/sha1',
    thumbprint,
    '/s',
    'My',
    '%1',
  ]);
}

// The object form, so paths with spaces stay one argument.
const signCommand = (cmd, args) => ({ bundle: { windows: { signCommand: { cmd, args } } } });

const windowsTar = () =>
  process.env.SystemRoot ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';

/** Fetches and unpacks the pinned tools into `dir`; returns SignTool's and the dlib's paths. */
export async function fetchSigningTools(dir, pins = readToolPins(), fetchImpl = fetch) {
  const paths = {};
  const downloads = join(dir, 'downloads');
  for (const file of pins.files) {
    const name = basename(file.file);
    await fetchModel(
      `${pins.source}${dirname(file.file)}/`,
      { ...file, file: name },
      downloads,
      fetchImpl,
    );
    const into = join(dir, name.replace(/\.nupkg$/, ''));
    mkdirSync(into, { recursive: true });
    // Windows' own tar reads zip files, and a .nupkg is one. Named in full, because Git's tar,
    // often first on the path, takes "C:" for a host.
    execFileSync(windowsTar(), ['-xf', join(downloads, name), '-C', into]);
    if (file.signtool) paths.signtool = resolve(into, file.signtool);
    if (file.dlib) paths.dlib = resolve(into, file.dlib);
  }
  if (!paths.signtool || !paths.dlib)
    throw new Error('signing-tools.json names no SignTool or dlib');
  return paths;
}

async function main([mode, dir, thumbprint]) {
  if (!dir || (mode !== 'azure' && mode !== 'test')) {
    throw new Error('usage: windows-signing.mjs azure <dir> | test <dir> <sha1>');
  }
  const out = resolve(dir);
  let config;
  if (mode === 'azure') {
    const settings = artifactSigningSettings(process.env);
    const { signtool, dlib } = await fetchSigningTools(out);
    const metadata = join(out, 'metadata.json');
    writeFileSync(metadata, `${JSON.stringify(artifactSigningMetadata(settings), null, 2)}\n`);
    config = artifactSigningConfig({ signtool, dlib, metadata });
  } else {
    const { signtool } = await fetchSigningTools(out);
    config = testSigningConfig({ signtool, thumbprint: thumbprint ?? '' });
  }
  const file = join(out, 'signing.conf.json');
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  console.log(file);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
