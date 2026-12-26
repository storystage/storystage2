import { createReadStream, readFileSync, statSync } from 'node:fs';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import { basename, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';

/** What the workflow made: the releases, the other key's signature and this server's certificate. */
export const MADE = process.env.STORYSTAGE_UPDATE_TEST ?? '';

export type Version = '0.0.1' | '0.0.2';

/** A release's folder, laid out as release.yml publishes it. */
export const release = (version: Version) => join(MADE, 'releases', `v${version}`);

export interface Manifest {
  version: string;
  platforms: Record<string, { signature: string; url: string; bytes: number }>;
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
  private trouble: Trouble = {};
  private server: Server;

  constructor() {
    this.server = createServer(
      { key: readFileSync(join(MADE, 'tls.key')), cert: readFileSync(join(MADE, 'tls.crt')) },
      (request, response) => {
        const host = request.headers.host ?? '';
        // With any question after the file's name, which the app must never ask.
        const asked = (request.url ?? '/').slice(1);
        const path = decodeURIComponent(`/${asked}`);
        this.asked.push({ host, path, headers: request.headers });
        if (host !== FILES)
          response.writeHead(302, { location: `https://${FILES}/${asked}` }).end();
        else void this.send(path, response);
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

  private async send(path: string, response: ServerResponse) {
    const [where = '', name = ''] = path.replace(DOWNLOADS, '').split('/');
    if (name === 'latest.json') {
      const manifest = this.lists.get(where);
      response.writeHead(manifest ? 200 : 404).end(manifest && JSON.stringify(manifest));
      return;
    }
    const file = join(MADE, 'releases', where, basename(name));
    const size = statSync(file, { throwIfNoEntry: false })?.size;
    if (size === undefined) {
      response.writeHead(404).end();
      return;
    }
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
