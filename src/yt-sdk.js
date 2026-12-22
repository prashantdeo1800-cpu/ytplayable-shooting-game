// ============================================================================
// TRIGGER BLAST — OFFICIAL YOUTUBE PLAYABLES SDK v1 & ARMORY CLOUD SAVE
// Enforces loadData-before-saveData, firstFrameReady -> gameReady,
// onPause/onResume, isAudioEnabled/onAudioEnabledChange, and sendScore.
// ============================================================================

const LOCAL_STORAGE_KEY = 'trigger_blast_save_v1';
const SAVE_SCHEMA_VERSION = 1;

export function createDefaultSave() {
  return {
    version: SAVE_SCHEMA_VERSION,
    unlockedLevel: 1,
    levelStars: {},     // { "1": 3, "2": 3, ... }
    coins: 100,
    totalShotsFired: 0,
    totalBanditsKO: 0,
    selectedSkin: 'agent_blue',
    unlockedSkins: ['agent_blue'],
    dailyCleared: {},   // { "2026-12-22": 3 }
    settings: {
      sound: true,
      haptics: false,
    },
  };
}

export function sanitizeSaveData(rawObj) {
  const base = createDefaultSave();
  if (!rawObj || typeof rawObj !== 'object') return base;

  const clampInt = (val, min, max, fallback = min) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
  };

  base.unlockedLevel = clampInt(rawObj.unlockedLevel, 1, 50, 1);
  base.coins = clampInt(rawObj.coins, 0, 9999999, 100);
  base.totalShotsFired = clampInt(rawObj.totalShotsFired, 0, 9999999, 0);
  base.totalBanditsKO = clampInt(rawObj.totalBanditsKO, 0, 9999999, 0);

  if (rawObj.levelStars && typeof rawObj.levelStars === 'object') {
    let highestCleared = 0;
    for (const [k, v] of Object.entries(rawObj.levelStars)) {
      const id = Number(k);
      const st = clampInt(v, 0, 3, 0);
      if (Number.isInteger(id) && id >= 1 && id <= 50 && st >= 1) {
        base.levelStars[String(id)] = st;
        highestCleared = Math.max(highestCleared, id);
      }
    }
    base.unlockedLevel = Math.min(50, Math.max(base.unlockedLevel, highestCleared + 1));
  }

  const validSkins = ['agent_blue', 'gold_vip', 'cyber_ninja', 'crimson_commando'];
  if (Array.isArray(rawObj.unlockedSkins)) {
    const clean = rawObj.unlockedSkins.filter((s) => validSkins.includes(s));
    base.unlockedSkins = Array.from(new Set(['agent_blue', ...clean]));
  }
  if (typeof rawObj.selectedSkin === 'string' && base.unlockedSkins.includes(rawObj.selectedSkin)) {
    base.selectedSkin = rawObj.selectedSkin;
  }

  if (rawObj.dailyCleared && typeof rawObj.dailyCleared === 'object') {
    for (const [k, v] of Object.entries(rawObj.dailyCleared).slice(-90)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
        base.dailyCleared[k] = clampInt(v, 1, 3, 3);
      }
    }
  }

  if (rawObj.settings && typeof rawObj.settings === 'object') {
    if (typeof rawObj.settings.sound === 'boolean') base.settings.sound = rawObj.settings.sound;
    if (typeof rawObj.settings.haptics === 'boolean') base.settings.haptics = rawObj.settings.haptics;
  }

  return base;
}

export function computeTotalStars(save) {
  let total = 0;
  for (const v of Object.values(save?.levelStars || {})) {
    total += Number(v) || 0;
  }
  total += Object.keys(save?.dailyCleared || {}).length * 3;
  return total;
}

export function computeLeaderboardScore(save) {
  const stars = computeTotalStars(save);
  const kos = Math.min(50000, Number(save?.totalBanditsKO) || 0);
  return Math.max(0, Math.floor(stars * 150 + kos * 10));
}

class YouTubePlayablesBridge {
  constructor() {
    this.firstFrameSent = false;
    this.gameReadySent = false;
    this.initialLoadFinished = false;
    this.ytAudioEnabled = true;
    this.isPaused = false;
    this._ytHostPaused = false;
    this._visibilityPaused = false;
    this.lastSubmittedScore = -1;
    this.lifecycleLog = [];
    this._callbacks = {
      onPause: null,
      onResume: null,
      onAudioChange: null,
    };
  }

  get inPlayablesEnv() {
    return Boolean(typeof window !== 'undefined' && window.ytgame && window.ytgame.IN_PLAYABLES_ENV);
  }

  get hasYtSdk() {
    return Boolean(typeof window !== 'undefined' && window.ytgame);
  }

