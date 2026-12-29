// Trial only: the finished files' sizes, checksums and update signatures.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { appendFileSync } from 'node:fs';
import { buildManifest, keyNumber } from '../../apps/desktop/scripts/update-manifest.mjs';
const [dir, version] = process.argv.slice(2);
const text = (b64) => Buffer.from(b64, 'base64').toString('utf8');
const pub = readFileSync(new URL('./pub.txt', import.meta.url), 'utf8').trim();
const raw = Buffer.from(text(pub).split('\n')[1], 'base64').subarray(10);
const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]), format: 'der', type: 'spki' });
const names = readdirSync(dir).filter((n) => !n.endsWith('.sig'));
console.log(`RESULT files: ${readdirSync(dir).join(', ')}`);
console.log(`RESULT the app's key: ${keyNumber(pub)}`);
const sizes = {}, signatures = {};
for (const name of names) {
  const hashes = ['sha256', 'blake2b512'].map((h) => createHash(h));
  for await (const part of createReadStream(`${dir}/${name}`)) for (const h of hashes) h.update(part);
  const [sha, blake] = hashes.map((h) => h.digest());
  sizes[name] = statSync(`${dir}/${name}`).size;
  signatures[name] = readFileSync(`${dir}/${name}.sig`, 'utf8').trim();
  const lines = text(signatures[name]).split('\n');
  const sig = Buffer.from(lines[1], 'base64');
  const kind = sig.subarray(0, 2).toString();
  const good = kind === 'ED' && verify(null, blake, key, sig.subarray(10));
  const trusted = lines[2].slice('trusted comment: '.length);
  const both = verify(null, Buffer.concat([sig.subarray(10), Buffer.from(trusted)]), key, Buffer.from(lines[3], 'base64'));
  console.log(`RESULT ${name}\nRESULT   ${sizes[name]} bytes, SHA-256 ${sha.toString('hex')}\nRESULT   signature ${good}, its comment ${both}: ${trusted.replaceAll('\t', ' | ')}`);
  if (!good || !both) process.exitCode = 1;
  appendFileSync(process.env.GITHUB_OUTPUT, `${name.endsWith('.msi') ? 'msi' : 'setup'}=${sha.toString('hex')}\n`);
}
const manifest = buildManifest(version, names, signatures, sizes, 'Words.', new Date().toISOString(), pub, false);
console.log(`RESULT the update list builds, for ${Object.keys(manifest.platforms).join(', ')}`);
