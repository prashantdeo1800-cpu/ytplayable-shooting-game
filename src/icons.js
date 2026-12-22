// ============================================================================
// TRIGGER BLAST — CRISP PLAY-STORE 3D VECTOR SVG STARS & GAME ICON KIT
// 100% Self-Contained Inline SVGs — Eliminates ugly mismatched OS text emojis!
// ============================================================================

// Plump rounded 5-point star path (100x100 viewBox, symmetrical cartoon proportions)
const STAR_PATH =
  'M50 7 C53.5 7 56.2 9.2 58 13 L66.8 31.2 L86.8 34 C91 34.6 93.5 37.2 93.5 40.8 C93.5 43.5 92 46 89.2 48.6 L74.6 62.6 L78.2 82.5 C79 86.8 77.2 90 73.8 91.5 C71 92.8 68 92.2 64.6 90.4 L50 80.8 L35.4 90.4 C32 92.2 29 92.8 26.2 91.5 C22.8 90 21 86.8 21.8 82.5 L25.4 62.6 L10.8 48.6 C8 46 6.5 43.5 6.5 40.8 C6.5 37.2 9 34.6 13.2 34 L33.2 31.2 L42 13 C43.8 9.2 46.5 7 50 7 Z';

function buildSingleBigStarSVG(earned, uid) {
  if (earned) {
    return `
      <svg class="victory-star-svg earned" viewBox="0 0 100 106" aria-hidden="true">
        <defs>
          <linearGradient id="goldGrad_${uid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FFF9C4"/>
            <stop offset="38%" stop-color="#FFD426"/>
            <stop offset="100%" stop-color="#F59E0B"/>
          </linearGradient>
        </defs>
        <!-- 3D Dark Cartoon Drop Base -->
        <g transform="translate(0, 6)">
          <path d="${STAR_PATH}" fill="#0F172A" stroke="#0F172A" stroke-width="6" stroke-linejoin="round"/>
        </g>
        <!-- Warm Amber Lower Bevel Lip -->
        <g transform="translate(0, 3)">
          <path d="${STAR_PATH}" fill="#B45309"/>
        </g>
        <!-- Glossy Gold Star Body -->
        <path d="${STAR_PATH}" fill="url(#goldGrad_${uid})" stroke="#0F172A" stroke-width="5.5" stroke-linejoin="round"/>
        <!-- Upper Facet Specular Highlight -->
        <path d="M50 13 L58.5 31 L77 33.8 L63 45.5 L50 38 L37 45.5 L23 33.8 L41.5 31 Z" fill="rgba(255,255,255,0.46)"/>
        <!-- Top-Left Cartoon Shine Dot -->
        <ellipse cx="42" cy="24" rx="4.5" ry="7.5" transform="rotate(-22 42 24)" fill="#FFFFFF" opacity="0.88"/>
        <!-- Corner Sparkle Twinkle -->
        <path d="M85 12 L87 18 L93 20 L87 22 L85 28 L83 22 L77 20 L83 18 Z" fill="#FFFBEB" stroke="#0F172A" stroke-width="1.5"/>
      </svg>
    `;
  }

  // Sculpted Recessed Slate-Silver Star Socket (Zero jagged double-lines!)
  return `
    <svg class="victory-star-svg empty" viewBox="0 0 100 106" aria-hidden="true">
      <defs>
        <linearGradient id="slateGrad_${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#94A3B8"/>
          <stop offset="100%" stop-color="#CBD5E1"/>
        </linearGradient>
      </defs>
      <g transform="translate(0, 5)">
        <path d="${STAR_PATH}" fill="#0F172A" opacity="0.22"/>
      </g>
      <path d="${STAR_PATH}" fill="url(#slateGrad_${uid})" stroke="#1E293B" stroke-width="5.5" stroke-linejoin="round"/>
      <path d="${STAR_PATH}" transform="translate(5, 5) scale(0.9)" fill="none" stroke="rgba(15,23,42,0.18)" stroke-width="4" stroke-linejoin="round"/>
    </svg>
  `;
}

