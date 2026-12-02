import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const PID_FILE = 'floating-pet.pid';
const STOP_FLAG = 'floating-stop.flag';

function resolvePowerShellExe() {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const candidate = join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return existsSync(candidate) ? candidate : 'powershell.exe';
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function getFloatingStatus(dataDir) {
  const pidPath = join(dataDir, PID_FILE);
  if (!existsSync(pidPath)) {
    return { running: false, pid: null, supported: process.platform === 'win32' };
  }
  try {
    const raw = readFileSync(pidPath, 'utf8').trim();
    const pid = Number.parseInt(raw, 10);
    if (isPidAlive(pid)) {
      return { running: true, pid, supported: process.platform === 'win32' };
    }
    try { unlinkSync(pidPath); } catch {}
  } catch {}
  return { running: false, pid: null, supported: process.platform === 'win32' };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function startFloatingPet(pluginRoot, dataDir) {
  if (process.platform !== 'win32') {
    return { running: false, supported: false, error: 'Floating Desktop Pet requires Windows WPF.' };
  }
  const current = getFloatingStatus(dataDir);
  if (current.running) {
    return { running: true, alreadyRunning: true, pid: current.pid, supported: true };
  }

  const stopFlag = join(dataDir, STOP_FLAG);
  try { if (existsSync(stopFlag)) unlinkSync(stopFlag); } catch {}

  const ps1Path = join(pluginRoot, 'desktop', 'floating-pet.ps1');
  if (!existsSync(ps1Path)) {
    return { running: false, pid: null, supported: true, error: `Missing script: ${ps1Path}` };
  }

  let spawnError = null;
  const child = spawn(
    resolvePowerShellExe(),
    [
      '-WindowStyle', 'Hidden',
      '-NoProfile',
      '-STA',
      '-ExecutionPolicy', 'Bypass',
      '-File', ps1Path,
      '-DataDir', dataDir,
      '-PluginRoot', pluginRoot,
    ],
    {
      detached: false,
      stdio: 'ignore',
      windowsHide: true,
    }
  );
  child.on('error', (err) => {
    spawnError = err;
  });
  child.unref();

  for (let i = 0; i < 36; i++) {
    await sleep(125);
    if (spawnError) {
      return { running: false, pid: null, supported: true, error: String(spawnError.message || spawnError) };
    }
    const st = getFloatingStatus(dataDir);
    if (st.running) {
      return { running: true, pid: st.pid, supported: true };
    }
    if (child.exitCode !== null) {
      return {
        running: false,
        pid: null,
        supported: true,
        error: `Floating pet exited early (code ${child.exitCode}).`,
      };
    }
  }

  const alive = isPidAlive(child.pid);
  return alive
    ? { running: true, pid: child.pid, supported: true }
    : { running: false, pid: null, supported: true, error: 'Timed out waiting for floating pet window.' };
}

export async function stopFloatingPet(dataDir) {
  const pidPath = join(dataDir, PID_FILE);
  const stopFlag = join(dataDir, STOP_FLAG);
  const st = getFloatingStatus(dataDir);
  if (!st.running) {
    return { running: false, pid: null, supported: process.platform === 'win32' };
  }

  try {
    writeFileSync(stopFlag, String(Date.now()), 'utf8');
  } catch {}

  for (let i = 0; i < 8; i++) {
    await sleep(100);
    if (!isPidAlive(st.pid)) break;
  }

  if (isPidAlive(st.pid)) {
    try { process.kill(st.pid); } catch {}
  }
  try { if (existsSync(pidPath)) unlinkSync(pidPath); } catch {}
  try { if (existsSync(stopFlag)) unlinkSync(stopFlag); } catch {}
  return { running: false, pid: null, supported: process.platform === 'win32' };
}
