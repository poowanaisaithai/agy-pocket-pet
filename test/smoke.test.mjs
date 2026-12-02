import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { CATALOG } from '../shared/catalog.mjs';
import { startFloatingPet, stopFloatingPet } from '../server/floating-launcher.mjs';
import { computeRigPose } from '../ui/rig-model.js';
import {
  applyHookEvent,
  defaultState,
  performPetAction,
  performPomodoroAction,
  performShopAction,
  readState,
  resolvePomodoroTick,
  updateSettings,
} from '../shared/state.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = dirname(__dirname);

test('built HTML is self-contained, syntax-valid, and under 10 MiB', () => {
  const htmlPath = join(PLUGIN_ROOT, 'dist', 'pet-app.html');
  const html = readFileSync(htmlPath, 'utf8');
  assert.ok(html.length > 5000, 'Built HTML should be populated');
  assert.ok(Buffer.byteLength(html, 'utf8') < 10 * 1024 * 1024, 'Under 10 MiB limit');
  assert.equal(/<script[^>]+src=/i.test(html), false, 'No external <script src=...>');
  assert.equal(/<link[^>]+href=/i.test(html), false, 'No external <link href=...>');
  assert.equal(html.includes('<!-- __INLINE_JS__ -->'), false, 'Marker must not appear in built HTML');
  assert.equal(html.includes('"\\\\$&"'), true, 'Escaped $& replacement pattern must be preserved cleanly');

  const match = html.match(/<script>\n?([\s\S]*?)\n?<\/script>/);
  assert.ok(match && match[1], 'Inline script block exists');
  assert.doesNotThrow(() => new vm.Script(match[1]), 'Inline JS must compile without syntax errors');
});

test('state unit tests: species, art styles, actions, leveling, shop, and Pomodoro rewards', () => {
  let now = 1_700_000_000_000;
  const st = defaultState(now);

  for (const sp of CATALOG.species) {
    updateSettings(st, { species: sp.id, artStyle: 'chibi' }, now);
    assert.equal(st.pet.species, sp.id);
    assert.equal(st.settings.artStyle, 'chibi');
    updateSettings(st, { artStyle: 'vector' }, now);
    assert.equal(st.settings.artStyle, 'vector');
    updateSettings(st, { artStyle: 'pixel' }, now);
    assert.equal(st.settings.artStyle, 'pixel');
  }

  performPetAction(st, 'pat', null, now);
  assert.equal(st.pet.totalPats, 1);
  assert.ok(st.pet.xp >= 8);

  performPetAction(st, 'feed', null, now);
  assert.equal(st.pet.totalFeeds, 1);

  performPetAction(st, 'ball', null, now);
  assert.equal(st.pet.totalBalls, 1);

  for (const pose of ['wave', 'dance', 'sit', 'stretch', 'spin']) {
    performPetAction(st, pose, null, now);
    assert.equal(st.pet.mood, pose);
    assert.equal(st.pet.sleeping, false);
  }

  // Shop buy & equip hat + scene + use treat
  const startCoins = st.pet.coins;
  performShopAction(st, { kind: 'hat', itemId: 'crown', action: 'buy_or_equip' }, now);
  assert.equal(st.pet.hat, 'crown');
  assert.equal(st.pet.coins, startCoins - 50);

  performShopAction(st, { kind: 'scene', itemId: 'neon', action: 'buy_or_equip' }, now);
  assert.equal(st.settings.scene, 'neon');

  performPetAction(st, 'use_treat', 'golden_snack', now);
  assert.equal(st.inventory.treats.golden_snack, 1);

  // Pomodoro start + completion transition to break with +40 XP & +30 coins
  const coinsBeforePomo = st.pet.coins;
  performPomodoroAction(st, { action: 'start', workMinutes: 1, breakMinutes: 1 }, now);
  assert.equal(st.pomodoro.status, 'running');
  assert.equal(st.pomodoro.mode, 'work');

  resolvePomodoroTick(st, now + 61_000);
  assert.equal(st.pomodoro.mode, 'break');
  assert.equal(st.pomodoro.completedToday, 1);
  assert.ok(st.pet.coins >= coinsBeforePomo + 30);
});

