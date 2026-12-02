import { App, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import CATALOG from '../shared/catalog.json';
import { PetHabitatRenderer, drawSpeciesPreview } from './renderer.js';

const app = new App({ name: 'Pocket Pet', version: '1.0.0' }, {});

let currentState = null;
let currentFloating = { running: false, pid: null, supported: true };
let activeTab = 'play';
let shopSubTab = 'hats';
let pollTimer = null;
let tickTimer = null;
let inFlightPoll = false;
let audioCtx = null;
let lastRenderSig = '';
let lastSpeciesRenderSig = '';

function tr(key) {
  const lang = currentState?.settings?.language || 'th';
  return CATALOG.i18n[lang]?.[key] ?? CATALOG.i18n.th[key] ?? key;
}

function playSound(kind) {
  if (!currentState?.settings?.soundEnabled) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    const playTone = (freq, start, dur, type = 'sine', gainVal = 0.08) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(gainVal, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur);
    };

    if (kind === 'pat') {
      playTone(587, 0, 0.08, 'triangle');
      playTone(784, 0.07, 0.12, 'triangle');
    } else if (kind === 'feed') {
      playTone(440, 0, 0.07, 'square', 0.04);
      playTone(554, 0.08, 0.07, 'square', 0.04);
      playTone(659, 0.16, 0.12, 'square', 0.04);
    } else if (kind === 'pomodoro') {
      playTone(523, 0, 0.15);
      playTone(659, 0.15, 0.15);
      playTone(784, 0.3, 0.25);
    } else if (kind === 'levelup') {
      [523, 659, 784, 1046].forEach((f, i) => playTone(f, i * 0.08, 0.16, 'triangle', 0.09));
    } else {
      playTone(660, 0, 0.05, 'sine', 0.05);
    }
  } catch {}
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el || !msg) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function xpForLevel(level) {
  return 100 + (Math.max(1, Number(level) || 1) - 1) * 45;
}

function applyPayload(payload) {
  if (!payload || !payload.state) return;
  const prevLevel = currentState?.pet?.level;
  const prevAlert = currentState?.pomodoro?.lastAlertAt;
  currentState = payload.state;
  if (payload.floating) currentFloating = payload.floating;
  renderer.setState(currentState);
  if (prevLevel && currentState.pet.level > prevLevel) {
    playSound('levelup');
    renderer.triggerCelebrate();
    showToast(`🎉 ${tr('ctxLevelUp')} Lv.${currentState.pet.level}`);
  }
  if (prevAlert && currentState.pomodoro?.lastAlertAt > prevAlert) {
    playSound('pomodoro');
    showToast(currentState.pomodoro.lastAlertMessage);
  }
  renderUI();
}

async function callServer(toolName, args = {}) {
  try {
    const res = await app.callServerTool({ name: toolName, arguments: args });
    if (res?.isError) {
      const errTxt = res?.content?.[0]?.text || 'Action failed';
      showToast(errTxt);
      return null;
    }
    if (res?.structuredContent) {
      applyPayload(res.structuredContent);
    }
    return res;
  } catch (err) {
    showToast(String(err?.message || err || 'Action failed'));
    return null;
  }
}

