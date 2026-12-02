import { applyHookEvent, mutateState, resolveDataDir } from '../shared/state.mjs';

function readStdinSafe(timeoutMs = 800) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }
    let data = '';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(data);
    };
    const timer = setTimeout(finish, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) finish();
    });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
  });
}

async function main() {
  const cliEvent = process.argv[2] || '';
  const raw = await readStdinSafe();
  let payload = {};
  if (raw && raw.trim()) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = {};
    }
  }
  const eventName = String(payload.hookEventName || cliEvent || '').trim();
  if (eventName) {
    const dataDir = resolveDataDir();
    mutateState(dataDir, (state, now) => applyHookEvent(state, eventName, payload, now));
  }

  if (eventName === 'Stop') {
    process.stdout.write('{"decision":"allow"}\n');
  } else {
    process.stdout.write('{}\n');
  }
}

main().catch(() => {
  const cliEvent = process.argv[2] || '';
  process.stdout.write(cliEvent === 'Stop' ? '{"decision":"allow"}\n' : '{}\n');
});