/**
 * Renders the 3-Star Victory Trio in a heroic arcade arch with sequential pop classes!
 */
export function renderVictoryStarsHTML(starsEarned = 3) {
  const count = Math.max(0, Math.min(3, Number(starsEarned) || 0));
  const slots = [1, 2, 3].map((idx) => {
    const isEarned = idx <= count;
    const posClass = idx === 2 ? 'star-center' : idx === 1 ? 'star-left' : 'star-right';
    const stateClass = isEarned ? `is-earned pop-step-${idx}` : 'is-empty';
    return `<div class="victory-star-slot ${posClass} ${stateClass}">${buildSingleBigStarSVG(isEarned, `v${idx}`)}</div>`;
  });
  return `<div class="victory-stars-arch" aria-label="${count} of 3 Stars">${slots.join('')}</div>`;
}

/**
 * Renders crisp 3 mini vector stars for the 50-Stage Mission Select cells!
 */
export function renderMiniStarsHTML(starsEarned = 0) {
  const count = Math.max(0, Math.min(3, Number(starsEarned) || 0));
  let html = '<span class="mini-stars-row">';
  for (let i = 1; i <= 3; i++) {
    const on = i <= count;
    html += `<svg class="mini-star-svg" viewBox="0 0 100 100" aria-hidden="true">
      <path d="${STAR_PATH}" fill="${on ? '#FFD426' : '#CBD5E1'}" stroke="#0F172A" stroke-width="9" stroke-linejoin="round"/>
    </svg>`;
  }
  html += '</span>';
  return html;
}

/**
 * Renders a custom glossy vector Spy Agent avatar for the Agent Skins Armory!
 */
export function renderAgentAvatarSVG(skin) {
  return `
    <svg class="agent-avatar-svg" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="4" y="4" width="56" height="56" rx="16" fill="#E2E8F0" stroke="#0F172A" stroke-width="3.5"/>
      <!-- Shoulders / Tuxedo Suit -->
      <path d="M12 58 C12 44 20 40 32 40 C44 40 52 44 52 58 Z" fill="${skin.suit}" stroke="#0F172A" stroke-width="3.5" stroke-linejoin="round"/>
      <!-- White Shirt V & Tie -->
      <path d="M26 41 L38 41 L32 53 Z" fill="#FFFFFF"/>
      <rect x="30" y="42" width="4" height="11" rx="1.5" fill="${skin.tie}"/>
      <!-- Head -->
      <circle cx="32" cy="27" r="13" fill="#FDBA74" stroke="#0F172A" stroke-width="3.5"/>
      <!-- Slick Spy Hair -->
      <path d="M19 25 C19 15 26 12 34 12 C41 12 46 16 45 25 C41 21 25 21 19 25 Z" fill="#1E293B" stroke="#0F172A" stroke-width="2.5"/>
      <!-- Cool Agent Shades -->
      <rect x="22" y="23" width="21" height="7.5" rx="3" fill="${skin.visor}" stroke="#0F172A" stroke-width="2"/>
      <rect x="24.5" y="24.8" width="6" height="2.2" rx="1" fill="#38BDF8"/>
    </svg>
  `;
}