function formatMs(ms) {
  const sec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function getDisplayRemainingMs(pomo) {
  if (!pomo) return 25 * 60 * 1000;
  if (pomo.status === 'running' && pomo.endsAt) {
    return Math.max(0, pomo.endsAt - Date.now());
  }
  return Math.max(0, pomo.remainingMs || 0);
}

function renderHeader() {
  const st = currentState;
  const pet = st.pet;
  const sp = CATALOG.species.find((s) => s.id === pet.species) || CATALOG.species[0];
  document.getElementById('petEmoji').textContent = sp.emoji;
  document.getElementById('petName').textContent = pet.name;
  document.getElementById('petLevelBadge').textContent = `Lv.${pet.level}`;
  const need = xpForLevel(pet.level);
  const pct = Math.min(100, Math.round((pet.xp / need) * 100));
  document.getElementById('xpFill').style.width = `${pct}%`;
  document.getElementById('xpText').textContent = `${pet.xp}/${need} XP`;
  document.getElementById('coinsText').textContent = `${pet.coins}`;

  const styleBtn = document.getElementById('quickStyleBtn');
  if (st.settings.artStyle === 'chibi') styleBtn.textContent = '🌸 Chibi HD';
  else if (st.settings.artStyle === 'vector') styleBtn.textContent = '🎀 Live Chibi';
  else styleBtn.textContent = '👾 Pixel';

  const floatBtn = document.getElementById('quickFloatBtn');
  if (!currentFloating.supported) {
    floatBtn.style.display = 'none';
  } else {
    floatBtn.style.display = 'inline-flex';
    floatBtn.textContent = currentFloating.running ? `🪟 ${tr('floatingRunning')}` : `🪟 ${tr('floatingLaunch')}`;
    floatBtn.classList.toggle('active', Boolean(currentFloating.running));
  }

  // Speech bubble & mood badge above canvas
  const bubble = document.getElementById('speechBubble');
  const moodMsg = pet.moodMessage || '';
  if (moodMsg) {
    bubble.textContent = moodMsg;
    bubble.style.display = 'block';
  } else {
    bubble.style.display = 'none';
  }

  const pomoBadge = document.getElementById('canvasPomoBadge');
  if (st.pomodoro.status !== 'idle') {
    const icon = st.pomodoro.mode === 'break' ? '👀' : '🍅';
    pomoBadge.textContent = `${icon} ${formatMs(getDisplayRemainingMs(st.pomodoro))}`;
    pomoBadge.style.display = 'inline-flex';
  } else {
    pomoBadge.style.display = 'none';
  }
}

function renderTabsBar() {
  const map = {
    play: tr('tabPlay'),
    shop: tr('tabShop'),
    pomodoro: tr('tabPomodoro'),
    settings: tr('tabSettings'),
  };
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const id = btn.dataset.tab;
    btn.textContent = map[id] || id;
    btn.classList.toggle('active', activeTab === id);
  });
  document.querySelectorAll('.tab-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.dataset.pane === activeTab);
  });
}

