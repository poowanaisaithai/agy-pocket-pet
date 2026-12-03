const FALLBACK_COLORS = {
  cat: { primary: '#FF9F43', secondary: '#E07022', belly: '#FFF5E8', accent: '#FF7EB6', eye: '#1E293B', cheek: '#FF8FA3', outline: '#261C2C' },
  black_cat: { primary: '#33354D', secondary: '#1E1F33', belly: '#464866', accent: '#FF8FAB', eye: '#F59E0B', cheek: '#FF8FA3', outline: '#0F101A' },
  dog: { primary: '#E89B48', secondary: '#C97A2B', belly: '#FFF6E5', accent: '#EF4444', eye: '#1E293B', cheek: '#FF8FA3', outline: '#2B1E16' },
  fox: { primary: '#FF6B35', secondary: '#D9481A', belly: '#FFF8F0', accent: '#2B1920', eye: '#1E293B', cheek: '#FF9EAA', outline: '#2B1920' },
  dragon: { primary: '#2EC4B6', secondary: '#159A8E', belly: '#FFD166', accent: '#FF6B6B', eye: '#111827', cheek: '#FF8FA3', outline: '#1A2238' },
  slime: { primary: '#4CC9F0', secondary: '#2A9DDF', belly: '#A8ECFF', accent: '#FFFFFF', eye: '#13293D', cheek: '#FF8FAB', outline: '#16324F' },
  robot: { primary: '#CBD5E1', secondary: '#94A3B8', belly: '#1E3A5F', accent: '#38BDF8', eye: '#38BDF8', cheek: '#FACC15', outline: '#1E293B' },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function makeLinearGrad(ctx, x1, y1, x2, y2, c1, c2) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  return g;
}

/**
 * Computes hierarchical joint transforms for all 6 species across every mood, pose, and hit-zone.
 * Pure deterministic kinematics (no DOM dependency) so it can be unit-tested in Node.
 */
