// ============================================================================
// TRIGGER BLAST — MAIN GAME CONTROLLER, PLAY-STORE VECTOR UI & YT SDK LIFECYCLE
// ============================================================================

import { FLOOR_Y, HERO_SKINS, TriggerSimulation } from './physics.js';
import { WORLDS, CAMPAIGN_LEVELS, getCampaignLevel, generateDailyStage } from './levels.js';
import { ytBridge, createDefaultSave, computeTotalStars } from './yt-sdk.js';
import { soundFX } from './audio-fx.js';
import { TriggerBlastRenderer } from './renderer.js';
import { SVG_ICONS, renderVictoryStarsHTML, renderMiniStarsHTML, renderAgentAvatarSVG } from './icons.js';

const canvas = document.getElementById('game-canvas');
const renderer = new TriggerBlastRenderer(canvas);

// DOM References
const elStageLabel = document.getElementById('hud-stage-label');
const elWeaponLabel = document.getElementById('hud-weapon-label');
const elCoins = document.getElementById('hud-coins');
const elAmmoRow = document.getElementById('hud-ammo-row');
const elSubtitle = document.getElementById('hud-subtitle');

const btnHint = document.getElementById('btn-hint');
const btnRetry = document.getElementById('btn-retry');
const btnStages = document.getElementById('btn-stages');
const btnArmory = document.getElementById('btn-armory');
const btnSettings = document.getElementById('btn-settings');
const btnDaily = document.getElementById('btn-daily');
const btnSoundQuick = document.getElementById('btn-sound-quick');

const modalVictory = document.getElementById('modal-victory');
const modalFail = document.getElementById('modal-fail');
const modalStages = document.getElementById('modal-stages');
const modalArmory = document.getElementById('modal-armory');
const modalSettings = document.getElementById('modal-settings');

const toggleSound = document.getElementById('toggle-sound');
const toggleBgm = document.getElementById('toggle-bgm');
const toggleHaptics = document.getElementById('toggle-haptics');

// Inject Crisp Vector SVG Icons into Static Buttons on Boot
function mountStaticVectorIcons() {
  btnHint.innerHTML = SVG_ICONS.hint;
  btnRetry.innerHTML = SVG_ICONS.replay;
  btnStages.innerHTML = SVG_ICONS.stages;
  btnArmory.innerHTML = SVG_ICONS.armory;
  btnSettings.innerHTML = SVG_ICONS.settings;
  btnDaily.innerHTML = `${SVG_ICONS.calendar}<span>DAILY</span>`;

  document.getElementById('btn-victory-replay').innerHTML = `${SVG_ICONS.replay}<span>REPLAY</span>`;
  document.getElementById('btn-victory-stages').innerHTML = `${SVG_ICONS.stages}<span>STAGES</span>`;
  document.getElementById('btn-fail-retry').innerHTML = `${SVG_ICONS.replay}<span>TRY AGAIN</span>`;
  document.getElementById('btn-fail-hint').innerHTML = `${SVG_ICONS.hint}<span>RETRY WITH 1-SHOT HINT</span>`;
  document.getElementById('btn-modal-daily').innerHTML = `${SVG_ICONS.calendar}<span>PLAY TODAY'S TARGET RANGE</span>`;
}

// Live Game State
let saveData = createDefaultSave();
let currentLevelDef = getCampaignLevel(1);
let sim = new TriggerSimulation(currentLevelDef);
let selectedWorldTab = 'rooftop';
let isSystemPaused = false;
let modalTimerId = null;
let starSoundTimers = [];
let lastFrameTime = performance.now();
let lastTickAngle = -0.32;
let lastVictorySnapshot = null; // Preserves Victory modal state if player opens Stages/Armory/Options & comes back!
let hasModalHistoryEntry = false;
let ignoringProgrammaticPopState = false;

const uiState = {
  isAiming: false,
  aimCancelled: false,
  showHint: false,
  alwaysShowSight: true,
  skinId: 'agent_blue',
};

let activePointerId = null;
let activePointerType = 'mouse';
let lastTouchClient = null;
let touchDownClient = null;
let maxTouchDragPx = 0;
let targetAimAngle = -0.32;
let aimSamples = []; // Ring buffer of recent { t, angle } for thumb peel-off stabilization

function getTodayDateStr() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function resizeCanvas() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 40 || h < 40) return;
  const topEl = document.getElementById('top-hud');
  const botEl = document.getElementById('bottom-hud');
  const topRectH = topEl ? topEl.getBoundingClientRect().height : 0;
  const botRectH = botEl ? botEl.getBoundingClientRect().height : 0;
  const topH = Math.max(66, (Number.isFinite(topRectH) ? topRectH : 0) + 4);
  const botH = Math.max(46, (Number.isFinite(botRectH) ? botRectH : 0) + 4);
  renderer.resize(w, h, window.devicePixelRatio || 1, topH, botH);
  if (sim) renderer.render(sim, uiState);
}