test('lifecycle hooks handle all 5 events cleanly and mutate state', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'pocket-pet-hooks-'));
  try {
    const hookScript = join(PLUGIN_ROOT, 'scripts', 'pet-hook.mjs');
    const events = [
      { name: 'SessionStart', payload: { hookEventName: 'SessionStart', conversationId: 'c1' } },
      { name: 'PreInvocation', payload: { hookEventName: 'PreInvocation', invocationNum: 1 } },
      {
        name: 'PostToolUse',
        payload: { hookEventName: 'PostToolUse', toolCall: { id: 't1', name: 'edit_file' } },
      },
      { name: 'PostInvocation', payload: { hookEventName: 'PostInvocation', invocationNum: 1 } },
      { name: 'Stop', payload: { hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL' } },
    ];

    for (const ev of events) {
      const stdout = execFileSync('node', [hookScript, ev.name], {
        input: JSON.stringify(ev.payload),
        env: { ...process.env, POCKET_PET_DATA_DIR: tempDir },
        encoding: 'utf8',
      });
      const parsed = JSON.parse(stdout.trim());
      if (ev.name === 'Stop') {
        assert.notEqual(parsed.decision, 'continue');
      } else {
        assert.deepEqual(parsed, {});
      }
    }

    const st = readState(tempDir);
    assert.equal(st.pet.totalToolsReacted, 1);
    assert.equal(st.pet.mood, 'celebrating');
    assert.ok(st.pet.xp >= 20);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('articulated Live Chibi rig computes finite distinct joint transforms across all 6 species and poses', () => {
  const moods = ['idle', 'coding', 'sleep', 'celebrating', 'wave', 'dance', 'sit', 'stretch', 'spin'];
  for (const sp of CATALOG.species) {
    for (const m of moods) {
      const pose = computeRigPose(sp.id, m, 12, { isWalking: m === 'idle', lookX: 1, lookY: -1 });
      for (const val of [
        pose.torso.x, pose.torso.y, pose.torso.rot, pose.torso.scaleX, pose.torso.scaleY,
        pose.head.x, pose.head.y, pose.head.rot, pose.head.parallaxX, pose.head.parallaxY,
        pose.earL.rot, pose.earR.rot, pose.armL.rot, pose.armR.rot,
        pose.legL.rot, pose.legR.rot, pose.tail.rot1, pose.tail.rot2,
        pose.wingL.rot, pose.wingR.rot, pose.collarBell.rot, pose.spinScaleX,
      ]) {
        assert.equal(Number.isFinite(val), true, `Expected finite rig value for ${sp.id} mood=${m}`);
      }
    }
    const wavePose = computeRigPose(sp.id, 'wave', 10, {});
    assert.ok(wavePose.armR.rot < -1.5, `wave raises right arm for ${sp.id}`);
    assert.equal(wavePose.armR.showPawPad, true);

    const stretchPose = computeRigPose(sp.id, 'stretch', 10, {});
    assert.ok(stretchPose.armL.rot < -2.0 && stretchPose.armR.rot > 2.0, `stretch raises both arms for ${sp.id}`);
    assert.equal(stretchPose.mouth.mode, 'yawn');

    const sitPose = computeRigPose(sp.id, 'sit', 10, {});
    assert.ok(sitPose.torso.sitDrop > 0);

    const tailHit = computeRigPose(sp.id, 'idle', 5, { hitZone: 'tail', hitTimer: 30 });
    assert.equal(tailHit.eyes.mode, 'startled');
    const bellyHit = computeRigPose(sp.id, 'idle', 5, { hitZone: 'belly', hitTimer: 30 });
    assert.equal(bellyHit.eyes.mode, 'laugh');
  }
});

test('MCP stdio server exposes UI metadata, resource, and tools end-to-end', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'pocket-pet-mcp-'));
  const serverPath = join(PLUGIN_ROOT, 'server', 'index.mjs');

  const child = spawn('node', [serverPath, `--data-dir=${tempDir}`], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const pending = new Map();
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });

  let nextId = 1;
  const rpc = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 8000);
      pending.set(id, {
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
      });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });

  const notify = (method, params = {}) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  };

  try {
    const initRes = await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
      clientInfo: { name: 'smoke-test', version: '1.0.0' },
    });
    assert.equal(initRes.result.serverInfo.name, 'pocket-pet');
    notify('notifications/initialized', {});

    const toolsRes = await rpc('tools/list', {});
    const tools = toolsRes.result.tools;
    const openTool = tools.find((t) => t.name === 'open_pocket_pet');
    assert.ok(openTool, 'open_pocket_pet exists');
    assert.equal(openTool._meta?.ui?.resourceUri, 'ui://pocket-pet/app.html');
    const eps = openTool._meta?.['com.google.antigravity/ui']?.entrypoints || [];
    assert.ok(eps.some((e) => e.type === 'aux_pane'));
    assert.ok(eps.some((e) => e.type === 'global'));

    const getTool = tools.find((t) => t.name === 'pet_get_state');
    assert.deepEqual(getTool._meta?.ui?.visibility, ['app']);

    const resList = await rpc('resources/list', {});
    assert.ok(resList.result.resources.some((r) => r.uri === 'ui://pocket-pet/app.html'));

    const resRead = await rpc('resources/read', { uri: 'ui://pocket-pet/app.html' });
    assert.equal(resRead.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(resRead.result.contents[0].text.includes('<canvas id="petCanvas">'));

    const openCall = await rpc('tools/call', { name: 'open_pocket_pet', arguments: {} });
    assert.equal(openCall.result.structuredContent.state.pet.species, 'cat');

    await rpc('tools/call', { name: 'pet_action', arguments: { action: 'feed' } });
    await rpc('tools/call', {
      name: 'pet_update_settings',
      arguments: { species: 'dragon', artStyle: 'vector' },
    });
    const shopCall = await rpc('tools/call', {
      name: 'pet_shop_action',
      arguments: { kind: 'hat', itemId: 'wizard', action: 'buy_or_equip' },
    });
    assert.equal(shopCall.result.structuredContent.state.pet.species, 'dragon');
    assert.equal(shopCall.result.structuredContent.state.settings.artStyle, 'vector');
    assert.equal(shopCall.result.structuredContent.state.pet.hat, 'wizard');

    const pomoCall = await rpc('tools/call', {
      name: 'pet_pomodoro_action',
      arguments: { action: 'start', workMinutes: 20, breakMinutes: 2 },
    });
    assert.equal(pomoCall.result.structuredContent.state.pomodoro.status, 'running');

    const poseCall = await rpc('tools/call', {
      name: 'pet_action',
      arguments: { action: 'dance' },
    });
    assert.equal(poseCall.result.structuredContent.state.pet.mood, 'dance');
  } finally {
    child.kill();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('floating launcher starts and stops WPF overlay cleanly on Windows', { skip: process.platform !== 'win32' }, async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'pocket-pet-float-'));
  try {
    const started = await startFloatingPet(PLUGIN_ROOT, tempDir);
    assert.equal(started.running, true, started.error || 'Floating pet should start');
    assert.equal(Number.isInteger(started.pid), true, 'Valid PID expected');
    assert.equal(existsSync(join(tempDir, 'floating-pet.pid')), true, 'PID file should exist');

    const stopped = await stopFloatingPet(tempDir);
    assert.equal(stopped.running, false, 'Floating pet should stop cleanly');
  } finally {
    await stopFloatingPet(tempDir).catch(() => {});
    rmSync(tempDir, { recursive: true, force: true });
  }
});
