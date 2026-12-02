import CATALOG from '../shared/catalog.json';
import CHIBI_DATA_URLS from './chibi-assets.generated.js';
import { drawRiggedChibiPet } from './rig-model.js';

const CHIBI_IMAGES = {};
if (typeof Image === 'function') {
  for (const [id, src] of Object.entries(CHIBI_DATA_URLS)) {
    const img = new Image();
    img.src = src;
    CHIBI_IMAGES[id] = img;
  }
}

function getSpecies(id) {
  return CATALOG.species.find((s) => s.id === id) || CATALOG.species[0];
}

function getHat(id) {
  if (!id || id === 'none') return null;
  return CATALOG.hats.find((h) => h.id === id) || null;
}

function getScene(id) {
  return CATALOG.scenes.find((s) => s.id === id) || CATALOG.scenes[0];
}

function makeLinearGrad(ctx, x1, y1, x2, y2, c1, c2) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  return g;
}

function drawMoodProps(ctx, mood, tick, cx, groundY, size, anim = {}) {
  const s = size / 96;
  ctx.save();
  ctx.translate(cx, groundY);

  // Coding / Working glowing mini laptop in front of pet
  if (mood === 'coding' || mood === 'working') {
    const typingBob = Math.sin(tick * 0.65) * 1.2 * s;
    ctx.save();
    ctx.translate(28 * s, -16 * s + typingBob);
    // Glow cone
    const glow = ctx.createRadialGradient(0, -6 * s, 2 * s, 0, -6 * s, 24 * s);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -6 * s, 24 * s, 0, Math.PI * 2);
    ctx.fill();
    // Base keyboard
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.roundRect(-14 * s, 8 * s, 28 * s, 6 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
    // Screen tilted open
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(-12 * s, -10 * s, 24 * s, 18 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
    // Animated code lines
    const colors = ['#38BDF8', '#4ADE80', '#F472B6', '#FACC15'];
    for (let i = 0; i < 4; i++) {
      const len = (7 + ((Math.floor(tick / 6) + i * 3) % 9)) * s;
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-9 * s, (-6 + i * 3.8) * s, len, 2 * s);
    }
    ctx.restore();
  }

  // Thinking animated thought bubble
  if (mood === 'thinking') {
    const floatY = Math.sin(tick * 0.12) * 3 * s;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.arc(24 * s, -68 * s + floatY * 0.4, 3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(31 * s, -77 * s + floatY * 0.7, 4.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(44 * s, -90 * s + floatY, 17 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const bounce = Math.sin(tick * 0.25 - i * 0.9) * 1.8 * s;
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc((37 + i * 7) * s, -90 * s + floatY + bounce, 2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Reading magnifying glass sweep
  if (mood === 'reading') {
    const sweepX = Math.sin(tick * 0.14) * 8 * s;
    const sweepY = Math.cos(tick * 0.18) * 4 * s;
    ctx.save();
    ctx.translate(28 * s + sweepX, -34 * s + sweepY);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(6 * s, 6 * s);
    ctx.lineTo(14 * s, 14 * s);
    ctx.stroke();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.strokeStyle = '#0EA5E9';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Feeding snack flying into mouth
  if ((anim.eatTimer || 0) > 0) {
    const p = 1 - anim.eatTimer / 38;
    const sx = (26 * (1 - p)) * s;
    const sy = (-24 - Math.sin(p * Math.PI) * 28) * s;
    ctx.save();
    ctx.globalAlpha = Math.min(1, anim.eatTimer / 8);
    ctx.font = `${Math.round(18 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(anim.eatEmoji || '🍪', sx, sy);
    ctx.restore();
  }

  // Sleeping pulsing snot bubble
  if (mood === 'sleep') {
    const r = (4 + Math.sin(tick * 0.09) * 2.2) * s;
    ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(14 * s, -32 * s, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Startled / Comfort sweatdrop
  if (mood === 'startled' || mood === 'comfort') {
    const dy = (tick % 24) * 0.25 * s;
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.moveTo(28 * s, -62 * s + dy);
    ctx.quadraticCurveTo(33 * s, -52 * s + dy, 28 * s, -50 * s + dy);
    ctx.quadraticCurveTo(23 * s, -52 * s + dy, 28 * s, -62 * s + dy);
    ctx.fill();
  }

  ctx.restore();
}

export function drawPixelPet(ctx, speciesId, frameKey, hatId, cx, groundY, scale, flipX, anim = {}) {
  const sp = getSpecies(speciesId);
  const rows = sp.pixelFrames[frameKey] || sp.pixelFrames.idle1;
  const px = scale;
  const spriteW = 16 * px;
  const spriteH = 16 * px;
  const sx = anim.squash ? 1 + anim.squash : 1;
  const sy = anim.squash ? 1 - anim.squash * 0.85 : 1;
  const tilt = anim.tilt || 0;
  const jumpY = anim.jumpY || 0;

  ctx.save();
  ctx.translate(cx, groundY + jumpY);
  ctx.rotate(tilt);
  ctx.scale((flipX ? -1 : 1) * sx, sy);
  ctx.translate(0, -spriteH);
  ctx.imageSmoothingEnabled = false;

  // Soft pixel aura when celebrating
  if (anim.mood === 'celebrating') {
    ctx.shadowColor = 'rgba(255, 209, 102, 0.6)';
    ctx.shadowBlur = 10;
  }

  for (let y = 0; y < 16; y++) {
    const row = rows[y];
    for (let x = 0; x < 16; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const color = sp.palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x * px - spriteW / 2), Math.round(y * px), Math.ceil(px), Math.ceil(px));
    }
  }

  ctx.shadowBlur = 0;
  const hat = getHat(hatId);
  if (hat) {
    const oy = hat.offsetY || 0;
    for (let hy = 0; hy < hat.grid.length; hy++) {
      const hrow = hat.grid[hy];
      for (let hx = 0; hx < 16; hx++) {
        const ch = hrow[hx];
        if (ch === '.') continue;
        const color = hat.palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(hx * px - spriteW / 2), Math.round((oy + hy) * px), Math.ceil(px), Math.ceil(px));
      }
    }
  }
  ctx.restore();

  if (anim.mood) {
    drawMoodProps(ctx, anim.mood, anim.tick || 0, cx, groundY + jumpY, scale * 20, anim);
  }
}

function drawVectorHat(ctx, hatId, eyeY, bob, tick, outline) {
  if (!hatId || hatId === 'none') return;
  if (hatId === 'crown') {
    ctx.fillStyle = makeLinearGrad(ctx, 34, 6 + bob, 62, 22 + bob, '#FFF099', '#F59E0B');
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(33, 21 + bob);
    ctx.lineTo(35, 8 + bob);
    ctx.lineTo(42, 15 + bob);
    ctx.lineTo(48, 5 + bob);
    ctx.lineTo(54, 15 + bob);
    ctx.lineTo(61, 8 + bob);
    ctx.lineTo(63, 21 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#EF476F';
    ctx.beginPath();
    ctx.arc(48, 15 + bob, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(39, 16.5 + bob, 1.6, 0, Math.PI * 2);
    ctx.arc(57, 16.5 + bob, 1.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'wizard') {
    ctx.fillStyle = makeLinearGrad(ctx, 32, 0 + bob, 64, 22 + bob, '#8B5CF6', '#4C1D95');
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(48, 21 + bob, 26, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(32, 20 + bob);
    ctx.quadraticCurveTo(44, 6 + bob, 52, -2 + bob);
    ctx.quadraticCurveTo(56, 8 + bob, 64, 20 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Gold band + star
    ctx.strokeStyle = '#FFD166';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(35, 18 + bob);
    ctx.quadraticCurveTo(48, 20 + bob, 61, 18 + bob);
    ctx.stroke();
    ctx.fillStyle = '#FFD166';
    ctx.beginPath();
    ctx.arc(48, 10 + bob, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'headphones') {
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(48, 35 + bob, 29, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = makeLinearGrad(ctx, 13, 30 + bob, 23, 49 + bob, '#FB7185', '#E11D48');
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(13, 31 + bob, 10, 18, 5);
    ctx.roundRect(73, 31 + bob, 10, 18, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(18, 40 + bob, 2.2, 0, Math.PI * 2);
    ctx.arc(78, 40 + bob, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'sunglasses') {
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(26, eyeY - 5.5, 18, 11, 3.5);
    ctx.roundRect(52, eyeY - 5.5, 18, 11, 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(44, eyeY - 1.5);
    ctx.lineTo(52, eyeY - 1.5);
    ctx.stroke();
    // Animated lens sheen
    const sheenOffset = ((tick * 0.4) % 14) - 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(29 + sheenOffset * 0.5, eyeY - 3);
    ctx.lineTo(33 + sheenOffset * 0.5, eyeY + 3);
    ctx.moveTo(55 + sheenOffset * 0.5, eyeY - 3);
    ctx.lineTo(59 + sheenOffset * 0.5, eyeY + 3);
    ctx.stroke();
  } else if (hatId === 'bow') {
    const fl = Math.sin(tick * 0.2) * 1.2;
    ctx.fillStyle = makeLinearGrad(ctx, 34, 15 + bob, 62, 28 + bob, '#FF85A1', '#FF4D79');
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(34, 16 + bob - fl);
    ctx.lineTo(48, 22 + bob);
    ctx.lineTo(34, 28 + bob + fl);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(62, 16 + bob - fl);
    ctx.lineTo(48, 22 + bob);
    ctx.lineTo(62, 28 + bob + fl);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFD6E0';
    ctx.beginPath();
    ctx.arc(48, 22 + bob, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hatId === 'halo') {
    const hover = Math.sin(tick * 0.14) * 2;
    ctx.save();
    ctx.shadowColor = 'rgba(255, 224, 102, 0.85)';
    ctx.shadowBlur = 10;
    ctx.strokeStyle = '#FFE066';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.ellipse(48, 8 + bob + hover, 18, 4.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawVectorPet(ctx, speciesId, mood, hatId, cx, groundY, size, tick, flipX, blink, anim = {}) {
  drawRiggedChibiPet(ctx, speciesId, mood, hatId, cx, groundY, size, tick, flipX, blink, anim, {
    getSpecies,
    drawVectorHat,
    drawMoodProps,
  });
}

export function drawChibiPet(ctx, speciesId, mood, hatId, cx, groundY, size, tick, flipX, anim = {}) {
  const img = CHIBI_IMAGES[speciesId];
  if (!img || !img.complete || !img.naturalWidth) {
    drawVectorPet(ctx, speciesId, mood, hatId, cx, groundY, size, tick, flipX, false, anim);
    return;
  }

  const isSleep = mood === 'sleep';
  const isWalk = Boolean(anim.isWalking) && !isSleep;
  const isWorking = mood === 'coding' || mood === 'working';

  const breath = isSleep ? Math.sin(tick * 0.06) * 0.025 : Math.sin(tick * 0.13) * 0.028;
  const walkHop = isWalk ? Math.abs(Math.sin(tick * 0.3)) * -5.5 : 0;
  const workBounce = isWorking ? Math.abs(Math.sin(tick * 0.55)) * -2.0 : 0;
  const hoverY = (speciesId === 'robot' || speciesId === 'slime') && !isSleep ? Math.sin(tick * 0.12) * 3.5 - 3 : 0;

  const baseSquash = anim.squash || 0;
  const scaleX = (1 + baseSquash - breath * 0.6) * (isSleep ? 1.07 : 1);
  const scaleY = (1 - baseSquash * 0.85 + breath) * (isSleep ? 0.88 : 1);
  const jumpY = anim.jumpY || 0;
  const tilt = (anim.tilt || 0) + (isWalk ? Math.sin(tick * 0.3) * 0.055 : 0) + (mood === 'thinking' ? -0.06 : 0);

  const drawSize = size * 1.15;

  ctx.save();
  ctx.translate(cx, groundY + jumpY + walkHop + workBounce + hoverY);
  ctx.rotate(tilt);
  ctx.scale((flipX ? -1 : 1) * scaleX, scaleY);

  if (mood === 'celebrating' || mood === 'happy') {
    ctx.shadowColor = mood === 'celebrating' ? 'rgba(255, 209, 102, 0.7)' : 'rgba(255, 94, 126, 0.45)';
    ctx.shadowBlur = 12;
  }
  if (isSleep) {
    ctx.globalAlpha = 0.88;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -drawSize / 2, -drawSize * 0.94, drawSize, drawSize);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;

  // Head-mounted hats aligned to Chibi crown
  if (hatId && hatId !== 'none') {
    const hs = size / 96;
    ctx.save();
    ctx.translate(-48 * hs, -drawSize * 0.98);
    ctx.scale(hs, hs);
    drawVectorHat(ctx, hatId, 41, 10, tick, '#2B1E16');
    ctx.restore();
  }

  ctx.restore();

  if (mood) {
    drawMoodProps(ctx, mood, tick, cx, groundY + jumpY, size, anim);
  }
}

export function drawSpeciesPreview(canvas, speciesId, artStyle) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = 52;
  const cssH = 52;
  if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  if (artStyle === 'chibi') {
    drawChibiPet(ctx, speciesId, 'idle', 'none', cssW / 2, cssH - 2, 42, 0, false, {});
  } else if (artStyle === 'vector') {
    drawVectorPet(ctx, speciesId, 'idle', 'none', cssW / 2, cssH - 4, 44, 0, false, false, {});
  } else {
    drawPixelPet(ctx, speciesId, 'idle1', 'none', cssW / 2, cssH - 4, 2.5, false, {});
  }
}

export class PetHabitatRenderer {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.state = null;
    this.tick = 0;
    this.rafId = null;

    this.petX = 0.5;
    this.targetX = null;
    this.dir = 1;
    this.facingScale = 1;
    this.walkPhase = 0;
    this.buddyX = 0.25;
    this.buddyDir = 1;

    // Spring squash & jump physics
    this.squash = 0;
    this.squashV = 0;
    this.jumpY = 0;
    this.jumpVy = 0;
    this.headTilt = 0;
    this.eatTimer = 0;
    this.eatEmoji = '🍪';

    // Articulated pose & body-part hit-zone timers
    this.localPose = null;
    this.localPoseTimer = 0;
    this.hitZone = null;
    this.hitTimer = 0;
    this.spinTimer = 0;
    this.greeted = false;

    // Pointer eye-tracking
    this.pointer = { active: false, nx: 0.5, ny: 0.5 };

    this.particles = [];
    this.sakuraPetals = Array.from({ length: 18 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: 0.0008 + Math.random() * 0.0014,
      vy: 0.0022 + Math.random() * 0.0028,
      size: 2.8 + (i % 3) * 1.1,
      phase: Math.random() * Math.PI * 2,
    }));
    this.shootingStar = { active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 };

    this.ball = { active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, life: 0 };
    this._bindEvents();
  }

  _bindEvents() {
    this.canvas.addEventListener('mousemove', (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.active = true;
      this.pointer.nx = (ev.clientX - rect.left) / Math.max(1, rect.width);
      this.pointer.ny = (ev.clientY - rect.top) / Math.max(1, rect.height);
    });
    this.canvas.addEventListener('mouseleave', () => {
      this.pointer.active = false;
    });
    this.canvas.addEventListener('click', (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;
      const petPx = this.petX * w;
      const floorY = h * 0.8;
      if (Math.abs(x - petPx) < 48 && y > h * 0.25 && y <= floorY + 12) {
        const dy = floorY - y;
        const localDx = (x - petPx) * (this.facingScale < 0 ? -1 : 1);
        if (dy > 46) {
          this.triggerHitZone('head');
          this.callbacks.onPatPet?.('head');
        } else if (localDx > 16) {
          this.triggerHitZone('tail');
          this.callbacks.onPokeTail?.();
        } else {
          this.triggerHitZone('belly');
          this.callbacks.onTicklePet?.();
        }
      } else {
        this.targetX = Math.max(0.12, Math.min(0.88, x / w));
        this.dir = this.targetX >= this.petX ? 1 : -1;
        this.spawnBurst(x, y, '✦', '#38BDF8', 4);
      }
    });
  }

  triggerHitZone(zone) {
    this.hitZone = zone;
    this.hitTimer = 38;
    const rect = this.canvas.getBoundingClientRect();
    const px = this.petX * (rect.width || 300);
    const py = (rect.height || 220) * 0.56;
    if (zone === 'head') {
      this.triggerPat();
    } else if (zone === 'belly') {
      this.squash = 0.28;
      this.squashV = -0.07;
      this.spawnBurst(px, py + 8, '✨', '#FFD166', 6);
      this.spawnBurst(px, py + 4, '♪', '#FF5D8F', 4);
    } else if (zone === 'tail') {
      this.jumpVy = -3.6;
      this.squash = -0.15;
      this.spawnBurst(px + (this.facingScale < 0 ? -24 : 24), py + 6, '💨', '#38BDF8', 4);
      this.spawnBurst(px, py - 14, '!', '#FB7185', 3);
    }
  }

  triggerPose(poseName, durationFrames = 140) {
    this.localPose = poseName;
    this.localPoseTimer = durationFrames;
    this.targetX = null;
    const rect = this.canvas.getBoundingClientRect();
    const px = this.petX * (rect.width || 300);
    const py = (rect.height || 220) * 0.52;
    if (poseName === 'wave') {
      this.headTilt = 0.12;
      this.spawnBurst(px, py - 12, '👋', '#FFD166', 3);
      this.spawnBurst(px, py - 6, '✨', '#38BDF8', 4);
    } else if (poseName === 'dance') {
      this.squash = 0.16;
      this.spawnBurst(px, py - 10, '♪', '#FF5D8F', 5);
      this.spawnBurst(px, py - 14, '♫', '#38BDF8', 4);
    } else if (poseName === 'sit') {
      this.squash = 0.18;
      this.spawnBurst(px, py, '💛', '#FACC15', 4);
    } else if (poseName === 'stretch') {
      this.squash = -0.18;
      this.spawnBurst(px, py - 16, '✨', '#10B981', 5);
    } else if (poseName === 'spin') {
      this.jumpVy = -5.8;
      this.spinTimer = 36;
      this.spawnBurst(px, py - 10, '★', '#FACC15', 7);
    }
  }

  triggerPat() {
    this.squash = 0.24;
    this.squashV = -0.05;
    this.headTilt = 0.16;
    const rect = this.canvas.getBoundingClientRect();
    const px = this.petX * (rect.width || 300);
    const py = (rect.height || 220) * 0.55;
    this.spawnBurst(px, py, '♥', '#FF5D8F', 7);
    this.spawnBurst(px, py - 10, '✨', '#FFD166', 3);
  }

  triggerFeed(emoji = '🍪') {
    this.eatEmoji = emoji;
    this.eatTimer = 38;
    this.squash = -0.14;
    const rect = this.canvas.getBoundingClientRect();
    const px = this.petX * (rect.width || 300);
    const py = (rect.height || 220) * 0.6;
    this.spawnBurst(px, py, '✨', '#10B981', 5);
  }

  triggerCelebrate() {
    this.jumpVy = -6.2;
    this.squash = -0.18;
    const rect = this.canvas.getBoundingClientRect();
    const px = this.petX * (rect.width || 300);
    const py = (rect.height || 220) * 0.48;
    this.spawnBurst(px, py, '🎉', '#FFD166', 8);
    this.spawnBurst(px, py, '★', '#FF5E7E', 5);
  }

  setState(state) {
    const prevMood = this.state?.pet?.mood;
    this.state = state;
    if (!this.greeted && state?.pet) {
      this.greeted = true;
      if (!state.pet.sleeping && state.pet.mood === 'idle') {
        this.triggerPose('wave', 110);
      }
    }
    if (state?.pet?.mood && state.pet.mood !== prevMood) {
      this.localPose = null;
      this.localPoseTimer = 0;
      if (state.pet.mood === 'celebrating') {
        this.triggerCelebrate();
      } else if (state.pet.mood === 'happy') {
        this.triggerPat();
      } else if (['wave', 'dance', 'sit', 'stretch', 'spin'].includes(state.pet.mood)) {
        this.triggerPose(state.pet.mood, 120);
      }
    }
  }

  launchBall() {
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || 320;
    const h = rect.height || 220;
    this.ball = {
      active: true,
      x: this.petX > 0.5 ? w * 0.16 : w * 0.84,
      y: h * 0.22,
      vx: this.petX > 0.5 ? 4.4 : -4.4,
      vy: -3.2,
      rot: 0,
      life: 145,
    };
    this.targetX = this.ball.x / w;
    this.jumpVy = -3.8;
  }

  spawnBurst(x, y, glyph, color, count = 5) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 32,
        y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 1.8,
        vy: -1.1 - Math.random() * 1.6,
        glyph,
        color,
        life: 38 + Math.random() * 14,
        maxLife: 52,
      });
    }
  }

  start() {
    if (this.rafId) return;
    const loop = () => {
      this._step();
      this._draw();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _resizeIfNeeded() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(150, Math.round(rect.height));
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  _step() {
    this.tick += 1;
    const st = this.state;
    if (!st) return;

    // Spring physics for squash & head tilt
    this.squashV += -0.22 * this.squash;
    this.squashV *= 0.74;
    this.squash += this.squashV;
    if (Math.abs(this.squash) < 0.002 && Math.abs(this.squashV) < 0.002) {
      this.squash = 0;
      this.squashV = 0;
    }
    this.headTilt *= 0.9;
    if (this.eatTimer > 0) this.eatTimer -= 1;
    if (this.localPoseTimer > 0) {
      this.localPoseTimer -= 1;
      if (this.localPoseTimer <= 0) this.localPose = null;
    }
    if (this.hitTimer > 0) {
      this.hitTimer -= 1;
      if (this.hitTimer <= 0) this.hitZone = null;
    }
    if (this.spinTimer > 0) this.spinTimer -= 1;

    // Jump arc physics
    if (this.jumpY < 0 || this.jumpVy !== 0) {
      this.jumpY += this.jumpVy;
      this.jumpVy += 0.42;
      if (this.jumpY >= 0) {
        this.jumpY = 0;
        this.jumpVy = 0;
        this.squash = 0.2;
      }
    }

    // Smooth facing flip
    this.facingScale += (this.dir - this.facingScale) * 0.22;

    const rawMood = st.pet.sleeping ? 'sleep' : st.pet.mood;
    const mood = rawMood === 'sleep' ? 'sleep' : (this.localPoseTimer > 0 && this.localPose ? this.localPose : rawMood);
    const poseLocked = ['sit', 'stretch', 'dance', 'wave', 'spin'].includes(mood);
    if (mood !== 'sleep') {
      if (this.targetX !== null && !poseLocked) {
        const diff = this.targetX - this.petX;
        if (Math.abs(diff) < 0.015) {
          this.targetX = null;
        } else {
          this.dir = diff >= 0 ? 1 : -1;
          this.petX += this.dir * 0.0085;
          if (this.tick % 10 === 0) {
            const rect = this.canvas.getBoundingClientRect();
            this.spawnBurst(this.petX * (rect.width || 300), (rect.height || 220) * 0.8, '·', 'rgba(255,255,255,0.6)', 1);
          }
        }
      } else if ((mood === 'idle' || mood === 'play') && !poseLocked) {
        this.walkPhase += 1;
        if (this.walkPhase < 120) {
          this.petX += this.dir * 0.0022;
          if (this.petX <= 0.14) { this.petX = 0.14; this.dir = 1; }
          if (this.petX >= 0.86) { this.petX = 0.86; this.dir = -1; }
        } else if (this.walkPhase > 210) {
          this.walkPhase = 0;
          if (Math.random() < 0.45) this.dir *= -1;
        }
      }
    }

    if (mood === 'dance' && this.tick % 26 === 0) {
      const rect = this.canvas.getBoundingClientRect();
      this.spawnBurst(this.petX * (rect.width || 300), (rect.height || 220) * 0.42, this.tick % 52 === 0 ? '♪' : '♫', '#FF5D8F', 1);
    } else if (mood === 'spin' && this.tick % 16 === 0) {
      const rect = this.canvas.getBoundingClientRect();
      this.spawnBurst(this.petX * (rect.width || 300), (rect.height || 220) * 0.48, '★', '#FACC15', 2);
    }

    if (st.pet.companionSpecies && st.pet.companionSpecies !== 'none') {
      this.buddyX += this.buddyDir * 0.0018;
      if (this.buddyX <= 0.12) { this.buddyX = 0.12; this.buddyDir = 1; }
      if (this.buddyX >= 0.88) { this.buddyX = 0.88; this.buddyDir = -1; }
    }

    if (mood === 'sleep' && this.tick % 48 === 0) {
      const rect = this.canvas.getBoundingClientRect();
      this.spawnBurst(this.petX * (rect.width || 300) + 18, (rect.height || 220) * 0.48, 'Z', '#93C5FD', 1);
    }

    if (this.ball.active) {
      const rect = this.canvas.getBoundingClientRect();
      const w = rect.width || 320;
      const floorY = (rect.height || 220) * 0.8;
      this.ball.x += this.ball.vx;
      this.ball.y += this.ball.vy;
      this.ball.vy += 0.36;
      this.ball.rot += this.ball.vx * 0.08;
      if (this.ball.y >= floorY - 8) {
        this.ball.y = floorY - 8;
        this.ball.vy = -this.ball.vy * 0.74;
        if (Math.abs(this.ball.vy) > 1.5) {
          this.spawnBurst(this.ball.x, floorY, '✦', '#FDE047', 2);
        }
      }
      if (this.ball.x <= 14 || this.ball.x >= w - 14) this.ball.vx *= -1;
      this.targetX = Math.max(0.14, Math.min(0.86, this.ball.x / w));
      this.ball.life -= 1;
      if (this.ball.life <= 0) this.ball.active = false;
    }

    if (!this.shootingStar.active && Math.random() < 0.005) {
      this.shootingStar = { active: true, x: 0.2 + Math.random() * 0.5, y: 0.08, vx: 0.015, vy: 0.008, life: 24 };
    } else if (this.shootingStar.active) {
      this.shootingStar.x += this.shootingStar.vx;
      this.shootingStar.y += this.shootingStar.vy;
      this.shootingStar.life -= 1;
      if (this.shootingStar.life <= 0) this.shootingStar.active = false;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 1;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  _drawScene(ctx, sceneId, w, h) {
    const sc = getScene(sceneId);
    const floorY = Math.round(h * 0.8);
    ctx.fillStyle = makeLinearGrad(ctx, 0, 0, 0, floorY, sc.colors.skyTop, sc.colors.skyBottom);
    ctx.fillRect(0, 0, w, floorY);

    if (sceneId === 'starry' || sceneId === 'neon' || sceneId === 'castle') {
      for (let i = 0; i < 28; i++) {
        const sx = ((i * 73) % 97) / 97 * w;
        const sy = ((i * 41) % 71) / 71 * (floorY * 0.72);
        const alpha = 0.25 + 0.7 * Math.abs(Math.sin(this.tick * 0.045 + i));
        ctx.fillStyle = i % 5 === 0 ? '#FDE68A' : '#FFFFFF';
        ctx.globalAlpha = alpha;
        const sz = i % 6 === 0 ? 3 : 2;
        ctx.fillRect(sx, sy, sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    if (sceneId === 'starry') {
      // Aurora ribbon
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = makeLinearGrad(ctx, 0, 15, w, 65, '#34D399', '#38BDF8');
      ctx.beginPath();
      ctx.moveTo(0, 42);
      for (let x = 0; x <= w; x += 24) {
        ctx.lineTo(x, 38 + Math.sin(x * 0.03 + this.tick * 0.04) * 12);
      }
      ctx.lineTo(w, 72);
      ctx.lineTo(0, 72);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Glowing crescent moon
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(w * 0.84, 34, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = sc.colors.skyTop;
      ctx.beginPath();
      ctx.arc(w * 0.84 + 6, 30, 13, 0, Math.PI * 2);
      ctx.fill();
      if (this.shootingStar.active) {
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.shootingStar.x * w, this.shootingStar.y * h);
        ctx.lineTo((this.shootingStar.x - 0.08) * w, (this.shootingStar.y - 0.04) * h);
        ctx.stroke();
      }
    } else if (sceneId === 'sakura') {
      // Distant pastel hills
      ctx.fillStyle = '#FBCFE8';
      ctx.beginPath();
      ctx.ellipse(w * 0.25, floorY, w * 0.45, 42, 0, Math.PI, 0);
      ctx.ellipse(w * 0.78, floorY, w * 0.4, 36, 0, Math.PI, 0);
      ctx.fill();
      // Swaying blossoms in upper corner
      ctx.fillStyle = '#F472B6';
      ctx.beginPath();
      ctx.arc(16, 16, 26, 0, Math.PI * 2);
      ctx.arc(44, 10, 18, 0, Math.PI * 2);
      ctx.fill();
      // Falling petals
      ctx.fillStyle = '#FFB7C5';
      for (const p of this.sakuraPetals) {
        p.x = (p.x + p.vx) % 1;
        p.y = (p.y + p.vy) % 0.82;
        ctx.beginPath();
        ctx.ellipse(p.x * w, p.y * h, p.size, p.size * 0.55, this.tick * 0.04 + p.phase, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sceneId === 'desk') {
      // Night window
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(w * 0.08, 18, 64, 48);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.strokeRect(w * 0.08, 18, 64, 48);
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(w * 0.08 + 48, 32, 6, 0, Math.PI * 2);
      ctx.fill();
      // Monitor with colorful scrolling code
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(w * 0.7, floorY - 52, 58, 36);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(w * 0.7 + 4, floorY - 48, 50, 28);
      const colors = ['#38BDF8', '#4ADE80', '#F472B6', '#FACC15'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = colors[i];
        const cw = 14 + ((Math.floor(this.tick / 12) + i * 5) % 24);
        ctx.fillRect(w * 0.7 + 8, floorY - 43 + i * 5.5, cw, 2.5);
      }
      ctx.fillStyle = '#334155';
      ctx.fillRect(w * 0.7 + 25, floorY - 16, 8, 16);
      // Warm mug with steam
      ctx.fillStyle = '#F97316';
      ctx.fillRect(w * 0.7 - 20, floorY - 12, 12, 12);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.7 - 14, floorY - 15);
      ctx.quadraticCurveTo(w * 0.7 - 11 + Math.sin(this.tick * 0.1) * 3, floorY - 22, w * 0.7 - 14, floorY - 27);
      ctx.stroke();
    } else if (sceneId === 'beach') {
      // Glowing sun + drifting cloud
      ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
      ctx.beginPath();
      ctx.arc(w * 0.84, 34, 24 + Math.sin(this.tick * 0.05) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(w * 0.84, 34, 16, 0, Math.PI * 2);
      ctx.fill();
      // Rolling ocean waves
      ctx.fillStyle = '#0284C7';
      const waveY = floorY - 16 + Math.sin(this.tick * 0.06) * 2.5;
      ctx.fillRect(0, waveY, w, 18);
      ctx.fillStyle = '#BAE6FD';
      ctx.fillRect(0, waveY, w, 3);
    } else if (sceneId === 'neon') {
      // Synthwave sun + cyberpunk skyline
      const sg = makeLinearGrad(ctx, w * 0.5, 22, w * 0.5, 92, '#F72585', '#FACC15');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(w * 0.5, 62, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#140836';
      for (let i = 0; i < 6; i++) {
        const bx = (i * w) / 6;
        const bh = 28 + ((i * 19) % 36);
        ctx.fillRect(bx, floorY - bh, w / 6 - 4, bh);
      }
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.34)';
      ctx.lineWidth = 1;
      for (let gx = -40; gx < w + 40; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, floorY);
        ctx.lineTo(gx + (gx - w / 2) * 0.45, h);
        ctx.stroke();
      }
    } else if (sceneId === 'castle') {
      // Battlements & flickering torch glow
      ctx.fillStyle = '#334155';
      for (let bx = 0; bx < w; bx += 36) {
        ctx.fillRect(bx, floorY - 22, 22, 22);
      }
      const flicker = 0.4 + 0.25 * Math.sin(this.tick * 0.25);
      for (const tx of [w * 0.18, w * 0.82]) {
        const tg = ctx.createRadialGradient(tx, floorY - 30, 2, tx, floorY - 30, 32);
        tg.addColorStop(0, `rgba(251, 146, 60, ${flicker})`);
        tg.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(tx, floorY - 30, 32, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(tx, floorY - 30, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Textured Floor
    ctx.fillStyle = makeLinearGrad(ctx, 0, floorY, 0, h, sc.colors.floor, sc.colors.floorTrim);
    ctx.fillRect(0, floorY, w, h - floorY);
    ctx.fillStyle = sc.colors.floorTrim;
    ctx.fillRect(0, floorY, w, 4);

    return floorY;
  }

  _draw() {
    const { w, h } = this._resizeIfNeeded();
    const ctx = this.ctx;
    const st = this.state;
    if (!st) {
      ctx.clearRect(0, 0, w, h);
      return;
    }

    const floorY = this._drawScene(ctx, st.settings.scene, w, h);
    const rawMood = st.pet.sleeping ? 'sleep' : st.pet.mood;
    const mood = rawMood === 'sleep' ? 'sleep' : (this.localPoseTimer > 0 && this.localPose ? this.localPose : rawMood);
    const isWalking = !['sit', 'stretch', 'dance', 'wave', 'spin', 'sleep'].includes(mood) &&
      (this.targetX !== null || (mood === 'idle' && this.walkPhase < 120));
    const blink = (this.tick % 140) >= 134;

    // Optional 2nd companion buddy
    if (st.pet.companionSpecies && st.pet.companionSpecies !== 'none') {
      const bx = this.buddyX * w;
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.beginPath();
      ctx.ellipse(bx, floorY + 2, 16, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      if (st.settings.artStyle === 'chibi') {
        drawChibiPet(ctx, st.pet.companionSpecies, mood === 'sleep' ? 'sleep' : 'idle', 'none', bx, floorY + 2, 54, this.tick + 20, this.buddyDir < 0, { isWalking: true });
      } else if (st.settings.artStyle === 'vector') {
        drawVectorPet(ctx, st.pet.companionSpecies, mood === 'sleep' ? 'sleep' : 'idle', 'none', bx, floorY + 1, 56, this.tick + 20, this.buddyDir < 0, blink, { isWalking: true });
      } else {
        const bFrame = (this.tick % 24) < 12 ? 'walk1' : 'walk2';
        drawPixelPet(ctx, st.pet.companionSpecies, bFrame, 'none', bx, floorY + 1, 2.7, this.buddyDir < 0, {});
      }
    }

    // Dynamic shadow scales inversely with jump height
    const px = this.petX * w;
    const shadowScale = Math.max(0.55, 1 + this.jumpY / 45);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(px, floorY + 3, 28 * shadowScale, 6.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pointer / Ball eye-tracking calculation
    let lookX = 0;
    let lookY = 0;
    if (this.ball.active) {
      lookX = (this.ball.x - px) / 36;
      lookY = (this.ball.y - (floorY - 40)) / 36;
    } else if (this.pointer.active) {
      lookX = (this.pointer.nx * w - px) / 48;
      lookY = (this.pointer.ny * h - (floorY - 40)) / 48;
    }

    const animCtx = {
      isWalking,
      squash: this.squash,
      jumpY: this.jumpY,
      tilt: this.headTilt * 0.4,
      headTilt: this.headTilt,
      lookX,
      lookY,
      eatTimer: this.eatTimer,
      eatEmoji: this.eatEmoji,
      hitZone: this.hitTimer > 0 ? this.hitZone : null,
      hitTimer: this.hitTimer,
      spinProgress: this.spinTimer > 0 ? (36 - this.spinTimer) / 36 : (this.tick % 32) / 32,
      mood,
      tick: this.tick,
    };

    let frameKey = 'idle1';
    if (mood === 'sleep') frameKey = 'sleep';
    else if (mood === 'happy' || mood === 'celebrating' || mood === 'play' || mood === 'excited' || mood === 'dance' || mood === 'wave' || mood === 'spin') frameKey = 'happy';
    else if (mood === 'coding' || mood === 'working' || mood === 'thinking' || mood === 'reading') {
      frameKey = (this.tick % 18) < 9 ? 'work1' : 'work2';
    } else if (isWalking) {
      frameKey = (this.tick % 16) < 8 ? 'walk1' : 'walk2';
    } else {
      frameKey = (this.tick % 32) < 16 ? 'idle1' : 'idle2';
    }

    if (st.settings.artStyle === 'chibi') {
      drawChibiPet(ctx, st.pet.species, mood, st.pet.hat, px, floorY + 3, 98, this.tick, this.facingScale < 0, animCtx);
    } else if (st.settings.artStyle === 'vector') {
      drawVectorPet(ctx, st.pet.species, mood, st.pet.hat, px, floorY + 2, 92, this.tick, this.facingScale < 0, blink, animCtx);
    } else {
      drawPixelPet(ctx, st.pet.species, frameKey, st.pet.hat, px, floorY + 2, 4.4, this.facingScale < 0, animCtx);
    }

    // Spinning Striped Throwable Ball
    if (this.ball.active) {
      ctx.save();
      ctx.translate(this.ball.x, this.ball.y);
      ctx.rotate(this.ball.rot);
      ctx.fillStyle = '#F43F5E';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      ctx.arc(3, -2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(p.glyph, p.x, p.y);
      ctx.restore();
    }
  }
}
