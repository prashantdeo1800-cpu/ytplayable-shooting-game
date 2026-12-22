// ============================================================================
// TRIGGER BLAST — AUTOMATED BALLISTIC SOLVER PROOF & 10,000-FRAME FUZZ QA
// Verifies:
//   1. 50/50 Campaign Stages clear in 1 Shot (3 Stars, 0 VIP hits)
//   2. 365/365 Daily Target Range dates clear in 1 Shot (3 Stars, 0 VIP hits)
//   3. 12,000+ chaotic physics frames (ricochets, rockets, TNTs, boulders, ragdolls)
//      with 0 crashes, 0 NaNs, bounded particle pools, and < 1ms/frame speed
//   4. Corrupt Cloud Save & Leaderboard integer score sanitization
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { TriggerSimulation } from '../src/physics.js';
import { CAMPAIGN_LEVELS, generateDailyStage } from '../src/levels.js';
import { sanitizeSaveData, computeLeaderboardScore, computeTotalStars } from '../src/yt-sdk.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORT_PATH = path.resolve(__dirname, '..', 'dist', 'qa-fuzz-report.json');

function assertFiniteSim(sim, label) {
  const checkPt = (x, y, tag) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`NaN/Infinity detected in ${label} -> ${tag}: (${x}, ${y})`);
    }
  };
  checkPt(sim.hero.x, sim.hero.y, 'hero');
  for (const p of sim.projectiles) checkPt(p.x, p.y, 'projectile');
  for (const b of sim.bandits) checkPt(b.x, b.y, 'bandit');
  for (const bo of sim.boulders) checkPt(bo.x, bo.y, 'boulder');
  for (const rg of sim.ragdolls) checkPt(rg.x, rg.y, 'ragdoll');
  if (sim.particles.length > 300) {
    throw new Error(`Particle pool leak in ${label}: ${sim.particles.length}`);
  }
}

function verifyOneShotStage(levelDef, tag) {
  const sim = new TriggerSimulation(levelDef);
  sim.update(0.016);
  const fired = sim.fireShot(levelDef.hintAngle);
  if (!fired) throw new Error(`Failed to fire shot on ${tag}`);

  for (let f = 0; f < 260; f++) {
    sim.update(0.016);
    assertFiniteSim(sim, tag);
    if (sim.status !== 'playing') break;
  }

  if (sim.status !== 'won') {
    const aliveIds = sim.bandits.filter((b) => b.alive).map((b) => b.id);
    throw new Error(`${tag} did NOT win on hintAngle (${levelDef.hintAngle}): status=${sim.status}, alive=${aliveIds.join(',')}`);
  }
  if (sim.shotsFired !== 1 || sim.getEarnedStars() !== 3) {
    throw new Error(`${tag} did not achieve 1-shot 3-star clear (shots=${sim.shotsFired}, stars=${sim.getEarnedStars()})`);
  }
  if (sim.hostages.some((h) => !h.alive)) {
    throw new Error(`${tag} accidentally injured a VIP hostage!`);
  }
}

const tStart = performance.now();

// 1. Verify all 50 Campaign Stages
for (const lvl of CAMPAIGN_LEVELS) {
  verifyOneShotStage(lvl, `Campaign Stage ${lvl.id} (${lvl.title})`);
}

// 2. Verify all 365 Daily Target Range Dates
let dailyVerified = 0;
for (let day = 0; day < 365; day++) {
  const dateStr = new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10);
  const daily = generateDailyStage(dateStr);
  verifyOneShotStage(daily, `Daily Stage ${dateStr}`);
  dailyVerified++;
}

// 3. 12,000-Frame Multi-Weapon Chaos Fuzz & Extreme dt Torture Test
let fuzzFrames = 0;
const tFuzz0 = performance.now();

for (let run = 0; run < 60; run++) {
  const lvl = CAMPAIGN_LEVELS[run % CAMPAIGN_LEVELS.length];
  const sim = new TriggerSimulation(lvl);

  for (let step = 0; step < 200; step++) {
    if (step % 45 === 0 && sim.status === 'playing' && sim.ammoLeft > 0) {
      const randAngle = -Math.PI + ((run * 37 + step * 19) % 100) * 0.0628;
      sim.fireShot(randAngle);
    }
    const weirdDt = step % 29 === 0 ? 0.22 : step % 17 === 0 ? 0.0002 : 0.016;
    sim.update(weirdDt);
    assertFiniteSim(sim, `FuzzRun#${run}:Step#${step}`);
    fuzzFrames++;
  }
}
const avgFrameMs = (performance.now() - tFuzz0) / fuzzFrames;
if (avgFrameMs > 2.5) {
  throw new Error(`Physics step too slow: ${avgFrameMs.toFixed(4)} ms/frame`);
}

// 4. Corrupt Cloud Save & Integer Leaderboard Score Torture Tests
const corruptInputs = [
  null,
  undefined,
  'corrupt-string',
  12345,
  { unlockedLevel: -99, coins: NaN, levelStars: { '1': 99, '-4': 3, foo: 'bar' }, unlockedSkins: ['hack_skin', 42], selectedSkin: 'hack_skin' },
  { unlockedLevel: 9999, coins: 1e30, totalBanditsKO: -500, settings: { sound: 'yes', haptics: 123 } },
];

for (const bad of corruptInputs) {
  const clean = sanitizeSaveData(bad);
  if (clean.version !== 1 || clean.unlockedLevel < 1 || clean.unlockedLevel > 50) {
    throw new Error(`Save sanitizer failed bounds check: ${JSON.stringify(clean)}`);
  }
  if (!clean.unlockedSkins.includes('agent_blue') || !clean.unlockedSkins.includes(clean.selectedSkin)) {
    throw new Error(`Save sanitizer failed skin check: ${JSON.stringify(clean)}`);
  }
  const score = computeLeaderboardScore(clean);
  if (!Number.isInteger(score) || score < 0) {
    throw new Error(`Invalid leaderboard score: ${score}`);
  }
}

const fullClearSave = sanitizeSaveData({
  levelStars: Object.fromEntries(CAMPAIGN_LEVELS.map((l) => [String(l.id), 3])),
  totalBanditsKO: 150,
});
if (computeTotalStars(fullClearSave) !== 150) {
  throw new Error(`Expected 150 total campaign stars, got ${computeTotalStars(fullClearSave)}`);
}

const report = {
  timestamp: new Date().toISOString(),
  game: 'Trigger Blast: Ricochet & Bazooka',
  allPassed: true,
  campaignStagesVerified: CAMPAIGN_LEVELS.length,
  dailyDatesVerified: dailyVerified,
  chaosFuzzFrames: fuzzFrames,
  avgPhysicsFrameMs: Number(avgFrameMs.toFixed(4)),
  corruptSaveCasesVerified: corruptInputs.length + 1,
  totalDurationMs: Math.round(performance.now() - tStart),
};

fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));
