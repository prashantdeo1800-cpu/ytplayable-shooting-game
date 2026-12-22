// ============================================================================
// TRIGGER BLAST — 2D BALLISTIC RICOCHET, BAZOOKA, TNT, BOULDER & RAGDOLL ENGINE
// Pure isomorphic ES module (Zero DOM dependencies — Browser & Node Solver safe)
// ============================================================================

export const STAGE_W = 720;
export const STAGE_H = 780;
export const FLOOR_Y = 716;

export const HERO_SKINS = [
  { id: 'agent_blue', name: 'Agent Trigger', cost: 0, suit: '#1E56A0', lapel: '#163172', tie: '#FF4757', visor: '#111827' },
  { id: 'gold_vip', name: 'Golden 007', cost: 250, suit: '#F59E0B', lapel: '#B45309', tie: '#111827', visor: '#1E293B' },
  { id: 'cyber_ninja', name: 'Cyber Striker', cost: 450, suit: '#10B981', lapel: '#047857', tie: '#FCD34D', visor: '#0F172A' },
  { id: 'crimson_commando', name: 'Red Commando', cost: 700, suit: '#EF4444', lapel: '#991B1B', tie: '#FDE047', visor: '#111827' },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function pointInRect(px, py, rx, ry, rw, rh, pad = 0) {
  return px >= rx - pad && px <= rx + rw + pad && py >= ry - pad && py <= ry + rh + pad;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return { dist: Math.hypot(px - x1, py - y1), cx: x1, cy: y1, t: 0 };
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = clamp(t, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), cx, cy, t };
}

export class TriggerSimulation {
  constructor(levelDef) {
    this.level = levelDef;
    this.weapon = levelDef.weapon || 'sniper'; // 'sniper' | 'bazooka' | 'scatter'
    this.maxAmmo = levelDef.ammo || 4;
    this.ammoLeft = this.maxAmmo;
    this.shotsFired = 0;
    this.parShots = levelDef.parShots || 1;

    this.hero = {
      x: levelDef.hero.x,
      y: levelDef.hero.y,
      facing: levelDef.hero.facing || 1,
      aimAngle: levelDef.defaultAngle ?? -0.25,
      recoil: 0,
    };

    // Clone all interactive stage entities so resets are 100% clean
    this.walls = (levelDef.walls || []).map((w, i) => ({
      id: w.id || `w${i}`,
      x: w.x,
      y: w.y,
      w: w.w,
      h: w.h,
      kind: w.kind || 'stone', // 'stone' | 'steel' | 'door'
      switchId: w.switchId ?? null,
      open: false,
    }));

    // 45-degree or custom angled steel ricochet plates
    this.slopes = (levelDef.slopes || []).map((s, i) => ({
      id: `sl${i}`,
      x1: s.x1,
      y1: s.y1,
      x2: s.x2,
      y2: s.y2,
      thick: s.thick || 12,
    }));

    this.crates = (levelDef.crates || []).map((c, i) => ({
      id: `cr${i}`,
      x: c.x,
      y: c.y,
      w: c.w || 48,
      h: c.h || 48,
      vy: 0,
      kind: c.kind || 'wood', // 'wood' | 'ice'
      alive: true,
    }));

    this.tnts = (levelDef.tnts || []).map((t, i) => ({
      id: `tnt${i}`,
      x: t.x,
      y: t.y,
      w: t.w || 46,
      h: t.h || 54,
      vy: 0,
      fuseTimer: -1,
      alive: true,
    }));

    this.boulders = (levelDef.boulders || []).map((b, i) => ({
      id: `bo${i}`,
      anchorX: b.anchorX ?? b.x,
      anchorY: b.anchorY ?? b.y - 90,
      x: b.x,
      y: b.y,
      r: b.r || 25,
      vx: b.rollDir ? b.rollDir * 40 : 0,
      vy: 0,
      rollBias: b.rollDir || 0,
      angle: 0,
      chained: b.chained !== false,
      alive: true,
    }));

    this.switches = (levelDef.switches || []).map((sw, i) => ({
      id: `sw${i}`,
      x: sw.x,
      y: sw.y,
      r: sw.r || 17,
      switchId: sw.switchId ?? 1,
      triggered: false,
    }));

    this.bandits = (levelDef.bandits || []).map((b, i) => ({
      id: `bd${i}`,
      x: b.x,
      y: b.y, // Feet Y coordinate!
      w: b.kind === 'boss' ? 46 : 38,
      h: b.kind === 'boss' ? 68 : 58,
      vy: 0,
      kind: b.kind || 'grunt', // 'grunt' | 'shield' | 'boss'
      hp: b.kind === 'boss' ? 2 : 1,
      maxHp: b.kind === 'boss' ? 2 : 1,
      facing: b.facing ?? -1,
      hasShield: b.kind === 'shield',
      alive: true,
      flashTimer: 0,
    }));

    this.hostages = (levelDef.hostages || []).map((h, i) => ({
      id: `ho${i}`,
      x: h.x,
      y: h.y, // Feet Y
      w: 36,
      h: 56,
      vy: 0,
      alive: true,
    }));

    this.projectiles = [];
    this.explosions = [];
    this.ragdolls = [];
    this.particles = [];
    this.callouts = [];
    this.events = [];

    this.shake = 0;
    this.timeSec = 0;
    this.kosThisShot = 0;
    this.settleTimer = 0;
    this.status = 'playing'; // 'playing' | 'won' | 'failed_ammo' | 'failed_vip'
  }

