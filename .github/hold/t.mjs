import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
const path = process.argv[2];
const script = `
    $ErrorActionPreference = 'Stop'
    $file = [IO.File]::Open($env:HELD_FILE, 'Open', 'Read', 'None')
    [Console]::Out.WriteLine('held')
    [Console]::In.ReadLine() | Out-Null
    $file.Dispose()`;
const shell = spawn('powershell', ['-NoProfile', '-Command', script], { env: { ...process.env, HELD_FILE: path } });
let said = '';
shell.stdout.on('data', (d) => (said += d));
shell.stderr.on('data', (d) => (said += d));
shell.on('exit', (c) => console.log('exit', c, JSON.stringify(said.slice(0, 600))));
const t = Date.now();
while (!said.includes('held') && Date.now() - t < 20000) await new Promise((r) => setTimeout(r, 100));
console.log('said', JSON.stringify(said));
try { console.log('read', readFileSync(path, 'utf8')); } catch (e) { console.log('refused', e.code); }
shell.stdin.end('\n');