function getWeaponBadgeText(weapon) {
  if (weapon === 'bazooka') return 'BAZOOKA';
  if (weapon === 'scatter') return 'SCATTER';
  return 'MAGNUM';
}

function syncHud() {
  const isDaily = Boolean(currentLevelDef.isDaily);
  elStageLabel.textContent = isDaily ? 'DAILY' : `STAGE ${currentLevelDef.id}`;
  elWeaponLabel.textContent = getWeaponBadgeText(sim.weapon);
  elCoins.innerHTML = `${SVG_ICONS.coin}<span>${saveData.coins}</span>`;
  elSubtitle.textContent = currentLevelDef.subtitle || currentLevelDef.title;
  btnHint.classList.toggle('active-hint', uiState.showHint);

  if (btnSoundQuick) {
    const soundOn = soundFX.isEffectiveAudioOn();
    btnSoundQuick.innerHTML = soundOn ? SVG_ICONS.soundOn : SVG_ICONS.soundOff;
    btnSoundQuick.classList.toggle('muted', !soundOn);
  }

  // Render crisp ammo shells / rockets
  elAmmoRow.innerHTML = '';
  for (let i = 0; i < sim.maxAmmo; i++) {
    const pip = document.createElement('span');
    pip.className = 'ammo-pip' + (sim.weapon === 'bazooka' ? ' rocket-pip' : '') + (i >= sim.ammoLeft ? ' spent' : '');
    elAmmoRow.appendChild(pip);
  }
}

function clearPendingModalTimer() {
  if (modalTimerId !== null) {
    clearTimeout(modalTimerId);
    modalTimerId = null;
  }
  while (starSoundTimers.length) {
    clearTimeout(starSoundTimers.pop());
  }
}

function isAnyModalOpen() {
  return [modalVictory, modalFail, modalStages, modalArmory, modalSettings].some(
    (m) => m && !m.classList.contains('hidden')
  );
}

function isOverlayMenuOpen() {
  return [modalStages, modalArmory, modalSettings].some((m) => m && !m.classList.contains('hidden'));
}

function pushModalHistoryGuard() {
  if (ytBridge.inPlayablesEnv || hasModalHistoryEntry) return;
  try {
    window.history.pushState({ triggerOverlay: true }, '');
    hasModalHistoryEntry = true;
  } catch {}
}

function restoreEndOfStageModalIfNeeded() {
  if (!sim || isAnyModalOpen()) return;
  if (sim.status === 'won') {
    if (lastVictorySnapshot) {
      showVictoryModalWithStars(
        lastVictorySnapshot.stars,
        lastVictorySnapshot.shotsUsed,
        lastVictorySnapshot.coinsEarned,
        false
      );
    } else {
      showVictoryModalWithStars(sim.getEarnedStars() || 1, Math.max(1, sim.shotsFired), 15, false);
    }
  } else if (sim.status === 'failed_ammo' || sim.status === 'failed_vip') {
    modalFail.classList.remove('hidden');
  }
}

function closeOverlayMenuModals(fromPopState = false) {
  let closed = false;
  for (const m of [modalStages, modalArmory, modalSettings]) {
    if (m && !m.classList.contains('hidden')) {
      m.classList.add('hidden');
      closed = true;
    }
  }
  if (!fromPopState && hasModalHistoryEntry && !ytBridge.inPlayablesEnv) {
    hasModalHistoryEntry = false;
    try {
      if (window.history.state && window.history.state.triggerOverlay) {
        ignoringProgrammaticPopState = true;
        window.history.back();
      }
    } catch {
      ignoringProgrammaticPopState = false;
    }
  } else if (fromPopState) {
    hasModalHistoryEntry = false;
  }
  restoreEndOfStageModalIfNeeded();
  resizeCanvas();
  return closed;
}

function closeAnyOpenModal() {
  let closed = false;
  for (const m of [modalVictory, modalFail, modalStages, modalArmory, modalSettings]) {
    if (m && !m.classList.contains('hidden')) {
      m.classList.add('hidden');
      closed = true;
    }
  }
  return closed;
}

function loadLevelDefinition(levelDef, enableHint = false) {
  clearPendingModalTimer();
  lastVictorySnapshot = null;
  closeAnyOpenModal();
  if (hasModalHistoryEntry && !ytBridge.inPlayablesEnv) {
    hasModalHistoryEntry = false;
    try {
      if (window.history.state && window.history.state.triggerOverlay) {
        ignoringProgrammaticPopState = true;
        window.history.back();
      }
    } catch {
      ignoringProgrammaticPopState = false;
    }
  }
  currentLevelDef = levelDef;
  sim = new TriggerSimulation(levelDef);
  if (enableHint && Number.isFinite(levelDef.hintAngle)) {
    sim.hero.aimAngle = levelDef.hintAngle;
  } else {
    sim.hero.aimAngle = Number.isFinite(levelDef.defaultAngle) ? levelDef.defaultAngle : -0.32;
  }
  sim.update(0.016);
  sim.events.length = 0;

  uiState.isAiming = false;
  uiState.aimCancelled = false;
  activePointerId = null;
  lastTouchClient = null;
  touchDownClient = null;
  maxTouchDragPx = 0;
  targetAimAngle = sim.hero.aimAngle;
  aimSamples = [];
  uiState.showHint = Boolean(enableHint);
  uiState.skinId = saveData.selectedSkin || 'agent_blue';

  if (!levelDef.isDaily) {
    selectedWorldTab = levelDef.world || 'rooftop';
  }
  syncHud();
}

