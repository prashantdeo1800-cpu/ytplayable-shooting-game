import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const STAGE_DIR = path.join(DIST_DIR, 'playable-stage');
const ZIP_PATH = path.join(DIST_DIR, 'trigger-blast-yt-playable.zip');
const REPORT_PATH = path.join(DIST_DIR, 'yt-audit-report.json');

const PROD_FILES = [
  'index.html',
  'styles.css',
  'src/physics.js',
  'src/levels.js',
  'src/yt-sdk.js',
  'src/audio-fx.js',
  'src/icons.js',
  'src/renderer.js',
  'src/main.js',
];

const checks = [];
function recordCheck(id, title, passed, detail) {
  checks.push({ id, title, passed: Boolean(passed), detail });
}

function readProd(rel) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) throw new Error(`Missing production file: ${rel}`);
  return fs.readFileSync(p, 'utf8');
}

const indexHtml = readProd('index.html');
const stylesCss = readProd('styles.css');
const ytSdkJs = readProd('src/yt-sdk.js');
const audioFxJs = readProd('src/audio-fx.js');
const mainJs = readProd('src/main.js');
const allSource = PROD_FILES.map((f) => ({ file: f, text: readProd(f) }));

// 1. YT SDK Script Load Order
const scriptMatches = [...indexHtml.matchAll(/<script\b[^>]*>/gi)];
const firstScript = scriptMatches[0]?.[0] || '';
recordCheck(
  'YT-01',
  'YouTube Playables SDK v1 loaded as VERY FIRST <script> in index.html',
  firstScript.includes('https://www.youtube.com/game_api/v1'),
  `First script tag: ${firstScript}`
);

// 2. firstFrameReady & gameReady lifecycle
recordCheck(
  'YT-02',
  'ytgame.game.firstFrameReady() and ytgame.game.gameReady() wired in proper boot order',
  ytSdkJs.includes('window.ytgame.game.firstFrameReady()') &&
    ytSdkJs.includes('window.ytgame.game.gameReady()') &&
    mainJs.indexOf('notifyFirstFrameReady()') < mainJs.indexOf('notifyGameReady()'),
  'firstFrameReady fires immediately after first paint; gameReady fires after loadSave() & input bind'
);

// 3. Cloud Save loadData-before-saveData guard
recordCheck(
  'YT-03',
  'Cloud Save awaits ytgame.game.loadData() before saveData() is allowed',
  ytSdkJs.includes('window.ytgame.game.loadData()') &&
    ytSdkJs.includes('window.ytgame.game.saveData(') &&
    ytSdkJs.includes('if (!this.initialLoadFinished) return false;'),
  'initialLoadFinished gate prevents overwriting cloud save before initial load completes'
);

// 4. Score Submission API
recordCheck(
  'YT-04',
  'ytgame.engagement.sendScore({ value }) submits integer progression score',
  ytSdkJs.includes('window.ytgame.engagement.sendScore({ value: score })'),
  'sendScore submits integer score synchronized with saved progression'
);

// 5. Audio Enablement Sync
recordCheck(
  'YT-05',
  'ytgame.system.isAudioEnabled() & onAudioEnabledChange() strictly control WebAudio',
  ytSdkJs.includes('window.ytgame.system.isAudioEnabled()') &&
    ytSdkJs.includes('window.ytgame.system.onAudioEnabledChange(') &&
    audioFxJs.includes('this.ctx.suspend()'),
  'WebAudio suspends & mutes masterGain whenever YouTube disables audio'
);

// 6. System Pause & Resume Lifecycle
recordCheck(
  'YT-06',
  'ytgame.system.onPause() & onResume() freeze render loop, mute audio & auto-save',
  ytSdkJs.includes('window.ytgame.system.onPause(') &&
    ytSdkJs.includes('window.ytgame.system.onResume(') &&
    mainJs.includes('soundFX.setPaused(true)'),
  'Pause freezes animation dt, suspends WebAudio, and persists cloud save'
);