function renderPlayPane() {
  const st = currentState;
  const pet = st.pet;
  const lang = st.settings.language;

  document.getElementById('btnPat').textContent = `💖 ${tr('pat')}`;
  document.getElementById('btnFeed').textContent = `🍖 ${tr('feed')}`;
  document.getElementById('btnBall').textContent = `⚽ ${tr('ball')}`;
  document.getElementById('btnNap').textContent = pet.sleeping ? `☀️ ${tr('wake')}` : `💤 ${tr('nap')}`;

  document.getElementById('posesTitle').textContent = `✨ ${tr('posesTitle')}`;
  const poseLabels = {
    wave: `👋 ${tr('poseWave')}`,
    dance: `💃 ${tr('poseDance')}`,
    sit: `🪑 ${tr('poseSit')}`,
    stretch: `🧘 ${tr('poseStretch')}`,
    spin: `🌟 ${tr('poseSpin')}`,
  };
  document.querySelectorAll('.pose-btn').forEach((btn) => {
    const p = btn.dataset.pose;
    if (poseLabels[p]) btn.textContent = poseLabels[p];
    btn.style.borderColor = !pet.sleeping && pet.mood === p ? 'var(--accent)' : '';
  });

  document.getElementById('lblHunger').textContent = `${tr('hunger')} ${pet.hunger}%`;
  document.getElementById('barHunger').style.width = `${pet.hunger}%`;
  document.getElementById('lblHappy').textContent = `${tr('happiness')} ${pet.happiness}%`;
  document.getElementById('barHappy').style.width = `${pet.happiness}%`;
  document.getElementById('lblEnergy').textContent = `${tr('energy')} ${pet.energy}%`;
  document.getElementById('barEnergy').style.width = `${pet.energy}%`;

  // Treats pouch
  document.getElementById('treatsTitle').textContent = `🎒 ${tr('treatsPocket')}`;
  const pouch = document.getElementById('treatsPouch');
  pouch.innerHTML = '';
  for (const treat of CATALOG.treats) {
    const qty = Number(st.inventory?.treats?.[treat.id] || 0);
    const btn = document.createElement('button');
    btn.className = 'chip-btn';
    btn.disabled = qty <= 0;
    btn.textContent = `${treat.emoji} ${lang === 'en' ? treat.nameEn : treat.nameTh} ×${qty}`;
    btn.title = lang === 'en' ? treat.descEn : treat.descTh;
    btn.onclick = async () => {
      playSound('feed');
      renderer.triggerFeed(treat.emoji);
      await callServer('pet_action', { action: 'use_treat', treatId: treat.id });
    };
    pouch.appendChild(btn);
  }

  // Activity feed
  document.getElementById('activityTitle').textContent = tr('activityTitle');
  const feedEl = document.getElementById('activityList');
  feedEl.innerHTML = '';
  for (const ev of (st.activityLog || []).slice(0, 6)) {
    const row = document.createElement('div');
    row.className = 'activity-row';
    const timeStr = new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    row.innerHTML = `<span class="act-icon">${ev.icon || '🐾'}</span><span class="act-text"></span><span class="act-time">${timeStr}</span>`;
    row.querySelector('.act-text').textContent = ev.text;
    feedEl.appendChild(row);
  }
}

function renderShopPane() {
  const st = currentState;
  const lang = st.settings.language;

  document.getElementById('subHats').textContent = `🎩 ${tr('shopHats')}`;
  document.getElementById('subScenes').textContent = `🖼️ ${tr('shopScenes')}`;
  document.getElementById('subTreats').textContent = `🍪 ${tr('shopTreats')}`;
  document.querySelectorAll('.sub-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.sub === shopSubTab);
  });

  const grid = document.getElementById('shopGrid');
  grid.innerHTML = '';

  if (shopSubTab === 'hats') {
    for (const h of CATALOG.hats) {
      const owned = st.inventory.hats.includes(h.id);
      const equipped = st.pet.hat === h.id;
      const card = document.createElement('div');
      card.className = `shop-card ${equipped ? 'equipped' : ''}`;
      const name = lang === 'en' ? h.nameEn : h.nameTh;
      const btnLabel = equipped ? tr('unequip') : owned ? tr('equip') : `${tr('buy')} ${h.price} 🪙`;
      card.innerHTML = `<div class="shop-emoji">${h.emoji}</div><div class="shop-name"></div><button class="mini-btn"></button>`;
      card.querySelector('.shop-name').textContent = name;
      const btn = card.querySelector('.mini-btn');
      btn.textContent = btnLabel;
      if (!owned && st.pet.coins < h.price) btn.disabled = true;
      btn.onclick = async () => {
        playSound('click');
        await callServer('pet_shop_action', {
          kind: 'hat',
          itemId: h.id,
          action: equipped ? 'unequip' : 'buy_or_equip',
        });
      };
      grid.appendChild(card);
    }
  } else if (shopSubTab === 'scenes') {
    for (const sc of CATALOG.scenes) {
      const owned = st.inventory.scenes.includes(sc.id);
      const active = st.settings.scene === sc.id;
      const card = document.createElement('div');
      card.className = `shop-card ${active ? 'equipped' : ''}`;
      const name = lang === 'en' ? sc.nameEn : sc.nameTh;
      const btnLabel = active ? tr('activeScene') : owned ? tr('useScene') : `${tr('buy')} ${sc.price} 🪙`;
      card.innerHTML = `<div class="shop-emoji">${sc.emoji}</div><div class="shop-name"></div><button class="mini-btn"></button>`;
      card.querySelector('.shop-name').textContent = name;
      const btn = card.querySelector('.mini-btn');
      btn.textContent = btnLabel;
      if (active || (!owned && st.pet.coins < sc.price)) btn.disabled = true;
      btn.onclick = async () => {
        playSound('click');
        await callServer('pet_shop_action', { kind: 'scene', itemId: sc.id, action: 'buy_or_equip' });
      };
      grid.appendChild(card);
    }
  } else {
    for (const trItem of CATALOG.treats) {
      const qty = Number(st.inventory?.treats?.[trItem.id] || 0);
      const card = document.createElement('div');
      card.className = 'shop-card';
      const name = `${lang === 'en' ? trItem.nameEn : trItem.nameTh} (×${qty})`;
      const desc = lang === 'en' ? trItem.descEn : trItem.descTh;
      card.innerHTML = `<div class="shop-emoji">${trItem.emoji}</div><div class="shop-name"></div><div class="shop-desc"></div><button class="mini-btn"></button>`;
      card.querySelector('.shop-name').textContent = name;
      card.querySelector('.shop-desc').textContent = desc;
      const btn = card.querySelector('.mini-btn');
      btn.textContent = `${tr('buy')} ${trItem.price} 🪙`;
      if (st.pet.coins < trItem.price) btn.disabled = true;
      btn.onclick = async () => {
        playSound('feed');
        await callServer('pet_shop_action', { kind: 'treat', itemId: trItem.id, action: 'buy_or_equip' });
      };
      grid.appendChild(card);
    }
  }
}