function loadCampaignStage(stageId, enableHint = false) {
  loadLevelDefinition(getCampaignLevel(stageId), enableHint);
}

function loadDailyChallenge(dateStr = getTodayDateStr(), enableHint = false) {
  loadLevelDefinition(generateDailyStage(dateStr), enableHint);
}

function retryCurrentStage(enableHint = uiState.showHint) {
  soundFX.playUiTap();
  loadLevelDefinition(currentLevelDef, enableHint);
}

function toggleHint() {
  soundFX.playUiTap();
  uiState.showHint = !uiState.showHint;
  if (uiState.showHint && Number.isFinite(currentLevelDef.hintAngle)) {
    sim.hero.aimAngle = currentLevelDef.hintAngle;
    targetAimAngle = currentLevelDef.hintAngle;
  }
  syncHud();
}

function normalizeAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r <= -Math.PI) r += Math.PI * 2;
  return r;
}

function normalizeAngleDiff(a, b) {
  return normalizeAngle(a - b);
}

function updateHeroFacingWithHysteresis(angle) {
  const c = Math.cos(angle);
  if (sim.hero.facing === 1 && c < -0.35) sim.hero.facing = -1;
  else if (sim.hero.facing === -1 && c > -0.05) sim.hero.facing = 1;
}

function recordAimSample(angle) {
  const now = performance.now();
  aimSamples.push({ t: now, angle });
  const cutoff = now - 260;
  while (aimSamples.length > 2 && aimSamples[1].t < cutoff) {
    aimSamples.shift();
  }
}

function getStabilizedReleaseAngle() {
  if (activePointerType !== 'touch' || aimSamples.length < 2) {
    return targetAimAngle;
  }
  const now = performance.now();
  for (let i = aimSamples.length - 1; i >= 0; i--) {
    const age = now - aimSamples[i].t;
    if (age >= 45) {
      if (Math.abs(normalizeAngleDiff(targetAimAngle, aimSamples[i].angle)) <= 0.18) {
        return aimSamples[i].angle;
      }
      break;
    }
  }
  return targetAimAngle;
}

function updateRelativeTouchAim(clientX, clientY) {
  if (touchDownClient) {
    const drag = Math.hypot(clientX - touchDownClient.x, clientY - touchDownClient.y);
    if (drag > maxTouchDragPx) maxTouchDragPx = drag;
  }

  const st = renderer.screenToStage(clientX, clientY);
  if (maxTouchDragPx > 6 && st.x >= 12 && st.x <= 214 && st.y >= FLOOR_Y + 6 && st.y <= FLOOR_Y + 74) {
    uiState.aimCancelled = true;
    return;
  }
  uiState.aimCancelled = false;

  if (!lastTouchClient) {
    lastTouchClient = { x: clientX, y: clientY };
    return;
  }

  const dx = clientX - lastTouchClient.x;
  const dy = clientY - lastTouchClient.y;
  if (Math.hypot(dx, dy) < 0.8) return;
  lastTouchClient = { x: clientX, y: clientY };

  const minDim = Math.min(window.innerWidth || 390, window.innerHeight || 844);
  const leverPx = Math.min(240, Math.max(135, minDim * 0.42));
  const px = -Math.sin(targetAimAngle);
  const py = Math.cos(targetAimAngle);
  const dAngle = (dx * px + dy * py) / leverPx;
  const nextAngle = normalizeAngle(targetAimAngle + dAngle);

  targetAimAngle = nextAngle;
  recordAimSample(nextAngle);

  if (Math.abs(normalizeAngleDiff(nextAngle, lastTickAngle)) >= 0.085) {
    lastTickAngle = nextAngle;
    if (soundFX.ctx && soundFX.ctx.state === 'running') {
      soundFX.playAimTick();
    }
  }
}

function updateAimFromClientPoint(clientX, clientY, checkCancelZone = false) {
  const st = renderer.screenToStage(clientX, clientY);
  if (checkCancelZone && st.x >= 12 && st.x <= 214 && st.y >= FLOOR_Y + 6) {
    uiState.aimCancelled = true;
    return;
  }
  uiState.aimCancelled = false;
  const muz = sim.getMuzzlePoint(sim.hero.aimAngle);
  const dx = st.x - muz.pivotX;
  const dy = st.y - muz.pivotY;
  if (Math.hypot(dx, dy) > 8) {
    const nextAngle = Math.atan2(dy, dx);
    targetAimAngle = nextAngle;
    if (uiState.isAiming && Math.abs(normalizeAngleDiff(nextAngle, lastTickAngle)) >= 0.085) {
      lastTickAngle = nextAngle;
      if (soundFX.ctx && soundFX.ctx.state === 'running') {
        soundFX.playAimTick();
      }
    }
    sim.hero.aimAngle = nextAngle;
    sim.hero.facing = Math.cos(sim.hero.aimAngle) >= -0.15 ? 1 : -1;
  }
}