export function computeRigPose(speciesId, mood, tick, anim = {}) {
  const t = Number(tick) || 0;
  const isSleep = mood === 'sleep';
  const isWave = mood === 'wave';
  const isDance = mood === 'dance';
  const isSit = mood === 'sit';
  const isStretch = mood === 'stretch';
  const isSpin = mood === 'spin';
  const isWork = mood === 'coding' || mood === 'working';
  const isThink = mood === 'thinking';
  const isRead = mood === 'reading';
  const isCelebrate = mood === 'celebrating';
  const isHappy = mood === 'happy' || mood === 'excited' || mood === 'play';
  const isStartled = mood === 'startled' || mood === 'comfort';
  const isWalk = Boolean(anim.isWalking) && !isSleep && !isSit && !isStretch && !isDance && !isWave && !isSpin;

  const hitZone = anim.hitZone || null;
  const hitTimer = Number(anim.hitTimer) || 0;
  const hitAmp = hitTimer > 0 ? clamp(hitTimer / 36, 0, 1) : 0;

  const breath = isSleep ? Math.sin(t * 0.06) * 1.4 : Math.sin(t * 0.12) * 1.7;
  const walkCycle = t * 0.3;
  const walkBob = isWalk ? Math.abs(Math.sin(walkCycle)) * -3.6 : 0;
  const hoverY = speciesId === 'robot' && !isSleep ? Math.sin(t * 0.12) * 3.4 - 3.6 : 0;
  const squash = Number(anim.squash) || 0;

  const lookX = clamp(Number(anim.lookX) || 0, -2.5, 2.5);
  const lookY = clamp(Number(anim.lookY) || (isThink ? -1.6 : 0), -2.2, 2.2);

  // Torso defaults
  const torso = {
    x: 0,
    y: breath + walkBob + hoverY,
    rot: (isWalk ? Math.sin(walkCycle) * 0.05 : 0) + (Number(anim.tilt) || 0),
    scaleX: 1 + squash,
    scaleY: 1 - squash * 0.82,
    sitDrop: 0,
  };

  // Head defaults
  const head = {
    x: lookX * 0.25,
    y: breath * 1.05 + walkBob + hoverY,
    rot: (Number(anim.headTilt) || 0) + (isThink ? -0.12 : 0) + (isHappy ? Math.sin(t * 0.24) * 0.07 : 0),
    parallaxX: clamp(lookX * 0.42, -1.0, 1.0),
    parallaxY: clamp(lookY * 0.35, -0.85, 0.85),
  };

  // Ears / Horns / Antenna defaults
  const microTwitch = Math.sin(t * 0.085) > 0.965 ? Math.sin(t * 0.9) * 0.22 : 0;
  const earL = { rot: microTwitch, scaleY: 1, offsetY: 0 };
  const earR = { rot: 0, scaleY: 1, offsetY: 0 };

  if (isSleep) {
    earL.rot = -0.26;
    earR.rot = 0.26;
    earL.offsetY = 1.5;
    earR.offsetY = 1.5;
  } else if (isStartled) {
    earL.rot = -0.34;
    earR.rot = 0.34;
  } else if (isHappy || isCelebrate) {
    earL.rot = -0.08 + Math.sin(t * 0.32) * 0.1;
    earR.rot = 0.08 - Math.sin(t * 0.32) * 0.1;
  }

  // Arms defaults (pivot at left/right shoulders; +rot rotates clockwise, -rot counter-clockwise)
  const armL = { rot: 0.18 + Math.sin(t * 0.13) * 0.06, x: 0, y: 0, showPawPad: false };
  const armR = { rot: -0.18 - Math.sin(t * 0.13) * 0.06, x: 0, y: 0, showPawPad: false };

  // Legs defaults
  const legL = { rot: 0, x: 0, y: 0 };
  const legR = { rot: 0, x: 0, y: 0 };

  if (isWalk) {
    const stride = Math.sin(walkCycle);
    legL.rot = stride * 0.44;
    legR.rot = -stride * 0.44;
    legL.y = Math.max(0, -stride) * -2.8;
    legR.y = Math.max(0, stride) * -2.8;
    armL.rot = -stride * 0.42 + 0.15;
    armR.rot = stride * 0.42 - 0.15;
  } else if (isWork) {
    const tap = Math.sin(t * 0.72);
    armL.rot = -0.55 + tap * 0.26;
    armR.rot = -0.75 - tap * 0.26;
    armL.x = 3.5;
    armR.x = -2.5;
    armL.y = -1;
    armR.y = -1;
    head.rot += Math.sin(t * 0.25) * 0.04;
  } else if (isCelebrate) {
    const cheer = Math.sin(t * 0.42) * 0.35;
    armL.rot = -2.15 + cheer;
    armR.rot = 2.15 - cheer;
    armL.showPawPad = true;
    armR.showPawPad = true;
    earL.rot -= 0.1;
    earR.rot += 0.1;
  } else if (isHappy) {
    armL.rot = -0.65 + Math.sin(t * 0.34) * 0.28;
    armR.rot = 0.65 - Math.sin(t * 0.34) * 0.28;
    armL.showPawPad = true;
    armR.showPawPad = true;
  } else if (isRead) {
    armL.rot = -0.35;
    armR.rot = 0.45 + Math.sin(t * 0.16) * 0.12;
  } else if (isSleep) {
    armL.rot = 0.32;
    armR.rot = -0.32;
    legL.y = 1.5;
    legR.y = 1.5;
  }

  // Tail & Wings defaults
  const wagSpeed = isHappy || isCelebrate || isDance ? 0.34 : isSleep ? 0.07 : 0.17;
  const tailWag = Math.sin(t * wagSpeed);
  const tail = {
    rot1: tailWag * (isSleep ? 0.08 : 0.24),
    rot2: Math.sin(t * wagSpeed - 0.9) * (isSleep ? 0.08 : 0.34),
    wag: tailWag * 6.5,
  };

  const flapSpeed = isCelebrate || isDance || isSpin ? 0.38 : isSleep ? 0.06 : 0.17;
  const wingFlap = Math.sin(t * flapSpeed);
  const wingL = { rot: wingFlap * (isSleep ? 0.06 : 0.36), fold: isSleep ? 0.55 : 0 };
  const wingR = { rot: -wingFlap * (isSleep ? 0.06 : 0.36), fold: isSleep ? 0.55 : 0 };

  // Eyes & Mouth defaults
  const blink = Boolean(anim.blink);
  const eyes = {
    mode: 'normal',
    blinkVal: isSleep || blink ? 1 : 0,
    pupilX: lookX * 0.95,
    pupilY: lookY * 0.85,
  };
  const mouth = {
    mode: speciesId === 'cat' || speciesId === 'black_cat' || speciesId === 'fox' ? 'cat3' : 'smile',
    openAmt: 0,
  };
  const blush = {
    alpha: isHappy || isCelebrate || isWave || isDance ? 0.82 : 0.56,
    scale: isHappy || isCelebrate ? 1.12 : 1,
  };

  if (isSleep) {
    eyes.mode = 'sleep';
    mouth.mode = 'sleep';
  } else if (isStartled) {
    eyes.mode = 'startled';
    mouth.mode = 'o';
  } else if (isCelebrate || isHappy) {
    eyes.mode = 'happy';
    if (speciesId === 'dog' || isCelebrate) mouth.mode = 'tongue';
  }

  if ((Number(anim.eatTimer) || 0) > 0) {
    mouth.mode = 'chew';
    mouth.openAmt = (t % 10) < 5 ? 1 : 0.2;
    eyes.mode = 'happy';
  }

  let spinScaleX = 1;

  // --- 5 SPECIAL POSES ---
  if (isWave) {
    armR.rot = -2.28 + Math.sin(t * 0.42) * 0.44;
    armR.y = -1.5;
    armR.showPawPad = true;
    armL.rot = 0.28 + Math.sin(t * 0.14) * 0.05;
    head.rot = 0.11 + Math.sin(t * 0.18) * 0.04;
    earL.rot = -0.1 + Math.sin(t * 0.25) * 0.08;
    earR.rot = 0.12 - Math.sin(t * 0.25) * 0.08;
    eyes.mode = 'wink';
    mouth.mode = 'smile';
    blush.alpha = 0.88;
  } else if (isDance) {
    const dBeat = t * 0.28;
    const sway = Math.sin(dBeat);
    torso.y += -Math.abs(sway) * 4.5;
    torso.rot += sway * 0.14;
    head.y += -Math.abs(sway) * 4.2;
    head.rot = -sway * 0.16;
    armL.rot = -1.45 + sway * 0.9;
    armR.rot = 1.45 + sway * 0.9;
    armL.showPawPad = true;
    armR.showPawPad = true;
    legL.rot = sway * 0.42;
    legR.rot = -sway * 0.42;
    legL.y = Math.max(0, -sway) * -3.4;
    legR.y = Math.max(0, sway) * -3.4;
    earL.rot = -0.14 + sway * 0.18;
    earR.rot = 0.14 + sway * 0.18;
    tail.rot1 = sway * 0.45;
    tail.rot2 = Math.sin(dBeat - 0.8) * 0.55;
    eyes.mode = 'happy';
    mouth.mode = 'tongue';
    blush.alpha = 0.88;
  } else if (isSit) {
    const sitSway = Math.sin(t * 0.16);
    torso.sitDrop = 5.5;
    torso.y = breath * 0.6 + 5.5 + hoverY * 0.5;
    head.y = breath * 0.7 + 5.5 + hoverY * 0.5;
    head.rot += Math.sin(t * 0.09) * 0.07;
    legL.rot = -0.56 + sitSway * 0.34;
    legR.rot = 0.56 - sitSway * 0.34;
    legL.x = -1.8;
    legR.x = 1.8;
    legL.y = 3.8;
    legR.y = 3.8;
    armL.rot = 0.34 + Math.sin(t * 0.1) * 0.05;
    armR.rot = -0.34 - Math.sin(t * 0.1) * 0.05;
    wingL.fold = 0.45;
    wingR.fold = 0.45;
    eyes.mode = blink ? 'sleep' : 'normal';
  } else if (isStretch) {
    const stPhase = Math.sin(t * 0.13) * 0.5 + 0.5;
    torso.scaleX = 0.9 - stPhase * 0.05;
    torso.scaleY = 1.12 + stPhase * 0.09;
    torso.y += -3.5 - stPhase * 2.2;
    head.y += -4.5 - stPhase * 2.6;
    head.rot = -0.09 * stPhase;
    armL.rot = -2.42 - stPhase * 0.24;
    armR.rot = 2.42 + stPhase * 0.24;
    legL.rot = 0.16;
    legR.rot = -0.16;
    earL.rot = -0.2;
    earR.rot = 0.2;
    eyes.mode = 'squint';
    mouth.mode = 'yawn';
    mouth.openAmt = 0.35 + stPhase * 0.65;
  } else if (isSpin) {
    const spinPhase = anim.spinProgress !== undefined ? Number(anim.spinProgress) : (t % 32) / 32;
    spinScaleX = Math.cos(spinPhase * Math.PI * 2);
    const hop = -Math.abs(Math.sin(spinPhase * Math.PI)) * 7;
    torso.y += hop;
    head.y += hop;
    armL.rot = -1.9 + Math.sin(t * 0.45) * 0.2;
    armR.rot = 1.9 - Math.sin(t * 0.45) * 0.2;
    armL.showPawPad = true;
    armR.showPawPad = true;
    legL.rot = 0.28;
    legR.rot = -0.28;
    eyes.mode = 'star';
    mouth.mode = 'open';
    blush.alpha = 0.9;
  }

  // --- BODY-PART HIT-ZONE REACTIONS ---
  if (hitAmp > 0) {
    if (hitZone === 'head') {
      eyes.mode = 'happy';
      earL.rot += Math.sin(t * 0.8) * 0.28 * hitAmp;
      earR.rot -= Math.sin(t * 0.8) * 0.28 * hitAmp;
      head.rot += Math.sin(t * 0.35) * 0.16 * hitAmp;
      blush.alpha = 0.96;
      blush.scale = 1.18;
    } else if (hitZone === 'belly') {
      eyes.mode = 'laugh';
      mouth.mode = 'open';
      armL.rot = -1.1 + Math.sin(t * 0.95) * 0.55 * hitAmp;
      armR.rot = 1.1 - Math.sin(t * 0.95) * 0.55 * hitAmp;
      armL.showPawPad = true;
      armR.showPawPad = true;
      torso.rot += Math.sin(t * 0.85) * 0.08 * hitAmp;
      blush.alpha = 0.95;
    } else if (hitZone === 'tail') {
      eyes.mode = 'startled';
      mouth.mode = 'o';
      tail.rot1 = Math.sin(t * 0.95) * 0.78 * hitAmp;
      tail.rot2 = Math.cos(t * 0.95) * 0.85 * hitAmp;
      earL.rot = -0.38 * hitAmp;
      earR.rot = 0.38 * hitAmp;
    }
  }

  // Secondary pendulum for collar bell & scarf tail
  const collarBell = {
    rot: clamp((torso.rot * 1.4) + (isWalk ? Math.sin(walkCycle - 0.6) * 0.22 : 0) + (isDance ? Math.sin(t * 0.28 - 0.5) * 0.32 : 0), -0.45, 0.45),
  };

  return {
    torso,
    head,
    earL,
    earR,
    armL,
    armR,
    legL,
    legR,
    tail,
    wingL,
    wingR,
    collarBell,
    eyes,
    mouth,
    blush,
    spinScaleX,
  };
}

