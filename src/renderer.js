// ============================================================================
// TRIGGER BLAST — BRIGHT PLAY-STORE 3D CARTOON CANVAS RENDERER
// Full-bleed panoramic 4-world skies, chunky beveled 3D props, expressive
// Agent Trigger & Robo-Bandits, laser ricochet sight, and comic explosions.
// ============================================================================

import { STAGE_W, STAGE_H, FLOOR_Y, HERO_SKINS } from './physics.js';

const WORLD_THEMES = {
  rooftop: {
    skyTop: '#FF7B54',
    skyMid: '#FFB26B',
    skyBot: '#FFD56F',
    sunColor: '#FFF3B0',
    sunX: 0.78,
    sunY: 0.2,
    cityFar: '#9D4EDD',
    cityNear: '#5A189A',
    winLit: '#FFE66D',
    floorTop: '#475569',
    floorBody: '#334155',
    floorStripe: '#F59E0B',
    stoneTop: '#F8FAFC',
    stoneFace: '#CBD5E1',
    stoneShade: '#94A3B8',
  },
  canyon: {
    skyTop: '#00B4D8',
    skyMid: '#90E0EF',
    skyBot: '#FDE68A',
    sunColor: '#FFFBEB',
    sunX: 0.24,
    sunY: 0.18,
    cityFar: '#E07A5F',
    cityNear: '#BC4749',
    winLit: '#F4A261',
    floorTop: '#D97706',
    floorBody: '#92400E',
    floorStripe: '#FBBF24',
    stoneTop: '#FDE68A',
    stoneFace: '#F59E0B',
    stoneShade: '#B45309',
  },
  harbor: {
    skyTop: '#0077B6',
    skyMid: '#48CAE4',
    skyBot: '#CAF0F8',
    sunColor: '#FFFFFF',
    sunX: 0.82,
    sunY: 0.17,
    cityFar: '#023E8A',
    cityNear: '#1D3557',
    winLit: '#38BDF8',
    floorTop: '#64748B',
    floorBody: '#334155',
    floorStripe: '#38BDF8',
    stoneTop: '#E2E8F0',
    stoneFace: '#94A3B8',
    stoneShade: '#475569',
  },
  vault: {
    skyTop: '#1E1B4B',
    skyMid: '#1D4ED8',
    skyBot: '#38BDF8',
    sunColor: '#FDE047',
    sunX: 0.5,
    sunY: 0.22,
    cityFar: '#312E81',
    cityNear: '#1E3A8A',
    winLit: '#FACC15',
    floorTop: '#F59E0B',
    floorBody: '#B45309',
    floorStripe: '#FEF08A',
    stoneTop: '#FEF08A',
    stoneFace: '#EAB308',
    stoneShade: '#A16207',
  },
};

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class TriggerBlastRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cssW = 390;
    this.cssH = 844;
    this.dpr = 1;

    this.scale = 0.5;
    this.offsetX = 0;
    this.offsetY = 0;
    this.topHudPx = 86;
    this.bottomHudPx = 56;
    this.bottomPadCss = 0;
    this.hasBottomAimPad = false;
  }

  resize(cssW, cssH, dpr = 1, topHudPx = 86, bottomHudPx = 56) {
    if (!Number.isFinite(cssW) || !Number.isFinite(cssH) || cssW < 40 || cssH < 40) {
      return;
    }
    this.cssW = Math.max(280, cssW);
    this.cssH = Math.max(400, cssH);
    this.dpr = Math.min(2.5, Math.max(1, Number.isFinite(dpr) ? dpr : 1));

    const targetW = Math.round(this.cssW * this.dpr);
    const targetH = Math.round(this.cssH * this.dpr);
    if (this.canvas.width !== targetW) this.canvas.width = targetW;
    if (this.canvas.height !== targetH) this.canvas.height = targetH;

    const safeTop = Number.isFinite(topHudPx) ? topHudPx : 78;
    const safeBot = Number.isFinite(bottomHudPx) ? bottomHudPx : 54;
    this.topHudPx = safeTop;
    this.bottomHudPx = safeBot;

    const padX = this.cssW < 450 ? 6 : 18;
    const availW = Math.max(240, this.cssW - padX * 2);
    const availH = Math.max(260, this.cssH - safeTop - safeBot);

    this.scale = Math.min(availW / STAGE_W, availH / STAGE_H) || 0.5;
    this.offsetX = (this.cssW - STAGE_W * this.scale) * 0.5;
    const extraH = availH - STAGE_H * this.scale;
    // On portrait phones with plenty of vertical room, raise the arena slightly so the bottom
    // thumb Aim Pad sits comfortably below the floor without finger occlusion.
    const verticalBias = extraH >= 90 ? 0.24 : 0.5;
    this.offsetY = safeTop + extraH * verticalBias;
    this.bottomPadCss = Math.max(0, this.cssH - safeBot - (this.offsetY + STAGE_H * this.scale));
    this.hasBottomAimPad = this.bottomPadCss >= 64;
  }

  getAimPadRectStage() {
    if (!this.hasBottomAimPad) return null;
    const maxStageY = (this.cssH - this.bottomHudPx - this.offsetY) / this.scale;
    const y = STAGE_H + 16;
    const h = Math.min(250, Math.max(88, maxStageY - y - 14));
    return { x: 24, y, w: STAGE_W - 48, h };
  }

  screenToStage(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    return {
      x: (lx - this.offsetX) / this.scale,
      y: (ly - this.offsetY) / this.scale,
    };
  }

  stageToScreen(sx, sy) {
    return {
      x: this.offsetX + sx * this.scale,
      y: this.offsetY + sy * this.scale,
    };
  }

  render(sim, uiState = {}) {
    const ctx = this.ctx;
    const W = this.cssW;
    const H = this.cssH;
    const worldKey = sim?.level?.world || 'rooftop';
    const theme = WORLD_THEMES[worldKey] || WORLD_THEMES.rooftop;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Full-Bleed Panoramic Sky, Sun, Clouds & World Skyline (Zero black bars!)
    this._drawPanoramicBackdrop(ctx, W, H, theme, worldKey, sim.timeSec);

    // 2. Transform into Centered 720x780 Tactical Arena (+ Screen Shake)
    const shakeX = sim.shake > 0.2 ? (Math.random() - 0.5) * sim.shake * 1.4 : 0;
    const shakeY = sim.shake > 0.2 ? (Math.random() - 0.5) * sim.shake * 1.4 : 0;

    ctx.save();
    ctx.translate(this.offsetX + shakeX, this.offsetY + shakeY);
    ctx.scale(this.scale, this.scale);

    const skin = HERO_SKINS.find((s) => s.id === uiState.skinId) || HERO_SKINS[0];
    this._drawStageContents(ctx, sim, uiState, theme, skin);

    // Subtle pointer reticle only for direct-touch/mouse inside arena (not in bottom pad)
    if (
      sim.status === 'playing' &&
      sim.ammoLeft > 0 &&
      !uiState.aimCancelled &&
      uiState.isAiming &&
      uiState.aimMode !== 'pad' &&
      uiState.aimPointerStage
    ) {
      this._drawTouchAimHandle(ctx, uiState.aimPointerStage, Boolean(uiState.isTouchAiming));
    }

    // Cancel Zone Pill when dragging finger/mouse
    if (uiState.isAiming) {
      this._drawCancelZone(ctx, Boolean(uiState.aimCancelled));
    }

    // Finger-Clear Bottom Aim Pad on portrait mobile screens
    if (this.hasBottomAimPad && sim.status === 'playing') {
      this._drawAimPad(ctx, sim, uiState);
    }

    // Floating 1.85x Optical Scope Loupe above finger when touching directly inside the arena
    if (
      sim.status === 'playing' &&
      sim.ammoLeft > 0 &&
      uiState.isAiming &&
      uiState.isTouchAiming &&
      uiState.aimMode !== 'pad' &&
      !uiState.aimCancelled &&
      uiState.aimPointerStage
    ) {
      this._drawAimLoupe(ctx, sim, uiState, theme, skin);
    }

    ctx.restore();
    ctx.restore();
  }

  _drawStageContents(ctx, sim, uiState, theme, skin) {
    // Stage Ricochet Frame & Floor Deck
    this._drawArenaFrameAndFloor(ctx, theme);

    // Live Laser Sight / Bazooka Arc Preview
    if (sim.status === 'playing' && sim.ammoLeft > 0 && !uiState.aimCancelled) {
      const showLive = uiState.isAiming || uiState.alwaysShowSight !== false;
      if (showLive) {
        this._drawAimTrajectory(ctx, sim, sim.hero.aimAngle, false, Boolean(uiState.isAiming));
      }
    }

    // Verified Trajectory Hint Overlay (Drawn over live laser so label is never crossed!)
    if (uiState.showHint && sim.status === 'playing' && Number.isFinite(sim.level.hintAngle)) {
      this._drawAimTrajectory(ctx, sim, sim.level.hintAngle, true, false);
    }

    // Walls, Doors & Angled Ricochet Mirrors
    for (const w of sim.walls) this._drawWall(ctx, w, theme);
    for (const sl of sim.slopes) this._drawSlope(ctx, sl);

    // Target Switches
    for (const sw of sim.switches) this._drawSwitch(ctx, sw, sim.timeSec);

    // Crates & Red TNT Barrels
    for (const c of sim.crates) {
      if (c.alive) this._drawCrate(ctx, c);
    }
    for (const t of sim.tnts) {
      if (t.alive) this._drawTnt(ctx, t, sim.timeSec);
    }

    // Chained & Rolling Iron Boulders
    for (const bo of sim.boulders) {
      if (bo.alive) this._drawBoulder(ctx, bo);
    }

    // VIP Hostages & Cartoon Robo-Bandits
    for (const h of sim.hostages) {
      if (h.alive) this._drawHostage(ctx, h, sim.timeSec);
    }
    for (const bd of sim.bandits) {
      if (bd.alive) this._drawBandit(ctx, bd, sim.timeSec);
    }

    // Articulated Hero (Agent Trigger in Equipped Skin)
    this._drawHero(ctx, sim, skin);

    // Tumbling Cartoon Ragdolls + Spinning Sunglasses
    for (const rg of sim.ragdolls) {
      this._drawRagdoll(ctx, rg);
    }

    // Active Bullets, Golden Tracer Ribbons & Smoking Rockets
    for (const p of sim.projectiles) {
      this._drawProjectile(ctx, p);
    }

    // Comic Fireball Explosions & Particles
    for (const ex of sim.explosions) {
      this._drawExplosion(ctx, ex);
    }
    for (const pt of sim.particles) {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating 3D Outlined Comic Callouts
    for (const c of sim.callouts) {
      this._drawCallout(ctx, c);
    }
  }

  _drawPanoramicBackdrop(ctx, W, H, theme, worldKey, timeSec) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, theme.skyTop);
    grad.addColorStop(0.55, theme.skyMid);
    grad.addColorStop(1, theme.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Glowing Sun / Vault Emblem
    const sx = W * theme.sunX;
    const sy = H * theme.sunY;
    const sunR = Math.min(W, H) * 0.11;
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = theme.sunColor;
    ctx.beginPath();
    ctx.arc(sx, sy, sunR * 1.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(sx, sy, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft Drifting Cartoon Clouds (Except inside Cyber Vault where skylight beams shine)
    if (worldKey !== 'vault') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 290 + timeSec * (10 + i * 3)) % (W + 220)) - 110;
        const cy = H * (0.13 + (i % 3) * 0.08);
        ctx.beginPath();
        ctx.arc(cx, cy, 26, 0, Math.PI * 2);
        ctx.arc(cx + 24, cy - 8, 32, 0, Math.PI * 2);
        ctx.arc(cx + 52, cy, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.08)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(W * (0.15 + i * 0.25), 0);
        ctx.lineTo(W * (0.27 + i * 0.25), 0);
        ctx.lineTo(W * (0.05 + i * 0.25), H);
        ctx.lineTo(W * (-0.07 + i * 0.25), H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const horizonY = this.offsetY + FLOOR_Y * this.scale;

    // Far & Near Stylized Silhouettes (Buildings / Canyon Mesas / Cargo Cranes)
    ctx.save();
    ctx.fillStyle = theme.cityFar;
    ctx.globalAlpha = 0.45;
    const stepFar = 86;
    for (let x = -20, idx = 0; x < W + stepFar; x += stepFar, idx++) {
      const bh = 90 + ((idx * 53) % 130);
      if (worldKey === 'canyon') {
        ctx.beginPath();
        ctx.moveTo(x - 18, horizonY);
        ctx.lineTo(x + 12, horizonY - bh);
        ctx.lineTo(x + stepFar - 12, horizonY - bh);
        ctx.lineTo(x + stepFar + 18, horizonY);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(x, horizonY - bh, stepFar - 8, bh);
      }
    }

    ctx.fillStyle = theme.cityNear;
    ctx.globalAlpha = 0.55;
    const stepNear = 104;
    for (let x = 15, idx = 0; x < W + stepNear; x += stepNear, idx++) {
      const bh = 60 + ((idx * 71) % 95);
      ctx.fillRect(x, horizonY - bh, stepNear - 18, bh);
    }
    ctx.restore();

    // Full-width ground extension below horizon so wide & tall screens look 100% seamless
    ctx.fillStyle = theme.floorBody;
    ctx.fillRect(0, horizonY, W, Math.max(0, H - horizonY));
    ctx.fillStyle = theme.floorTop;
    ctx.fillRect(0, horizonY, W, 12 * this.scale);
  }

  _drawArenaFrameAndFloor(ctx, theme) {
    // Subtle translucent bright arena backplate for crisp laser & bullet contrast
    roundRectPath(ctx, 8, 8, STAGE_W - 16, FLOOR_Y, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fill();

    // Top, Left, Right Metallic Ricochet Rails (18px thick)
    const drawRail = (x, y, w, h) => {
      ctx.fillStyle = '#334155';
      roundRectPath(ctx, x, y, w, h, 7);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      roundRectPath(ctx, x + 3, y + 3, Math.max(4, w - 6), Math.max(4, Math.min(6, h - 6)), 3);
      ctx.fill();
    };

    drawRail(2, 2, STAGE_W - 4, 16); // Top ceiling bounce rail
    drawRail(2, 16, 16, FLOOR_Y - 14); // Left bounce rail
    drawRail(STAGE_W - 18, 16, 16, FLOOR_Y - 14); // Right bounce rail

    // Rivet bolts along top rail
    ctx.fillStyle = '#E2E8F0';
    for (let rx = 36; rx <= STAGE_W - 36; rx += 72) {
      ctx.beginPath();
      ctx.arc(rx, 10, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3D Stage Floor Platform (y = FLOOR_Y .. STAGE_H)
    roundRectPath(ctx, 2, FLOOR_Y, STAGE_W - 4, STAGE_H - FLOOR_Y - 2, 10);
    ctx.fillStyle = theme.floorBody;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Top Floor Bevel Lip
    ctx.fillStyle = theme.floorTop;
    roundRectPath(ctx, 5, FLOOR_Y + 2, STAGE_W - 10, 14, 5);
    ctx.fill();

    // Hazard / Accent Stripes on Floor Front
    ctx.save();
    ctx.fillStyle = theme.floorStripe;
    ctx.globalAlpha = 0.75;
    for (let sx = 28; sx < STAGE_W - 36; sx += 56) {
      ctx.fillRect(sx, FLOOR_Y + 24, 28, 7);
    }
    ctx.restore();
  }

  _drawTouchAimHandle(ctx, pt, isTouch = false) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, isTouch ? 16 : 22, 0, Math.PI * 2);
    ctx.strokeStyle = isTouch ? 'rgba(255, 212, 38, 0.45)' : 'rgba(255, 212, 38, 0.72)';
    ctx.lineWidth = isTouch ? 2 : 3;
    ctx.stroke();

    if (!isTouch) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD426';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawAimPad(ctx, sim, uiState) {
    const pad = this.getAimPadRectStage();
    if (!pad) return;

    const isPadAiming = Boolean(uiState.isAiming && uiState.aimMode === 'pad');
    const isCancelled = Boolean(uiState.aimCancelled);

    ctx.save();
    roundRectPath(ctx, pad.x, pad.y, pad.w, pad.h, 28);
    ctx.fillStyle = isPadAiming ? 'rgba(15, 23, 42, 0.74)' : 'rgba(15, 23, 42, 0.54)';
    ctx.fill();
    ctx.lineWidth = isPadAiming ? 4 : 3;
    ctx.strokeStyle = isCancelled ? '#EF4444' : isPadAiming ? '#FFD426' : 'rgba(248, 250, 252, 0.34)';
    ctx.stroke();

    // Subtle precision guide lines inside pad
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, pad.x + 2, pad.y + 2, pad.w - 4, pad.h - 4, 26);
    ctx.clip();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1.5;
    for (let gx = pad.x + 56; gx < pad.x + pad.w - 30; gx += 56) {
      ctx.beginPath();
      ctx.moveTo(gx, pad.y + 12);
      ctx.lineTo(gx, pad.y + pad.h - 12);
      ctx.stroke();
    }
    const midY = pad.y + pad.h * 0.5;
    ctx.beginPath();
    ctx.moveTo(pad.x + 20, midY);
    ctx.lineTo(pad.x + pad.w - 20, midY);
    ctx.stroke();
    ctx.restore();

    if (isPadAiming && uiState.aimPointerStage) {
      const px = Math.max(pad.x + 30, Math.min(pad.x + pad.w - 30, uiState.aimPointerStage.x));
      const py = Math.max(pad.y + 30, Math.min(pad.y + pad.h - 30, uiState.aimPointerStage.y));

      // Glowing thumb puck
      ctx.beginPath();
      ctx.arc(px, py, 28, 0, Math.PI * 2);
      ctx.fillStyle = isCancelled ? 'rgba(239, 68, 68, 0.32)' : 'rgba(255, 212, 38, 0.25)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fillStyle = isCancelled ? '#EF4444' : '#FFD426';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      // Angle badge in top-right corner of pad
      const deg = Math.round((sim.hero.aimAngle * 180) / Math.PI);
      const badgeW = 94;
      const badgeH = 30;
      const bx = pad.x + pad.w - badgeW - 14;
      const by = pad.y + 12;
      roundRectPath(ctx, bx, by, badgeW, badgeH, 15);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = isCancelled ? '#EF4444' : '#FFD426';
      ctx.stroke();
      ctx.fillStyle = isCancelled ? '#FCA5A5' : '#FEF08A';
      ctx.font = '900 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isCancelled ? 'CANCEL' : `${deg}°`, bx + badgeW * 0.5, by + badgeH * 0.5 + 1);
    } else {
      const cx = pad.x + pad.w * 0.5;
      const cy = pad.y + pad.h * 0.5;

      // Clean geometric touch-crosshair icon on left of label
      ctx.strokeStyle = '#FFD426';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx - 178, cy, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx - 178, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD426';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFD426';
      ctx.font = '900 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('CLEAR-VIEW AIM PAD', cx + 16, cy - 14);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '700 17px system-ui, -apple-system, sans-serif';
      ctx.fillText('Slide here to aim without blocking targets', cx + 16, cy + 16);
    }

    ctx.restore();
  }

  _drawAimLoupe(ctx, sim, uiState, theme, skin) {
    const pt = uiState.aimPointerStage;
    const loupeR = 72;
    const zoom = 1.85;
    const topHudStageY = (this.topHudPx - this.offsetY) / this.scale;

    let lx = Math.max(loupeR + 8, Math.min(STAGE_W - loupeR - 8, pt.x));
    let ly = pt.y - 152;
    if (ly < topHudStageY + loupeR + 10) {
      ly = topHudStageY + loupeR + 10;
      if (Math.abs(ly - pt.y) < loupeR + 36) {
        lx = pt.x > STAGE_W * 0.5 ? pt.x - 146 : pt.x + 146;
        lx = Math.max(loupeR + 8, Math.min(STAGE_W - loupeR - 8, lx));
      }
    }

    ctx.save();

    // Soft outer shadow ring
    ctx.beginPath();
    ctx.arc(lx, ly + 4, loupeR + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.fill();

    // Clipped magnified stage viewport centered on fingertip
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, loupeR, 0, Math.PI * 2);
    ctx.clip();

    const bgGrad = ctx.createLinearGradient(lx, ly - loupeR, lx, ly + loupeR);
    bgGrad.addColorStop(0, theme.skyTop);
    bgGrad.addColorStop(0.6, theme.skyMid);
    bgGrad.addColorStop(1, theme.skyBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(lx - loupeR, ly - loupeR, loupeR * 2, loupeR * 2);

    ctx.translate(lx, ly);
    ctx.scale(zoom, zoom);
    ctx.translate(-pt.x, -pt.y);

    this._drawStageContents(ctx, sim, uiState, theme, skin);

    // Precision crosshair at center of loupe (exact finger point)
    ctx.strokeStyle = '#FFD426';
    ctx.lineWidth = 2 / zoom;
    ctx.beginPath();
    ctx.moveTo(pt.x - 14, pt.y);
    ctx.lineTo(pt.x - 5, pt.y);
    ctx.moveTo(pt.x + 5, pt.y);
    ctx.lineTo(pt.x + 14, pt.y);
    ctx.moveTo(pt.x, pt.y - 14);
    ctx.lineTo(pt.x, pt.y - 5);
    ctx.moveTo(pt.x, pt.y + 5);
    ctx.lineTo(pt.x, pt.y + 14);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#FF2E63';
    ctx.fill();

    ctx.restore();

    // Crisp scope bezel
    ctx.beginPath();
    ctx.arc(lx, ly, loupeR, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(lx, ly, loupeR - 2.5, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FFD426';
    ctx.stroke();

    ctx.restore();
  }

  _drawCancelZone(ctx, isCancelled) {
    const x = 26;
    const y = FLOOR_Y + 14;
    const w = 176;
    const h = 40;
    roundRectPath(ctx, x, y, w, h, 20);
    ctx.fillStyle = isCancelled ? '#EF4444' : 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isCancelled ? '#FEF08A' : '#94A3B8';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isCancelled ? 'SHOT CANCELLED' : 'DRAG HERE TO CANCEL', x + w * 0.5, y + h * 0.5 + 1);
  }

  _drawAimTrajectory(ctx, sim, angle, isHint, isActivelyAiming) {
    const preview = sim.computeAimPreview(angle);
    ctx.save();

    if (preview.kind === 'arc') {
      const pts = preview.points;
      for (let i = 1; i < pts.length; i++) {
        const t = i / pts.length;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, isHint ? 5 : 4.6 - t * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = isHint ? '#22D3EE' : i % 2 === 0 ? '#FFD426' : '#FFFFFF';
        ctx.globalAlpha = isHint ? 0.88 : 0.92 - t * 0.35;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#0F172A';
        ctx.stroke();
      }
      const last = pts[pts.length - 1];
      if (last) {
        ctx.globalAlpha = isHint ? 0.45 : 0.32;
        ctx.strokeStyle = isHint ? '#22D3EE' : '#FF4757';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(last.x, last.y, 44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      const segs = preview.segments;
      for (let i = 0; i < segs.length; i++) {
        const sg = segs[i];
        // Outer glow line
        ctx.beginPath();
        ctx.moveTo(sg.x1, sg.y1);
        ctx.lineTo(sg.x2, sg.y2);
        ctx.strokeStyle = isHint ? 'rgba(34, 211, 238, 0.45)' : 'rgba(255, 46, 99, 0.38)';
        ctx.lineWidth = i === 0 ? 9 : 6;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Crisp inner marching laser line
        ctx.beginPath();
        ctx.moveTo(sg.x1, sg.y1);
        ctx.lineTo(sg.x2, sg.y2);
        ctx.strokeStyle = isHint ? '#67E8F9' : i === 0 ? '#FF2E63' : '#FFD426';
        ctx.lineWidth = i === 0 ? 3.5 : 2.6;
        ctx.setLineDash(i === 0 ? [12, 8] : [7, 7]);
        ctx.lineDashOffset = -sim.timeSec * 90;
        ctx.stroke();
        ctx.setLineDash([]);

        // Bounce / Target Reticle Dot
        ctx.beginPath();
        ctx.arc(sg.x2, sg.y2, i === 0 ? (isActivelyAiming ? 8 : 6) : 5, 0, Math.PI * 2);
        ctx.fillStyle = isHint ? '#22D3EE' : '#FFD426';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0F172A';
        ctx.stroke();
      }
    }

    if (isHint) {
      const muz = sim.getMuzzlePoint(angle);
      const perpX = Math.sin(angle) * 24;
      const perpY = -Math.cos(angle) * 24;
      const lx = Math.max(66, Math.min(STAGE_W - 66, muz.x + Math.cos(angle) * 96 + perpX));
      const ly = Math.max(36, Math.min(FLOOR_Y - 26, muz.y + Math.sin(angle) * 96 + perpY));
      roundRectPath(ctx, lx - 48, ly - 11, 96, 22, 11);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#22D3EE';
      ctx.stroke();

      ctx.font = '900 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#67E8F9';
      ctx.fillText('1-SHOT HINT', lx, ly + 0.5);
    }

    ctx.restore();
  }

  _drawWall(ctx, w, theme) {
    if (w.open) {
      ctx.save();
      roundRectPath(ctx, w.x, w.y, w.w, w.h, 6);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    roundRectPath(ctx, w.x, w.y, w.w, w.h, 7);

    if (w.kind === 'door') {
      ctx.fillStyle = '#10B981';
      ctx.fill();
      ctx.fillStyle = '#059669';
      roundRectPath(ctx, w.x + 4, w.y + 4, Math.max(4, w.w - 8), Math.max(4, w.h - 8), 4);
      ctx.fill();
      // Glowing lock core
      ctx.fillStyle = '#A7F3D0';
      ctx.beginPath();
      ctx.arc(w.x + w.w * 0.5, w.y + w.h * 0.5, Math.min(w.w, w.h) * 0.25, 0, Math.PI * 2);
      ctx.fill();
    } else if (w.kind === 'steel') {
      ctx.fillStyle = '#475569';
      ctx.fill();
      ctx.fillStyle = '#94A3B8';
      roundRectPath(ctx, w.x + 3, w.y + 3, Math.max(4, w.w - 6), Math.min(10, w.h * 0.35), 4);
      ctx.fill();
    } else {
      ctx.fillStyle = theme.stoneFace;
      ctx.fill();
      ctx.fillStyle = theme.stoneTop;
      roundRectPath(ctx, w.x + 3, w.y + 3, Math.max(4, w.w - 6), Math.min(10, w.h * 0.35), 4);
      ctx.fill();
      ctx.fillStyle = theme.stoneShade;
      ctx.fillRect(w.x + 4, w.y + w.h - 7, Math.max(4, w.w - 8), 4);
    }

    roundRectPath(ctx, w.x, w.y, w.w, w.h, 7);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
    ctx.restore();
  }

  _drawSlope(ctx, sl) {
    ctx.save();
    ctx.lineCap = 'round';
    // Dark outline
    ctx.beginPath();
    ctx.moveTo(sl.x1, sl.y1);
    ctx.lineTo(sl.x2, sl.y2);
    ctx.lineWidth = sl.thick + 6;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Metallic body
    ctx.beginPath();
    ctx.moveTo(sl.x1, sl.y1);
    ctx.lineTo(sl.x2, sl.y2);
    ctx.lineWidth = sl.thick;
    ctx.strokeStyle = '#38BDF8';
    ctx.stroke();

    // Specular neon mirror highlight
    ctx.beginPath();
    ctx.moveTo(sl.x1, sl.y1);
    ctx.lineTo(sl.x2, sl.y2);
    ctx.lineWidth = sl.thick * 0.38;
    ctx.strokeStyle = '#E0F2FE';
    ctx.stroke();

    // End cap bolts
    for (const [px, py] of [
      [sl.x1, sl.y1],
      [sl.x2, sl.y2],
    ]) {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSwitch(ctx, sw, timeSec) {
    ctx.save();
    const pulse = 1 + Math.sin(timeSec * 6) * 0.12;
    if (!sw.triggered) {
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r * 1.35 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r * 0.65, 0, Math.PI * 2);
    ctx.fillStyle = sw.triggered ? '#34D399' : '#FF4757';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(sw.x - 3, sw.y - 3, sw.r * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }

  _drawCrate(ctx, c) {
    ctx.save();
    const isIce = c.kind === 'ice';
    roundRectPath(ctx, c.x, c.y, c.w, c.h, 8);
    ctx.fillStyle = isIce ? '#38BDF8' : '#D97706';
    ctx.fill();

    // Inner inset panel
    roundRectPath(ctx, c.x + 6, c.y + 6, c.w - 12, c.h - 12, 4);
    ctx.fillStyle = isIce ? '#7DD3FC' : '#F59E0B';
    ctx.fill();

    // Diagonal brace / ice shine
    ctx.beginPath();
    ctx.moveTo(c.x + 8, c.y + c.h - 8);
    ctx.lineTo(c.x + c.w - 8, c.y + 8);
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = isIce ? 'rgba(255,255,255,0.75)' : '#B45309';
    ctx.stroke();

    // Crisp dark cartoon outline
    roundRectPath(ctx, c.x, c.y, c.w, c.h, 8);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
    ctx.restore();
  }

  _drawTnt(ctx, t, timeSec) {
    ctx.save();
    const x = t.x;
    const y = t.y;
    const w = t.w;
    const h = t.h;

    // Glossy Red Barrel Body
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fillStyle = '#DC2626';
    ctx.fill();

    // Left glossy highlight strip
    roundRectPath(ctx, x + 5, y + 4, 9, h - 8, 4);
    ctx.fillStyle = '#F87171';
    ctx.fill();

    // Top & bottom dark metal hoops
    ctx.fillStyle = '#334155';
    ctx.fillRect(x + 2, y + 5, w - 4, 6);
    ctx.fillRect(x + 2, y + h - 11, w - 4, 6);

    // Yellow-Cream Label Band + Bold "TNT" Text
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(x + 3, y + h * 0.5 - 10, w - 6, 20);

    ctx.fillStyle = '#991B1B';
    ctx.font = '900 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TNT', x + w * 0.5, y + h * 0.5 + 1);

    // Cartoon Outline
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Sizzling Top Spark Fuse!
    const sparkX = x + w * 0.5 + Math.sin(timeSec * 18) * 3;
    const sparkY = y - 7;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y);
    ctx.quadraticCurveTo(x + w * 0.5 + 5, y - 5, sparkX, sparkY);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#475569';
    ctx.stroke();

    ctx.fillStyle = Math.sin(timeSec * 30) > 0 ? '#FFD426' : '#FF6B35';
    ctx.beginPath();
    ctx.arc(sparkX, sparkY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawBoulder(ctx, bo) {
    ctx.save();
    // Draw hanging iron chain links if still chained
    if (bo.chained) {
      // Ceiling anchor clamp
      ctx.fillStyle = '#475569';
      roundRectPath(ctx, bo.anchorX - 12, bo.anchorY - 6, 24, 12, 4);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      const dist = Math.hypot(bo.x - bo.anchorX, bo.y - bo.anchorY);
      const links = Math.max(3, Math.floor(dist / 13));
      for (let i = 0; i <= links; i++) {
        const t = i / links;
        const lx = bo.anchorX + (bo.x - bo.anchorX) * t;
        const ly = bo.anchorY + (bo.y - bo.anchorY) * t;
        ctx.beginPath();
        ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? '#CBD5E1' : '#64748B';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0F172A';
        ctx.stroke();
      }
    }

    ctx.translate(bo.x, bo.y);
    ctx.rotate(bo.angle);

    // Outer chrome spikes
    const spikeCount = 8;
    for (let i = 0; i < spikeCount; i++) {
      const a = (i / spikeCount) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-5, -bo.r + 2);
      ctx.lineTo(0, -bo.r - 8);
      ctx.lineTo(5, -bo.r + 2);
      ctx.closePath();
      ctx.fillStyle = '#E2E8F0';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
      ctx.restore();
    }

    // Heavy 3D Iron Sphere
    const g = ctx.createRadialGradient(-bo.r * 0.3, -bo.r * 0.3, 3, 0, 0, bo.r);
    g.addColorStop(0, '#94A3B8');
    g.addColorStop(0.6, '#334155');
    g.addColorStop(1, '#0F172A');
    ctx.beginPath();
    ctx.arc(0, 0, bo.r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
    ctx.restore();
  }

  _drawHero(ctx, sim, skin) {
    const { x, y, facing, aimAngle, recoil } = sim.hero;
    ctx.save();
    ctx.translate(x, y);

    // Ground contact shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boots & Legs
    ctx.fillStyle = '#0F172A';
    roundRectPath(ctx, -13, -18, 10, 18, 4);
    ctx.fill();
    roundRectPath(ctx, 3, -18, 10, 18, 4);
    ctx.fill();

    // Sharp Spy Tuxedo Jacket
    roundRectPath(ctx, -16, -46, 32, 30, 8);
    ctx.fillStyle = skin.suit;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // White Shirt V & Red/Gold Tie
    ctx.beginPath();
    ctx.moveTo(-6, -45);
    ctx.lineTo(6, -45);
    ctx.lineTo(0, -30);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.fillStyle = skin.tie;
    ctx.fillRect(-2.2, -43, 4.4, 13);

    // Big Expressive Cartoon Head
    ctx.beginPath();
    ctx.arc(0, -58, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#FDBA74';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Slick Spy Hair
    ctx.beginPath();
    ctx.arc(0, -61, 15, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#1E293B';
    ctx.fill();

    // Iconic Cool Agent Sunglasses
    const lookX = facing >= 0 ? 3 : -9;
    roundRectPath(ctx, lookX - 4, -62, 16, 7, 3);
    ctx.fillStyle = skin.visor;
    ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(lookX - 1, -60, 5, 2.5);

    ctx.restore();

    // Rotating Weapon & Arm at Muzzle Pivot (x, y - 38)
    ctx.save();
    const recoilShift = recoil * 7;
    ctx.translate(x - Math.cos(aimAngle) * recoilShift, y - 38 - Math.sin(aimAngle) * recoilShift);
    ctx.rotate(aimAngle);
    if (Math.cos(aimAngle) < -0.15) {
      ctx.scale(1, -1);
    }

    if (sim.weapon === 'bazooka') {
      // Chunky Shoulder Bazooka Launcher + Red Warhead Nose!
      roundRectPath(ctx, -16, -9, 54, 18, 6);
      ctx.fillStyle = '#15803D';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.fillRect(10, -8, 7, 16);

      // Red rocket nose peeking out if ammo remains
      if (sim.ammoLeft > 0) {
        ctx.beginPath();
        ctx.moveTo(38, -7);
        ctx.lineTo(49, 0);
        ctx.lineTo(38, 7);
        ctx.closePath();
        ctx.fillStyle = '#EF4444';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#0F172A';
        ctx.stroke();
      }
    } else if (sim.weapon === 'scatter') {
      // Heavy Tactical Golden/Chrome Scatter Shotgun
      roundRectPath(ctx, -4, -6, 38, 12, 4);
      ctx.fillStyle = '#334155';
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(8, 2, 16, 5);
    } else {
      // Sleek Golden-Chrome Sniper Magnum + Silencer
      roundRectPath(ctx, -2, -5.5, 28, 10, 4);
      ctx.fillStyle = '#E2E8F0';
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      // Silencer tip
      roundRectPath(ctx, 24, -4, 14, 8, 3);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
      ctx.stroke();
    }

    // Hero Hand Grip
    ctx.beginPath();
    ctx.arc(2, 2, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#FDBA74';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
    ctx.restore();
  }

  _drawBandit(ctx, bd, timeSec) {
    const isBoss = bd.kind === 'boss';
    const bob = Math.sin(timeSec * 4 + bd.x * 0.05) * 1.6;
    ctx.save();
    ctx.translate(bd.x, bd.y);

    // Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 2, isBoss ? 25 : 20, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.fillStyle = '#1E293B';
    roundRectPath(ctx, -12, -16, 9, 16, 4);
    ctx.fill();
    roundRectPath(ctx, 3, -16, 9, 16, 4);
    ctx.fill();

    // Torso (Crimson / Purple Robo-Bandit Armor)
    const bodyW = isBoss ? 38 : 30;
    const bodyH = isBoss ? 34 : 28;
    roundRectPath(ctx, -bodyW * 0.5, -16 - bodyH + bob, bodyW, bodyH, 8);
    ctx.fillStyle = bd.flashTimer > 0 ? '#FFFFFF' : isBoss ? '#7C3AED' : '#E11D48';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Hazard chest emblem
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(0, -16 - bodyH * 0.5 + bob, isBoss ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();

    // Cartoon Robo-Bandit Head
    const headY = -16 - bodyH - 13 + bob;
    const headR = isBoss ? 16 : 14;
    roundRectPath(ctx, -headR, headY - headR, headR * 2, headR * 2, 9);
    ctx.fillStyle = bd.flashTimer > 0 ? '#FEF08A' : '#475569';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Glowing Visor Eyes
    const eyeShift = bd.facing < 0 ? -3 : 3;
    roundRectPath(ctx, -10 + eyeShift, headY - 5, 20, 8, 4);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(-4 + eyeShift, headY - 1, 2.7, 0, Math.PI * 2);
    ctx.arc(4 + eyeShift, headY - 1, 2.7, 0, Math.PI * 2);
    ctx.fill();

    // Boss Golden Crown + Armor HP Hearts!
    if (isBoss) {
      ctx.beginPath();
      ctx.moveTo(-12, headY - headR);
      ctx.lineTo(-14, headY - headR - 12);
      ctx.lineTo(-5, headY - headR - 5);
      ctx.lineTo(0, headY - headR - 15);
      ctx.lineTo(5, headY - headR - 5);
      ctx.lineTo(14, headY - headR - 12);
      ctx.lineTo(12, headY - headR);
      ctx.closePath();
      ctx.fillStyle = '#FACC15';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      // HP indicator pills
      for (let h = 0; h < bd.maxHp; h++) {
        ctx.fillStyle = h < bd.hp ? '#EF4444' : '#475569';
        roundRectPath(ctx, -13 + h * 14, headY - headR - 25, 11, 6, 3);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#0F172A';
        ctx.stroke();
      }
    } else {
      // Antenna nub
      ctx.beginPath();
      ctx.moveTo(0, headY - headR);
      ctx.lineTo(0, headY - headR - 7);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
      ctx.fillStyle = '#FF4757';
      ctx.beginPath();
      ctx.arc(0, headY - headR - 9, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Heavy Glossy Riot Shield (for 'shield' bandits!)
    if (bd.hasShield) {
      const sx = bd.facing < 0 ? -24 : 12;
      roundRectPath(ctx, sx, -54 + bob, 12, 48, 5);
      ctx.fillStyle = '#2563EB';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      ctx.fillStyle = '#93C5FD';
      roundRectPath(ctx, sx + 2.5, -47 + bob, 7, 12, 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawHostage(ctx, h, timeSec) {
    const wave = Math.sin(timeSec * 7) * 5;
    ctx.save();
    ctx.translate(h.x, h.y);

    // Emerald safety aura on ground
    ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Teal/Emerald Civilian Suit
    roundRectPath(ctx, -13, -40, 26, 26, 7);
    ctx.fillStyle = '#10B981';
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Waving Arms
    ctx.beginPath();
    ctx.moveTo(-13, -34);
    ctx.lineTo(-22, -46 + wave);
    ctx.moveTo(13, -34);
    ctx.lineTo(22, -46 - wave);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Friendly Civilian Head + Yellow Safety Hardhat
    ctx.beginPath();
    ctx.arc(0, -52, 12.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FDE68A';
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -55, 13.5, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#FACC15';
    ctx.fill();
    ctx.stroke();

    // Floating "VIP" Green Shield Tag Overhead!
    roundRectPath(ctx, -22, -88, 44, 18, 9);
    ctx.fillStyle = '#059669';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ECFDF5';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VIP', 0, -79);

    ctx.restore();
  }

  _drawRagdoll(ctx, rg) {
    const alpha = Math.max(0, 1 - Math.max(0, rg.life - 1.1) / 0.7);
    ctx.save();
    ctx.globalAlpha = alpha;

    // Spinning Ragdoll Body
    ctx.save();
    ctx.translate(rg.x, rg.y);
    ctx.rotate(rg.angle);

    roundRectPath(ctx, -15, -18, 30, 34, 8);
    ctx.fillStyle = rg.isVip ? '#10B981' : rg.kind === 'boss' ? '#7C3AED' : '#E11D48';
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Dizzy Cartoon Head with "X X" Knockout Eyes
    ctx.beginPath();
    ctx.arc(0, -28, 12, 0, Math.PI * 2);
    ctx.fillStyle = rg.isVip ? '#FDE68A' : '#94A3B8';
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '900 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('X X', 0, -28);
    ctx.restore();

    // Flying Cartoon Sunglasses / Hat!
    ctx.save();
    ctx.translate(rg.shadesX, rg.shadesY);
    ctx.rotate(-rg.angle * 1.3);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-8, -3, 16, 6);
    ctx.restore();

    ctx.restore();
  }

  _drawProjectile(ctx, p) {
    ctx.save();
    if (p.kind === 'rocket') {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      // Flame thruster tail
      ctx.beginPath();
      ctx.moveTo(-14, -5);
      ctx.lineTo(-27 - Math.random() * 8, 0);
      ctx.lineTo(-14, 5);
      ctx.closePath();
      ctx.fillStyle = '#FFD426';
      ctx.fill();

      // Chunky Rocket Shell
      roundRectPath(ctx, -14, -6.5, 22, 13, 5);
      ctx.fillStyle = '#E2E8F0';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(8, -6.5);
      ctx.lineTo(18, 0);
      ctx.lineTo(8, 6.5);
      ctx.closePath();
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.stroke();
    } else {
      // Glowing Golden Bullet Tracer Ribbon
      if (p.trail && p.trail.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let i = 1; i < p.trail.length; i++) {
          ctx.lineTo(p.trail[i].x, p.trail[i].y);
        }
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = 'rgba(255, 212, 38, 0.72)';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Bullet Core
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD426';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawExplosion(ctx, ex) {
    const t = ex.life / ex.maxLife;
    const r = ex.maxR * (0.35 + 0.75 * Math.sin(t * Math.PI * 0.65));
    const alpha = Math.max(0, 1 - t);

    ctx.save();
    ctx.globalAlpha = alpha;

    // Outer Shockwave Ring
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6 * (1 - t);
    ctx.stroke();

    // Comic Orange-Crimson Fireball
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, r * 0.78, 0, Math.PI * 2);
    ctx.fillStyle = '#FF6B35';
    ctx.fill();

    // Bright Yellow-White Core Flash
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, r * 0.48, 0, Math.PI * 2);
    ctx.fillStyle = t < 0.25 ? '#FFFFFF' : '#FFD426';
    ctx.fill();

    ctx.restore();
  }

  _drawCallout(ctx, c) {
    const t = c.life / c.maxLife;
    const scale = t < 0.18 ? 0.6 + (t / 0.18) * 0.55 : 1.15 - t * 0.15;
    const alpha = t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.scale(scale, scale);

    ctx.font = `900 ${c.size}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0F172A';
    ctx.strokeText(c.text, 0, 0);

    ctx.fillStyle = c.color;
    ctx.fillText(c.text, 0, 0);
    ctx.restore();
  }
}