function fireCurrentAim() {
  if (isSystemPaused || isAnyModalOpen()) return false;
  if (sim.status !== 'playing' || sim.ammoLeft <= 0) return false;
  soundFX.unlock();
  const fired = sim.fireShot(sim.hero.aimAngle);
  if (fired) {
    saveData.totalShotsFired = (Number(saveData.totalShotsFired) || 0) + 1;
    processSimAudioAndOutcomeEvents();
    syncHud();
  }
  return fired;
}

function processSimAudioAndOutcomeEvents() {
  if (!sim.events.length) return;
  const batch = sim.events.splice(0, sim.events.length);

  for (const ev of batch) {
    switch (ev.type) {
      case 'sniper':
        soundFX.playSniperShot();
        break;
      case 'rocket':
        soundFX.playRocketLaunch();
        break;
      case 'ricochet':
        soundFX.playRicochet(ev.param);
        break;
      case 'explosion':
        soundFX.playExplosion();
        break;
      case 'crate':
        soundFX.playCrateBreak();
        break;
      case 'ko':
        saveData.totalBanditsKO = (Number(saveData.totalBanditsKO) || 0) + 1;
        soundFX.playBanditKO(ev.param);
        break;
      case 'chain_snap':
        soundFX.playChainSnap();
        break;
      case 'boulder_thud':
        soundFX.playBoulderThud();
        break;
      case 'switch':
        soundFX.playSwitchToggle();
        break;
      case 'victory':
        onStageWon(ev.param);
        break;
      case 'fail':
        onStageFailed();
        break;
    }
  }
}

function showVictoryModalWithStars(stars, shotsUsed, coinsEarned, playChimes = true) {
  lastVictorySnapshot = { stars, shotsUsed, coinsEarned };
  const titleEl = document.getElementById('victory-title');
  const starsEl = document.getElementById('victory-stars');
  const sumEl = document.getElementById('victory-summary');
  const nextBtn = document.getElementById('btn-next-stage');

  titleEl.textContent = shotsUsed === 1 ? 'ONE-SHOT GENIUS!' : 'STAGE CLEAR!';
  starsEl.innerHTML = renderVictoryStarsHTML(stars);
  sumEl.innerHTML = `
    <span>Cleared in ${shotsUsed} ${shotsUsed === 1 ? 'Shot' : 'Shots'}</span>
    <span class="reward-coin-chip">+${coinsEarned} ${SVG_ICONS.coin}</span>
  `;

  let nextText = 'NEXT STAGE';
  if (currentLevelDef.isDaily) {
    nextText = `STAGE ${saveData.unlockedLevel}`;
  } else if (currentLevelDef.id < CAMPAIGN_LEVELS.length) {
    nextText = `STAGE ${currentLevelDef.id + 1}`;
  } else {
    nextText = 'DAILY RANGE';
  }
  nextBtn.innerHTML = `${SVG_ICONS.play}<span>${nextText}</span>`;

  // Only reveal Victory modal immediately if player isn't currently browsing Stages/Armory/Options!
  if (!isOverlayMenuOpen()) {
    modalVictory.classList.remove('hidden');
  }

  if (playChimes) {
    for (let s = 1; s <= stars; s++) {
      const tid = setTimeout(() => {
        if (typeof soundFX.playStarDing === 'function') soundFX.playStarDing(s);
      }, (s - 1) * 145 + 40);
      starSoundTimers.push(tid);
    }
    if (typeof soundFX.playCoinClink === 'function') {
      const cid = setTimeout(() => soundFX.playCoinClink(), stars * 145 + 70);
      starSoundTimers.push(cid);
    }
  }
}

function onStageWon(stars) {
  soundFX.playVictory(stars);
  let coinsEarned = stars * 15;

  if (currentLevelDef.isDaily) {
    const key = currentLevelDef.dateStr || getTodayDateStr();
    const prev = saveData.dailyCleared[key] || 0;
    if (prev === 0) coinsEarned += 45;
    saveData.dailyCleared[key] = Math.max(prev, stars);
  } else {
    const key = String(currentLevelDef.id);
    const prevStars = saveData.levelStars[key] || 0;
    if (stars > prevStars) {
      coinsEarned += (stars - prevStars) * 10;
      saveData.levelStars[key] = stars;
    }
    if (currentLevelDef.id >= saveData.unlockedLevel && currentLevelDef.id < CAMPAIGN_LEVELS.length) {
      saveData.unlockedLevel = currentLevelDef.id + 1;
    }
  }

  saveData.coins = (Number(saveData.coins) || 0) + coinsEarned;
  syncHud();

  ytBridge.saveProgress(saveData);
  ytBridge.submitScore(saveData);

  clearPendingModalTimer();
  const shotsUsed = sim.shotsFired;
  modalTimerId = setTimeout(() => {
    showVictoryModalWithStars(stars, shotsUsed, coinsEarned);
  }, 600);
}

