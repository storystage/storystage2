/**
 * Sends one OSC message to MapMap on this computer: `node src/osc.ts /mapmap/play`.
 * Arguments that look like numbers go as int32, the rest as strings. MapMap listens on UDP 12345,
 * on 127.0.0.1 only unless its preferences allow the network.
 */
import { createSocket } from 'node:dgram';

const pad = (b: Buffer) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
const str = (s: string) => pad(Buffer.from(s, 'utf8'));

export function oscMessage(address: string, args: string[]): Buffer {
  const tags = ',' + args.map((a) => (/^-?\d+$/.test(a) ? 'i' : 's')).join('');
  const parts = [str(address), str(tags)];
  for (const a of args) {
    if (/^-?\d+$/.test(a)) {
      const b = Buffer.alloc(4);
      b.writeInt32BE(Number(a));
      parts.push(b);
    } else parts.push(str(a));
  }
  return Buffer.concat(parts);
}

if (import.meta.main) {
  const [address, ...args] = process.argv.slice(2);
  const socket = createSocket('udp4');
  socket.send(oscMessage(address!, args), 12345, '127.0.0.1', () => socket.close());
}