  _emit(ev, param = 1) {
    if (this.events.length < 32) this.events.push({ type: ev, param });
  }

  getMuzzlePoint(angle = this.hero.aimAngle) {
    const pivotX = this.hero.x;
    const pivotY = this.hero.y - 38;
    const barrelLen = this.weapon === 'bazooka' ? 42 : 36;
    return {
      pivotX,
      pivotY,
      x: pivotX + Math.cos(angle) * barrelLen,
      y: pivotY + Math.sin(angle) * barrelLen,
    };
  }

  /**
   * Computes exact laser-sight trajectory (including 1st wall/slope ricochet for sniper,
   * or curved ballistic arc for bazooka!) for crisp, skill-based aiming.
   */
  computeAimPreview(angle = this.hero.aimAngle) {
    const muz = this.getMuzzlePoint(angle);

    if (this.weapon === 'bazooka') {
      const pts = [{ x: muz.x, y: muz.y }];
      let px = muz.x;
      let py = muz.y;
      let vx = Math.cos(angle) * 700;
      let vy = Math.sin(angle) * 700;
      const stepDt = 0.028;

      for (let s = 0; s < 32; s++) {
        vy += 760 * stepDt;
        px += vx * stepDt;
        py += vy * stepDt;
        pts.push({ x: px, y: py });
        if (this._pointHitsSolid(px, py)) break;
      }
      return { kind: 'arc', points: pts };
    }

    // Sniper / Scatter Laser Sight: Primary ray + 1st ricochet bounce preview!
    const segments = [];
    let rx = muz.x;
    let ry = muz.y;
    let dx = Math.cos(angle);
    let dy = Math.sin(angle);

    for (let leg = 0; leg < 2; leg++) {
      const maxLen = leg === 0 ? 780 : 210;
      const step = 4;
      let hitX = rx + dx * maxLen;
      let hitY = ry + dy * maxLen;
      let bounceNx = 0;
      let bounceNy = 0;
      let stopped = false;

      for (let d = step; d <= maxLen; d += step) {
        const tx = rx + dx * d;
        const ty = ry + dy * d;

        // Check outer ricochet steel frame
        if (tx <= 18 || tx >= STAGE_W - 18) {
          hitX = clamp(tx, 18, STAGE_W - 18);
          hitY = ty;
          bounceNx = tx <= 18 ? 1 : -1;
          bounceNy = 0;
          break;
        }
        if (ty <= 18 || ty >= FLOOR_Y) {
          hitX = tx;
          hitY = clamp(ty, 18, FLOOR_Y);
          bounceNx = 0;
          bounceNy = ty <= 18 ? 1 : -1;
          if (ty >= FLOOR_Y) stopped = true;
          break;
        }

        // Check angled slopes
        const slHit = this._checkSlopeCollision(tx, ty, 4);
        if (slHit) {
          hitX = tx;
          hitY = ty;
          bounceNx = slHit.nx;
          bounceNy = slHit.ny;
          break;
        }

        // Check walls
        const wHit = this._checkWallNormal(tx - dx * step, ty - dy * step, tx, ty);
        if (wHit) {
          hitX = tx;
          hitY = ty;
          bounceNx = wHit.nx;
          bounceNy = wHit.ny;
          break;
        }
      }

      segments.push({ x1: rx, y1: ry, x2: hitX, y2: hitY });
      if (stopped || (bounceNx === 0 && bounceNy === 0)) break;

      const dot = dx * bounceNx + dy * bounceNy;
      dx = dx - 2 * dot * bounceNx;
      dy = dy - 2 * dot * bounceNy;
      rx = hitX + bounceNx * 3;
      ry = hitY + bounceNy * 3;
    }

    return { kind: 'laser', segments };
  }