function drawAnimeEye(ctx, ex, ey, eyeColor, mode, pupilX, pupilY, isRobot, outline, speciesId) {
  const exprColor = isRobot ? (mode === 'sleep' ? '#38BDF8' : '#FACC15') : (speciesId === 'black_cat' ? '#F1F5F9' : outline);
  ctx.save();
  if (mode === 'sleep') {
    ctx.strokeStyle = exprColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - 5, ey + 1.5);
    ctx.quadraticCurveTo(ex, ey + 4.5, ex + 5, ey + 1.5);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (mode === 'happy') {
    ctx.strokeStyle = exprColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ex - 5.2, ey + 2.5);
    ctx.quadraticCurveTo(ex, ey - 4.5, ex + 5.2, ey + 2.5);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (mode === 'laugh' || mode === 'squint') {
    ctx.strokeStyle = exprColor;
    ctx.lineWidth = 2.3;
    const isLeft = ex < 48;
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(ex - 4.5, ey - 3);
      ctx.lineTo(ex + 3.5, ey);
      ctx.lineTo(ex - 4.5, ey + 3);
    } else {
      ctx.moveTo(ex + 4.5, ey - 3);
      ctx.lineTo(ex - 3.5, ey);
      ctx.lineTo(ex + 4.5, ey + 3);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (mode === 'startled') {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(ex, ey, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(ex + pupilX * 0.3, ey + pupilY * 0.3, 2.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (mode === 'star') {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 5.6 : 2.5;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const sx = ex + Math.cos(a) * r;
      const sy = ey + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (isRobot) {
    ctx.fillStyle = eyeColor;
    ctx.shadowColor = eyeColor;
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.roundRect(ex - 4 + pupilX * 0.7, ey - 4.5 + pupilY * 0.7, 8, 9, 3.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(ex - 1.4 + pupilX * 0.7, ey - 2.2 + pupilY * 0.7, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Glossy Anime Chibi Eye (multi-layer iris + upper lash + triple specular highlights)
  const px = ex + pupilX * 0.55;
  const py = ey + pupilY * 0.55;
  const isGoldEye = speciesId === 'black_cat';
  const irisGrad = isGoldEye
    ? makeLinearGrad(ctx, px, py - 5, px, py + 5.5, '#B45309', '#FDE047')
    : makeLinearGrad(ctx, px, py - 5, px, py + 5.5, '#1E1B4B', '#6D4C41');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.ellipse(px, py, 5.2, 5.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm lower iris glow
  ctx.fillStyle = isGoldEye ? 'rgba(254, 240, 138, 0.52)' : 'rgba(255, 196, 140, 0.38)';
  ctx.beginPath();
  ctx.ellipse(px, py + 2.8, 3.4, 2.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // Dark upper pupil depth
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.ellipse(px, py - 0.8, 2.9, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Triple anime highlights
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(px - 1.8, py - 2.2, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(px + 1.8, py + 1.8, 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(px + 2.0, py - 2.6, 0.75, 0, Math.PI * 2);
  ctx.fill();

  // Cute curved upper eyelash
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(ex - 5.8, ey - 1.8);
  ctx.quadraticCurveTo(ex, ey - 7.0, ex + 5.8, ey - 1.8);
  ctx.stroke();

  ctx.restore();
}

function drawCuteMouth(ctx, mouthX, mouthY, mode, openAmt, outline, speciesId) {
  ctx.save();
  ctx.strokeStyle = speciesId === 'black_cat' ? '#F1F5F9' : outline;
  ctx.lineWidth = 1.75;

  if (mode === 'sleep') {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY + 1, 1.8, 0, Math.PI * 2);
    ctx.stroke();
  } else if (mode === 'o') {
    ctx.fillStyle = '#FF758F';
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 1.2, 2.6, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (mode === 'yawn') {
    const ry = 2.2 + (openAmt || 0.6) * 2.8;
    ctx.fillStyle = '#FF758F';
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 1.5, 3.3, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (mode === 'open' || (mode === 'chew' && openAmt > 0.5)) {
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.moveTo(mouthX - 4.4, mouthY - 0.5);
    ctx.quadraticCurveTo(mouthX, mouthY + 7.2, mouthX + 4.4, mouthY - 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDA4AF';
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 2.6, 2.2, 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'tongue') {
    ctx.beginPath();
    ctx.moveTo(mouthX - 4.5, mouthY);
    ctx.quadraticCurveTo(mouthX - 2, mouthY + 2.6, mouthX, mouthY + 0.5);
    ctx.quadraticCurveTo(mouthX + 2, mouthY + 2.6, mouthX + 4.5, mouthY);
    ctx.stroke();
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 3.2, 2.3, 2.4, 0, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  } else {
    // Classic ":3" cat/fox smile or gentle kawaii curve
    ctx.beginPath();
    ctx.moveTo(mouthX - 4.6, mouthY - 0.4);
    ctx.quadraticCurveTo(mouthX - 2.2, mouthY + 3.0, mouthX, mouthY + 0.5);
    ctx.quadraticCurveTo(mouthX + 2.2, mouthY + 3.0, mouthX + 4.6, mouthY - 0.4);
    ctx.stroke();
    if (speciesId === 'dragon') {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(mouthX + 2.2, mouthY + 1.0);
      ctx.lineTo(mouthX + 3.2, mouthY + 3.4);
      ctx.lineTo(mouthX + 4.0, mouthY + 0.8);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPawArm(ctx, speciesId, vc, outline, showPawPad) {
  if (speciesId === 'robot') {
    ctx.fillStyle = makeLinearGrad(ctx, -4, 0, 4, 16, '#F1F5F9', vc.secondary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.roundRect(-4.2, -1, 8.4, 14, 4.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = vc.accent;
    ctx.beginPath();
    ctx.arc(0, 11.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (speciesId === 'slime') {
    ctx.fillStyle = makeLinearGrad(ctx, 0, -2, 0, 13, vc.belly, vc.secondary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(0, 5.5, 4.6, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    return;
  }

  // Fluffy Chibi Arm + Paw
  ctx.fillStyle = makeLinearGrad(ctx, 0, -2, 0, 15, vc.primary, vc.secondary);
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(0, 6.2, 4.8, 8.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cream paw mitt tip
  ctx.fillStyle = vc.belly;
  ctx.beginPath();
  ctx.ellipse(0, 11.2, 4.0, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (showPawPad) {
    ctx.fillStyle = '#FF8FA3';
    ctx.beginPath();
    ctx.arc(0, 11.8, 1.7, 0, Math.PI * 2);
    ctx.arc(-1.8, 9.6, 0.85, 0, Math.PI * 2);
    ctx.arc(0, 9.0, 0.85, 0, Math.PI * 2);
    ctx.arc(1.8, 9.6, 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLeg(ctx, speciesId, vc, outline) {
  if (speciesId === 'robot') {
    ctx.fillStyle = makeLinearGrad(ctx, -6, 0, 6, 12, '#E2E8F0', vc.secondary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.roundRect(-6.5, -1, 13, 8.5, 4);
    ctx.fill();
    ctx.stroke();
    return;
  }

  ctx.fillStyle = makeLinearGrad(ctx, 0, -2, 0, 11, vc.primary, vc.secondary);
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(0, 4.5, 5.4, 6.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = vc.belly;
  ctx.beginPath();
  ctx.ellipse(0, 8.2, 4.8, 3.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawBackTailAndWings(ctx, speciesId, pose, vc, outline, tick, mood) {
  if (speciesId === 'dragon') {
    // 2-segment Dragon tail
    ctx.save();
    ctx.translate(65, 73);
    ctx.rotate(pose.tail.rot1);
    ctx.fillStyle = makeLinearGrad(ctx, 0, 0, 18, -8, vc.primary, vc.secondary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-2, -3);
    ctx.quadraticCurveTo(10, -7, 16, -3);
    ctx.quadraticCurveTo(10, 4, -2, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.translate(15, -3);
    ctx.rotate(pose.tail.rot2);
    ctx.fillStyle = vc.accent;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(7, -6);
    ctx.lineTo(12, 0);
    ctx.lineTo(7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Articulated Left & Right Wings
    const foldL = pose.wingL.fold || 0;
    const foldR = pose.wingR.fold || 0;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;

    ctx.save();
    ctx.translate(27, 57);
    ctx.rotate(pose.wingL.rot - foldL * 0.4);
    ctx.scale(1 - foldL * 0.35, 1);
    ctx.fillStyle = makeLinearGrad(ctx, 0, 0, -24, -18, vc.accent, '#FF9EBB');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-18, -24, -25, -12);
    ctx.quadraticCurveTo(-16, -2, -21, 6);
    ctx.quadraticCurveTo(-10, 6, 0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(69, 57);
    ctx.rotate(pose.wingR.rot + foldR * 0.4);
    ctx.scale(1 - foldR * 0.35, 1);
    ctx.fillStyle = makeLinearGrad(ctx, 0, 0, 24, -18, vc.accent, '#FF9EBB');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(18, -24, 25, -12);
    ctx.quadraticCurveTo(16, -2, 21, 6);
    ctx.quadraticCurveTo(10, 6, 0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (speciesId === 'cat' || speciesId === 'black_cat') {
    // 2-segment plush cat tail
    ctx.save();
    ctx.translate(65, 73);
    ctx.rotate(pose.tail.rot1 - 0.35);
    ctx.fillStyle = vc.primary;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-2, -4, 17, 8, 4);
    ctx.fill();
    ctx.stroke();

    ctx.translate(13, 0);
    ctx.rotate(pose.tail.rot2 - 0.55);
    ctx.fillStyle = makeLinearGrad(ctx, 0, -4, 16, 4, vc.primary, vc.belly);
    ctx.beginPath();
    ctx.roundRect(-2, -4.2, 16, 8.4, 4.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = vc.belly;
    ctx.beginPath();
    ctx.arc(10.5, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (speciesId === 'dog') {
    ctx.save();
    ctx.translate(68, 68);
    ctx.rotate(pose.tail.rot1 * 1.15);
    ctx.fillStyle = makeLinearGrad(ctx, -6, -8, 12, 8, vc.primary, vc.belly);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(4, -3, 9.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = vc.belly;
    ctx.beginPath();
    ctx.arc(3.5, -2.5, 4.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (speciesId === 'fox') {
    ctx.save();
    ctx.translate(65, 72);
    ctx.rotate(pose.tail.rot1 - 0.38);
    ctx.fillStyle = makeLinearGrad(ctx, 0, 0, 26, -12, vc.primary, vc.secondary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.quadraticCurveTo(16, -16, 27, -6);
    ctx.quadraticCurveTo(25, 10, 0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Fluffy white tail tip
    ctx.save();
    ctx.translate(19, -2);
    ctx.rotate(pose.tail.rot2 * 0.55);
    ctx.fillStyle = vc.belly;
    ctx.beginPath();
    ctx.ellipse(4, 0, 6.2, 4.8, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
    return;
  }

  if (speciesId === 'robot' && mood !== 'sleep') {
    const pulse = 0.65 + 0.35 * Math.sin(tick * 0.28);
    const tg = ctx.createRadialGradient(48, 86, 2, 48, 90, 19);
    tg.addColorStop(0, `rgba(56, 189, 248, ${0.8 * pulse})`);
    tg.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.ellipse(48, 89, 17, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEars(ctx, speciesId, pose, vc, outline, tick) {
  if (speciesId === 'slime') {
    // Cute bouncy jelly droplet / sprout tuft on top of slime
    ctx.save();
    ctx.translate(48, 30);
    ctx.rotate(pose.earL.rot * 0.8 + Math.sin(tick * 0.14) * 0.12);
    ctx.fillStyle = makeLinearGrad(ctx, 0, -14, 0, 2, vc.belly, vc.primary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.quadraticCurveTo(7, -4, 0, 2);
    ctx.quadraticCurveTo(-7, -4, 0, -13);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (speciesId === 'robot') {
    // Spring antenna + cute side ear-pods
    const antSway = Math.sin(tick * 0.18) * 2.6 + (pose.earL.rot * 8);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(48, 21);
    ctx.quadraticCurveTo(48 + antSway, 14, 48 + antSway * 1.25, 9);
    ctx.stroke();
    ctx.fillStyle = (tick % 28) < 14 ? '#FACC15' : '#38BDF8';
    ctx.beginPath();
    ctx.arc(48 + antSway * 1.25, 7.5, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Side pods
    ctx.fillStyle = vc.accent;
    ctx.beginPath();
    ctx.roundRect(14, 33 + pose.earL.offsetY, 6, 14, 3);
    ctx.roundRect(76, 33 + pose.earR.offsetY, 6, 14, 3);
    ctx.fill();
    ctx.stroke();
    return;
  }

  const drawSingleEar = (anchorX, anchorY, isRight, rot, offsetY) => {
    ctx.save();
    ctx.translate(anchorX, anchorY + offsetY);
    ctx.rotate(rot);
    if (isRight) ctx.scale(-1, 1);

    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;

    if (speciesId === 'dragon') {
      ctx.fillStyle = makeLinearGrad(ctx, 0, -18, 0, 2, '#FEF08A', '#F59E0B');
      ctx.beginPath();
      ctx.moveTo(-5, 3);
      ctx.quadraticCurveTo(-11, -16, -2, -19);
      ctx.quadraticCurveTo(4, -9, 6, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      const earH = speciesId === 'fox' ? -24 : speciesId === 'dog' ? -18 : -19;
      ctx.fillStyle = speciesId === 'fox'
        ? makeLinearGrad(ctx, 0, earH, 0, 4, '#2B1920', vc.primary)
        : makeLinearGrad(ctx, 0, earH, 0, 4, vc.primary, vc.secondary);
      ctx.beginPath();
      ctx.moveTo(-7, 5);
      ctx.quadraticCurveTo(-11, earH, 2, earH + 3);
      ctx.quadraticCurveTo(8, -4, 7, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner pink/cream ear
      ctx.fillStyle = speciesId === 'fox' ? vc.belly : (speciesId === 'cat' || speciesId === 'black_cat') ? '#FFB3C6' : vc.belly;
      ctx.beginPath();
      ctx.moveTo(-4, 2);
      ctx.quadraticCurveTo(-6, earH + 7, 1, earH + 8);
      ctx.quadraticCurveTo(4, -2, 4, 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  drawSingleEar(28, 28, false, pose.earL.rot, pose.earL.offsetY);
  drawSingleEar(68, 28, true, pose.earR.rot, pose.earR.offsetY);
}

/**
 * Renders an adorable anime-cel-shaded 2D Live2D-style articulated Chibi pet.
 */
export function drawRiggedChibiPet(ctx, speciesId, mood, hatId, cx, groundY, size, tick, flipX, blink, anim = {}, helpers = {}) {
  const sp = helpers.getSpecies ? helpers.getSpecies(speciesId) : null;
  const vc = sp?.vectorColors || FALLBACK_COLORS[speciesId] || FALLBACK_COLORS.cat;
  const outline = vc.outline || '#241B2F';
  const s = size / 96;
  const jumpY = Number(anim.jumpY) || 0;

  const pose = computeRigPose(speciesId, mood, tick, {
    ...anim,
    lookX: (Number(anim.lookX) || 0) * (flipX ? -1 : 1),
    blink,
  });

  ctx.save();
  ctx.translate(cx, groundY + jumpY);
  ctx.scale((flipX ? -1 : 1) * s * pose.spinScaleX, s);
  ctx.translate(-48, -90);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Soft celebration aura
  if (mood === 'celebrating' || mood === 'spin') {
    ctx.shadowColor = 'rgba(255, 209, 102, 0.55)';
    ctx.shadowBlur = 10;
  }

  // --- 1. BACK LAYER: Tail / Wings / Hover Thruster ---
  ctx.save();
  ctx.translate(48, 72 + pose.torso.y);
  ctx.rotate(pose.torso.rot);
  ctx.translate(-48, -72);
  drawBackTailAndWings(ctx, speciesId, pose, vc, outline, tick, mood);
  ctx.restore();

  // --- 2. LEGS LAYER (Hip-pivoted) ---
  if (speciesId !== 'slime') {
    ctx.save();
    ctx.translate(36 + pose.legL.x, 79 + pose.torso.y * 0.35 + pose.legL.y);
    ctx.rotate(pose.legL.rot);
    drawLeg(ctx, speciesId, vc, outline);
    ctx.restore();

    ctx.save();
    ctx.translate(60 + pose.legR.x, 79 + pose.torso.y * 0.35 + pose.legR.y);
    ctx.rotate(pose.legR.rot);
    drawLeg(ctx, speciesId, vc, outline);
    ctx.restore();
  }

  // --- 3. TORSO LAYER ---
  ctx.save();
  ctx.translate(48 + pose.torso.x, 71 + pose.torso.y);
  ctx.rotate(pose.torso.rot);
  ctx.scale(pose.torso.scaleX, pose.torso.scaleY);
  ctx.translate(-48, -71);

  if (speciesId === 'slime') {
    const sq = Math.sin(tick * 0.14) * 3.0;
    const bodyGrad = makeLinearGrad(ctx, 48, 30, 48, 88, vc.belly, vc.secondary);
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(15 - sq * 0.5, 74);
    ctx.bezierCurveTo(13 - sq * 0.4, 38 + sq, 30, 31 + sq, 48, 31 + sq);
    ctx.bezierCurveTo(66, 31 + sq, 83 + sq * 0.4, 38 + sq, 81 + sq * 0.5, 74);
    ctx.quadraticCurveTo(80 + sq * 0.4, 88, 48, 88);
    ctx.quadraticCurveTo(16 - sq * 0.4, 88, 15 - sq * 0.5, 74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner floating jelly bubbles
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    for (let i = 0; i < 3; i++) {
      const by = 78 - ((tick * 0.4 + i * 14) % 34);
      const bx = 30 + i * 16 + Math.sin(tick * 0.08 + i) * 3;
      ctx.beginPath();
      ctx.arc(bx, by, 2.2 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
    // Glossy specular shine
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.beginPath();
    ctx.ellipse(33, 44 + sq * 0.7, 9.5, 4.2, -0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(24, 52 + sq * 0.7, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (speciesId === 'robot') {
    ctx.fillStyle = makeLinearGrad(ctx, 27, 55, 69, 83, '#F1F5F9', vc.secondary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.roundRect(28, 56, 40, 26, 11);
    ctx.fill();
    ctx.stroke();

    // Chest power core
    const isWorking = mood === 'coding' || mood === 'working';
    ctx.fillStyle = isWorking ? '#FACC15' : mood === 'happy' || mood === 'celebrating' ? '#FF5D8F' : vc.accent;
    ctx.beginPath();
    ctx.roundRect(39, 63, 18, 9, 4.5);
    ctx.fill();
  } else {
    // Plush Chibi Pear Torso
    ctx.fillStyle = makeLinearGrad(ctx, 48, 52, 48, 86, vc.primary, vc.secondary);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(28, 63);
    ctx.bezierCurveTo(23, 78, 30, 86, 48, 86);
    ctx.bezierCurveTo(66, 86, 73, 78, 68, 63);
    ctx.bezierCurveTo(64, 53, 32, 53, 28, 63);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Soft Cream Belly / Fluffy Chest Patch
    ctx.fillStyle = vc.belly;
    ctx.beginPath();
    ctx.ellipse(48, 72, 13.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    if (speciesId === 'dragon') {
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
      ctx.lineWidth = 1.4;
      for (const yOff of [67, 72, 77]) {
        ctx.beginPath();
        ctx.moveTo(39, yOff);
        ctx.quadraticCurveTo(48, yOff + 2.2, 57, yOff);
        ctx.stroke();
      }
    }

    // Collar & Swinging Golden Bell for Cat, Black Cat & Dog
    if (speciesId === 'cat' || speciesId === 'black_cat' || speciesId === 'dog') {
      ctx.fillStyle = speciesId === 'cat' ? '#2563EB' : '#EF4444';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.roundRect(31, 55.5, 34, 5.5, 2.8);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.translate(48, 60);
      ctx.rotate(pose.collarBell.rot);
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, 3.6, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-1.3, 2.3, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Scarf accessory around neck
    if (hatId === 'scarf') {
      ctx.fillStyle = makeLinearGrad(ctx, 27, 54, 69, 62, '#F87171', '#DC2626');
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(27, 54.5, 42, 8, 4);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.translate(58, 59);
      ctx.rotate(pose.collarBell.rot * 0.8);
      ctx.beginPath();
      ctx.roundRect(-4, 0, 9.5, 15, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore(); // end torso

  // --- 4. ARMS LAYER (Shoulder-pivoted, drawn over torso & under head chin) ---
  ctx.save();
  ctx.translate(28 + pose.torso.x + pose.armL.x, 60 + pose.torso.y + pose.armL.y);
  ctx.rotate(pose.armL.rot);
  drawPawArm(ctx, speciesId, vc, outline, pose.armL.showPawPad);
  ctx.restore();

  ctx.save();
  ctx.translate(68 + pose.torso.x + pose.armR.x, 60 + pose.torso.y + pose.armR.y);
  ctx.rotate(pose.armR.rot);
  drawPawArm(ctx, speciesId, vc, outline, pose.armR.showPawPad);
  ctx.restore();

  // --- 5. HEAD HIERARCHY LAYER (Neck-pivoted) ---
  ctx.save();
  ctx.translate(48 + pose.head.x, 48 + pose.head.y);
  ctx.rotate(pose.head.rot);
  ctx.translate(-48, -48);

  if (speciesId !== 'slime') {
    drawEars(ctx, speciesId, pose, vc, outline, tick);

    if (speciesId === 'robot') {
      // Sleek Chibi Mecha Head
      ctx.fillStyle = makeLinearGrad(ctx, 19, 19, 77, 58, '#FFFFFF', vc.secondary);
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.roundRect(19, 20, 58, 38, 15);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = makeLinearGrad(ctx, 26, 27, 70, 50, '#0F172A', '#1E3A5F');
      ctx.beginPath();
      ctx.roundRect(26, 27, 44, 23, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.roundRect(29, 28.5, 38, 6.5, 3.5);
      ctx.fill();
    } else {
      // Plump Kawaii Chibi Head with soft cheeks
      ctx.fillStyle = makeLinearGrad(ctx, 48, 18, 48, 62, vc.primary, vc.secondary);
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(48, 19);
      ctx.bezierCurveTo(68, 19, 77, 30, 77, 43);
      ctx.bezierCurveTo(77, 56, 65, 62, 48, 62);
      ctx.bezierCurveTo(31, 62, 19, 56, 19, 43);
      ctx.bezierCurveTo(19, 30, 28, 19, 48, 19);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle glossy top highlight
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(42, 24.5, 11, 3.2, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Species markings
      if (speciesId === 'cat' || speciesId === 'black_cat') {
        if (speciesId === 'cat') {
          ctx.strokeStyle = vc.secondary;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(48, 21.5); ctx.lineTo(48, 27.5);
          ctx.moveTo(42, 22.5); ctx.lineTo(43, 27.5);
          ctx.moveTo(54, 22.5); ctx.lineTo(53, 27.5);
          ctx.stroke();
        }

        // Whiskers
        ctx.strokeStyle = speciesId === 'black_cat' ? '#CBD5E1' : outline;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(22, 44); ctx.lineTo(13, 42);
        ctx.moveTo(22, 48); ctx.lineTo(13, 49);
        ctx.moveTo(74, 44); ctx.lineTo(83, 42);
        ctx.moveTo(74, 48); ctx.lineTo(83, 49);
        ctx.stroke();
      }
    }
  } else {
    // Slime sprout/droplet on top of dome
    ctx.save();
    ctx.translate(0, pose.torso.y * 0.15);
    drawEars(ctx, speciesId, pose, vc, outline, tick);
    ctx.restore();
  }

  // --- 6. FACE PARALLAX LAYER (2.5D Live2D look tracking) ---
  ctx.save();
  ctx.translate(pose.head.parallaxX, pose.head.parallaxY);
  const eyeY = speciesId === 'slime' ? 56 : speciesId === 'robot' ? 38.5 : 41.5;
  const isRobot = speciesId === 'robot';
  const robotEyeCol = mood === 'happy' || mood === 'celebrating' || mood === 'dance' ? '#FACC15' : mood === 'startled' ? '#FB7185' : '#38BDF8';

  // Cream muzzle & Shiba eyebrows move with the face layer so nose/mouth stay centered
  if (speciesId === 'cat') {
    ctx.fillStyle = vc.belly;
    ctx.beginPath();
    ctx.ellipse(48, 51, 15.5, 8.8, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (speciesId === 'dog' || speciesId === 'fox') {
    ctx.fillStyle = vc.belly;
    ctx.beginPath();
    ctx.ellipse(48, 50.5, 19.0, 10.2, 0, 0, Math.PI * 2);
    ctx.fill();
    if (speciesId === 'dog') {
      ctx.beginPath();
      ctx.ellipse(36, 33, 3.2, 2.1, -0.2, 0, Math.PI * 2);
      ctx.ellipse(60, 33, 3.2, 2.1, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const baseEyeMode = pose.eyes.blinkVal >= 1 && pose.eyes.mode === 'normal' ? 'sleep' : pose.eyes.mode;
  const leftMode = baseEyeMode === 'wink' ? 'happy' : baseEyeMode;
  const rightMode = baseEyeMode === 'wink' ? 'normal' : baseEyeMode;

  drawAnimeEye(ctx, 36, eyeY, isRobot ? robotEyeCol : vc.eye, leftMode, pose.eyes.pupilX, pose.eyes.pupilY, isRobot, outline, speciesId);
  drawAnimeEye(ctx, 60, eyeY, isRobot ? robotEyeCol : vc.eye, rightMode, pose.eyes.pupilX, pose.eyes.pupilY, isRobot, outline, speciesId);

  if (!isRobot) {
    // Soft glowing anime blush cheeks
    ctx.save();
    ctx.fillStyle = vc.cheek;
    ctx.globalAlpha = pose.blush.alpha;
    ctx.beginPath();
    ctx.ellipse(26.5, eyeY + 7.5, 5.2 * pose.blush.scale, 2.9 * pose.blush.scale, 0, 0, Math.PI * 2);
    ctx.ellipse(69.5, eyeY + 7.5, 5.2 * pose.blush.scale, 2.9 * pose.blush.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Cute nose
    ctx.fillStyle = speciesId === 'dog' || speciesId === 'fox' ? outline : vc.accent;
    ctx.beginPath();
    ctx.ellipse(48, eyeY + 4.4, 2.1, 1.45, 0, 0, Math.PI * 2);
    ctx.fill();

    drawCuteMouth(ctx, 48, eyeY + 7.2, pose.mouth.mode, pose.mouth.openAmt, outline, speciesId);
  }
  if (hatId === 'sunglasses' && helpers.drawVectorHat) {
    helpers.drawVectorHat(ctx, 'sunglasses', eyeY, 0, tick, outline);
  }
  ctx.restore(); // end face parallax

  // --- 7. HEAD-MOUNTED HATS (follow head tilt & bounce naturally) ---
  if (hatId !== 'sunglasses' && helpers.drawVectorHat) {
    helpers.drawVectorHat(ctx, hatId, eyeY, speciesId === 'slime' ? 12 : -1, tick, outline);
  }

  ctx.restore(); // end head hierarchy
  ctx.restore(); // end root transform

  if (mood && helpers.drawMoodProps) {
    helpers.drawMoodProps(ctx, mood, tick, cx, groundY + jumpY, size, anim);
  }
}
