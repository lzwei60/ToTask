import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
export function rustEnvironment() {
  const dirs = [join(homedir(), '.cargo', 'bin')];
  const toolchains = join(homedir(), '.rustup', 'toolchains');
  if (existsSync(toolchains)) {
    for (const name of readdirSync(toolchains).filter((name) => name.startsWith('stable')))
      dirs.push(join(toolchains, name, 'bin'));
  }
  const env = { ...process.env, PATH: [...dirs, process.env.PATH || ''].join(delimiter) };
  if (process.platform === 'darwin') {
    const libraries = dirs
      .map((dir) => join(dir, '..', 'lib'))
      .filter((dir) => existsSync(join(dir, 'libLLVM.dylib')));
    if (libraries.length)
      env.DYLD_FALLBACK_LIBRARY_PATH = [
        ...libraries,
        process.env.DYLD_FALLBACK_LIBRARY_PATH || '/usr/local/lib:/usr/lib',
      ].join(delimiter);
  }
  return env;
}