export const SVG_ICONS = {
  coin: `<svg class="ui-svg-icon coin-svg" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="17.5" r="12.5" fill="#B45309"/>
    <circle cx="16" cy="15.5" r="12.5" fill="#FFD426" stroke="#0F172A" stroke-width="2.8"/>
    <circle cx="16" cy="15.5" r="8.5" fill="none" stroke="#F59E0B" stroke-width="2"/>
    <path d="M16 9.5 L17.8 13.3 L22 13.8 L18.9 16.7 L19.7 20.8 L16 18.8 L12.3 20.8 L13.1 16.7 L10 13.8 L14.2 13.3 Z" fill="#FFFBEB"/>
  </svg>`,

  replay: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M22 14 A8 8 0 1 1 19.5 8.2" fill="none" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M20.5 3.8 L21.8 10.2 L15.4 9.2 Z" fill="#FFFFFF"/>
  </svg>`,

  stages: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <rect x="4" y="4" width="8.5" height="8.5" rx="2.5" fill="#FFFFFF"/>
    <rect x="15.5" y="4" width="8.5" height="8.5" rx="2.5" fill="#FDE047"/>
    <rect x="4" y="15.5" width="8.5" height="8.5" rx="2.5" fill="#FFFFFF"/>
    <rect x="15.5" y="15.5" width="8.5" height="8.5" rx="2.5" fill="#FFFFFF"/>
  </svg>`,

  hint: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="8.5" fill="none" stroke="#0F172A" stroke-width="3"/>
    <circle cx="14" cy="14" r="3.2" fill="#EF4444"/>
    <path d="M14 2 V6 M14 22 V26 M2 14 H6 M22 14 H26" stroke="#0F172A" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  armory: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <rect x="2.5" y="9.5" width="10" height="8.5" rx="3" fill="#0F172A" stroke="#FFFFFF" stroke-width="2"/>
    <rect x="15.5" y="9.5" width="10" height="8.5" rx="3" fill="#0F172A" stroke="#FFFFFF" stroke-width="2"/>
    <path d="M12.5 12.5 H15.5" stroke="#FFFFFF" stroke-width="2.5"/>
    <rect x="4.5" y="11.5" width="4" height="2" rx="1" fill="#38BDF8"/>
    <rect x="17.5" y="11.5" width="4" height="2" rx="1" fill="#38BDF8"/>
  </svg>`,

  settings: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="6.5" fill="none" stroke="#FFFFFF" stroke-width="3.6"/>
    <path d="M14 3 V6.5 M14 21.5 V25 M3 14 H6.5 M21.5 14 H25 M6.2 6.2 L8.7 8.7 M19.3 19.3 L21.8 21.8 M21.8 6.2 L19.3 8.7 M8.7 19.3 L6.2 21.8" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/>
  </svg>`,

  soundOn: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M4 10.5 H9 L15 5.5 V22.5 L9 17.5 H4 Z" fill="#0F172A"/>
    <path d="M18.8 9.8 A6 6 0 0 1 18.8 18.2 M22 6.8 A10 10 0 0 1 22 21.2" fill="none" stroke="#0F172A" stroke-width="2.8" stroke-linecap="round"/>
  </svg>`,

  soundOff: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M4 10.5 H9 L15 5.5 V22.5 L9 17.5 H4 Z" fill="#FFFFFF"/>
    <path d="M18.5 10.5 L24.5 17.5 M24.5 10.5 L18.5 17.5" stroke="#FCA5A5" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  calendar: `<svg class="ui-svg-icon" viewBox="0 0 28 28" aria-hidden="true">
    <rect x="4" y="6" width="20" height="18" rx="4" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.4"/>
    <path d="M4 11.5 H24" stroke="#0F172A" stroke-width="2.4"/>
    <circle cx="14" cy="17.5" r="3.2" fill="#EF4444"/>
  </svg>`,

  lock: `<svg class="mini-lock-svg" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M9 12 V9 A5 5 0 0 1 19 9 V12" fill="none" stroke="#475569" stroke-width="3.2" stroke-linecap="round"/>
    <rect x="6" y="12" width="16" height="12" rx="3.5" fill="#64748B" stroke="#1E293B" stroke-width="2.4"/>
    <circle cx="14" cy="18" r="2" fill="#F8FAFC"/>
  </svg>`,

  play: `<svg class="ui-svg-icon play-svg" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 4.5 L20 12 L6 19.5 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
  </svg>`,
};