function renderPomodoroPane() {
  const st = currentState;
  const p = st.pomodoro;
  const remMs = getDisplayRemainingMs(p);
  const totalMs = (p.mode === 'break' ? p.breakMinutes : p.workMinutes) * 60 * 1000;
  const progress = totalMs > 0 ? Math.max(0, Math.min(1, 1 - remMs / totalMs)) : 0;

  document.getElementById('pomoModeLabel').textContent = p.mode === 'break' ? `👀 ${tr('pomoBreak')}` : `🍅 ${tr('pomoWork')}`;
  document.getElementById('pomoClock').textContent = formatMs(remMs);
  document.getElementById('pomoCompleted').textContent = `${tr('pomoCompleted')}: ${p.completedToday || 0}`;

  const ring = document.getElementById('pomoRing');
  const deg = Math.round(progress * 360);
  const ringColor = p.mode === 'break' ? '#10B981' : '#FF5E7E';
  ring.style.background = `conic-gradient(${ringColor} ${deg}deg, var(--border-subtle) ${deg}deg)`;

  const mainBtn = document.getElementById('pomoMainBtn');
  if (p.status === 'running') mainBtn.textContent = `⏸️ ${tr('pomoPause')}`;
  else if (p.status === 'paused') mainBtn.textContent = `▶️ ${tr('pomoResume')}`;
  else mainBtn.textContent = `▶️ ${tr('pomoStart')}`;

  document.getElementById('pomoResetBtn').textContent = `🔄 ${tr('pomoReset')}`;
  document.getElementById('pomoSkipBtn').textContent = `⏭️ ${tr('pomoSkip')}`;
  document.getElementById('pomoPresetsLabel').textContent = tr('pomoPresets');
  document.getElementById('lblCustomWork').textContent = tr('pomoCustomWork');
  document.getElementById('lblCustomBreak').textContent = tr('pomoCustomBreak');

  const workIn = document.getElementById('inputWorkMin');
  const breakIn = document.getElementById('inputBreakMin');
  if (document.activeElement !== workIn) workIn.value = p.workMinutes;
  if (document.activeElement !== breakIn) breakIn.value = p.breakMinutes;
}

