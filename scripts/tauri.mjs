import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { rustEnvironment } from './rust-env.mjs';
const child = spawn(
  process.execPath,
  [join('node_modules', '@tauri-apps', 'cli', 'tauri.js'), ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: rustEnvironment(),
  },
);
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
