// Shared by setup and doctor: is the docker CLI reachable, and is the engine answering? Says exactly why not.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const WINDOWS = process.platform === 'win32';
// Where Docker Desktop puts the CLI when it is installed but not on PATH.
const KNOWN_CLI_PATHS = WINDOWS
  ? [join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Docker', 'Docker', 'resources', 'bin', 'docker.exe')]
  : [
      join(homedir(), '.docker', 'bin', 'docker'),
      '/usr/local/bin/docker',
      '/opt/homebrew/bin/docker',
      '/Applications/Docker.app/Contents/Resources/bin/docker',
    ];

const run = (cmd) => {
  try {
    // Default shell on purpose (cmd.exe on Windows, /bin/sh elsewhere). Commands are fixed strings, never user input.
    return { ok: true, out: execSync(cmd, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 }).toString().trim() };
  } catch (e) {
    return { ok: false, out: `${e.stderr ?? ''}${e.stdout ?? ''}`.toString().trim() || String(e.message) };
  }
};

/** @returns {{ ok: true, version: string } | { ok: false, problem: string, fix: string }} */
export function checkDocker() {
  const onPath = run('docker --version');
  if (!onPath.ok || !onPath.out) {
    const found = KNOWN_CLI_PATHS.find((p) => existsSync(p));
    if (found) {
      const dir = dirname(found);
      const fix = WINDOWS
        ? `Close this terminal window and open a new one. If it still fails, add ${dir} to your PATH (Windows Settings → ` +
          'search "environment variables"), or reinstall Docker Desktop.'
        : `Close this terminal window and open a new one. If it still fails, run:  export PATH="${dir}:$PATH"  (and add ` +
          'that line to ~/.zshrc or ~/.bash_profile), or in Docker Desktop: Settings → Advanced → choose "System" for ' +
          'the CLI tools.';
      return {
        ok: false,
        problem: `Docker Desktop is installed, but the "docker" command isn't on this terminal's PATH (it's at ${found}).`,
        fix,
      };
    }
    return { ok: false, problem: 'Docker is not installed.', fix: 'Install Docker Desktop, open it, and wait for "Engine running".' };
  }
  const info = run('docker info --format "{{.ServerVersion}}"');
  if (!info.ok) {
    return {
      ok: false,
      problem: `The docker command exists but the engine didn't answer:\n      ${info.out.split('\n').slice(0, 3).join('\n      ')}`,
      fix: 'Open Docker Desktop and wait for "Engine running", then try again.',
    };
  }
  return { ok: true, version: info.out };
}
