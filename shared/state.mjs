import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CATALOG, getHat, getScene, getSpecies, getTreat, t, xpForNextLevel } from './catalog.mjs';

export const STATE_FILENAME = 'pet-state.json';

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function isValidDirArg(v) {
  return typeof v === 'string' && v.trim() !== '' && !v.includes('${');
}

export function resolveDataDir(cliDataDir) {
  const candidates = [
    cliDataDir,
    process.env.POCKET_PET_DATA_DIR,
    process.env.PLUGIN_DATA,
    join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'pocket-pet'),
  ];
  const chosen = candidates.find(isValidDirArg) || join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'pocket-pet');
  mkdirSync(chosen, { recursive: true });
  return chosen;
}

export function getStatePath(dataDir) {
  return join(dataDir, STATE_FILENAME);
}

export function defaultState(now = Date.now()) {
  return {
    version: 1,
    pet: {
      name: 'โมจิ',
      species: 'cat',
      companionSpecies: 'none',
      level: 1,
      xp: 0,
      coins: 120,
      hunger: 85,
      happiness: 90,
      energy: 90,
      hat: 'none',
      sleeping: false,
      mood: 'idle',
      moodMessage: 'พร้อมลุยงานด้วยกันแล้ว! ✨',
      moodUntil: 0,
      totalPats: 0,
      totalFeeds: 0,
      totalBalls: 0,
      totalToolsReacted: 0,
      totalPomodoros: 0,
      lastDecayAt: now,
    },
    inventory: {
      hats: [],
      scenes: ['desk', 'sakura'],
      treats: {
        golden_snack: 2,
      },
    },
    settings: {
      artStyle: 'vector',
      scene: 'desk',
      language: 'th',
      soundEnabled: true,
      reactToAgent: true,
      floatingScale: 1.0,
      floatingWalk: true,
      floatingShowPomodoro: true,
    },
    pomodoro: {
      mode: 'work',
      status: 'idle',
      workMinutes: 25,
      breakMinutes: 5,
      remainingMs: 25 * 60 * 1000,
      endsAt: null,
      completedToday: 0,
      lastCompletedDay: new Date(now).toISOString().slice(0, 10),
      lastAlertAt: 0,
      lastAlertMessage: '',
    },
    activityLog: [
      {
        ts: now,
        icon: '🐾',
        text: 'Pocket Pet พร้อมเป็นเพื่อนคู่ใจแล้ว!',
      },
    ],
    updatedAt: now,
  };
}