  initSystemListeners({ onPause, onResume, onAudioChange } = {}) {
    this._callbacks.onPause = onPause || null;
    this._callbacks.onResume = onResume || null;
    this._callbacks.onAudioChange = onAudioChange || null;

    if (this.hasYtSdk && window.ytgame.system) {
      try {
        if (typeof window.ytgame.system.isAudioEnabled === 'function') {
          const reported = Boolean(window.ytgame.system.isAudioEnabled());
          this.ytAudioEnabled = this.inPlayablesEnv ? reported : true;
          this.lifecycleLog.push('isAudioEnabled:' + reported);
        }
      } catch (e) {
        this.logWarning('isAudioEnabled failed: ' + e.message);
      }

      try {
        if (typeof window.ytgame.system.onAudioEnabledChange === 'function') {
          window.ytgame.system.onAudioEnabledChange((enabled) => {
            const nextState = Boolean(enabled);
            this.lifecycleLog.push('onAudioEnabledChange:' + nextState);
            if (!this.inPlayablesEnv && !nextState) {
              return;
            }
            this.ytAudioEnabled = nextState;
            if (this._callbacks.onAudioChange) this._callbacks.onAudioChange(this.ytAudioEnabled);
          });
        }
      } catch (e) {
        this.logWarning('onAudioEnabledChange failed: ' + e.message);
      }

      try {
        if (typeof window.ytgame.system.onPause === 'function') {
          window.ytgame.system.onPause(() => this._triggerPause('ytgame'));
        }
      } catch (e) {
        this.logWarning('onPause failed: ' + e.message);
      }

      try {
        if (typeof window.ytgame.system.onResume === 'function') {
          window.ytgame.system.onResume(() => this._triggerResume('ytgame'));
        }
      } catch (e) {
        this.logWarning('onResume failed: ' + e.message);
      }
    }

    // Per official YT Playables rules (and playables.in Rejection Reason #6):
    // Inside YouTube Playables (inPlayablesEnv === true), rely strictly on ytgame.system.onPause/onResume.
    // Outside YouTube (standalone mobile/GitHub Pages web testing), handle visibility/bfcache/focus cleanly.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (this.inPlayablesEnv) return;
        if (document.hidden) {
          this._triggerPause('visibility');
        } else {
          this._triggerResume('visibility');
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', () => {
        if (this.inPlayablesEnv) return;
        if (typeof document === 'undefined' || !document.hidden) {
          this._triggerResume('visibility');
        }
      });
      window.addEventListener('focus', () => {
        if (this.inPlayablesEnv) return;
        if (typeof document === 'undefined' || !document.hidden) {
          this._triggerResume('visibility');
        }
      });
    }
  }

  _triggerPause(source = 'ytgame') {
    if (source === 'visibility') {
      this._visibilityPaused = true;
    } else {
      this._ytHostPaused = true;
    }
    if (this.isPaused) return;
    this.isPaused = true;
    this.lifecycleLog.push(`pause:${source}`);
    if (this._callbacks.onPause) this._callbacks.onPause();
  }

  _triggerResume(source = 'ytgame') {
    if (source === 'visibility') {
      this._visibilityPaused = false;
    } else {
      this._ytHostPaused = false;
      this._visibilityPaused = false;
    }
    if (this._ytHostPaused || this._visibilityPaused) return;
    if (!this.isPaused) return;
    this.isPaused = false;
    this.lifecycleLog.push(`resume:${source}`);
    if (this._callbacks.onResume) this._callbacks.onResume();
  }

  notifyFirstFrameReady() {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    this.lifecycleLog.push('firstFrameReady');
    if (this.hasYtSdk && window.ytgame.game && typeof window.ytgame.game.firstFrameReady === 'function') {
      try {
        window.ytgame.game.firstFrameReady();
      } catch (e) {
        this.logWarning('firstFrameReady error: ' + e.message);
      }
    }
  }

  notifyGameReady() {
    if (this.gameReadySent) return;
    if (!this.firstFrameSent) this.notifyFirstFrameReady();
    this.gameReadySent = true;
    this.lifecycleLog.push('gameReady');
    if (this.hasYtSdk && window.ytgame.game && typeof window.ytgame.game.gameReady === 'function') {
      try {
        window.ytgame.game.gameReady();
      } catch (e) {
        this.logWarning('gameReady error: ' + e.message);
      }
    }
  }

  async loadSave() {
    let parsed = null;
    if (this.hasYtSdk && window.ytgame.game && typeof window.ytgame.game.loadData === 'function') {
      try {
        const raw = await window.ytgame.game.loadData();
        if (typeof raw === 'string' && raw.trim().length > 0) {
          parsed = JSON.parse(raw);
        }
      } catch (e) {
        this.logWarning('Cloud loadData parse fallback: ' + e.message);
      }
    }

    if (!parsed && !this.inPlayablesEnv && typeof window !== 'undefined') {
      try {
        const localRaw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
        if (localRaw) parsed = JSON.parse(localRaw);
      } catch {}
    }

    this.initialLoadFinished = true;
    this.lifecycleLog.push('loadDataComplete');
    return sanitizeSaveData(parsed);
  }

  async saveProgress(saveObj) {
    if (!this.initialLoadFinished) return false;
    const clean = sanitizeSaveData(saveObj);
    const serialized = JSON.stringify(clean);
    if (serialized.length > 250000) return false;

    if (this.hasYtSdk && window.ytgame.game && typeof window.ytgame.game.saveData === 'function') {
      try {
        await window.ytgame.game.saveData(serialized);
        this.lifecycleLog.push('saveData');
      } catch (e) {
        this.logWarning('saveData error: ' + e.message);
      }
    }

    if (!this.inPlayablesEnv && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
      } catch {}
    }
    return true;
  }

  async submitScore(saveObj) {
    const score = computeLeaderboardScore(saveObj);
    if (score <= 0 || score === this.lastSubmittedScore) return score;
    this.lastSubmittedScore = score;

    if (this.hasYtSdk && window.ytgame.engagement && typeof window.ytgame.engagement.sendScore === 'function') {
      try {
        await window.ytgame.engagement.sendScore({ value: score });
        this.lifecycleLog.push('sendScore:' + score);
      } catch (e) {
        this.logWarning('sendScore error: ' + e.message);
      }
    }
    return score;
  }

  logWarning(msg) {
    if (this.hasYtSdk && window.ytgame.health && typeof window.ytgame.health.logWarning === 'function') {
      try {
        window.ytgame.health.logWarning(String(msg));
      } catch {}
    }
  }
}

export const ytBridge = new YouTubePlayablesBridge();
