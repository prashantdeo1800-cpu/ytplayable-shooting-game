// ============================================================================
// TRIGGER BLAST — INDEPENDENT WEBAUDIO PCM & 6-SCREEN VISUAL PIXEL PROVER
// Runs isolated headless Google Chrome WITHOUT --autoplay-policy bypass flags,
// unlocks audio via a real trusted CDP touch gesture, proves standalone float32
// PCM output for all 10 cues + 0.0000 silence on YT Mute & Pause, audits DOM
// for zero raw Unicode emoji/star glyphs, checks 4 viewports, and captures all
// 6 high-DPI (2x DPR) Play-Store proof screenshots.
// ============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REPORT_PATH = path.join(ROOT, 'dist', 'audio-visual-proof-report.json');
const ARTIFACT_DIR = 'C:/Users/Deo/.gemini/antigravity/brain/bdadedf9-9896-486b-aa0d-68531dfcb916';
const GAME_URL = 'http://127.0.0.1:8080/';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowserBinary() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Edge binary found for headless proof');
}

class CdpSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });

    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error)})`));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params || {});
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async setViewport(width, height, mobile = false, dpr = 2) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: dpr,
      mobile,
    });
    await sleep(180);
  }

  async screenshot(destPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, Buffer.from(data, 'base64'));
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function waitForDevToolsTarget(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(200);
  }
  throw new Error('Timed out waiting for isolated headless Chrome CDP port');
}

async function main() {
  const binary = findBrowserBinary();
  const port = 9433;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trigger-blast-proof-'));

  // STRICT REAL-USER AUTOPLAY ENFORCEMENT: NO --autoplay-policy=no-user-gesture-required!
  const chromeArgs = [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    'about:blank',
  ];

  const proc = spawn(binary, chromeArgs, { stdio: 'ignore' });

  const consoleErrors = [];
  const pageExceptions = [];
  const networkErrors = [];

  let cdp = null;
  try {
    const wsUrl = await waitForDevToolsTarget(port);
    cdp = new CdpSession(wsUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');

    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        consoleErrors.push(p.args?.map((a) => a.value ?? a.description).join(' ') || 'console.error');
      }
    });
    cdp.on('Runtime.exceptionThrown', (p) => {
      pageExceptions.push(p.exceptionDetails?.text || 'Uncaught exception');
    });
    cdp.on('Log.entryAdded', (p) => {
      if (p.entry?.level === 'error') {
        const txt = String(p.entry.text || '');
        if (p.entry.source === 'other' && txt.includes('AudioContext encountered an error from the audio device')) {
          return;
        }
        consoleErrors.push(`${p.entry.source}: ${txt} (${p.entry.url || ''})`);
      }
    });
    cdp.on('Network.responseReceived', (p) => {
      const status = p.response?.status || 200;
      const url = p.response?.url || '';
      if (status >= 400) {
        networkErrors.push(`${status} ${url}`);
      }
    });

    // ========================================================================
    // 1. BOOT & TRUSTED USER TOUCH GESTURE AUDIO UNLOCK
    // ========================================================================
    await cdp.setViewport(390, 844, true, 2);
    await cdp.send('Page.navigate', { url: GAME_URL });
    await sleep(900);

    await cdp.eval(`localStorage.removeItem('trigger_blast_save_v1'); true;`);
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(950);

    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

    const preUnlockState = await cdp.eval(`(() => {
      const sfx = window.__TRIGGER_QA__.soundFX;
      return {
        hasCtx: Boolean(sfx.ctx),
        ctxState: sfx.ctx ? sfx.ctx.state : 'uninitialized',
      };
    })()`);

    // Dispatch REAL trusted CDP touchStart -> touchEnd on #btn-hint
    const hintCenter = await cdp.eval(`(() => {
      const r = document.getElementById('btn-hint').getBoundingClientRect();
      return { x: Math.round(r.left + r.width * 0.5), y: Math.round(r.top + r.height * 0.5) };
    })()`);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: hintCenter.x, y: hintCenter.y, id: 1 }],
    });
    await sleep(35);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await sleep(80);

    const postUnlockState = await cdp.eval(`(() => {
      const sfx = window.__TRIGGER_QA__.soundFX;
      return {
        ctxState: sfx.ctx ? sfx.ctx.state : 'none',
        lastError: sfx.lastError,
        masterGain: sfx.masterGain ? Number(sfx.masterGain.gain.value.toFixed(4)) : 0,
        bgmActive: Boolean(sfx._bgmActive),
      };
    })()`);

    if (postUnlockState.ctxState !== 'running' || postUnlockState.lastError !== null) {
      throw new Error(`Trusted touch gesture failed to unlock WebAudio: ${JSON.stringify(postUnlockState)}`);
    }

    // ========================================================================
    // 2. STANDALONE FLOAT32 PCM WAVEFORM PROOF FOR ALL 10 SOUND CUES
    // ========================================================================
    await cdp.eval(`window.__TRIGGER_QA__.soundFX.setBgmEnabled(false); true;`);
    await sleep(120);

    async function measureStandaloneCue(cueName, triggerExpr, windowMs = 150) {
      const res = await cdp.eval(`(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const sfx = window.__TRIGGER_QA__.soundFX;

        let quietWait = 0;
        while (quietWait < 900) {
          const pre = sfx.sampleOutputWaveform();
          if (pre.peak < 0.003) break;
          await wait(20);
          quietWait += 20;
        }

        const baselinePeak = Number(sfx.sampleOutputWaveform().peak.toFixed(5));
        const beforeCount = sfx.soundsPlayed;

        ${triggerExpr};

        let maxPeak = 0;
        let maxRms = 0;
        let nonZeroFrames = 0;
        const stepMs = 4;
        const iterations = Math.max(12, Math.ceil(${windowMs} / stepMs));
        for (let i = 0; i < iterations; i++) {
          await wait(stepMs);
          const s = sfx.sampleOutputWaveform();
          if (s.peak > maxPeak) maxPeak = s.peak;
          if (s.rms > maxRms) maxRms = s.rms;
          if (s.peak > 0.005) nonZeroFrames++;
        }

        const afterSnap = sfx.sampleOutputWaveform();
        return {
          cue: ${JSON.stringify(cueName)},
          ctxState: afterSnap.ctxState,
          lastError: afterSnap.lastError,
          baselinePeak,
          peak: Number(maxPeak.toFixed(4)),
          rms: Number(maxRms.toFixed(4)),
          nonZeroFrames,
          nodesTriggered: sfx.soundsPlayed - beforeCount,
          passed: afterSnap.ctxState === 'running' && afterSnap.lastError === null && maxPeak > 0.03,
        };
      })()`);

      if (!res.passed) {
        throw new Error(`PCM Audio Cue FAILED [${cueName}]: ${JSON.stringify(res)}`);
      }
      return res;
    }

    const cueProofs = [];
    cueProofs.push(await measureStandaloneCue('1. playUiTap', 'sfx.playUiTap()', 110));
    cueProofs.push(await measureStandaloneCue('2. playAimTick', 'sfx._lastAimTickMs = 0; sfx.playAimTick()', 95));
    cueProofs.push(await measureStandaloneCue('3. playSniperShot', 'sfx.playSniperShot()', 160));
    cueProofs.push(await measureStandaloneCue('4. playRocketLaunch', 'sfx.playRocketLaunch()', 170));
    cueProofs.push(await measureStandaloneCue('5. playRicochet(2)', 'sfx.playRicochet(2)', 150));
    cueProofs.push(await measureStandaloneCue('6. playExplosion', 'sfx.playExplosion()', 180));
    cueProofs.push(await measureStandaloneCue('7. playBanditKO(2)', 'sfx.playBanditKO(2)', 150));
    cueProofs.push(await measureStandaloneCue('8a. playStarDing(1)', 'sfx.playStarDing(1)', 160));
    cueProofs.push(await measureStandaloneCue('8b. playStarDing(3)', 'sfx.playStarDing(3)', 160));
    cueProofs.push(await measureStandaloneCue('9. playCoinClink', 'sfx.playCoinClink()', 160));
    cueProofs.push(
      await measureStandaloneCue(
        '10. Spy Groove BGM (setBgmEnabled(true))',
        'sfx._bgmStep = 0; sfx.setBgmEnabled(true)',
        480
      )
    );

    // ========================================================================
    // 3. YOUTUBE HOST MUTE & SYSTEM PAUSE ZERO-OUTPUT (0.0000) PROOF
    // ========================================================================
    const muteAndPauseProof = await cdp.eval(`(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const qa = window.__TRIGGER_QA__;
      const sfx = qa.soundFX;

      sfx.setYtAudioEnabled(false);
      await wait(60);
      sfx.playSniperShot();
      let ytMuteMaxPeak = 0;
      let ytMuteMaxRms = 0;
      for (let i = 0; i < 12; i++) {
        await wait(6);
        const s = sfx.sampleOutputWaveform();
        if (s.peak > ytMuteMaxPeak) ytMuteMaxPeak = s.peak;
        if (s.rms > ytMuteMaxRms) ytMuteMaxRms = s.rms;
      }
      const ytMuteSnap = sfx.sampleOutputWaveform();

      sfx.setYtAudioEnabled(true);
      await wait(80);
      const afterYtRestore = sfx.sampleOutputWaveform();

      qa.ytBridge._triggerPause('proof');
      await wait(60);
      sfx.playExplosion();
      let pauseMaxPeak = 0;
      let pauseMaxRms = 0;
      for (let i = 0; i < 12; i++) {
        await wait(6);
        const s = sfx.sampleOutputWaveform();
        if (s.peak > pauseMaxPeak) pauseMaxPeak = s.peak;
        if (s.rms > pauseMaxRms) pauseMaxRms = s.rms;
      }
      const pauseSnap = sfx.sampleOutputWaveform();

      qa.ytBridge._triggerResume('proof');
      await wait(80);
      const afterResume = sfx.sampleOutputWaveform();

      return {
        ytHostMute: {
          ctxState: ytMuteSnap.ctxState,
          masterGain: ytMuteSnap.masterGain,
          peak: ytMuteMaxPeak,
          rms: ytMuteMaxRms,
          bgmActive: ytMuteSnap.bgmActive,
        },
        afterYtRestoreCtxState: afterYtRestore.ctxState,
        systemPause: {
          ctxState: pauseSnap.ctxState,
          masterGain: pauseSnap.masterGain,
          peak: pauseMaxPeak,
          rms: pauseMaxRms,
          bgmActive: pauseSnap.bgmActive,
          isSystemPaused: qa.getState().isSystemPaused,
        },
        afterResumeCtxState: afterResume.ctxState,
      };
    })()`);

    if (
      muteAndPauseProof.ytHostMute.peak !== 0 ||
      muteAndPauseProof.ytHostMute.masterGain !== 0 ||
      muteAndPauseProof.ytHostMute.ctxState !== 'suspended' ||
      muteAndPauseProof.systemPause.peak !== 0 ||
      muteAndPauseProof.systemPause.masterGain !== 0 ||
      muteAndPauseProof.systemPause.ctxState !== 'suspended' ||
      muteAndPauseProof.afterYtRestoreCtxState !== 'running' ||
      muteAndPauseProof.afterResumeCtxState !== 'running'
    ) {
      throw new Error(`Mute/Pause 0.0000 proof failed: ${JSON.stringify(muteAndPauseProof)}`);
    }

    // ========================================================================
    // 4. 6 HIGH-DPI (2x DPR) VISUAL PROOF SCREENSHOTS + DOM UNICODE AUDIT
    // ========================================================================
    await cdp.eval(`(() => {
      localStorage.setItem('trigger_blast_save_v1', JSON.stringify({
        version: 1,
        unlockedLevel: 6,
        levelStars: { "1": 3, "2": 2, "3": 1, "4": 3, "5": 1 },
        coins: 350,
        totalShotsFired: 9,
        totalBanditsKO: 14,
        selectedSkin: 'agent_blue',
        unlockedSkins: ['agent_blue', 'gold_vip'],
        dailyCleared: {},
        settings: { sound: true, haptics: false }
      }));
      return true;
    })()`);
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(900);

    // Screenshot 1: Exact user scenario! Stage 5 -> STAGE 6, 1-Star Victory Modal (Cleared in 3 Shots +25)
    await cdp.setViewport(390, 844, true, 2);
    await cdp.eval(`window.__TRIGGER_QA__.loadStage(5, false); window.__TRIGGER_QA__.previewVictoryModal(1, 3, 25); true;`);
    await sleep(580);
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'proof-1star-victory.png'));

    const victory1StarDomCheck = await cdp.eval(`(() => {
      const modal = document.getElementById('modal-victory');
      return {
        title: document.getElementById('victory-title').textContent.trim(),
        summaryText: document.getElementById('victory-summary').textContent.replace(/\\s+/g, ' ').trim(),
        earnedSvgCount: modal.querySelectorAll('.victory-star-svg.earned').length,
        emptySvgCount: modal.querySelectorAll('.victory-star-svg.empty').length,
        totalModalSvgs: modal.querySelectorAll('svg').length,
      };
    })()`);

    // Screenshot 2: 3-Star Victory Modal (ONE-SHOT GENIUS!, 3 Gold 3D Vector Stars, +75)
    await cdp.eval(`window.__TRIGGER_QA__.previewVictoryModal(3, 1, 75); true;`);
    await sleep(680);
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'proof-3star-victory.png'));

    const victory3StarDomCheck = await cdp.eval(`(() => {
      const modal = document.getElementById('modal-victory');
      return {
        title: document.getElementById('victory-title').textContent.trim(),
        summaryText: document.getElementById('victory-summary').textContent.replace(/\\s+/g, ' ').trim(),
        earnedSvgCount: modal.querySelectorAll('.victory-star-svg.earned').length,
        emptySvgCount: modal.querySelectorAll('.victory-star-svg.empty').length,
      };
    })()`);

    // Screenshot 3: 50-Stage Mission Select Modal
    await cdp.eval(`document.getElementById('btn-stages').click(); true;`);
    await sleep(240);
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'proof-stages-modal.png'));

    // Screenshot 4: Agent Skins Armory Modal
    await cdp.eval(`document.getElementById('btn-armory').click(); true;`);
    await sleep(240);
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'proof-armory-modal.png'));

    // Full DOM Unicode Star / Emoji Audit
    const domUnicodeAudit = await cdp.eval(`(() => {
      const html = document.body.innerHTML;
      const forbiddenGlyphs = ['☆', '★', '⭐', '🔄', '🗺', '🪙', '🕶', '⚙', '🔊', '🔇', '📅', '💡', '🎯', '🔒'];
      const found = forbiddenGlyphs.filter((g) => html.includes(g));
      return {
        forbiddenChecked: forbiddenGlyphs,
        forbiddenFound: found,
        totalInlineSvgsInDom: document.querySelectorAll('svg').length,
        passed: found.length === 0 && document.querySelectorAll('svg').length >= 30,
      };
    })()`);

    if (!domUnicodeAudit.passed) {
      throw new Error(`DOM Unicode Emoji/Star Audit FAILED: ${JSON.stringify(domUnicodeAudit)}`);
    }

    // Screenshot 5: Mobile 9:16 Gameplay & HUD (Stage 4 Bazooka Debut, hint=true)
    await cdp.eval(`window.__TRIGGER_QA__.loadStage(4, true); true;`);
    await sleep(240);
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'proof-mobile-9x16.png'));

    // ========================================================================
    // 5. 4-VIEWPORT OVERLAP & SAFE-ZONE AUDIT + DESKTOP 16:9 SCREENSHOT
    // ========================================================================
    await cdp.eval(`window.__TRIGGER_QA__.loadStage(42, true); true;`);
    await sleep(200);

    const viewports = [
      { w: 320, h: 568, mobile: true, safeX: 70, safeY: 50 },
      { w: 390, h: 844, mobile: true, safeX: 76, safeY: 50 },
      { w: 600, h: 600, mobile: false, safeX: 100, safeY: 54 },
      { w: 1280, h: 720, mobile: false, safeX: 100, safeY: 54 },
    ];

    const viewportMetrics = [];
    for (const vp of viewports) {
      await cdp.setViewport(vp.w, vp.h, vp.mobile, 2);
      const m = await cdp.eval(`(() => {
        const spacer = document.querySelector('.yt-safe-zone-spacer').getBoundingClientRect();
        const center = document.querySelector('.hud-center-card').getBoundingClientRect();
        const actions = document.querySelector('.hud-actions').getBoundingClientRect();
        const overlapLeft = Math.max(0, spacer.right - center.left);
        const overlapRight = Math.max(0, center.right - actions.left);
        const buttons = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
        const collidingSafeZone = buttons
          .map((b) => ({ id: b.id, r: b.getBoundingClientRect() }))
          .filter((x) => x.r.left < ${vp.safeX} && x.r.top < ${vp.safeY});
        return {
          viewport: '${vp.w}x${vp.h}',
          stageId: window.__TRIGGER_QA__.getState().stageId,
          spacerWidth: Math.round(spacer.width),
          overlapPx: Number(Math.max(overlapLeft, overlapRight).toFixed(2)),
          horizontalOverflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
          safeZoneCollisions: collidingSafeZone.length,
        };
      })()`);

      if (m.overlapPx > 0 || m.horizontalOverflowPx > 0 || m.safeZoneCollisions > 0) {
        throw new Error(`Viewport layout violation at ${vp.w}x${vp.h}: ${JSON.stringify(m)}`);
      }
      viewportMetrics.push(m);
    }

    // Screenshot 6: Desktop 16:9 Gameplay & HUD (1280x720, Stage 42 Crusher Vault, hint=true)
    await sleep(120);
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'proof-desktop-16x9.png'));

    // ========================================================================
    // 6. BUTTON-CLICK & RETURN-NAVIGATION NEVER-BLANK TORTURE PROOF
    // ========================================================================
    const returnNavProof = await cdp.eval(`(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const countCanvasColors = () => {
        const c = document.getElementById('game-canvas');
        const ctx = c.getContext('2d');
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        const set = new Set();
        for (let i = 0; i < d.length; i += 4000) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
        return set.size;
      };

      // A) Victory -> Click STAGES -> Click X to return -> Victory modal MUST restore (never blank/empty arena!)
      window.__TRIGGER_QA__.loadStage(1, false);
      window.__TRIGGER_QA__.fireHint();
      for (let w = 0; w < 20; w++) {
        await wait(120);
        if (!document.getElementById('modal-victory').classList.contains('hidden')) break;
      }
      document.getElementById('btn-victory-stages').click();
      await wait(60);
      document.querySelector('[data-close-modal="modal-stages"]').click();
      await wait(60);
      const victoryRestored = !document.getElementById('modal-victory').classList.contains('hidden');

      // B) Active Stage -> Open Stages/Armory/Settings -> Press Hardware/Browser Back (history.back()) -> Stays in game, NOT about:blank!
      window.__TRIGGER_QA__.loadStage(2, false);
      await wait(60);
      document.getElementById('btn-stages').click();
      await wait(60);
      window.history.back();
      await wait(90);
      const backClosedStages = document.getElementById('modal-stages').classList.contains('hidden');
      const stayedOnGameUrl = location.href.includes('127.0.0.1:8080');
      const canvasColorsAfterBack = countCanvasColors();

      // C) Visibility Hide -> Return (even when IN_PLAYABLES_ENV = true!) -> Never stuck paused or blank!
      const prevEnv = window.ytgame.IN_PLAYABLES_ENV;
      window.ytgame.IN_PLAYABLES_ENV = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      await wait(40);
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
      window.ytgame.IN_PLAYABLES_ENV = prevEnv;
      await wait(60);
      const resumedCleanly = window.__TRIGGER_QA__.getState().isSystemPaused === false;
      const canvasColorsAfterTabReturn = countCanvasColors();

      return {
        victoryRestored,
        backClosedStages,
        stayedOnGameUrl,
        canvasColorsAfterBack,
        resumedCleanly,
        canvasColorsAfterTabReturn,
        passed:
          victoryRestored &&
          backClosedStages &&
          stayedOnGameUrl &&
          canvasColorsAfterBack > 25 &&
          resumedCleanly &&
          canvasColorsAfterTabReturn > 25,
      };
    })()`);

    if (!returnNavProof.passed) {
      throw new Error(`Return-Navigation Blank-Screen Proof FAILED: ${JSON.stringify(returnNavProof)}`);
    }

    if (consoleErrors.length > 0 || pageExceptions.length > 0 || networkErrors.length > 0) {
      throw new Error(
        `Runtime errors detected! console=${JSON.stringify(consoleErrors)}, exceptions=${JSON.stringify(pageExceptions)}, network=${JSON.stringify(networkErrors)}`
      );
    }

    const report = {
      timestamp: new Date().toISOString(),
      verifier: 'visual-audio-prover',
      game: 'Trigger Blast: Ricochet & Bazooka',
      strictAutoplayEnforced: !chromeArgs.some((a) => a.includes('autoplay-policy')),
      allPassed: true,
      consoleErrorCount: consoleErrors.length,
      pageExceptionCount: pageExceptions.length,
      networkErrorCount: networkErrors.length,
      audioUnlock: {
        preUnlockState,
        postUnlockState,
      },
      pcmCueProofs: cueProofs,
      muteAndPauseProof,
      domUnicodeAudit,
      victoryModalAudits: {
        oneStar: victory1StarDomCheck,
        threeStar: victory3StarDomCheck,
      },
      returnNavProof,
      viewportMetrics,
      screenshots: [
        path.join(ARTIFACT_DIR, 'proof-1star-victory.png'),
        path.join(ARTIFACT_DIR, 'proof-3star-victory.png'),
        path.join(ARTIFACT_DIR, 'proof-stages-modal.png'),
        path.join(ARTIFACT_DIR, 'proof-armory-modal.png'),
        path.join(ARTIFACT_DIR, 'proof-mobile-9x16.png'),
        path.join(ARTIFACT_DIR, 'proof-desktop-16x9.png'),
      ],
    };

    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (cdp) cdp.close();
    try {
      proc.kill();
    } catch {}
    await sleep(220);
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('[AUDIO & VISUAL PROOF FAILED]:', err);
  process.exit(1);
});