function renderSettingsPane() {
  const st = currentState;
  const lang = st.settings.language;

  document.getElementById('lblSetName').textContent = tr('setName');
  document.getElementById('btnSaveName').textContent = tr('setSaveName');
  const nameIn = document.getElementById('inputPetName');
  if (document.activeElement !== nameIn) nameIn.value = st.pet.name;

  document.getElementById('lblSetSpecies').textContent = tr('setSpecies');
  const speciesSig = `${st.pet.species}|${st.pet.companionSpecies}|${st.settings.artStyle}|${lang}`;
  if (speciesSig !== lastSpeciesRenderSig) {
    lastSpeciesRenderSig = speciesSig;
    const spGrid = document.getElementById('speciesGrid');
    spGrid.innerHTML = '';
    for (const sp of CATALOG.species) {
      const btn = document.createElement('button');
      btn.className = `species-card ${st.pet.species === sp.id ? 'active' : ''}`;
      btn.innerHTML = `<canvas width="52" height="52"></canvas><span></span>`;
      btn.querySelector('span').textContent = `${sp.emoji} ${lang === 'en' ? sp.nameEn : sp.nameTh}`;
      drawSpeciesPreview(btn.querySelector('canvas'), sp.id, st.settings.artStyle);
      btn.onclick = async () => {
        playSound('click');
        await callServer('pet_update_settings', { species: sp.id });
      };
      spGrid.appendChild(btn);
    }

    document.getElementById('lblSetCompanion').textContent = tr('setCompanion');
    const compSel = document.getElementById('selectCompanion');
    compSel.innerHTML = `<option value="none">${tr('setNone')}</option>`;
    for (const sp of CATALOG.species) {
      const opt = document.createElement('option');
      opt.value = sp.id;
      opt.textContent = `${sp.emoji} ${lang === 'en' ? sp.nameEn : sp.nameTh}`;
      compSel.appendChild(opt);
    }
    compSel.value = st.pet.companionSpecies || 'none';
  } else {
    document.getElementById('lblSetCompanion').textContent = tr('setCompanion');
  }

  document.getElementById('lblArtStyle').textContent = tr('setArtStyle');
  document.getElementById('btnStyleChibi').textContent = `🌸 ${tr('styleChibi')}`;
  document.getElementById('btnStylePixel').textContent = `👾 ${tr('stylePixel')}`;
  document.getElementById('btnStyleVector').textContent = `🎀 ${tr('styleVector')}`;
  document.getElementById('btnStyleChibi').classList.toggle('active', st.settings.artStyle === 'chibi');
  document.getElementById('btnStylePixel').classList.toggle('active', st.settings.artStyle === 'pixel');
  document.getElementById('btnStyleVector').classList.toggle('active', st.settings.artStyle === 'vector');

  document.getElementById('lblLang').textContent = tr('setLanguage');
  document.getElementById('btnLangTh').classList.toggle('active', st.settings.language === 'th');
  document.getElementById('btnLangEn').classList.toggle('active', st.settings.language === 'en');

  document.getElementById('lblSound').textContent = tr('setSound');
  document.getElementById('chkSound').checked = Boolean(st.settings.soundEnabled);

  document.getElementById('lblReactAgent').textContent = tr('setReactAgent');
  document.getElementById('chkReactAgent').checked = Boolean(st.settings.reactToAgent);

  document.getElementById('lblFloatingSection').textContent = tr('setFloatingHeader');
  document.getElementById('lblFloatScale').textContent = `${tr('setFloatingScale')}: ${Math.round(st.settings.floatingScale * 100)}%`;
  document.getElementById('rangeFloatScale').value = st.settings.floatingScale;
  document.getElementById('lblFloatWalk').textContent = tr('setFloatingWalk');
  document.getElementById('chkFloatWalk').checked = Boolean(st.settings.floatingWalk);
  document.getElementById('lblFloatPomo').textContent = tr('setFloatingPomo');
  document.getElementById('chkFloatPomo').checked = Boolean(st.settings.floatingShowPomodoro);
}