function onStageFailed() {
  soundFX.playFail();
  clearPendingModalTimer();
  modalTimerId = setTimeout(() => {
    const titleEl = document.getElementById('fail-title');
    const reasonEl = document.getElementById('fail-reason');
    if (sim.status === 'failed_vip') {
      titleEl.textContent = 'OOPS! VIP HIT!';
      reasonEl.textContent = 'Keep the VIP civilian safe from bullets & explosions!';
    } else {
      titleEl.textContent = 'OUT OF AMMO!';
      reasonEl.textContent = 'Use Retry With 1-Shot Hint below to see the winning angle!';
    }
    if (!isOverlayMenuOpen()) {
      modalFail.classList.remove('hidden');
    }
  }, 420);
}

// ============================================================================
// STAGES & ARMORY MODAL RENDERING (100% CRISP VECTOR SVGs)
// ============================================================================
function openStagesModal() {
  soundFX.playUiTap();
  closeAnyOpenModal();
  pushModalHistoryGuard();
  const totalStarsEl = document.getElementById('stages-star-total');
  totalStarsEl.innerHTML = `<svg class="mini-star-svg" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 7 L64 34 L93 38 L72 59 L77 89 L50 75 L23 89 L28 59 L7 38 L36 34 Z" fill="#FFD426"/></svg><span>${computeTotalStars(saveData)} / 150</span>`;
  renderWorldTabsAndGrid();
  modalStages.classList.remove('hidden');
}

function renderWorldTabsAndGrid() {
  const tabsEl = document.getElementById('world-tabs');
  const gridEl = document.getElementById('stages-grid');
  tabsEl.innerHTML = '';
  gridEl.innerHTML = '';

  const worldLabels = ['ROOFTOP', 'CANYON', 'HARBOR', 'VAULT'];
  WORLDS.forEach((w, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'world-tab-btn' + (w.id === selectedWorldTab ? ' active' : '');
    btn.textContent = `${worldLabels[idx]} ${w.range[0]}-${w.range[1]}`;
    btn.addEventListener('click', () => {
      soundFX.playUiTap();
      selectedWorldTab = w.id;
      renderWorldTabsAndGrid();
    });
    tabsEl.appendChild(btn);
  });

  const worldObj = WORLDS.find((w) => w.id === selectedWorldTab) || WORLDS[0];
  for (let id = worldObj.range[0]; id <= worldObj.range[1]; id++) {
    const unlocked = id <= saveData.unlockedLevel;
    const stars = saveData.levelStars[String(id)] || 0;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className =
      'stage-cell' +
      (!unlocked ? ' locked' : '') +
      (!currentLevelDef.isDaily && currentLevelDef.id === id ? ' current' : '');

    cell.innerHTML = unlocked
      ? `<span class="stage-num">${id}</span>${renderMiniStarsHTML(stars)}`
      : `${SVG_ICONS.lock}<span class="stage-num" style="font-size:12px;color:#64748B;">${id}</span>`;

    if (unlocked) {
      cell.addEventListener('click', () => {
        soundFX.playUiTap();
        loadCampaignStage(id, false);
      });
    }
    gridEl.appendChild(cell);
  }
}

function openArmoryModal() {
  soundFX.playUiTap();
  closeAnyOpenModal();
  pushModalHistoryGuard();
  renderArmoryGrid();
  modalArmory.classList.remove('hidden');
}

function renderArmoryGrid() {
  document.getElementById('armory-coins').innerHTML = `${SVG_ICONS.coin}<span>${saveData.coins}</span>`;
  const grid = document.getElementById('armory-grid');
  grid.innerHTML = '';

  for (const sk of HERO_SKINS) {
    const isUnlocked = saveData.unlockedSkins.includes(sk.id);
    const isEquipped = saveData.selectedSkin === sk.id;

    const card = document.createElement('div');
    card.className = 'skin-card';
    card.innerHTML = `
      ${renderAgentAvatarSVG(sk)}
      <div class="skin-name">${sk.name}</div>
    `;

    const btn = document.createElement('button');
    btn.type = 'button';
    if (isEquipped) {
      btn.className = 'skin-btn equipped';
      btn.textContent = 'EQUIPPED';
    } else if (isUnlocked) {
      btn.className = 'skin-btn';
      btn.textContent = 'EQUIP';
      btn.addEventListener('click', () => {
        soundFX.playUiTap();
        saveData.selectedSkin = sk.id;
        uiState.skinId = sk.id;
        ytBridge.saveProgress(saveData);
        renderArmoryGrid();
      });
    } else {
      btn.className = 'skin-btn locked-cost';
      btn.innerHTML = `<span>UNLOCK</span>${SVG_ICONS.coin}<span>${sk.cost}</span>`;
      btn.addEventListener('click', () => {
        if (saveData.coins >= sk.cost) {
          soundFX.playVictory(2);
          saveData.coins -= sk.cost;
          saveData.unlockedSkins.push(sk.id);
          saveData.selectedSkin = sk.id;
          uiState.skinId = sk.id;
          syncHud();
          ytBridge.saveProgress(saveData);
          renderArmoryGrid();
        } else {
          soundFX.playFail();
        }
      });
    }

    card.appendChild(btn);
    grid.appendChild(card);
  }
}