function mergeWithDefaults(raw, now = Date.now()) {
  const base = defaultState(now);
  if (!raw || typeof raw !== 'object') return base;
  const pet = { ...base.pet, ...(raw.pet || {}) };
  if (!CATALOG.species.some((s) => s.id === pet.species)) pet.species = 'cat';
  if (pet.companionSpecies !== 'none' && !CATALOG.species.some((s) => s.id === pet.companionSpecies)) {
    pet.companionSpecies = 'none';
  }
  const inventory = {
    hats: Array.isArray(raw.inventory?.hats) ? [...new Set(raw.inventory.hats)] : [...base.inventory.hats],
    scenes: Array.isArray(raw.inventory?.scenes)
      ? [...new Set(['desk', 'sakura', ...raw.inventory.scenes])]
      : [...base.inventory.scenes],
    treats: { ...(raw.inventory?.treats || base.inventory.treats) },
  };
  const settings = { ...base.settings, ...(raw.settings || {}) };
  if (!['chibi', 'pixel', 'vector'].includes(settings.artStyle)) settings.artStyle = 'chibi';
  if (!['th', 'en'].includes(settings.language)) settings.language = 'th';
  if (!inventory.scenes.includes(settings.scene)) settings.scene = 'desk';
  settings.floatingScale = Math.max(0.75, Math.min(1.5, Number(settings.floatingScale) || 1.0));

  const pomodoro = { ...base.pomodoro, ...(raw.pomodoro || {}) };
  const today = new Date(now).toISOString().slice(0, 10);
  if (pomodoro.lastCompletedDay !== today) {
    pomodoro.completedToday = 0;
    pomodoro.lastCompletedDay = today;
  }

  return {
    version: 1,
    pet,
    inventory,
    settings,
    pomodoro,
    activityLog: Array.isArray(raw.activityLog) ? raw.activityLog.slice(0, 15) : base.activityLog,
    updatedAt: Number(raw.updatedAt) || now,
  };
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function readState(dataDir, now = Date.now()) {
  const path = getStatePath(dataDir);
  if (!existsSync(path)) {
    return defaultState(now);
  }
  for (let i = 0; i < 5; i++) {
    try {
      const content = readFileSync(path, 'utf8');
      return mergeWithDefaults(JSON.parse(content), now);
    } catch (err) {
      if (i < 4 && (err?.code === 'EBUSY' || err?.code === 'EPERM' || err instanceof SyntaxError)) {
        sleepSync(20);
        continue;
      }
      return defaultState(now);
    }
  }
  return defaultState(now);
}

export function writeStateAtomic(dataDir, state) {
  mkdirSync(dataDir, { recursive: true });
  const target = getStatePath(dataDir);
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify(state, null, 2);
  let lastErr = null;
  for (let i = 0; i < 5; i++) {
    try {
      writeFileSync(tmp, payload, 'utf8');
      renameSync(tmp, target);
      return state;
    } catch (err) {
      lastErr = err;
      try {
        if (existsSync(tmp)) unlinkSync(tmp);
      } catch {}
      if (i < 4 && (err?.code === 'EPERM' || err?.code === 'EBUSY' || err?.code === 'EACCES')) {
        sleepSync(25 * (i + 1));
        continue;
      }
      // Fallback direct write on Windows lock contention
      try {
        writeFileSync(target, payload, 'utf8');
        return state;
      } catch (e2) {
        lastErr = e2;
      }
    }
  }
  throw lastErr;
}

export function addActivity(state, icon, text, now = Date.now()) {
  const list = Array.isArray(state.activityLog) ? [...state.activityLog] : [];
  list.unshift({ ts: now, icon, text });
  state.activityLog = list.slice(0, 15);
}

export function grantRewards(state, xpGain, coinGain, now = Date.now()) {
  const pet = state.pet;
  pet.xp = Math.max(0, (Number(pet.xp) || 0) + xpGain);
  pet.coins = Math.max(0, (Number(pet.coins) || 0) + coinGain);
  let leveledUp = false;
  while (pet.xp >= xpForNextLevel(pet.level)) {
    pet.xp -= xpForNextLevel(pet.level);
    pet.level += 1;
    pet.coins += 25;
    pet.happiness = clamp(pet.happiness + 15, 0, 100);
    pet.energy = clamp(pet.energy + 15, 0, 100);
    leveledUp = true;
  }
  if (leveledUp) {
    const lang = state.settings?.language || 'th';
    pet.mood = 'celebrating';
    pet.moodMessage = `${t(lang, 'ctxLevelUp')} Lv.${pet.level} (+25 🪙)`;
    pet.moodUntil = now + 8000;
    addActivity(state, '🌟', `Lv.${pet.level} — ${t(lang, 'ctxLevelUp')}`, now);
  }
  return leveledUp;
}

export function applyDecay(state, now = Date.now()) {
  const pet = state.pet;
  const elapsedMs = Math.max(0, now - (Number(pet.lastDecayAt) || now));
  const mins = elapsedMs / 60000;
  if (mins >= 1) {
    pet.hunger = clamp(pet.hunger - mins * 0.35, 10, 100);
    pet.happiness = clamp(pet.happiness - mins * 0.25, 15, 100);
    if (pet.sleeping) {
      pet.energy = clamp(pet.energy + mins * 2.5, 0, 100);
      if (pet.energy >= 100) {
        pet.sleeping = false;
        pet.mood = 'idle';
      }
    } else {
      pet.energy = clamp(pet.energy - mins * 0.2, 10, 100);
    }
    pet.lastDecayAt = now;
  }

  // Expire temporary mood
  if (pet.moodUntil && now > pet.moodUntil && !pet.sleeping) {
    pet.mood = 'idle';
    pet.moodUntil = 0;
  } else if (pet.sleeping) {
    pet.mood = 'sleep';
  }

  // Resolve Pomodoro live countdown transitions
  resolvePomodoroTick(state, now);
  return state;
}

export function resolvePomodoroTick(state, now = Date.now()) {
  const pomo = state.pomodoro;
  const lang = state.settings?.language || 'th';
  if (pomo.status !== 'running' || !pomo.endsAt) return state;

  const remaining = pomo.endsAt - now;
  if (remaining > 0) {
    pomo.remainingMs = remaining;
    return state;
  }

  if (pomo.mode === 'work') {
    pomo.completedToday = (Number(pomo.completedToday) || 0) + 1;
    state.pet.totalPomodoros = (Number(state.pet.totalPomodoros) || 0) + 1;
    const msg = t(lang, 'pomoEyeMsg');
    pomo.mode = 'break';
    pomo.status = 'running';
    pomo.remainingMs = Math.max(1, pomo.breakMinutes) * 60 * 1000;
    pomo.endsAt = now + pomo.remainingMs;
    pomo.lastAlertAt = now;
    pomo.lastAlertMessage = msg;
    state.pet.sleeping = false;
    state.pet.mood = 'celebrating';
    state.pet.moodMessage = msg;
    state.pet.moodUntil = now + 12000;
    grantRewards(state, 40, 30, now);
    addActivity(state, '🍅', `${msg} (+40 XP, +30 🪙)`, now);
  } else {
    const msg = t(lang, 'pomoBackMsg');
    pomo.mode = 'work';
    pomo.status = 'idle';
    pomo.remainingMs = Math.max(1, pomo.workMinutes) * 60 * 1000;
    pomo.endsAt = null;
    pomo.lastAlertAt = now;
    pomo.lastAlertMessage = msg;
    state.pet.mood = 'excited';
    state.pet.moodMessage = msg;
    state.pet.moodUntil = now + 8000;
    addActivity(state, '👀', msg, now);
  }
  return state;
}

export function applyHookEvent(state, eventName, payload = {}, now = Date.now()) {
  applyDecay(state, now);
  if (state.settings?.reactToAgent === false) return state;

  const lang = state.settings?.language || 'th';
  const pet = state.pet;
  const toolName = String(payload?.toolCall?.name || '').toLowerCase();
  const hasError = Boolean(payload?.error) || String(payload?.terminationReason || '').toUpperCase() === 'ERROR';

  if (eventName === 'SessionStart') {
    pet.sleeping = false;
    pet.mood = 'excited';
    pet.moodMessage = t(lang, 'hookSessionStart');
    pet.moodUntil = now + 7000;
    addActivity(state, '✨', pet.moodMessage, now);
  } else if (eventName === 'PreInvocation') {
    pet.sleeping = false;
    pet.mood = 'thinking';
    pet.moodMessage = t(lang, 'hookPreInvocation');
    pet.moodUntil = now + 12000;
  } else if (eventName === 'PostToolUse') {
    pet.sleeping = false;
    pet.totalToolsReacted = (Number(pet.totalToolsReacted) || 0) + 1;
    if (hasError) {
      pet.mood = 'startled';
      pet.moodMessage = t(lang, 'hookError');
      pet.moodUntil = now + 8000;
      addActivity(state, '🩹', `${toolName || 'tool'}: ${pet.moodMessage}`, now);
    } else if (/read|search|grep|find|list|view|web/.test(toolName)) {
      pet.mood = 'reading';
      pet.moodMessage = t(lang, 'hookReading');
      pet.moodUntil = now + 8000;
    } else {
      pet.mood = 'coding';
      pet.moodMessage = t(lang, 'hookCoding');
      pet.moodUntil = now + 8000;
    }
    grantRewards(state, 5, 3, now);
  } else if (eventName === 'PostInvocation') {
    pet.sleeping = false;
    pet.mood = 'working';
    pet.moodMessage = t(lang, 'hookPostInvocation');
    pet.moodUntil = now + 8000;
  } else if (eventName === 'Stop') {
    pet.sleeping = false;
    if (hasError) {
      pet.mood = 'comfort';
      pet.moodMessage = t(lang, 'hookStopError');
      pet.moodUntil = now + 10000;
      addActivity(state, '🫂', pet.moodMessage, now);
    } else {
      pet.mood = 'celebrating';
      pet.moodMessage = t(lang, 'hookStopDone');
      pet.moodUntil = now + 10000;
      grantRewards(state, 15, 10, now);
      addActivity(state, '🎉', `${pet.moodMessage} (+15 XP, +10 🪙)`, now);
    }
  }

  state.updatedAt = now;
  return state;
}

export function performPetAction(state, action, treatId = null, now = Date.now()) {
  applyDecay(state, now);
  const lang = state.settings?.language || 'th';
  const pet = state.pet;
  const sp = getSpecies(pet.species);
  const foodName = lang === 'en' ? sp.favoriteFoodEn : sp.favoriteFoodTh;

  if (action === 'pat') {
    pet.sleeping = false;
    pet.happiness = clamp(pet.happiness + 12, 0, 100);
    pet.totalPats = (Number(pet.totalPats) || 0) + 1;
    pet.mood = 'happy';
    pet.moodMessage = t(lang, 'ctxPat');
    pet.moodUntil = now + 6000;
    grantRewards(state, 8, 4, now);
    addActivity(state, '💖', `${pet.name}: ${pet.moodMessage} (+8 XP)`, now);
  } else if (action === 'feed') {
    pet.sleeping = false;
    pet.hunger = clamp(pet.hunger + 22, 0, 100);
    pet.happiness = clamp(pet.happiness + 8, 0, 100);
    pet.energy = clamp(pet.energy + 6, 0, 100);
    pet.totalFeeds = (Number(pet.totalFeeds) || 0) + 1;
    pet.mood = 'happy';
    pet.moodMessage = `${foodName}! ${t(lang, 'ctxFeed')}`;
    pet.moodUntil = now + 6000;
    grantRewards(state, 10, 5, now);
    addActivity(state, '🍖', `${foodName} (+10 XP)`, now);
  } else if (action === 'ball') {
    pet.sleeping = false;
    pet.happiness = clamp(pet.happiness + 18, 0, 100);
    pet.energy = clamp(pet.energy - 8, 5, 100);
    pet.hunger = clamp(pet.hunger - 4, 5, 100);
    pet.totalBalls = (Number(pet.totalBalls) || 0) + 1;
    pet.mood = 'play';
    pet.moodMessage = t(lang, 'ctxBall');
    pet.moodUntil = now + 6000;
    grantRewards(state, 14, 8, now);
    addActivity(state, '⚽', `${pet.moodMessage} (+14 XP, +8 🪙)`, now);
  } else if (action === 'nap') {
    pet.sleeping = true;
    pet.mood = 'sleep';
    pet.moodMessage = t(lang, 'ctxNap');
    pet.moodUntil = 0;
    addActivity(state, '💤', pet.moodMessage, now);
  } else if (action === 'wake') {
    pet.sleeping = false;
    pet.energy = clamp(pet.energy + 10, 0, 100);
    pet.mood = 'excited';
    pet.moodMessage = t(lang, 'ctxWake');
    pet.moodUntil = now + 5000;
    addActivity(state, '☀️', pet.moodMessage, now);
  } else if (action === 'toggle_sleep') {
    return performPetAction(state, pet.sleeping ? 'wake' : 'nap', null, now);
  } else if (action === 'use_treat') {
    const treat = getTreat(treatId);
    const qty = Number(state.inventory?.treats?.[treatId] || 0);
    if (!treat || qty <= 0) {
      throw new Error(lang === 'en' ? 'No treat available in pouch.' : 'ไม่มีขนมชนิดนี้ในกระเป๋า');
    }
    state.inventory.treats[treatId] = qty - 1;
    pet.sleeping = false;
    pet.hunger = clamp(pet.hunger + treat.hungerBoost, 0, 100);
    pet.happiness = clamp(pet.happiness + treat.happinessBoost, 0, 100);
    pet.energy = clamp(pet.energy + treat.energyBoost, 0, 100);
    pet.mood = 'celebrating';
    pet.moodMessage = `${treat.emoji} ${lang === 'en' ? treat.nameEn : treat.nameTh}!`;
    pet.moodUntil = now + 7000;
    grantRewards(state, treat.xpGain, 10, now);
    addActivity(state, treat.emoji, `${lang === 'en' ? treat.nameEn : treat.nameTh} (+${treat.xpGain} XP)`, now);
  } else if (action === 'wave' || action === 'dance' || action === 'sit' || action === 'stretch' || action === 'spin') {
    const poseCfg = {
      wave: { dur: 5000, msgKey: 'ctxWave', icon: '👋', happy: 4, xp: 4, coins: 2, energy: 0 },
      dance: { dur: 8000, msgKey: 'ctxDance', icon: '💃', happy: 6, xp: 4, coins: 2, energy: 0 },
      sit: { dur: 12000, msgKey: 'ctxSit', icon: '🪑', happy: 4, xp: 0, coins: 0, energy: 4 },
      stretch: { dur: 5000, msgKey: 'ctxStretch', icon: '🧘', happy: 4, xp: 0, coins: 0, energy: 4 },
      spin: { dur: 4500, msgKey: 'ctxSpin', icon: '🌟', happy: 6, xp: 4, coins: 2, energy: 0 },
    }[action];
    pet.sleeping = false;
    pet.happiness = clamp(pet.happiness + poseCfg.happy, 0, 100);
    if (poseCfg.energy) {
      pet.energy = clamp(pet.energy + poseCfg.energy, 0, 100);
    }
    pet.mood = action;
    pet.moodMessage = t(lang, poseCfg.msgKey);
    pet.moodUntil = now + poseCfg.dur;
    if (poseCfg.xp > 0 || poseCfg.coins > 0) {
      grantRewards(state, poseCfg.xp, poseCfg.coins, now);
    }
    addActivity(state, poseCfg.icon, `${pet.name}: ${pet.moodMessage}`, now);
  }

  state.updatedAt = now;
  return state;
}

export function updateSettings(state, patch = {}, now = Date.now()) {
  if (typeof patch.name === 'string' && patch.name.trim()) {
    state.pet.name = patch.name.trim().slice(0, 24);
  }
  if (typeof patch.species === 'string' && CATALOG.species.some((s) => s.id === patch.species)) {
    state.pet.species = patch.species;
    const sp = getSpecies(patch.species);
    addActivity(state, sp.emoji, `${sp.nameTh} (${sp.nameEn})`, now);
  }
  if (patch.companionSpecies === 'none' || (typeof patch.companionSpecies === 'string' && CATALOG.species.some((s) => s.id === patch.companionSpecies))) {
    state.pet.companionSpecies = patch.companionSpecies;
  }
  if (['chibi', 'pixel', 'vector'].includes(patch.artStyle)) {
    state.settings.artStyle = patch.artStyle;
  }
  if (typeof patch.scene === 'string' && state.inventory.scenes.includes(patch.scene)) {
    state.settings.scene = patch.scene;
  }
  if (['th', 'en'].includes(patch.language)) {
    state.settings.language = patch.language;
  }
  if (typeof patch.soundEnabled === 'boolean') {
    state.settings.soundEnabled = patch.soundEnabled;
  }
  if (typeof patch.reactToAgent === 'boolean') {
    state.settings.reactToAgent = patch.reactToAgent;
  }
  if (patch.floatingScale !== undefined) {
    state.settings.floatingScale = Math.max(0.75, Math.min(1.5, Number(patch.floatingScale) || 1.0));
  }
  if (typeof patch.floatingWalk === 'boolean') {
    state.settings.floatingWalk = patch.floatingWalk;
  }
  if (typeof patch.floatingShowPomodoro === 'boolean') {
    state.settings.floatingShowPomodoro = patch.floatingShowPomodoro;
  }
  state.updatedAt = now;
  return state;
}

export function performShopAction(state, { kind, itemId, action = 'buy_or_equip' }, now = Date.now()) {
  const lang = state.settings?.language || 'th';
  if (kind === 'hat') {
    if (itemId === 'none' || action === 'unequip') {
      state.pet.hat = 'none';
      state.updatedAt = now;
      return state;
    }
    const hat = getHat(itemId);
    if (!hat) throw new Error('Unknown hat');
    const owned = state.inventory.hats.includes(itemId);
    if (!owned) {
      if (state.pet.coins < hat.price) {
        throw new Error(lang === 'en' ? 'Not enough coins!' : 'เหรียญไม่พอจ้า!');
      }
      state.pet.coins -= hat.price;
      state.inventory.hats.push(itemId);
      addActivity(state, hat.emoji, `${lang === 'en' ? hat.nameEn : hat.nameTh} (-${hat.price} 🪙)`, now);
    }
    state.pet.hat = itemId;
  } else if (kind === 'scene') {
    const sc = getScene(itemId);
    if (!sc) throw new Error('Unknown scene');
    const owned = state.inventory.scenes.includes(itemId);
    if (!owned) {
      if (state.pet.coins < sc.price) {
        throw new Error(lang === 'en' ? 'Not enough coins!' : 'เหรียญไม่พอจ้า!');
      }
      state.pet.coins -= sc.price;
      state.inventory.scenes.push(itemId);
      addActivity(state, sc.emoji, `${lang === 'en' ? sc.nameEn : sc.nameTh} (-${sc.price} 🪙)`, now);
    }
    state.settings.scene = itemId;
  } else if (kind === 'treat') {
    const treat = getTreat(itemId);
    if (!treat) throw new Error('Unknown treat');
    if (state.pet.coins < treat.price) {
      throw new Error(lang === 'en' ? 'Not enough coins!' : 'เหรียญไม่พอจ้า!');
    }
    state.pet.coins -= treat.price;
    state.inventory.treats[itemId] = (Number(state.inventory.treats[itemId]) || 0) + 1;
    addActivity(state, treat.emoji, `+1 ${lang === 'en' ? treat.nameEn : treat.nameTh} (-${treat.price} 🪙)`, now);
  }
  state.updatedAt = now;
  return state;
}

export function performPomodoroAction(state, { action, workMinutes, breakMinutes }, now = Date.now()) {
  resolvePomodoroTick(state, now);
  const pomo = state.pomodoro;
  const lang = state.settings?.language || 'th';

  if (Number.isFinite(Number(workMinutes)) && Number(workMinutes) >= 1 && Number(workMinutes) <= 120) {
    pomo.workMinutes = Math.round(Number(workMinutes));
  }
  if (Number.isFinite(Number(breakMinutes)) && Number(breakMinutes) >= 1 && Number(breakMinutes) <= 60) {
    pomo.breakMinutes = Math.round(Number(breakMinutes));
  }

  if (action === 'configure') {
    if (pomo.status === 'idle') {
      pomo.remainingMs = (pomo.mode === 'work' ? pomo.workMinutes : pomo.breakMinutes) * 60 * 1000;
    }
  } else if (action === 'start') {
    const mins = pomo.mode === 'work' ? pomo.workMinutes : pomo.breakMinutes;
    const ms = pomo.status === 'paused' && pomo.remainingMs > 0 ? pomo.remainingMs : mins * 60 * 1000;
    pomo.status = 'running';
    pomo.remainingMs = ms;
    pomo.endsAt = now + ms;
    state.pet.sleeping = false;
    state.pet.mood = pomo.mode === 'work' ? 'working' : 'happy';
    state.pet.moodMessage = pomo.mode === 'work' ? `${t(lang, 'pomoWork')} ${pomo.workMinutes}m 💪` : t(lang, 'pomoEyeMsg');
    state.pet.moodUntil = now + 6000;
  } else if (action === 'pause') {
    if (pomo.status === 'running' && pomo.endsAt) {
      pomo.remainingMs = Math.max(1000, pomo.endsAt - now);
    }
    pomo.status = 'paused';
    pomo.endsAt = null;
  } else if (action === 'resume') {
    const ms = Math.max(1000, pomo.remainingMs || pomo.workMinutes * 60 * 1000);
    pomo.status = 'running';
    pomo.endsAt = now + ms;
  } else if (action === 'reset') {
    pomo.mode = 'work';
    pomo.status = 'idle';
    pomo.remainingMs = pomo.workMinutes * 60 * 1000;
    pomo.endsAt = null;
  } else if (action === 'skip') {
    if (pomo.mode === 'work') {
      pomo.mode = 'break';
      pomo.status = 'running';
      pomo.remainingMs = pomo.breakMinutes * 60 * 1000;
      pomo.endsAt = now + pomo.remainingMs;
      pomo.lastAlertAt = now;
      pomo.lastAlertMessage = t(lang, 'pomoEyeMsg');
      state.pet.mood = 'happy';
      state.pet.moodMessage = pomo.lastAlertMessage;
      state.pet.moodUntil = now + 8000;
    } else {
      pomo.mode = 'work';
      pomo.status = 'idle';
      pomo.remainingMs = pomo.workMinutes * 60 * 1000;
      pomo.endsAt = null;
    }
  }

  state.updatedAt = now;
  return state;
}

export function mutateState(dataDir, mutatorFn, now = Date.now()) {
  const current = readState(dataDir, now);
  const next = mutatorFn(current, now) || current;
  return writeStateAtomic(dataDir, next);
}
