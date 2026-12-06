const { spawn } = require('node:child_process');
const path = require('node:path');

const electron = require('electron');
const cwd = path.resolve(__dirname, '..');
const child = spawn(electron, ['.', '--disable-gpu'], {
  cwd,
  env: { ...process.env, BETTERWIKI_SMOKE_TEST: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
let settled = false;
const timeout = setTimeout(() => {
  if (settled) return;
  settled = true;
  child.kill();
  console.error('Electron smoke test timed out.');
  process.exitCode = 1;
}, 30000);

function collect(chunk) {
  const text = chunk.toString();
  output += text;
  process.stdout.write(text);
}

child.stdout.on('data', collect);
child.stderr.on('data', collect);
child.on('error', (error) => {
  clearTimeout(timeout);
  if (settled) return;
  settled = true;
  console.error(error);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  clearTimeout(timeout);
  if (settled) return;
  settled = true;
  if (code !== 0 || !output.includes('BETTERWIKI_SMOKE_OK')) {
    console.error(`Electron smoke test failed with exit code ${code}.`);
    process.exitCode = 1;
  }
});