  fireShot(angle = this.hero.aimAngle) {
    if (this.status !== 'playing' || this.ammoLeft <= 0) return false;
    this.hero.aimAngle = angle;
    this.hero.facing = Math.cos(angle) >= -0.15 ? 1 : -1;
    this.hero.recoil = 1.0;

    this.ammoLeft -= 1;
    this.shotsFired += 1;
    this.kosThisShot = 0;
    this.settleTimer = 0;

    const muz = this.getMuzzlePoint(angle);

    if (this.weapon === 'bazooka') {
      this.projectiles.push({
        kind: 'rocket',
        x: muz.x,
        y: muz.y,
        vx: Math.cos(angle) * 700,
        vy: Math.sin(angle) * 700,
        r: 9,
        bounces: 0,
        maxBounces: 0,
        trail: [],
        life: 3.5,
      });
      this._emit('rocket');
    } else if (this.weapon === 'scatter') {
      const spreads = [-0.11, 0, 0.11];
      for (const sp of spreads) {
        const a = angle + sp;
        this.projectiles.push({
          kind: 'bullet',
          x: muz.x,
          y: muz.y,
          vx: Math.cos(a) * 1450,
          vy: Math.sin(a) * 1450,
          r: 5,
          bounces: 0,
          maxBounces: 4,
          hitSet: new Set(),
          trail: [{ x: muz.x, y: muz.y }],
          life: 2.8,
        });
      }
      this._emit('sniper');
    } else {
      this.projectiles.push({
        kind: 'bullet',
        x: muz.x,
        y: muz.y,
        vx: Math.cos(angle) * 1550,
        vy: Math.sin(angle) * 1550,
        r: 5.5,
        bounces: 0,
        maxBounces: 6,
        hitSet: new Set(),
        trail: [{ x: muz.x, y: muz.y }],
        life: 3.2,
      });
      this._emit('sniper');
    }

    // Muzzle flash sparks
    for (let i = 0; i < 8; i++) {
      const a = angle + (Math.random() - 0.5) * 0.7;
      const spd = 120 + Math.random() * 180;
      this.particles.push({
        x: muz.x,
        y: muz.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 4 + Math.random() * 3,
        color: '#FFD426',
        gravity: 120,
        life: 0,
        maxLife: 0.18,
      });
    }
    return true;
  }

  isActionInFlight() {
    if (this.projectiles.length > 0) return true;
    if (this.tnts.some((t) => t.alive && t.fuseTimer >= 0)) return true;
    if (this.boulders.some((b) => b.alive && !b.chained && (Math.abs(b.vx) > 12 || Math.abs(b.vy) > 12))) {
      return true;
    }
    if (this.crates.some((c) => c.alive && Math.abs(c.vy) > 10)) return true;
    if (this.tnts.some((t) => t.alive && Math.abs(t.vy) > 10)) return true;
    return false;
  }

  update(rawDt) {
    const dt = Math.min(Math.max(rawDt || 0.016, 0.001), 0.04);
    this.timeSec += dt;

    if (this.hero.recoil > 0) this.hero.recoil = Math.max(0, this.hero.recoil - dt * 5.5);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);

    // 1. Sub-stepped Projectiles (Bullets & Bazooka Rockets)
    this._updateProjectiles(dt);

    // 2. Chain-Reaction TNT Timers
    for (const t of this.tnts) {
      if (t.alive && t.fuseTimer >= 0) {
        t.fuseTimer -= dt;
        if (t.fuseTimer <= 0) {
          this._detonateTnt(t);
        }
      }
    }

    // 3. Gravity & Support Stacking for Crates, TNT Barrels, Bandits & Hostages
    this._updateGravityPropsAndCharacters(dt);

    // 4. Falling & Rolling Iron Boulders
    this._updateBoulders(dt);

    // 5. Flying Cartoon Ragdolls, Explosions, Sparks & Callouts
    this._updateVisualFX(dt);