function renderUI(force = false) {
  if (!currentState) return;
  const sig = `${currentState.updatedAt}|${Boolean(currentFloating.running)}|${activeTab}|${shopSubTab}`;
  if (!force && sig === lastRenderSig) {
    if (currentState.pomodoro?.status === 'running') {
      renderHeader();
      if (activeTab === 'pomodoro') renderPomodoroPane();
    }
    return;
  }
  lastRenderSig = sig;
  renderHeader();
  renderTabsBar();
  if (activeTab === 'play') renderPlayPane();
  else if (activeTab === 'shop') renderShopPane();
  else if (activeTab === 'pomodoro') renderPomodoroPane();
  else if (activeTab === 'settings') renderSettingsPane();
}

const canvasEl = document.getElementById('petCanvas');
const renderer = new PetHabitatRenderer(canvasEl, {
  onPatPet: async () => {
    playSound('pat');
    await callServer('pet_action', { action: 'pat' });
  },
  onTicklePet: async () => {
    playSound('pat');
    showToast(tr('ctxTickle'));
    await callServer('pet_action', { action: 'pat' });
  },
  onPokeTail: () => {
    playSound('click');
    showToast(tr('ctxTailPoke'));
  },
});

// Bind static UI event handlers
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.onclick = () => {
    activeTab = btn.dataset.tab;
    renderUI();
  };
});

document.querySelectorAll('.sub-btn').forEach((btn) => {
  btn.onclick = () => {
    shopSubTab = btn.dataset.sub;
    renderShopPane();
  };
});

document.getElementById('quickStyleBtn').onclick = async () => {
  if (!currentState) return;
  playSound('click');
  const order = ['vector', 'chibi', 'pixel'];
  const idx = order.indexOf(currentState.settings.artStyle);
  const next = order[(idx + 1) % order.length];
  await callServer('pet_update_settings', { artStyle: next });
};

document.getElementById('quickFloatBtn').onclick = async () => {
  const btn = document.getElementById('quickFloatBtn');
  if (btn.disabled) return;
  playSound('click');
  btn.disabled = true;
  btn.textContent = '⏳ ...';
  try {
    await callServer('pet_toggle_floating', { action: currentFloating.running ? 'stop' : 'start' });
  } finally {
    btn.disabled = false;
    renderUI(true);
  }
};

document.getElementById('btnPat').onclick = async () => {
  playSound('pat');
  renderer.triggerPat();
  await callServer('pet_action', { action: 'pat' });
};
document.getElementById('btnFeed').onclick = async () => {
  playSound('feed');
  renderer.triggerFeed('🍖');
  await callServer('pet_action', { action: 'feed' });
};
document.getElementById('btnBall').onclick = async () => {
  playSound('pat');
  renderer.launchBall();
  await callServer('pet_action', { action: 'ball' });
};
document.getElementById('btnNap').onclick = async () => {
  playSound('click');
  await callServer('pet_action', { action: 'toggle_sleep' });
};

document.querySelectorAll('.pose-btn').forEach((btn) => {
  btn.onclick = async () => {
    const pose = btn.dataset.pose;
    if (!pose) return;
    playSound(pose === 'dance' || pose === 'spin' ? 'pat' : 'click');
    renderer.triggerPose(pose, pose === 'sit' ? 200 : 130);
    await callServer('pet_action', { action: pose });
  };
});

