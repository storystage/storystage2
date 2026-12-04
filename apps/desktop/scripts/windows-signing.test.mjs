import { describe, expect, test } from 'vitest';
import {
  TIMESTAMP_URL,
  artifactSigningConfig,
  artifactSigningMetadata,
  artifactSigningSettings,
  readToolPins,
  testSigningConfig,
} from './windows-signing.mjs';

const SETTINGS = {
  ARTIFACT_SIGNING_ENDPOINT: 'https://weu.codesigning.azure.net',
  ARTIFACT_SIGNING_ACCOUNT: 'storystage',
  ARTIFACT_SIGNING_PROFILE: 'sensonido-public',
};

describe('artifactSigningSettings', () => {
  test('takes a region endpoint and two names', () => {
    expect(artifactSigningSettings(SETTINGS)).toEqual({
      endpoint: 'https://weu.codesigning.azure.net',
      account: 'storystage',
      profile: 'sensonido-public',
    });
  });

  test('stops when a setting is missing, so the release never builds unsigned by accident', () => {
    for (const name of Object.keys(SETTINGS)) {
      expect(() => artifactSigningSettings({ ...SETTINGS, [name]: undefined })).toThrow(name);
      expect(() => artifactSigningSettings({ ...SETTINGS, [name]: '' })).toThrow(name);
    }
  });

  test("refuses an endpoint that isn't Artifact Signing's", () => {
    for (const endpoint of [
      'http://weu.codesigning.azure.net',
      'https://weu.codesigning.azure.net.example.com',
      'https://example.com',
    ]) {
      expect(() =>
        artifactSigningSettings({ ...SETTINGS, ARTIFACT_SIGNING_ENDPOINT: endpoint }),
      ).toThrow('ARTIFACT_SIGNING_ENDPOINT');
    }
  });

  test("refuses a name that could break SignTool's metadata", () => {
    expect(() => artifactSigningSettings({ ...SETTINGS, ARTIFACT_SIGNING_ACCOUNT: 'a b' })).toThrow(
      'ARTIFACT_SIGNING_ACCOUNT',
    );
  });
});

describe('artifactSigningMetadata', () => {
  test('names the account and profile, and signs in only through the Azure CLI', () => {
    const metadata = artifactSigningMetadata(artifactSigningSettings(SETTINGS));
    expect(metadata).toMatchObject({
      Endpoint: SETTINGS.ARTIFACT_SIGNING_ENDPOINT,
      CodeSigningAccountName: 'storystage',
      CertificateProfileName: 'sensonido-public',
    });
    expect(metadata.ExcludeCredentials).not.toContain('AzureCliCredential');
    expect(metadata.ExcludeCredentials).toContain('EnvironmentCredential');
    expect(metadata.ExcludeCredentials).toContain('InteractiveBrowserCredential');
  });
});

describe('artifactSigningConfig', () => {
  test("gives Tauri SignTool with the dlib, SHA-256 and Microsoft's timestamp", () => {
    const config = artifactSigningConfig({
      signtool: 'C:\\tools\\signtool.exe',
      dlib: 'C:\\tools\\Azure.CodeSigning.Dlib.dll',
      metadata: 'C:\\a folder\\metadata.json',
    });
    const { cmd, args } = config.bundle.windows.signCommand;
    expect(cmd).toBe('C:\\tools\\signtool.exe');
    expect(args).toEqual([
      'sign',
      '/v',
      '/fd',
      'SHA256',
      '/tr',
      TIMESTAMP_URL,
      '/td',
      'SHA256',
      '/dlib',
      'C:\\tools\\Azure.CodeSigning.Dlib.dll',
      '/dmdf',
      'C:\\a folder\\metadata.json',
      '%1',
    ]);
    expect(TIMESTAMP_URL).toBe('http://timestamp.acs.microsoft.com');
  });
});

describe('testSigningConfig', () => {
  test('signs with the throwaway certificate found by thumbprint', () => {
    const thumbprint = 'A'.repeat(40);
    const { args } = testSigningConfig({ signtool: 'signtool.exe', thumbprint }).bundle.windows
      .signCommand;
    expect(args).toEqual(['sign', '/v', '/fd', 'SHA256', '/sha1', thumbprint, '/s', 'My', '%1']);
  });

  test("refuses what isn't a thumbprint", () => {
    expect(() => testSigningConfig({ signtool: 'signtool.exe', thumbprint: '' })).toThrow();
    expect(() =>
      testSigningConfig({ signtool: 'signtool.exe', thumbprint: 'x'.repeat(40) }),
    ).toThrow();
  });
});

describe('signing-tools.json', () => {
  test('pins SignTool and the Artifact Signing dlib from NuGet, by size and SHA-256', () => {
    const pins = readToolPins();
    expect(pins.source).toBe('https://api.nuget.org/v3-flatcontainer/');
    expect(pins.files.filter((file) => file.signtool)).toHaveLength(1);
    expect(pins.files.filter((file) => file.dlib)).toHaveLength(1);
    for (const file of pins.files) {
      expect(file.file).toMatch(/^[a-z0-9.]+\/[0-9.]+\/[a-z0-9.]+\.nupkg$/);
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(file.bytes).toBeGreaterThan(0);
    }
  });
});