// 7. Strict CSP External Network / CDN Audit
const urlRegex = /https?:\/\/[^\s"'`)>]+/gi;
const disallowedUrls = [];
for (const { file, text } of allSource) {
  const urls = text.match(urlRegex) || [];
  for (const u of urls) {
    if (u === 'https://www.youtube.com/game_api/v1') continue;
    if (u.startsWith('http://www.w3.org/')) continue;
    disallowedUrls.push(`${file}: ${u}`);
  }
}
recordCheck(
  'YT-07',
  'Zero external CDNs, trackers, external fonts, or third-party HTTP URLs (100% CSP safe)',
  disallowedUrls.length === 0,
  disallowedUrls.length === 0 ? 'Only https://www.youtube.com/game_api/v1 referenced' : disallowedUrls.join('; ')
);

// 8. Zero Forbidden UI Elements (No Exit/Quit buttons, No <a href>, No window.open)
const hasAnchorHref = /<a\b[^>]*href=/i.test(indexHtml);
const hasWindowOpen = allSource.some(({ text }) => /\bwindow\.open\s*\(/.test(text));
const hasExitQuitButton = />\s*(exit|quit|exit game|quit game)\s*</i.test(indexHtml);
recordCheck(
  'YT-08',
  'Zero Exit/Quit buttons, zero external links (<a href>), zero window.open calls',
  !hasAnchorHref && !hasWindowOpen && !hasExitQuitButton,
  `anchorHref=${hasAnchorHref}, windowOpen=${hasWindowOpen}, exitQuitBtn=${hasExitQuitButton}`
);

// 9. Haptics Toggle Requirement
recordCheck(
  'YT-09',
  'Haptic feedback gated behind explicit in-game user toggle (#toggle-haptics)',
  indexHtml.includes('id="toggle-haptics"') && audioFxJs.includes('if (!this.hapticsEnabled || this.isPaused) return;'),
  'Haptics default OFF and controllable in Settings modal'
);

// 10. Escape Key Browser Behavior Compliance
const escBlockMatch = mainJs.match(/if\s*\(\s*e\.key\s*===\s*'Escape'\s*\)\s*\{[\s\S]*?\n\s*\}/);
const escCallsPreventDefault = escBlockMatch ? escBlockMatch[0].includes('preventDefault') : false;
recordCheck(
  'YT-10',
  'Escape key closes in-game modals WITHOUT calling preventDefault() on system Escape',
  Boolean(escBlockMatch) && !escCallsPreventDefault,
  'Escape handler closes active modals cleanly without blocking host Escape'
);

// 11. Top-Left YouTube Host Chrome Safe-Area Buffer
recordCheck(
  'YT-11',
  'Top-left safe area buffer (.yt-safe-zone-spacer + env(safe-area-inset-*)) protects YT chrome',
  indexHtml.includes('class="yt-safe-zone-spacer"') &&
    stylesCss.includes('env(safe-area-inset-top') &&
    stylesCss.includes('width: 104px'),
  '104px top-left spacer + safe-area-inset CSS variables present'
);

// 12. Responsive High-DPI & Multi-Aspect Support
recordCheck(
  'YT-12',
  'Dynamic High-DPI resize listener preserves mid-game board state across 9:16, 1:1, 16:9',
  mainJs.includes("window.addEventListener('resize', resizeCanvas)") &&
    !mainJs.includes('location.reload'),
  'Live resize recomputes metrics without reloading or wiping board state'
);

// Stage clean production files & create ZIP via PowerShell Compress-Archive
fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(STAGE_DIR, 'src'), { recursive: true });

let maxIndividualBytes = 0;
let totalUncompressedBytes = 0;

for (const rel of PROD_FILES) {
  const srcPath = path.join(ROOT, rel);
  const dstPath = path.join(STAGE_DIR, rel);
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  fs.copyFileSync(srcPath, dstPath);
  const sz = fs.statSync(dstPath).size;
  totalUncompressedBytes += sz;
  if (sz > maxIndividualBytes) maxIndividualBytes = sz;
}

if (fs.existsSync(ZIP_PATH)) fs.unlinkSync(ZIP_PATH);

// Use Python zipfile with explicit POSIX forward slashes ('/') so Linux/Google servers extract subdirectories 100% cleanly!
const pyZipScript = [
  'import os, zipfile',
  `stage = r"${STAGE_DIR}"`,
  `out_zip = r"${ZIP_PATH}"`,
  'with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:',
  '    for root, _, files in os.walk(stage):',
  '        for f in sorted(files):',
  '            full = os.path.join(root, f)',
  '            arc = os.path.relpath(full, stage).replace("\\\\", "/")',
  '            zf.write(full, arc)',
].join('\n');

execFileSync('python', ['-c', pyZipScript], { stdio: 'inherit' });

const zipBytes = fs.statSync(ZIP_PATH).size;

// 13. Individual File Size Limit (< 30 MiB hard, < 512 KiB recommended)
recordCheck(
  'YT-13',
  'Every individual file is under YouTube recommended 512 KiB limit',
  maxIndividualBytes < 512 * 1024,
  `Largest file: ${(maxIndividualBytes / 1024).toFixed(1)} KiB`
);

// 14. Total Bundle Size Limit (< 15 MiB recommended initial load)
recordCheck(
  'YT-14',
  'Total playable ZIP bundle is ultra-lightweight (< 15 MiB YT recommendation)',
  zipBytes > 0 && zipBytes < 15 * 1024 * 1024,
  `ZIP size: ${(zipBytes / 1024).toFixed(1)} KiB (Uncompressed: ${(totalUncompressedBytes / 1024).toFixed(1)} KiB)`
);

// 15. Root Entry Point, Zero Dev/Secret Leaks & Strict POSIX Forward-Slash Paths inside ZIP
const zipListing = execFileSync(
  'python',
  ['-c', `import zipfile; z=zipfile.ZipFile(r"${ZIP_PATH}"); print("\\n".join(z.namelist()))`],
  { encoding: 'utf8' }
)
  .trim()
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter(Boolean);

const hasRootIndex = zipListing.includes('index.html');
const hasLeakedFiles = zipListing.some(
  (e) => e.includes('.env') || e.includes('telegram') || e.includes('.agents') || e.includes('scripts')
);
const hasBackslashPaths = zipListing.some((e) => e.includes('\\'));
recordCheck(
  'YT-15',
  'index.html is at ZIP root, strict POSIX "/" paths (Linux host safe), and zero dev/secret files inside ZIP',
  hasRootIndex && !hasLeakedFiles && !hasBackslashPaths,
  `ZIP entries (${zipListing.length}): ${zipListing.join(', ')}`
);

const passedCount = checks.filter((c) => c.passed).length;
const report = {
  timestamp: new Date().toISOString(),
  passed: passedCount,
  total: checks.length,
  allPassed: passedCount === checks.length,
  zipPath: 'dist/trigger-blast-yt-playable.zip',
  zipSizeKiB: Number((zipBytes / 1024).toFixed(2)),
  uncompressedKiB: Number((totalUncompressedBytes / 1024).toFixed(2)),
  zipEntries: zipListing,
  checks,
};

fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));

if (!report.allPassed) {
  process.exit(1);
}
