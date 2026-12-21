import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Agent } from 'undici';
import { z } from 'zod';

// Only server startup configuration can select an SSH destination or identity.
export class SshTunnel {
  readonly endpoint: string;
  private readonly args: (socket: string) => string[];
  private active?: Promise<Agent>;
  private stop?: () => void;

  constructor(env: NodeJS.ProcessEnv) {
    if (env.COMFY_URL) throw Error('Choose COMFY_SSH or COMFY_URL, not both');
    const target = z
      .string()
      .regex(/^(?:[\w.][\w.-]*@)?[\w][\w.-]*$/)
      .parse(env.COMFY_SSH);
    const port = z.coerce.number().int().min(1).max(65535);
    const remote = port.parse(env.COMFY_REMOTE_PORT || 8188);
    const sshPort = env.COMFY_SSH_PORT ? port.parse(env.COMFY_SSH_PORT) : undefined;
    const key = env.COMFY_SSH_KEY;
    this.endpoint = `ssh://${target}${sshPort ? ':' + sshPort : ''}/127.0.0.1:${remote}`;
    const identity = key && (key.startsWith('~/') ? join(homedir(), key.slice(2)) : resolve(key));
    this.args = (socket) => [
      '-NT',
      '-o',
      'BatchMode=yes',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ConnectTimeout=8',
      '-o',
      'ServerAliveInterval=15',
      '-o',
      'ServerAliveCountMax=2',
      '-o',
      'ControlMaster=no',
      '-S',
      'none',
      '-o',
      'ForkAfterAuthentication=no',
      ...(sshPort ? ['-p', String(sshPort)] : []),
      ...(identity ? ['-o', 'IdentitiesOnly=yes', '-i', identity] : []),
      '-L',
      `${socket}:127.0.0.1:${remote}`,
      target,
    ];
  }

  connect() {
    if (this.active) return this.active;
    const opening = this.open();
    this.active = opening;
    void opening.catch(() => {
      if (this.active === opening) this.active = undefined;
    });
    return opening;
  }

  close() {
    this.stop?.();
  }

  private async open() {
    // A private Unix socket avoids a public listener, port conflicts and fallback to local ComfyUI.
    const dir = mkdtempSync('/tmp/whirlpool-');
    const socketPath = join(dir, 'comfy.sock');
    const child = spawn('ssh', this.args(socketPath), { stdio: ['ignore', 'ignore', 'pipe'] });
    const agent = new Agent({ socketPath });
    let reason = '';
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      child.kill();
      void agent.destroy();
      rmSync(dir, { recursive: true, force: true });
      if (this.stop === stop) {
        this.active = undefined;
        this.stop = undefined;
      }
    };
    this.stop = stop;
    child.stderr.on('data', (chunk) => {
      reason = (reason + chunk).slice(-500);
    });
    child.once('error', (err) => {
      reason = err.message;
      stop();
    });
    child.once('exit', stop);
    const deadline = Date.now() + 12000;
    while (!stopped && Date.now() < deadline) {
      if (existsSync(socketPath)) return agent;
      await delay(50);
    }
    stop();
    console.error('ComfyUI SSH:', reason.trim() || 'Tunnel unavailable');
    throw Error(
      'Cannot open SSH tunnel. Check host trust, key and forwarding permissions in the Studio terminal.',
    );
  }
}
