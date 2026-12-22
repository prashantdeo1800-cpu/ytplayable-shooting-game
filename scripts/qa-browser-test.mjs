// ============================================================================
// TRIGGER BLAST — ISOLATED REAL CHROME CDP 6-LAYER LIVE QA PLAYTESTER
// Runs headless Google Chrome in an isolated temp profile (NEVER touches user's
// open Chrome tabs!), executes all 6 QA layers across 320x568, 390x844, 600x600,
// and 1280x720, and captures crisp 2x-DPR PNG screenshots.
// ============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REPORT_PATH = path.join(ROOT, 'dist', 'qa-browser-report.json');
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
  throw new Error('No Chrome/Edge binary found for headless QA');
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
    await sleep(160);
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
  const port = 9422;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trigger-blast-qa-'));

  const proc = spawn(
    binary,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const consoleErrors = [];
  const pageExceptions = [];
  const networkErrors = [];
  const results = {};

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
        // Headless Chrome subprocesses without a Windows audio sink emit this OS device notice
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
    // LAYER 1: Clean Boot & YT Playables SDK Handshake Order
    // ========================================================================
    await cdp.setViewport(390, 844, true, 2);
    await cdp.send('Page.navigate', { url: GAME_URL });
    await sleep(900);

    // Ensure clean default save boot check
    await cdp.eval(`localStorage.removeItem('trigger_blast_save_v1'); true;`);
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(950);

    const bootState = await cdp.eval(`window.__TRIGGER_QA__ ? window.__TRIGGER_QA__.getState() : null`);
    if (!bootState) throw new Error('window.__TRIGGER_QA__ failed to initialize');

    const lc = bootState.ytLifecycle || [];
    const iFirst = lc.indexOf('firstFrameReady');
    const iLoad = lc.indexOf('loadDataComplete');
    const iReady = lc.indexOf('gameReady');
    if (iFirst === -1 || iLoad === -1 || iReady === -1 || !(iFirst < iLoad && iLoad < iReady)) {
      throw new Error(`Invalid YT SDK boot order: ${JSON.stringify(lc)}`);
    }
    results.layer1_bootAndSdkOrder = {
      passed: true,
      ytLifecycle: lc,
      initialStage: bootState.stageId,
      initialCoins: bootState.coins,
    };

    // ========================================================================
    // LAYER 2: REAL TRUSTED TOUCH GESTURE + REAL WEBAUDIO PCM WAVEFORM PROOF!
    // (Strict Chrome Autoplay Policy — NO --autoplay-policy bypass flag!)
    // ========================================================================
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

    // Tap Hint button via real trusted touch tap!
    const hintBox = await cdp.eval(`(() => {
      const r = document.getElementById('btn-hint').getBoundingClientRect();
      return { x: Math.round(r.left + r.width * 0.5), y: Math.round(r.top + r.height * 0.5) };
    })()`);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hintBox.x, y: hintBox.y, id: 1 }] });
    await sleep(30);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(60);

    // Perform REAL trusted mobile touch drag & release on canvas to shoot Stage 1 bandits!
    const aimTargets = await cdp.eval(`({
      start: window.__TRIGGER_QA__.stageToClient(300, 678),
      aim: window.__TRIGGER_QA__.stageToClient(540, 680),
    })`);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round(aimTargets.start.clientX), y: Math.round(aimTargets.start.clientY), id: 2 }],
    });
    await sleep(40);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round(aimTargets.aim.clientX), y: Math.round(aimTargets.aim.clientY), id: 2 }],
    });
    await sleep(40);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    // Immediately sample REAL PCM audio waveform output from AnalyserNode over 120ms!
    let maxPcmPeak = 0;
    let maxPcmRms = 0;
    let lastAudioDiag = null;
    for (let k = 0; k < 8; k++) {
      await sleep(16);
      lastAudioDiag = await cdp.eval(`window.__TRIGGER_QA__.soundFX.sampleOutputWaveform()`);
      if (lastAudioDiag.peak > maxPcmPeak) maxPcmPeak = lastAudioDiag.peak;
      if (lastAudioDiag.rms > maxPcmRms) maxPcmRms = lastAudioDiag.rms;
    }

    if (
      !lastAudioDiag ||
      lastAudioDiag.ctxState !== 'running' ||
      lastAudioDiag.lastError !== null ||
      lastAudioDiag.soundsPlayed < 2 ||
      maxPcmPeak < 0.02
    ) {
      throw new Error(
        `REAL WEBAUDIO PCM VERIFICATION FAILED! peak=${maxPcmPeak}, rms=${maxPcmRms}, diag=${JSON.stringify(lastAudioDiag)}`
      );
    }

    const pointerShotResult = await cdp.eval(`window.__TRIGGER_QA__.getState()`);
    if (pointerShotResult.shotsFired !== 1) {
      throw new Error(`Trusted touch release did not fire shot: ${JSON.stringify(pointerShotResult)}`);
    }

    // Wait up to 2.5s for bullet travel + 620ms celebration timer to reveal Victory modal
    let postWin = null;
    for (let w = 0; w < 20; w++) {
      await sleep(150);
      postWin = await cdp.eval(`({
        state: window.__TRIGGER_QA__.getState(),
        victoryModalVisible: !document.getElementById('modal-victory').classList.contains('hidden'),
        victoryHeadline: document.getElementById('victory-title').textContent,
      })`);
      if (postWin.victoryModalVisible) break;
    }

    if (postWin.state.status !== 'won' || !postWin.victoryModalVisible || postWin.state.unlockedLevel < 2) {
      throw new Error(`Stage 1 victory flow failed: ${JSON.stringify(postWin)}`);
    }

    // Capture Victory Modal Showcase Screenshot!
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'trigger-victory-blast.png'));

    // Click Next Stage -> Stage 2
    await cdp.eval(`document.getElementById('btn-next-stage').click(); true;`);
    await sleep(150);
    const stage2State = await cdp.eval(`window.__TRIGGER_QA__.getState()`);
    if (stage2State.stageId !== 2) throw new Error(`Next Stage button did not advance to Stage 2`);

    // Load Stage 4 (Bazooka Debut) with 1-Shot Arc Hint for Mobile 9:16 Showcase + Bazooka Blast Test!
    await cdp.eval(`window.__TRIGGER_QA__.loadStage(4, true); true;`);
    await sleep(180);
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'trigger-mobile-9x16.png'));

    await cdp.eval(`window.__TRIGGER_QA__.fireHint(); true;`);
    let bazookaWin = null;
    for (let w = 0; w < 22; w++) {
      await sleep(150);
      bazookaWin = await cdp.eval(`window.__TRIGGER_QA__.getState()`);
      if (bazookaWin.status === 'won') break;
    }
    if (bazookaWin.status !== 'won' || bazookaWin.banditsAlive !== 0) {
      throw new Error(`Stage 4 Bazooka tower blast failed: ${JSON.stringify(bazookaWin)}`);
    }

    results.layer2_pointerAndBazookaGameplay = {
      passed: true,
      stage1Headline: postWin.victoryHeadline,
      effectiveAudioAfterUnlock: postWin.state.effectiveAudio,
      webAudioCtxState: lastAudioDiag.ctxState,
      measuredPcmWaveformPeak: Number(maxPcmPeak.toFixed(4)),
      measuredPcmWaveformRms: Number(maxPcmRms.toFixed(4)),
      soundsPlayedCount: lastAudioDiag.soundsPlayed,
      coinsAfterTwoWins: bazookaWin.coins,
    };

    // ========================================================================
    // LAYER 3: 4-Viewport Responsive Layout, Safe-Zone & Zero-Overlap Audit
    // ========================================================================
    await cdp.eval(`window.__TRIGGER_QA__.loadStage(42, true); true;`);
    await sleep(150);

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
        const buttons = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null);
        const collidingSafeZone = buttons
          .map(b => ({ id: b.id, r: b.getBoundingClientRect() }))
          .filter(x => x.r.left < ${vp.safeX} && x.r.top < ${vp.safeY});
        return {
          viewport: '${vp.w}x${vp.h}',
          stageId: window.__TRIGGER_QA__.getState().stageId,
          banditsAlive: window.__TRIGGER_QA__.getState().banditsAlive,
          spacerWidth: Math.round(spacer.width),
          overlapPx: Number(Math.max(overlapLeft, overlapRight).toFixed(2)),
          horizontalOverflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
          safeZoneCollisions: collidingSafeZone.length,
        };
      })()`);

      if (m.overlapPx > 0.5 || m.horizontalOverflowPx > 0 || m.safeZoneCollisions > 0 || m.stageId !== 42) {
        throw new Error(`Viewport layout violation at ${vp.w}x${vp.h}: ${JSON.stringify(m)}`);
      }
      viewportMetrics.push(m);
    }

    // Capture crisp 1280x720 (16:9 Desktop Landscape) Screenshot on Stage 42 (Crusher Vault)!
    await cdp.screenshot(path.join(ARTIFACT_DIR, 'trigger-desktop-16x9.png'));

    results.layer3_responsiveViewports = {
      passed: true,
      viewports: viewportMetrics,
    };

    // ========================================================================
    // LAYER 4: Modals, Armory, Daily Range & Keyboard (Escape without preventDefault)
    // ========================================================================
    const modalAndKeyCheck = await cdp.eval(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      // 1. Stages Modal + World Tabs
      document.getElementById('btn-stages').click();
      await wait(60);
      const stagesOpen = !document.getElementById('modal-stages').classList.contains('hidden');
      const tabCount = document.querySelectorAll('.world-tab-btn').length;

      // 2. Armory Modal
      document.getElementById('btn-armory').click();
      await wait(60);
      const armoryOpen = !document.getElementById('modal-armory').classList.contains('hidden');
      const skinCards = document.querySelectorAll('.skin-card').length;

      // 3. Settings Modal + Haptics Toggle + Escape Compliance
      document.getElementById('btn-settings').click();
      await wait(60);
      const settingsOpen = !document.getElementById('modal-settings').classList.contains('hidden');
      const hap = document.getElementById('toggle-haptics');
      hap.click();

      const escEv = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      window.dispatchEvent(escEv);
      const closedByEsc = document.getElementById('modal-settings').classList.contains('hidden');
      const escPrevented = escEv.defaultPrevented;

      // 4. Keyboard Arrow Aim + Space Fire + R Retry
      const angleBefore = window.__TRIGGER_QA__.getState().aimAngle;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
      const angleAfter = window.__TRIGGER_QA__.getState().aimAngle;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      const shotsAfterSpace = window.__TRIGGER_QA__.getState().shotsFired;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
      const shotsAfterRetry = window.__TRIGGER_QA__.getState().shotsFired;

      // 5. Daily Challenge Button
      document.getElementById('btn-daily').click();
      await wait(60);
      const isDaily = window.__TRIGGER_QA__.getState().isDaily;

      return {
        stagesOpen, tabCount, armoryOpen, skinCards, settingsOpen,
        closedByEsc, escPrevented,
        aimMoved: angleAfter !== angleBefore,
        shotsAfterSpace, shotsAfterRetry, isDaily,
      };
    })()`);

    if (
      !modalAndKeyCheck.stagesOpen ||
      modalAndKeyCheck.tabCount !== 4 ||
      !modalAndKeyCheck.armoryOpen ||
      modalAndKeyCheck.skinCards !== 4 ||
      !modalAndKeyCheck.closedByEsc ||
      modalAndKeyCheck.escPrevented ||
      !modalAndKeyCheck.aimMoved ||
      modalAndKeyCheck.shotsAfterSpace !== 1 ||
      modalAndKeyCheck.shotsAfterRetry !== 0 ||
      !modalAndKeyCheck.isDaily
    ) {
      throw new Error(`Modal / Keyboard QA check failed: ${JSON.stringify(modalAndKeyCheck)}`);
    }
    results.layer4_modalsAndKeyboard = { passed: true, ...modalAndKeyCheck };

    // ========================================================================
    // LAYER 5: YouTube Playables Pause / Resume / Mute Lifecycle Torture
    // ========================================================================
    const lifecycleCheck = await cdp.eval(`(() => {
      const qa = window.__TRIGGER_QA__;
      qa.ytBridge._triggerPause('qa_pause');
      const pausedOk = qa.getState().isSystemPaused === true && qa.getState().effectiveAudio === false;
      qa.ytBridge._triggerResume('qa_resume');
      const resumedOk = qa.getState().isSystemPaused === false && qa.getState().effectiveAudio === true;
      qa.soundFX.setYtAudioEnabled(false);
      const mutedByYtOk = qa.getState().effectiveAudio === false;
      qa.soundFX.setYtAudioEnabled(true);
      return { pausedOk, resumedOk, mutedByYtOk };
    })()`);

    if (!lifecycleCheck.pausedOk || !lifecycleCheck.resumedOk || !lifecycleCheck.mutedByYtOk) {
      throw new Error(`YT Pause/Resume/Mute check failed: ${JSON.stringify(lifecycleCheck)}`);
    }
    results.layer5_ytLifecycleHooks = { passed: true, ...lifecycleCheck };

    // ========================================================================
    // LAYER 6: Zero Console / Exception / 404 Network Gate
    // ========================================================================
    if (consoleErrors.length > 0 || pageExceptions.length > 0 || networkErrors.length > 0) {
      throw new Error(
        `Runtime errors detected! console=${JSON.stringify(consoleErrors)}, exceptions=${JSON.stringify(pageExceptions)}, network=${JSON.stringify(networkErrors)}`
      );
    }

    const finalReport = {
      timestamp: new Date().toISOString(),
      game: 'Trigger Blast: Ricochet & Bazooka',
      allPassed: true,
      consoleErrorCount: consoleErrors.length,
      pageExceptionCount: pageExceptions.length,
      networkErrorCount: networkErrors.length,
      screenshots: [
        'trigger-mobile-9x16.png',
        'trigger-desktop-16x9.png',
        'trigger-victory-blast.png',
      ],
      results,
    };

    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, JSON.stringify(finalReport, null, 2), 'utf8');
    console.log(JSON.stringify(finalReport, null, 2));
  } finally {
    if (cdp) cdp.close();
    try {
      proc.kill();
    } catch {}
    await sleep(200);
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('[QA BROWSER TEST FAILED]:', err);
  process.exit(1);
});