function openSettingsModal() {
  soundFX.playUiTap();
  closeAnyOpenModal();
  pushModalHistoryGuard();
  toggleSound.checked = Boolean(saveData.settings.sound);
  if (toggleBgm) toggleBgm.checked = soundFX.bgmEnabled !== false;
  toggleHaptics.checked = Boolean(saveData.settings.haptics);
  modalSettings.classList.remove('hidden');
}

// ============================================================================
// UNIVERSAL POINTER (TOUCH / MOUSE) & KEYBOARD CONTROLS
// ============================================================================
function bindInputs() {
  const unlockAudioOnGesture = () => {
    if (soundFX.isEffectiveAudioOn() && (!soundFX.ctx || soundFX.ctx.state !== 'running')) {
      soundFX.unlock();
    }
  };
  for (const evtName of ['pointerup', 'touchend', 'mouseup', 'click', 'keydown', 'pointerdown']) {
    window.addEventListener(evtName, unlockAudioOnGesture, { capture: true, passive: true });
  }

  canvas.addEventListener('pointerdown', (e) => {
    soundFX.unlock();
    if (isSystemPaused || isAnyModalOpen()) return;
    if (sim.status !== 'playing' || sim.ammoLeft <= 0) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;

    // Ignore accidental touches on empty space inside top/bottom HUD bar
    if (e.pointerType === 'touch') {
      const topEl = document.getElementById('top-hud');
      const botEl = document.getElementById('bottom-hud');
      const topBottom = topEl ? topEl.getBoundingClientRect().bottom : 0;
      const botTop = botEl ? botEl.getBoundingClientRect().top : window.innerHeight;
      if (e.clientY < topBottom || e.clientY > botTop) return;
    }

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    activePointerId = e.pointerId;
    activePointerType = e.pointerType || 'mouse';
    uiState.isAiming = true;
    uiState.aimCancelled = false;
    lastTickAngle = sim.hero.aimAngle;

    if (activePointerType === 'touch') {
      // Preserve current/previous aim angle on touch-down; relative drag anywhere adjusts it
      targetAimAngle = sim.hero.aimAngle;
      touchDownClient = { x: e.clientX, y: e.clientY };
      lastTouchClient = { x: e.clientX, y: e.clientY };
      maxTouchDragPx = 0;
      aimSamples = [{ t: performance.now(), angle: targetAimAngle }];
    } else {
      updateAimFromClientPoint(e.clientX, e.clientY, false);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (isSystemPaused || isAnyModalOpen()) return;
    if (uiState.isAiming) {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      if (activePointerType === 'touch') {
        updateRelativeTouchAim(e.clientX, e.clientY);
      } else {
        updateAimFromClientPoint(e.clientX, e.clientY, true);
      }
    } else if (e.pointerType === 'mouse' && sim.status === 'playing' && !sim.isActionInFlight()) {
      updateAimFromClientPoint(e.clientX, e.clientY, false);
    }
  });

  const finishPointerAim = (e) => {
    soundFX.unlock();
    if (!uiState.isAiming) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {}
    const wasCancelled = uiState.aimCancelled;
    const wasTouch = activePointerType === 'touch';
    const stabilizedAngle = getStabilizedReleaseAngle();

    uiState.isAiming = false;
    uiState.aimCancelled = false;
    activePointerId = null;
    lastTouchClient = null;
    touchDownClient = null;

    if (!wasCancelled && e.type !== 'pointercancel') {
      if (wasTouch) {
        sim.hero.aimAngle = stabilizedAngle;
        updateHeroFacingWithHysteresis(stabilizedAngle);
      }
      fireCurrentAim();
    }
    aimSamples = [];
  };

  canvas.addEventListener('pointerup', finishPointerAim);
  canvas.addEventListener('pointercancel', finishPointerAim);

  // Top & Bottom HUD Buttons
  btnHint.addEventListener('click', () => {
    soundFX.unlock();
    toggleHint();
  });
  btnRetry.addEventListener('click', () => {
    soundFX.unlock();
    retryCurrentStage(false);
  });
  btnStages.addEventListener('click', () => {
    soundFX.unlock();
    openStagesModal();
  });
  btnArmory.addEventListener('click', () => {
    soundFX.unlock();
    openArmoryModal();
  });
  btnSettings.addEventListener('click', () => {
    soundFX.unlock();
    openSettingsModal();
  });
  btnDaily.addEventListener('click', () => {
    soundFX.unlock();
    soundFX.playUiTap();
    loadDailyChallenge(getTodayDateStr(), false);
  });

  if (btnSoundQuick) {
    btnSoundQuick.addEventListener('click', () => {
      saveData.settings.sound = !saveData.settings.sound;
      toggleSound.checked = saveData.settings.sound;
      soundFX.setUserSoundEnabled(saveData.settings.sound);
      syncHud();
      if (saveData.settings.sound) {
        soundFX.unlock();
        soundFX.playUiTap();
      }
      ytBridge.saveProgress(saveData);
    });
  }

  // Modal Action Buttons
  document.getElementById('btn-next-stage').addEventListener('click', () => {
    soundFX.playUiTap();
    if (currentLevelDef.isDaily) {
      loadCampaignStage(saveData.unlockedLevel, false);
    } else if (currentLevelDef.id < CAMPAIGN_LEVELS.length) {
      loadCampaignStage(currentLevelDef.id + 1, false);
    } else {
      loadDailyChallenge(getTodayDateStr(), false);
    }
  });

  document.getElementById('btn-victory-replay').addEventListener('click', () => retryCurrentStage(false));
  document.getElementById('btn-victory-stages').addEventListener('click', openStagesModal);
  document.getElementById('btn-fail-retry').addEventListener('click', () => retryCurrentStage(false));
  document.getElementById('btn-fail-hint').addEventListener('click', () => retryCurrentStage(true));
  document.getElementById('btn-modal-daily').addEventListener('click', () => {
    soundFX.playUiTap();
    loadDailyChallenge(getTodayDateStr(), false);
  });

  for (const closeBtn of document.querySelectorAll('[data-close-modal]')) {
    closeBtn.addEventListener('click', () => {
      soundFX.playUiTap();
      closeOverlayMenuModals(false);
    });
  }

  // Allow tapping outside modal card on Stages / Armory / Options backdrop to close cleanly
  for (const overlayModal of [modalStages, modalArmory, modalSettings]) {
    if (!overlayModal) continue;
    overlayModal.addEventListener('click', (e) => {
      if (e.target === overlayModal) {
        soundFX.playUiTap();
        closeOverlayMenuModals(false);
      }
    });
  }

  // Mobile/Browser hardware Back button closes open menu modal instead of navigating to about:blank!
  window.addEventListener('popstate', () => {
    if (ignoringProgrammaticPopState) {
      ignoringProgrammaticPopState = false;
      return;
    }
    if (isOverlayMenuOpen()) {
      closeOverlayMenuModals(true);
    } else {
      hasModalHistoryEntry = false;
      resizeCanvas();
    }
  });

  // 2D GPU Canvas Context Loss / Restore Resilience + BFCache pageshow repaint
  canvas.addEventListener('contextlost', (e) => {
    e.preventDefault();
  });
  canvas.addEventListener('contextrestored', () => {
    resizeCanvas();
    if (sim) renderer.render(sim, uiState);
  });
  window.addEventListener('pageshow', () => {
    resizeCanvas();
    if (sim) renderer.render(sim, uiState);
  });
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => resizeCanvas());
    ro.observe(document.getElementById('app-root') || document.body);
  }

  // Settings Toggles
  toggleSound.addEventListener('change', () => {
    saveData.settings.sound = Boolean(toggleSound.checked);
    soundFX.setUserSoundEnabled(saveData.settings.sound);
    syncHud();
    if (saveData.settings.sound) {
      soundFX.unlock();
      soundFX.playUiTap();
    }
    ytBridge.saveProgress(saveData);
  });

  if (toggleBgm) {
    toggleBgm.addEventListener('change', () => {
      if (typeof soundFX.setBgmEnabled === 'function') {
        soundFX.setBgmEnabled(Boolean(toggleBgm.checked));
      }
      soundFX.playUiTap();
    });
  }

  toggleHaptics.addEventListener('change', () => {
    saveData.settings.haptics = Boolean(toggleHaptics.checked);
    soundFX.setHapticsEnabled(saveData.settings.haptics);
    soundFX.vibrate(15);
    ytBridge.saveProgress(saveData);
  });

  // Universal Keyboard Accessibility (Arrows, Space/Enter, H, R, Escape without preventDefault!)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeOverlayMenuModals(false);
      return;
    }

    if (isSystemPaused || isAnyModalOpen()) return;

    const step = e.shiftKey ? 0.012 : 0.045;
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      sim.hero.aimAngle -= step;
      targetAimAngle = sim.hero.aimAngle;
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      sim.hero.aimAngle += step;
      targetAimAngle = sim.hero.aimAngle;
    } else if (e.key === ' ') {
      e.preventDefault();
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      soundFX.unlock();
      fireCurrentAim();
    } else if (e.key === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      e.preventDefault();
      soundFX.unlock();
      fireCurrentAim();
    } else if (e.key === 'h' || e.key === 'H') {
      toggleHint();
    } else if (e.key === 'r' || e.key === 'R') {
      retryCurrentStage(false);
    }
  });

  window.addEventListener('resize', resizeCanvas);
}

