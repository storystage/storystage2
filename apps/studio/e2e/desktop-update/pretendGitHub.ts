import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';

/** What the workflow made: the releases, the other key's signature and this server's certificate. */
export const MADE = process.env.STORYSTAGE_UPDATE_TEST ?? '';

export type Version = '0.0.1' | '0.0.2';

/** A release's folder, laid out as release.yml publishes it. */
export const release = (version: Version) => join(MADE, 'releases', `v${version}`);

interface Installer {
  signature: string;
  url: string;
  bytes: number;
}

export interface Manifest {
  version: string;
  platforms: Record<string, Installer & { small?: Installer & { kept: string } }>;
  [field: string]: unknown;
}

export const manifestOf = (version: Version) =>
  JSON.parse(readFileSync(join(release(version), 'latest.json'), 'utf8')) as Manifest;

/** What goes wrong with a file on its way. */
interface Trouble {
  /** One bit isn't as it was. */
  changed?: boolean;
  /** The connection ends half-way. */
  cut?: boolean;
  /** It comes slowly enough to watch, and the second half, or the last megabyte, waits. */
  hold?: { from: 'half' | 'end'; until: Promise<void> };
}

const DOWNLOADS = '/storystage/storystage2/releases/download/';
/** Where GitHub sends a request for a release's file. */
const FILES = 'release-assets.githubusercontent.com';
const PIECE = 1024 * 1024;

/**
 * github.com, as far as the app can tell: on this computer alone, the workflow's hosts file sends
 * both names here, and the computer trusts this server's certificate.
 */
export class PretendGitHub {
  /** Every request, in order. */
  asked: { host: string; path: string; headers: IncomingHttpHeaders }[] = [];
  /** How many bytes come before the rest is held back. */
  held = 0;
  private lists = new Map<string, Manifest>();
  /** Each release's files but its list, by name, such as `v0.0.2/…-setup.exe`: where each one is. */
  private releases = new Map(
    (['0.0.1', '0.0.2'] as const).flatMap((version) =>
      readdirSync(release(version))
        .filter((name) => name !== 'latest.json')
        .map((name): [string, string] => [`v${version}/${name}`, join(release(version), name)]),
    ),
  );
  private trouble: Trouble = {};
  private server: Server;

  constructor() {
    this.server = createServer(
      { key: readFileSync(join(MADE, 'tls.key')), cert: readFileSync(join(MADE, 'tls.crt')) },
      (request, response) => {
        const host = request.headers.host ?? '';
        const path = request.url ?? '/';
        this.asked.push({ host, path, headers: request.headers });
        // A request is only ever compared. What's sent, and where it's sent on to, come from our own
        // names, so a question after the file's name, which the app must never ask, finds nothing.
        const name = this.names().find((name) => path === DOWNLOADS + name);
        if (name === undefined) response.writeHead(404).end();
        else if (host !== FILES)
          response.writeHead(302, { location: `https://${FILES}${DOWNLOADS}${name}` }).end();
        else void this.send(name, response);
      },
    );
  }

  listen = () =>
    new Promise<void>((done, failed) => {
      this.server.once('error', failed);
      this.server.listen(443, '127.0.0.1', done);
    });

  close = () => {
    this.server.closeAllConnections();
    this.server.close();
  };

  reset() {
    this.asked = [];
    this.lists.clear();
    this.trouble = {};
  }

  /** Puts `manifest` on a channel, or at one version's own address (`update.pin`). */
  list(where: 'channel-stable' | `v${Version}`, manifest: Manifest) {
    this.lists.set(where, manifest);
  }

  /** What happens to the update, until the next call. */
  withTrouble(trouble: Trouble) {
    this.trouble = trouble;
  }

  /** Keeps the rest of the update back. The function it gives lets it go. */
  holdBack(from: 'half' | 'end'): () => void {
    let go = () => {};
    const until = new Promise<void>((done) => (go = done));
    this.trouble = { hold: { from, until } };
    return go;
  }

  /** The files asked for, without the redirects. */
  files = () =>
    this.asked.filter((a) => a.host === FILES).map((a) => a.path.replace(DOWNLOADS, ''));

  /** Everything there is to ask for now. */
  private names = () => [
    ...[...this.lists.keys()].map((where) => `${where}/latest.json`),
    ...this.releases.keys(),
  ];

  private async send(name: string, response: ServerResponse) {
    const file = this.releases.get(name);
    if (file === undefined) {
      response.end(JSON.stringify(this.lists.get(name.replace('/latest.json', ''))));
      return;
    }
    const { size } = statSync(file);
    response.writeHead(200, { 'content-length': size, 'content-type': 'application/octet-stream' });
    const { changed, cut, hold } = this.trouble;
    const half = Math.floor(size / 2);
    const held = (this.held = hold?.from === 'half' ? half : size - PIECE);
    const pieces = async function* () {
      let sent = 0;
      for await (const piece of createReadStream(file, { highWaterMark: PIECE })) {
        const bytes = piece as Buffer;
        const end = sent + bytes.length;
        if (changed && sent <= half && half < end) bytes[half - sent]! ^= 1;
        if (cut && end > half) {
          response.destroy();
          return;
        }
        if (hold) await (end > held ? hold.until : wait(5));
        yield bytes;
        sent = end;
      }
    };
    // The app may cancel, and close the connection.
    await pipeline(pieces, response).catch(() => {});
  }
}