    // 6. Evaluate Win / Loss State once physics settles
    if (this.status === 'playing') {
      if (this.hostages.some((h) => !h.alive)) {
        this.status = 'failed_vip';
        this._emit('fail');
      } else if (this.bandits.every((b) => !b.alive)) {
        this.status = 'won';
        const stars = this.getEarnedStars();
        if (this.shotsFired === 1 && this.bandits.length >= 2) {
          this.addCallout(STAGE_W * 0.5, 220, 'ONE-SHOT GENIUS!', '#FFD426', 34);
        }
        this._emit('victory', stars);
      } else if (this.ammoLeft <= 0 && !this.isActionInFlight()) {
        this.settleTimer += dt;
        if (this.settleTimer >= 0.55) {
          this.status = 'failed_ammo';
          this._emit('fail');
        }
      } else {
        this.settleTimer = 0;
      }
    }
  }

  getEarnedStars() {
    if (this.status !== 'won') return 0;
    if (this.shotsFired <= this.parShots) return 3;
    if (this.shotsFired <= this.parShots + 1) return 2;
    return 1;
  }

  _pointHitsSolid(px, py) {
    if (px <= 18 || px >= STAGE_W - 18 || py <= 18 || py >= FLOOR_Y) return true;
    for (const w of this.walls) {
      if (w.open) continue;
      if (pointInRect(px, py, w.x, w.y, w.w, w.h)) return true;
    }
    if (this._checkSlopeCollision(px, py, 5)) return true;
    return false;
  }

  _checkSlopeCollision(px, py, radius = 5) {
    for (const sl of this.slopes) {
      const hit = distToSegment(px, py, sl.x1, sl.y1, sl.x2, sl.y2);
      if (hit.dist <= sl.thick * 0.5 + radius) {
        let nx = px - hit.cx;
        let ny = py - hit.cy;
        const len = Math.hypot(nx, ny);
        if (len > 0.001) {
          nx /= len;
          ny /= len;
        } else {
          const sdx = sl.x2 - sl.x1;
          const sdy = sl.y2 - sl.y1;
          const slen = Math.hypot(sdx, sdy) || 1;
          nx = -sdy / slen;
          ny = sdx / slen;
        }
        return { nx, ny, cx: hit.cx, cy: hit.cy };
      }
    }
    return null;
  }

  _checkWallNormal(prevX, prevY, nx, ny) {
    for (const w of this.walls) {
      if (w.open) continue;
      if (!pointInRect(nx, ny, w.x, w.y, w.w, w.h)) continue;

      // Determine entry face from previous sub-step position
      const wasLeft = prevX < w.x;
      const wasRight = prevX > w.x + w.w;
      const wasAbove = prevY < w.y;
      const wasBelow = prevY > w.y + w.h;

      if (wasLeft) return { nx: -1, ny: 0, wall: w };
      if (wasRight) return { nx: 1, ny: 0, wall: w };
      if (wasAbove) return { nx: 0, ny: -1, wall: w };
      if (wasBelow) return { nx: 0, ny: 1, wall: w };

      // Fallback closest edge
      const dl = Math.abs(nx - w.x);
      const dr = Math.abs(nx - (w.x + w.w));
      const dt = Math.abs(ny - w.y);
      const db = Math.abs(ny - (w.y + w.h));
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) return { nx: -1, ny: 0, wall: w };
      if (m === dr) return { nx: 1, ny: 0, wall: w };
      if (m === dt) return { nx: 0, ny: -1, wall: w };
      return { nx: 0, ny: 1, wall: w };
    }
    return null;
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.kind === 'rocket') {
        const steps = 6;
        const subDt = dt / steps;
        let exploded = false;

        for (let s = 0; s < steps; s++) {
          p.vy += 760 * subDt;
          p.x += p.vx * subDt;
          p.y += p.vy * subDt;

          if (Math.random() < 0.45 && this.particles.length < 220) {
            this.particles.push({
              x: p.x - p.vx * 0.015,
              y: p.y - p.vy * 0.015,
              vx: (Math.random() - 0.5) * 40,
              vy: -20 - Math.random() * 30,
              size: 7 + Math.random() * 4,
              color: Math.random() < 0.35 ? '#FF9F1C' : '#E2E8F0',
              gravity: -40,
              life: 0,
              maxLife: 0.35,
            });
          }

          const hitSomething =
            this._pointHitsSolid(p.x, p.y) ||
            this.switches.some((sw) => !sw.triggered && Math.hypot(p.x - sw.x, p.y - sw.y) <= sw.r + 8) ||
            this.crates.some((c) => c.alive && pointInRect(p.x, p.y, c.x, c.y, c.w, c.h, 4)) ||
            this.tnts.some((t) => t.alive && pointInRect(p.x, p.y, t.x, t.y, t.w, t.h, 4)) ||
            this.boulders.some((b) => b.alive && Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 7) ||
            this.bandits.some((b) => b.alive && pointInRect(p.x, p.y, b.x - b.w * 0.5, b.y - b.h, b.w, b.h, 4)) ||
            this.hostages.some((h) => h.alive && pointInRect(p.x, p.y, h.x - h.w * 0.5, h.y - h.h, h.w, h.h, 2));

          if (hitSomething) {
            this.triggerExplosion(p.x, p.y, 148);
            exploded = true;
            break;
          }
        }

        if (exploded) this.projectiles.splice(i, 1);
        continue;
      }

      // High-velocity Ricochet Sniper Bullet (14 substeps/frame -> ~1.7px/step, zero tunneling!)
      const steps = 14;
      const subDt = dt / steps;
      let removeBullet = false;

      for (let s = 0; s < steps; s++) {
        const prevX = p.x;
        const prevY = p.y;
        p.x += p.vx * subDt;
        p.y += p.vy * subDt;

        // 1. Check Switches
        for (const sw of this.switches) {
          if (!sw.triggered && Math.hypot(p.x - sw.x, p.y - sw.y) <= sw.r + 6) {
            this._activateSwitch(sw);
          }
        }

        // 2. Check Boulder Chains!
        for (const bo of this.boulders) {
          if (bo.alive && bo.chained) {
            const chainHit = distToSegment(p.x, p.y, bo.anchorX, bo.anchorY, bo.x, bo.y - bo.r * 0.7);
            if (chainHit.dist <= 11) {
              bo.chained = false;
              this._emit('chain_snap');
              this.addCallout(bo.x, bo.anchorY + 24, 'SNAP!', '#E2E8F0', 20);
            } else if (Math.hypot(p.x - bo.x, p.y - bo.y) <= bo.r + 4) {
              // Ricochet off heavy iron boulder + nudge it!
              bo.chained = false;
              bo.vx += Math.sign(p.vx) * 120;
              const nx = (p.x - bo.x) / (Math.hypot(p.x - bo.x, p.y - bo.y) || 1);
              const ny = (p.y - bo.y) / (Math.hypot(p.x - bo.x, p.y - bo.y) || 1);
              this._reflectBullet(p, nx, ny);
              if (p.bounces > p.maxBounces) removeBullet = true;
              break;
            }
          }
        }
        if (removeBullet) break;

        // 3. Check TNT Barrels (Instant KABOOM!)
        for (const t of this.tnts) {
          if (t.alive && pointInRect(p.x, p.y, t.x, t.y, t.w, t.h, 2)) {
            this._detonateTnt(t);
          }
        }

        // 4. Check Destructible Crates (Shatters crate and bullet keeps piercing!)
        for (const c of this.crates) {
          if (c.alive && pointInRect(p.x, p.y, c.x, c.y, c.w, c.h, 1)) {
            this._breakCrate(c);
          }
        }

        // 5. Check VIP Hostages
        for (const h of this.hostages) {
          if (h.alive && pointInRect(p.x, p.y, h.x - h.w * 0.5, h.y - h.h, h.w, h.h, 0)) {
            this._knockoutHostage(h, p.vx * 0.2, -260);
            removeBullet = true;
            break;
          }
        }
        if (removeBullet) break;

        // 6. Check Bandits (Including Frontal Riot-Shield Ricochet!)
        for (const bd of this.bandits) {
          if (!bd.alive || p.hitSet.has(bd.id)) continue;
          const bx = bd.x - bd.w * 0.5;
          const by = bd.y - bd.h;
          if (!pointInRect(p.x, p.y, bx, by, bd.w, bd.h, 2)) continue;

          // Check Riot Shield frontal deflection!
          const hitFromFront = (bd.facing < 0 && p.vx > 0 && p.x < bd.x) || (bd.facing > 0 && p.vx < 0 && p.x > bd.x);
          if (bd.hasShield && hitFromFront && p.y > by + 10) {
            p.x = prevX;
            this._reflectBullet(p, bd.facing, 0);
            this.addCallout(bd.x, by - 14, 'SHIELD!', '#93C5FD', 19);
            if (p.bounces > p.maxBounces) removeBullet = true;
            break;
          }

          p.hitSet.add(bd.id);
          const isHeadshot = p.y <= by + 22;
          this._hitBandit(bd, 1, Math.sign(p.vx) * 210, -310, isHeadshot ? 'HEADSHOT!' : '');
        }
        if (removeBullet) break;

        // 7. Check Angled Steel Slopes
        const slHit = this._checkSlopeCollision(p.x, p.y, 4);
        if (slHit) {
          p.x = prevX;
          p.y = prevY;
          this._reflectBullet(p, slHit.nx, slHit.ny);
          if (p.bounces > p.maxBounces) {
            removeBullet = true;
            break;
          }
          continue;
        }

        // 8. Check Solid Walls & Outer Arena Steel Frame
        let bNx = 0;
        let bNy = 0;
        if (p.x <= 18) {
          p.x = 19;
          bNx = 1;
        } else if (p.x >= STAGE_W - 18) {
          p.x = STAGE_W - 19;
          bNx = -1;
        } else if (p.y <= 18) {
          p.y = 19;
          bNy = 1;
        } else if (p.y >= FLOOR_Y) {
          p.y = FLOOR_Y - 1;
          bNy = -1;
        } else {
          const wHit = this._checkWallNormal(prevX, prevY, p.x, p.y);
          if (wHit) {
            p.x = prevX;
            p.y = prevY;
            bNx = wHit.nx;
            bNy = wHit.ny;
          }
        }

        if (bNx !== 0 || bNy !== 0) {
          this._reflectBullet(p, bNx, bNy);
          if (p.bounces > p.maxBounces) {
            removeBullet = true;
            break;
          }
        }
      }

      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 14) p.trail.shift();

      if (removeBullet) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  _reflectBullet(p, nx, ny) {
    const dot = p.vx * nx + p.vy * ny;
    p.vx = p.vx - 2 * dot * nx;
    p.vy = p.vy - 2 * dot * ny;
    p.bounces += 1;
    p.hitSet.clear(); // Allow hitting a 2-HP Boss again after bouncing off a wall behind him!
    p.trail.push({ x: p.x, y: p.y });
    this._emit('ricochet', p.bounces);

    for (let k = 0; k < 5 && this.particles.length < 220; k++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * 140,
        vy: Math.sin(a) * 140,
        size: 3.5,
        color: '#FFFBEB',
        gravity: 260,
        life: 0,
        maxLife: 0.2,
      });
    }
  }

  _activateSwitch(sw) {
    if (sw.triggered) return;
    sw.triggered = true;
    this._emit('switch');
    this.addCallout(sw.x, sw.y - 22, 'OPEN!', '#34D399', 20);
    for (const w of this.walls) {
      if (w.switchId === sw.switchId) {
        w.open = true;
      }
    }
  }

  _breakCrate(c) {
    if (!c.alive) return;
    c.alive = false;
    this._emit('crate');
    const cx = c.x + c.w * 0.5;
    const cy = c.y + c.h * 0.5;
    const col = c.kind === 'ice' ? '#7DD3FC' : '#D97706';

    for (let i = 0; i < 7 && this.particles.length < 240; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 170;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 80,
        size: 7 + Math.random() * 4,
        color: col,
        gravity: 540,
        life: 0,
        maxLife: 0.45,
      });
    }
  }

  _detonateTnt(t) {
    if (!t.alive) return;
    t.alive = false;
    t.fuseTimer = -1;
    this.triggerExplosion(t.x + t.w * 0.5, t.y + t.h * 0.5, 158);
  }

  triggerExplosion(cx, cy, radius = 150) {
    this._emit('explosion');
    this.shake = Math.min(15, this.shake + 9);

    this.explosions.push({
      x: cx,
      y: cy,
      maxR: radius,
      life: 0,
      maxLife: 0.36,
    });

    // Fireball & debris burst
    const fireColors = ['#FFD426', '#FF6B35', '#FF2E63', '#FFFFFF'];
    for (let i = 0; i < 20 && this.particles.length < 260; i++) {
      const a = (i / 20) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 110 + Math.random() * 260;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 60,
        size: 8 + Math.random() * 8,
        color: fireColors[i % fireColors.length],
        gravity: 380,
        life: 0,
        maxLife: 0.48,
      });
    }

    // Chain-trigger Switches
    for (const sw of this.switches) {
      if (!sw.triggered && Math.hypot(sw.x - cx, sw.y - cy) <= radius) {
        this._activateSwitch(sw);
      }
    }

    // Snap nearby Boulder Chains & Blast Boulders
    for (const bo of this.boulders) {
      if (!bo.alive) continue;
      if (bo.chained) {
        const ch = distToSegment(cx, cy, bo.anchorX, bo.anchorY, bo.x, bo.y);
        if (ch.dist <= radius * 0.85) bo.chained = false;
      }
      const d = Math.hypot(bo.x - cx, bo.y - cy);
      if (d <= radius + bo.r) {
        bo.chained = false;
        const nx = (bo.x - cx) / (d || 1);
        bo.vx += nx * 280;
        bo.vy -= 140;
      }
    }

    // Shatter Crates in Blast Radius
    for (const c of this.crates) {
      if (!c.alive) continue;
      const bcx = c.x + c.w * 0.5;
      const bcy = c.y + c.h * 0.5;
      if (Math.hypot(bcx - cx, bcy - cy) <= radius + c.w * 0.45) {
        this._breakCrate(c);
      }
    }

    // Chain-React Neighboring TNT Barrels with 70ms Dramatic Stagger!
    for (const t of this.tnts) {
      if (!t.alive || t.fuseTimer >= 0) continue;
      const tx = t.x + t.w * 0.5;
      const ty = t.y + t.h * 0.5;
      if (Math.hypot(tx - cx, ty - cy) <= radius + 24) {
        t.fuseTimer = 0.07;
      }
    }

    // Check Hostages in Blast Radius
    for (const h of this.hostages) {
      if (!h.alive) continue;
      const hx = h.x;
      const hy = h.y - h.h * 0.5;
      const d = Math.hypot(hx - cx, hy - cy);
      if (d <= radius) {
        this._knockoutHostage(h, ((hx - cx) / (d || 1)) * 320, -360);
      }
    }

    // Blast Bandits Flying into Ragdolls! (Explosions deal 2 damage -> instant Boss KO too!)
    for (const bd of this.bandits) {
      if (!bd.alive) continue;
      const bx = bd.x;
      const by = bd.y - bd.h * 0.5;
      const d = Math.hypot(bx - cx, by - cy);
      if (d <= radius + 16) {
        const nx = (bx - cx) / (d || 1);
        this._hitBandit(bd, 2, nx * 360, -420, 'BOOM!');
      }
    }
  }

  _hitBandit(bd, dmg, launchVx, launchVy, customLabel = '') {
    if (!bd.alive) return;
    bd.hp -= dmg;
    bd.flashTimer = 0.12;

    if (bd.hp > 0) {
      this._emit('ricochet', 1);
      this.addCallout(bd.x, bd.y - bd.h - 14, 'ARMOR CRACK!', '#FCD34D', 20);
      return;
    }

    bd.alive = false;
    this.kosThisShot += 1;
    this._emit('ko', this.kosThisShot);

    let label = customLabel;
    if (this.kosThisShot >= 3) label = 'TRIPLE BLAST!';
    else if (this.kosThisShot === 2) label = 'DOUBLE KO!';
    else if (!label) label = this.bouncesLabel(launchVx);

    this.addCallout(
      bd.x,
      bd.y - bd.h - 16,
      label,
      this.kosThisShot >= 2 ? '#FFD426' : '#4ADE80',
      this.kosThisShot >= 2 ? 27 : 22
    );

    // Spawn Hilarious Flying Cartoon Ragdoll + Flying Sunglasses!
    this.ragdolls.push({
      x: bd.x,
      y: bd.y - bd.h * 0.5,
      vx: launchVx || (Math.random() - 0.5) * 240,
      vy: launchVy || -340,
      angle: 0,
      spin: (launchVx >= 0 ? 1 : -1) * (8 + Math.random() * 7),
      kind: bd.kind,
      isVip: false,
      shadesX: bd.x,
      shadesY: bd.y - bd.h + 14,
      shadesVx: -(launchVx || 120) * 0.8,
      shadesVy: -380,
      life: 0,
      maxLife: 1.8,
    });
  }

  bouncesLabel() {
    const words = ['BULLSEYE!', 'GOTCHA!', 'SMASHED!', 'POW!'];
    return words[this.shotsFired % words.length];
  }

  _knockoutHostage(h, vx, vy) {
    if (!h.alive) return;
    h.alive = false;
    this.addCallout(h.x, h.y - h.h - 18, 'OOPS! VIP HIT!', '#FF4757', 28);
    this.ragdolls.push({
      x: h.x,
      y: h.y - h.h * 0.5,
      vx,
      vy,
      angle: 0,
      spin: 9,
      kind: 'vip',
      isVip: true,
      shadesX: h.x,
      shadesY: h.y - h.h,
      shadesVx: 80,
      shadesVy: -300,
      life: 0,
      maxLife: 1.8,
    });
  }

  addCallout(x, y, text, color = '#FFD426', size = 24) {
    if (this.callouts.length > 14) this.callouts.shift();
    this.callouts.push({
      x: clamp(x, 85, STAGE_W - 85),
      y: clamp(y, 60, STAGE_H - 60),
      text,
      color,
      size,
      life: 0,
      maxLife: 1.05,
    });
  }

  // Deterministic Column Gravity & Crush Physics for Crates, TNT Barrels & Bandits
  _updateGravityPropsAndCharacters(dt) {
    // Sort props bottom-up so lower supports settle before upper stacked items check them!
    const boxes = [
      ...this.crates.filter((c) => c.alive).map((c) => ({ ref: c, isTnt: false })),
      ...this.tnts.filter((t) => t.alive).map((t) => ({ ref: t, isTnt: true })),
    ].sort((a, b) => b.ref.y + b.ref.h - (a.ref.y + a.ref.h));

    for (const item of boxes) {
      const box = item.ref;
      const supportY = this._findSupportYForBox(box.x + 4, box.x + box.w - 4, box.y + box.h, box);
      const bottom = box.y + box.h;

      if (bottom < supportY - 0.5) {
        box.vy += 980 * dt;
        box.y += box.vy * dt;

        // Check if falling box crushes a bandit underneath!
        if (box.vy > 175) {
          for (const bd of this.bandits) {
            if (!bd.alive) continue;
            if (
              box.x + box.w > bd.x - bd.w * 0.45 &&
              box.x < bd.x + bd.w * 0.45 &&
              box.y + box.h >= bd.y - bd.h &&
              box.y < bd.y
            ) {
              if (item.isTnt) {
                this._detonateTnt(box);
              } else {
                this._hitBandit(bd, 2, 160, -240, 'CRUSHED!');
              }
            }
          }
        }

        if (box.y + box.h >= supportY) {
          const impactVy = box.vy;
          box.y = supportY - box.h;
          box.vy = 0;
          if (item.isTnt && impactVy > 340) {
            this._detonateTnt(box);
          }
        }
      } else {
        box.y = supportY - box.h;
        box.vy = 0;
      }
    }

    // Characters (Bandits & Hostages) also fall if the crate/door platform beneath their feet disappears!
    const chars = [
      ...this.bandits.filter((b) => b.alive).map((b) => ({ ref: b, isVip: false })),
      ...this.hostages.filter((h) => h.alive).map((h) => ({ ref: h, isVip: true })),
    ];

    for (const ch of chars) {
      const ent = ch.ref;
      if (ent.flashTimer > 0) ent.flashTimer = Math.max(0, ent.flashTimer - dt);
      const supportY = this._findSupportYForBox(ent.x - 12, ent.x + 12, ent.y, null);
      if (ent.y < supportY - 0.5) {
        ent.vy += 980 * dt;
        ent.y += ent.vy * dt;
        if (ent.y >= supportY) {
          const impact = ent.vy;
          ent.y = supportY;
          ent.vy = 0;
          if (!ch.isVip && impact > 460) {
            this._hitBandit(ent, 2, 120, -250, 'FALL KO!');
          }
        }
      } else {
        ent.y = supportY;
        ent.vy = 0;
      }
    }
  }

  _findSupportYForBox(leftX, rightX, currentBottomY, ignoreObj) {
    let bestY = FLOOR_Y;

    for (const w of this.walls) {
      if (w.open) continue;
      if (rightX > w.x && leftX < w.x + w.w && w.y >= currentBottomY - 12) {
        if (w.y < bestY) bestY = w.y;
      }
    }

    for (const c of this.crates) {
      if (!c.alive || c === ignoreObj) continue;
      if (rightX > c.x && leftX < c.x + c.w && c.y >= currentBottomY - 12) {
        if (c.y < bestY) bestY = c.y;
      }
    }

    for (const t of this.tnts) {
      if (!t.alive || t === ignoreObj) continue;
      if (rightX > t.x && leftX < t.x + t.w && t.y >= currentBottomY - 12) {
        if (t.y < bestY) bestY = t.y;
      }
    }

    return bestY;
  }

  _updateBoulders(dt) {
    for (const bo of this.boulders) {
      if (!bo.alive || bo.chained) continue;

      bo.vy += 1050 * dt;
      bo.x += bo.vx * dt;
      bo.y += bo.vy * dt;
      bo.angle += (bo.vx * dt) / Math.max(10, bo.r);

      // Arena side bounce
      if (bo.x - bo.r < 18) {
        bo.x = 18 + bo.r;
        bo.vx = Math.abs(bo.vx) * 0.75;
      } else if (bo.x + bo.r > STAGE_W - 18) {
        bo.x = STAGE_W - 18 - bo.r;
        bo.vx = -Math.abs(bo.vx) * 0.75;
      }

      // Slope rolling deflection!
      const sl = this._checkSlopeCollision(bo.x, bo.y, bo.r);
      if (sl && sl.ny < 0) {
        bo.y = sl.cy + sl.ny * (bo.r + 6);
        const speed = Math.hypot(bo.vx, bo.vy);
        bo.vx += Math.sign(sl.nx || 1) * Math.max(180, speed * 0.65);
        bo.vy = Math.min(0, bo.vy * -0.2);
      }

      // Wall & Floor support + horizontal rolling!
      const supportY = this._findSupportYForBox(bo.x - bo.r * 0.6, bo.x + bo.r * 0.6, bo.y + bo.r, null);
      if (bo.y + bo.r >= supportY) {
        if (bo.vy > 180) {
          this._emit('boulder_thud');
          this.shake = Math.max(this.shake, 6);
          if (Math.abs(bo.vx) < 60 && bo.rollBias !== 0) {
            bo.vx = bo.rollBias * 240;
          }
        }
        bo.y = supportY - bo.r;
        bo.vy = 0;
        bo.vx *= Math.exp(-1.15 * dt);
      }

      // Side collision against vertical walls
      for (const w of this.walls) {
        if (w.open) continue;
        if (bo.y + bo.r * 0.5 > w.y && bo.y - bo.r * 0.5 < w.y + w.h) {
          if (bo.vx > 0 && bo.x + bo.r > w.x && bo.x < w.x) {
            bo.x = w.x - bo.r;
            bo.vx = -bo.vx * 0.5;
          } else if (bo.vx < 0 && bo.x - bo.r < w.x + w.w && bo.x > w.x + w.w) {
            bo.x = w.x + w.w + bo.r;
            bo.vx = -bo.vx * 0.5;
          }
        }
      }

      const speed = Math.hypot(bo.vx, bo.vy);
      if (speed > 35) {
        for (const c of this.crates) {
          if (c.alive && pointInRect(bo.x, bo.y, c.x, c.y, c.w, c.h, bo.r * 0.85)) {
            this._breakCrate(c);
          }
        }
        for (const t of this.tnts) {
          if (t.alive && pointInRect(bo.x, bo.y, t.x, t.y, t.w, t.h, bo.r * 0.85)) {
            this._detonateTnt(t);
          }
        }
        for (const sw of this.switches) {
          if (!sw.triggered && Math.hypot(bo.x - sw.x, bo.y - sw.y) <= bo.r + sw.r) {
            this._activateSwitch(sw);
          }
        }
        for (const bd of this.bandits) {
          if (bd.alive && pointInRect(bo.x, bo.y, bd.x - bd.w * 0.5, bd.y - bd.h, bd.w, bd.h, bo.r * 0.75)) {
            this._hitBandit(bd, 2, Math.sign(bo.vx || 1) * 290, -340, 'FLATTENED!');
          }
        }
      }
    }
  }

  _updateVisualFX(dt) {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].life += dt;
      if (this.explosions[i].life >= this.explosions[i].maxLife) this.explosions.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += (pt.gravity ?? 400) * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    for (let i = this.ragdolls.length - 1; i >= 0; i--) {
      const rg = this.ragdolls[i];
      rg.life += dt;
      if (rg.life >= rg.maxLife) {
        this.ragdolls.splice(i, 1);
        continue;
      }
      rg.vy += 920 * dt;
      rg.x += rg.vx * dt;
      rg.y += rg.vy * dt;
      rg.angle += rg.spin * dt;

      rg.shadesVy += 880 * dt;
      rg.shadesX += rg.shadesVx * dt;
      rg.shadesY += rg.shadesVy * dt;

      if (rg.x < 30 || rg.x > STAGE_W - 30) rg.vx *= -0.7;
      if (rg.y > FLOOR_Y - 14) {
        rg.y = FLOOR_Y - 14;
        rg.vy = -Math.abs(rg.vy) * 0.45;
        rg.vx *= 0.72;
      }
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y -= 32 * dt;
    }
  }
}