// Pomodoro events
document.getElementById('pomoMainBtn').onclick = async () => {
  const status = currentState?.pomodoro?.status;
  playSound('click');
  if (status === 'running') await callServer('pet_pomodoro_action', { action: 'pause' });
  else if (status === 'paused') await callServer('pet_pomodoro_action', { action: 'resume' });
  else await callServer('pet_pomodoro_action', { action: 'start' });
};
document.getElementById('pomoResetBtn').onclick = async () => {
  playSound('click');
  await callServer('pet_pomodoro_action', { action: 'reset' });
};
document.getElementById('pomoSkipBtn').onclick = async () => {
  playSound('click');
  await callServer('pet_pomodoro_action', { action: 'skip' });
};
document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.onclick = async () => {
    playSound('click');
    const w = Number(btn.dataset.work);
    const b = Number(btn.dataset.break);
    await callServer('pet_pomodoro_action', { action: 'reset', workMinutes: w, breakMinutes: b });
    await callServer('pet_pomodoro_action', { action: 'start' });
  };
});
document.getElementById('btnApplyCustomPomo').onclick = async () => {
  const w = Number(document.getElementById('inputWorkMin').value);
  const b = Number(document.getElementById('inputBreakMin').value);
  await callServer('pet_pomodoro_action', { action: 'configure', workMinutes: w, breakMinutes: b });
  showToast('⏱️ Saved!');
};

// Settings events
document.getElementById('btnSaveName').onclick = async () => {
  const name = document.getElementById('inputPetName').value.trim();
  if (name) {
    playSound('click');
    await callServer('pet_update_settings', { name });
  }
};
document.getElementById('selectCompanion').onchange = async (e) => {
  await callServer('pet_update_settings', { companionSpecies: e.target.value });
};
document.getElementById('btnStyleChibi').onclick = async () => {
  playSound('click');
  await callServer('pet_update_settings', { artStyle: 'chibi' });
};
document.getElementById('btnStylePixel').onclick = async () => {
  playSound('click');
  await callServer('pet_update_settings', { artStyle: 'pixel' });
};
document.getElementById('btnStyleVector').onclick = async () => {
  playSound('click');
  await callServer('pet_update_settings', { artStyle: 'vector' });
};
document.getElementById('btnLangTh').onclick = async () => {
  await callServer('pet_update_settings', { language: 'th' });
};
document.getElementById('btnLangEn').onclick = async () => {
  await callServer('pet_update_settings', { language: 'en' });
};
document.getElementById('chkSound').onchange = async (e) => {
  await callServer('pet_update_settings', { soundEnabled: e.target.checked });
};
document.getElementById('chkReactAgent').onchange = async (e) => {
  await callServer('pet_update_settings', { reactToAgent: e.target.checked });
};
document.getElementById('rangeFloatScale').onchange = async (e) => {
  await callServer('pet_update_settings', { floatingScale: Number(e.target.value) });
};
document.getElementById('chkFloatWalk').onchange = async (e) => {
  await callServer('pet_update_settings', { floatingWalk: e.target.checked });
};
document.getElementById('chkFloatPomo').onchange = async (e) => {
  await callServer('pet_update_settings', { floatingShowPomodoro: e.target.checked });
};

// Register handlers BEFORE connect()
app.ontoolinput = () => {};
app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    applyPayload(result.structuredContent);
  }
};
app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init() {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  renderer.start();

  // Wait briefly for host ontoolresult before falling back to pet_get_state
  await new Promise((r) => setTimeout(r, 200));
  if (!currentState) {
    await callServer('pet_get_state', {});
  }

  // Smooth 1s local clock update for Pomodoro display + 1.5s guarded server sync
  tickTimer = setInterval(() => {
    if (!currentState) return;
    if (currentState.pomodoro?.status === 'running') {
      const rem = getDisplayRemainingMs(currentState.pomodoro);
      renderHeader();
      if (activeTab === 'pomodoro') renderPomodoroPane();
      if (rem <= 0 && !inFlightPoll) {
        inFlightPoll = true;
        callServer('pet_get_state', {}).finally(() => { inFlightPoll = false; });
      }
    }
  }, 1000);

  pollTimer = setInterval(() => {
    if (document.hidden || inFlightPoll) return;
    inFlightPoll = true;
    callServer('pet_get_state', {}).finally(() => { inFlightPoll = false; });
  }, 1500);
}

init().catch((err) => {
  showToast(String(err?.message || err));
});