// ============================================================================
// MAIN 60-FPS RENDER & PHYSICS LOOP + YOUTUBE PLAYABLES SDK BOOTSTRAP
// ============================================================================
function animationLoop(now) {
  requestAnimationFrame(animationLoop);

  // Auto-sync canvas dimensions if viewport changed during tab/modal/webview return
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
  if (
    w >= 40 &&
    h >= 40 &&
    (Math.abs(renderer.cssW - w) > 1 || Math.abs(renderer.cssH - h) > 1 || Math.abs(renderer.dpr - dpr) > 0.01)
  ) {
    resizeCanvas();
  }

  if (isSystemPaused) {
    lastFrameTime = now;
    // Halt per-frame rendering & physics completely while paused (YT Playables Rejection Reason #6 compliance)
    return;
  }

  const dt = Math.min(0.035, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  if (uiState.isAiming && activePointerType === 'touch' && !uiState.aimCancelled) {
    const diff = normalizeAngleDiff(targetAimAngle, sim.hero.aimAngle);
    if (Math.abs(diff) > 0.0008) {
      const alpha = 1 - Math.exp(-40 * dt);
      sim.hero.aimAngle = normalizeAngle(sim.hero.aimAngle + diff * alpha);
      updateHeroFacingWithHysteresis(sim.hero.aimAngle);
    }
  }

  sim.update(dt);
  processSimAudioAndOutcomeEvents();
  renderer.render(sim, uiState);
}

async function bootGame() {
  mountStaticVectorIcons();

  ytBridge.initSystemListeners({
    onPause: () => {
      isSystemPaused = true;
      soundFX.setPaused(true);
      ytBridge.saveProgress(saveData);
    },
    onResume: () => {
      isSystemPaused = false;
      lastFrameTime = performance.now();
      soundFX.setPaused(false);
      resizeCanvas();
      if (sim) renderer.render(sim, uiState);
    },
    onAudioChange: (enabled) => {
      soundFX.setYtAudioEnabled(enabled);
      syncHud();
    },
  });

  // 1. Paint crisp first frame immediately -> notifyFirstFrameReady()
  resizeCanvas();
  sim.update(0.016);
  renderer.render(sim, uiState);
  ytBridge.notifyFirstFrameReady();

  // 2. Load Cloud Save BEFORE allowing any saveData() writes
  saveData = await ytBridge.loadSave();
  soundFX.setYtAudioEnabled(ytBridge.ytAudioEnabled);
  soundFX.setUserSoundEnabled(saveData.settings.sound);
  soundFX.setHapticsEnabled(saveData.settings.haptics);

  loadCampaignStage(saveData.unlockedLevel || 1, false);
  resizeCanvas();

  // 3. Bind controls, start loop, and fire gameReady()
  bindInputs();
  lastFrameTime = performance.now();
  requestAnimationFrame(animationLoop);
  ytBridge.notifyGameReady();
}

// Expose deterministic QA & Proof hooks
window.__TRIGGER_QA__ = {
  getState: () => ({
    stageId: currentLevelDef.id,
    isDaily: Boolean(currentLevelDef.isDaily),
    weapon: sim.weapon,
    status: sim.status,
    ammoLeft: sim.ammoLeft,
    shotsFired: sim.shotsFired,
    banditsAlive: sim.bandits.filter((b) => b.alive).length,
    hostagesAlive: sim.hostages.filter((h) => h.alive).length,
    hintAngle: currentLevelDef.hintAngle,
    aimAngle: sim.hero.aimAngle,
    coins: saveData.coins,
    unlockedLevel: saveData.unlockedLevel,
    isSystemPaused,
    ytLifecycle: [...ytBridge.lifecycleLog],
    effectiveAudio: soundFX.isEffectiveAudioOn(),
  }),
  loadStage: (id, hint = false) => loadCampaignStage(id, hint),
  loadDaily: (dateStr, hint = false) => loadDailyChallenge(dateStr, hint),
  previewVictoryModal: (stars = 1, shotsUsed = 3, coinsEarned = 25) => {
    closeAnyOpenModal();
    showVictoryModalWithStars(stars, shotsUsed, coinsEarned);
  },
  stageToClient: (sx, sy) => {
    const rect = canvas.getBoundingClientRect();
    const pt = renderer.stageToScreen(sx, sy);
    return { clientX: rect.left + pt.x, clientY: rect.top + pt.y };
  },
  fireAngle: (angle) => {
    sim.hero.aimAngle = angle;
    targetAimAngle = angle;
    return fireCurrentAim();
  },
  fireHint: () => {
    sim.hero.aimAngle = currentLevelDef.hintAngle;
    targetAimAngle = currentLevelDef.hintAngle;
    return fireCurrentAim();
  },
  ytBridge,
  soundFX,
};

bootGame();
