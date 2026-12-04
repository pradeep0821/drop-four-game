import { COLORS, NAMES, newGame, playMove, getValidColumns, cloneState } from './engine.js';
import { chooseAIMove } from './ai.js';
import { getUTCDateString, getDailyPuzzle, formatDailyShareText } from './daily.js';
import { createAudio } from './audio.js';
import { createFX } from './fx.js';
import {
  AVATARS,
  getProfile,
  saveProfile,
  getStats,
  getProgression,
  getMatchHistory,
  getDailyHistory,
  getFriends,
  addFriend,
  removeFriend,
  getLocalLeaderboard,
  getSettings,
  saveSettings,
  logAnalytics,
  exportAllData,
  deleteAllData,
  getArcadeStats,
  getArcadeDailyHistory,
  getRecentlyPlayed,
  recordRecentlyPlayed,
} from './storage.js';
import { ACHIEVEMENTS, getLevelInfo, recordMatchOutcome, recordDailyOutcome, recordArcadeResult } from './progression.js';
import { createNetworkManager } from './network.js';
import { ARCADE_GAMES } from './arcadeRegistry.js';
import { mountGameChat } from './gameChat.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const VIEWS = ['menu', 'localSetup', 'aiSetup', 'friendsSetup', 'lobby', 'game', 'daily', 'leaderboard', 'profile', 'settings', 'arcadeStage'];
const THEME_HUES = [265, 190, 330, 145, 25];

const audio = createAudio();
const fx = createFX($('#fx'), $('#win'), $('#wt'));

let currentView = 'menu';
let localNp = 2;
let aiNp = 2;
let aiDiff = 'medium';

let gameMode = 'local'; // 'local' | 'ai' | 'online'
let S = null;
let mySeat = 0;
let prevMv = -1;
let matchStartTime = 0;
let matchResultRecorded = false;
let aiTimer = null;
let turnTimer = null;
let turnSecondsLeft = 0;
let boardKey = '';
let cellEls = [];
let barSig = '';
let pendingOnlineAck = false;
let deferredInstallPrompt = null;
let activeArcadeHandle = null;
let activeGameChat = null;
let arcadeFilter = 'all';
let arcadeSearchQuery = '';

// Daily Drop state
let dailyPuzzle = null;
let dailyState = null;
let dailyAttempts = 0;
let dailyMovesUsed = 0;
let dailySolved = false;
let dailyStartTime = 0;
let dailyCellEls = [];
let dailyAiTimer = null;

/* =========================================
   TOAST & NAVIGATION
   ========================================= */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2800);
}

let suppressHistoryPush = false;

function viewToHash(name) {
  if (name === 'menu') return '';
  if (name === 'localSetup') return '#/drop-four';
  if (name === 'aiSetup') return '#/drop-four/ai';
  if (name === 'friendsSetup') return '#/drop-four/online';
  if (name === 'game') return '#/drop-four/play';
  if (name === 'lobby') return '#/drop-four/lobby';
  return `#/${name}`;
}

function showView(name, { replace = false } = {}) {
  const focusOnline = name === 'friendsSetup';
  if (focusOnline) name = 'localSetup';
  const prevView = currentView;
  if (activeGameChat && prevView !== name) {
    activeGameChat.destroy();
    activeGameChat = null;
  }
  currentView = name;
  if (activeGameChat && name !== 'game' && name !== 'arcadeStage' && name !== 'daily') {
    activeGameChat.destroy();
    activeGameChat = null;
  }
  for (const v of VIEWS) {
    const el = $(`#view-${v}`);
    if (el) el.hidden = v !== name;
  }
  $('#heroHeader').hidden = name !== 'menu';
  const hideBottomNav = name === 'game' || name === 'arcadeStage' || name === 'lobby';
  const bottomNav = $('#bottomNav');
  if (bottomNav) {
    bottomNav.hidden = hideBottomNav;
    document.body.classList.toggle('has-bottom-nav', !hideBottomNav);
    $$('#bottomNav .bnav-btn').forEach((btn) => {
      const active = btn.dataset.nav === name;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  }
  if (name !== 'menu') {
    audio.startMusic();
  }
  if (!suppressHistoryPush && name !== 'arcadeStage') {
    const targetHash = viewToHash(name);
    const nextUrl = targetHash ? targetHash : location.pathname + location.search;
    if (location.hash !== targetHash && !(targetHash === '' && !location.hash)) {
      if (replace || prevView === 'menu' && name === 'menu') {
        history.replaceState({ view: name }, '', nextUrl);
      } else {
        history.pushState({ view: name }, '', nextUrl);
      }
    }
  }
  $$('.desk-link, .drawer-link').forEach((btn) => {
    if (!btn.dataset.go || btn.dataset.go === 'howto' || btn.dataset.go === 'games') return;
    const active = btn.dataset.go === name;
    btn.classList.toggle('active', active);
  });
  closeDrawer();
  if (name === 'localSetup') updateOnlineStatus();
  if (focusOnline) {
    requestAnimationFrame(() => {
      const online = $('#onlineSetup');
      if (online) online.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  if (name === 'menu') refreshHomeCards();
  if (name === 'profile') renderProfileView();
  if (name === 'leaderboard') renderLeaderboardView();
  if (name === 'settings') renderSettingsView();
  if (name === 'daily') initDailyView();
}

function updateTopBar() {
  const prof = getProfile();
  const prog = getProgression();
  const lvl = getLevelInfo(prog.xp);
  $('#topAvatar').textContent = prof.avatar;
  $('#topName').textContent = prof.name;
  $('#topLevel').textContent = `Lv ${lvl.level}`;
  const hubLvl = $('#hubLevelText');
  const hubXp = $('#hubXpFill');
  if (hubLvl) hubLvl.textContent = `Lv ${lvl.level} · ${lvl.title}`;
  if (hubXp) hubXp.style.width = `${lvl.progressPct}%`;
}

function getThemeMode() {
  try {
    return localStorage.getItem('bg_theme_mode_v1') || 'dark';
  } catch {
    return 'dark';
  }
}

function applyThemeMode(mode) {
  const resolved = mode === 'system'
    ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : mode;
  const theme = resolved === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#12082e' : '#f3f0ff');
}

function applySettings() {
  const settings = getSettings();
  document.documentElement.style.setProperty('--h', settings.themeHue);
  applyThemeMode(getThemeMode());
  fx.setReducedMotion(settings.reducedMotion);
  $$('#themes button').forEach((b) => {
    b.setAttribute('aria-pressed', String(Number(b.dataset.h) === settings.themeHue));
  });
}

/* =========================================
   OFFLINE & PWA
   ========================================= */
function updateOnlineStatus() {
  const online = navigator.onLine !== false;
  $('#offlineBanner').hidden = online;
  $('#homeOnlineBadge').textContent = online ? 'Online' : 'Offline';
  $('#createRoomBtn').disabled = !online;
  $('#joinRoomBtn').disabled = !online;
}
window.addEventListener('online', updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  $('#homeInstallBtn').hidden = false;
  const isDesktopChrome = /Chrome/.test(navigator.userAgent)
    && !/Edg|OPR|Brave|CriOS|Android|Mobile/.test(navigator.userAgent)
    && !window.matchMedia('(display-mode: standalone)').matches;
  if (isDesktopChrome && !sessionStorage.getItem('installPromptDismissed')) {
    $('#installModal').hidden = false;
  }
});

async function promptInstall() {
  if (!deferredInstallPrompt) return;
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  $('#homeInstallBtn').hidden = true;
  $('#installModal').hidden = true;
  await promptEvent.prompt();
  await promptEvent.userChoice;
}

function dismissInstallPrompt() {
  $('#installModal').hidden = true;
  sessionStorage.setItem('installPromptDismissed', '1');
}

$('#homeInstallBtn').onclick = promptInstall;
$('#installConfirmBtn').onclick = promptInstall;
$('#installCloseBtn').onclick = dismissInstallPrompt;
$('#installDismissBtn').onclick = dismissInstallPrompt;

/* =========================================
   AUDIO & INTERACTION UNLOCK
   ========================================= */
function paintAudioButtons() {
  const m = audio.muted;
  const mus = audio.musicOn;
  $('#sndBtn').textContent = m ? '🔇' : '🔊';
  $('#sndBtn').classList.toggle('off', m);
  $('#sndBtn').setAttribute('aria-label', m ? 'Sound effects off' : 'Sound effects on');
  $('#musBtn').classList.toggle('off', !mus);
  $('#musBtn').setAttribute('aria-label', mus ? 'Music on' : 'Music off');
}

$('#sndBtn').onclick = () => {
  audio.unlock();
  const next = !audio.muted;
  audio.setMuted(next);
  paintAudioButtons();
  if (!next) audio.click();
};

$('#musBtn').onclick = () => {
  audio.unlock();
  const next = !audio.musicOn;
  audio.setMusicOn(next);
  paintAudioButtons();
  if (next) audio.startMusic();
};

document.addEventListener(
  'pointerdown',
  (e) => {
    audio.unlock();
    if (e.target.closest && e.target.closest('.btn, .seg, .mode-card, .ghost-link, .desk-link, .drawer-link, .feature-card, .bnav-btn, .themes button, .avatar-btn')) {
      audio.click();
    }
  },
  { passive: true }
);

/* =========================================
   HOME & SETUP VIEWS
   ========================================= */
function refreshHomeCards() {
  const today = getUTCDateString();
  const dailyHist = getDailyHistory();
  const stats = getStats();
  const doneToday = Boolean(dailyHist[today]?.solved);
  $('#homeDailyBadge').textContent = doneToday ? '✅ Solved' : `🔥 ${stats.dailyStreak}d`;
  $('#homeDailyDesc').textContent = doneToday
    ? "Today's Daily Drop is complete! View your streak."
    : "Solve today's UTC puzzle & grow your streak.";

  renderDailyChallengesStrip(today, doneToday);
  renderRecentlyPlayedStrip();
  renderArcadeGrid();
  renderHomeLeaderboard();
}

function renderDailyChallengesStrip(today, dropFourDone) {
  const strip = $('#dailyChallengesStrip');
  if (!strip) return;
  const dailyGames = ARCADE_GAMES.filter((g) => g.hasDaily).map((g) => ({
    ...g,
    solved: g.id === 'drop-four'
      ? dropFourDone
      : Boolean(getArcadeDailyHistory(g.id)[today]?.solved),
  }));
  const solvedCount = dailyGames.filter((g) => g.solved).length;
  const totalCount = dailyGames.length;
  const progressText = solvedCount === totalCount ? `${solvedCount}/${totalCount} All Clear!` : `${solvedCount}/${totalCount} Done`;
  const badge = $('#dailyProgressBadge');
  const hubDaily = $('#hubDailyProgress');
  if (badge) badge.textContent = progressText;
  if (hubDaily) hubDaily.textContent = `🔥 ${solvedCount}/${totalCount} Daily`;
  const frac = $('#dailyGoalFraction');
  const fill = $('#dailyGoalFill');
  if (frac) frac.textContent = `${solvedCount} / ${totalCount}`;
  if (fill) fill.style.width = `${totalCount ? Math.round((solvedCount / totalCount) * 100) : 0}%`;

  // Sort incomplete challenges first so players see what's left today
  dailyGames.sort((a, b) => Number(a.solved) - Number(b.solved));
  strip.innerHTML = '';
  for (const g of dailyGames) {
    const btn = document.createElement('button');
    btn.className = `strip-pill${g.solved ? ' is-done' : ''}`;
    btn.innerHTML = `<span>${g.icon}</span><span>${g.title}</span><span class="done-dot">${g.solved ? '✅' : 'Play'}</span>`;
    btn.onclick = () => launchArcadeGame(g.id, { initialMode: 'daily' });
    strip.append(btn);
  }
}

function renderRecentlyPlayedStrip() {
  const sec = $('#recentlyPlayedSection');
  const strip = $('#recentlyPlayedStrip');
  if (!sec || !strip) return;
  const recentIds = getRecentlyPlayed();
  if (recentIds.length === 0) {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;
  strip.innerHTML = '';
  for (const id of recentIds.slice(0, 4)) {
    const g = ARCADE_GAMES.find((x) => x.id === id);
    if (!g) continue;
    const btn = document.createElement('button');
    btn.className = 'strip-pill';
    btn.innerHTML = `<span>${g.icon}</span><span>${g.title}</span>`;
    btn.onclick = () => launchArcadeGame(g.id);
    strip.append(btn);
  }
}

function renderArcadeFilters() {
  const row = $('#arcadeFilterRow');
  if (!row) return;
  const cats = [
    { id: 'all', label: 'All Games' },
    { id: 'strategy', label: 'Strategy' },
    { id: 'puzzle', label: 'Puzzle' },
    { id: 'action', label: 'Arcade' },
    { id: 'multiplayer', label: 'Multiplayer' },
  ];
  row.innerHTML = '';
  for (const c of cats) {
    const b = document.createElement('button');
    b.className = 'seg';
    b.textContent = c.label;
    b.setAttribute('aria-pressed', String(arcadeFilter === c.id));
    b.onclick = () => {
      arcadeFilter = c.id;
      renderArcadeFilters();
      renderArcadeGrid();
    };
    row.append(b);
  }
}

function renderArcadeGrid() {
  const grid = $('#arcadeGrid');
  if (!grid) return;
  const q = arcadeSearchQuery.trim().toLowerCase();
  const filtered = ARCADE_GAMES.filter((g) => {
    const catOk = arcadeFilter === 'all' || g.tags.includes(arcadeFilter);
    const searchOk = !q || g.title.toLowerCase().includes(q) || g.description.toLowerCase().includes(q) || g.modes.some((m) => m.toLowerCase().includes(q));
    return catOk && searchOk;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:18px 12px">
        <p class="note" style="margin-top:0;margin-bottom:10px">No games match your search.</p>
        <button class="btn alt sm" id="resetArcadeFiltersBtn" type="button">Reset Filters</button>
      </div>`;
    const resetBtn = $('#resetArcadeFiltersBtn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        arcadeFilter = 'all';
        arcadeSearchQuery = '';
        const si = $('#arcadeSearchInput');
        if (si) si.value = '';
        renderArcadeFilters();
        renderArcadeGrid();
      };
    }
    return;
  }

  const tileMeta = {
    'drop-four': { badge: '2–4', solo: false, meta: 'Strategy · Multiplayer', tone: 'purple' },
    'word-hunt': { badge: 'Solo', solo: true, meta: 'Puzzle · Solo', tone: 'green' },
    'ultimate-tic-tac-toe': { badge: '2–4', solo: false, meta: 'Strategy · Multiplayer', tone: 'blue' },
    'reflex-rush': { badge: 'Solo', solo: true, meta: 'Arcade · Challenge', tone: 'orange' },
    'memory-match': { badge: '2P', solo: false, meta: 'Puzzle · Multiplayer', tone: 'gold' },
  };

  grid.innerHTML = '';
  for (const g of filtered) {
    const meta = tileMeta[g.id] || {
      badge: g.tags.includes('multiplayer') ? 'Multi' : 'Solo',
      solo: !g.tags.includes('multiplayer'),
      meta: g.category,
      tone: 'purple',
    };
    const card = document.createElement('article');
    card.className = `arcade-card game-tile tone-${meta.tone}`;
    card.innerHTML = `
      <div class="game-art art-${g.id}">
        <span class="game-badge ${meta.solo ? 'solo' : ''}">${meta.badge}</span>
      </div>
      <div class="game-body">
        <h3>${g.title}</h3>
        <p class="game-meta">${meta.meta}</p>
        <button class="btn sm play-now" type="button">Play Now <span aria-hidden="true">▶</span></button>
        ${g.native ? '<div class="tile-extra"><button type="button" class="mini-link" data-extra="ai">Vs AI</button><button type="button" class="mini-link" data-extra="online">Online</button></div>' : ''}
      </div>
    `;
    card.querySelector('.play-now').onclick = () => launchArcadeGame(g.id);
    card.querySelectorAll('[data-extra]').forEach((extra) => {
      extra.onclick = (ev) => {
        ev.stopPropagation();
        if (extra.dataset.extra === 'ai') showView('aiSetup');
        else {
          updateOnlineStatus();
          showView('friendsSetup');
        }
      };
    });
    grid.append(card);
  }
}

function renderHomeLeaderboard() {
  const list = $('#homeLeaderboardList');
  if (!list) return;
  const rows = getLocalLeaderboard().slice(0, 3);
  list.innerHTML = rows
    .map(
      (r, idx) => `
    <div class="lb-mini ${r.isSelf ? 'me' : ''}">
      <span class="lb-medal m${idx + 1}">${idx + 1}</span>
      <span class="lb-av">${r.avatar}</span>
      <span class="lb-name">${escapeHtml(r.name)}</span>
      <span class="lb-xp">${Number(r.xp || 0).toLocaleString()}</span>
    </div>`
    )
    .join('');
}

function destroyActiveArcadeGame() {
  if (activeGameChat) { activeGameChat.destroy(); activeGameChat = null; }
  if (activeArcadeHandle && typeof activeArcadeHandle.destroy === 'function') {
    try { activeArcadeHandle.destroy(); } catch {}
  }
  activeArcadeHandle = null;
  const container = $('#arcadeContainer');
  if (container) container.innerHTML = '';
}

async function launchArcadeGame(gameId, options = {}) {
  const game = ARCADE_GAMES.find((g) => g.id === gameId);
  if (!game) return;
  recordRecentlyPlayed(gameId);

  if (game.native) {
    destroyActiveArcadeGame();
    if (options.initialMode === 'daily') showView('daily');
    else showView('localSetup');
    return;
  }

  destroyActiveArcadeGame();
  const container = $('#arcadeContainer');
  container.innerHTML = '<div class="card" style="text-align:center"><p class="note">Loading game…</p></div>';
  if (!suppressHistoryPush) {
    const targetHash = `#/${gameId}`;
    if (location.hash !== targetHash) {
      history.pushState({ view: 'arcadeStage', gameId }, '', targetHash);
    }
  }
  showView('arcadeStage');

  try {
    const mod = await game.load();
    if (currentView !== 'arcadeStage') return;
    container.innerHTML = '';
    activeArcadeHandle = mod.mount(container, {
      audio,
      fx,
      toast,
      shareText,
      profile: getProfile(),
      getUTCDateString,
      getArcadeStats,
      getArcadeDailyHistory,
      recordArcadeResult: (payload) => {
        const res = recordArcadeResult(payload);
        if (res.leveledUp) audio.levelUp();
        if (res.newAchievements.length > 0) audio.achievement();
        updateTopBar();
        return res;
      },
      onExit: () => {
        destroyActiveArcadeGame();
        fx.hideWinBanner();
        showView('menu');
      },
      isOnline: () => navigator.onLine !== false,
      getPeerClass: () => (typeof window.Peer !== 'undefined' ? window.Peer : null),
      initialMode: options.initialMode || null,
      joinCode: options.joinCode || null,
    });
    activeGameChat = mountGameChat($('#arcadeGameChat'), gameId, getProfile().name, {
      onSend: (message) => window.dispatchEvent(new CustomEvent('gamechat:send', { detail: { gameId, message } })),
    });
  } catch (err) {
    console.error('Failed to load arcade game:', gameId, err);
    toast('Could not load this game.');
    showView('menu');
  }
}

renderArcadeFilters();
if ($('#arcadeSearchInput')) {
  $('#arcadeSearchInput').oninput = (e) => {
    arcadeSearchQuery = e.target.value;
    renderArcadeGrid();
  };
}

// Theme picker
THEME_HUES.forEach((h) => {
  const b = document.createElement('button');
  b.dataset.h = h;
  b.style.background = `hsl(${h} 72% 56%)`;
  b.setAttribute('aria-label', `Board color theme ${h}`);
  b.onclick = () => {
    saveSettings({ themeHue: h });
    applySettings();
  };
  $('#themes').append(b);
});

// Segmented button builders
function buildSegRow(container, options, getVal, setVal) {
  container.innerHTML = '';
  for (const opt of options) {
    const b = document.createElement('button');
    b.className = 'seg';
    b.textContent = opt.label;
    b.setAttribute('aria-pressed', String(getVal() === opt.value));
    b.onclick = () => {
      setVal(opt.value);
      buildSegRow(container, options, getVal, setVal);
    };
    container.append(b);
  }
}

buildSegRow(
  $('#localNpRow'),
  [2, 3, 4].map((n) => ({ label: `${n} Players`, value: n })),
  () => localNp,
  (v) => { localNp = v; }
);

buildSegRow(
  $('#aiDiffRow'),
  [
    { label: 'Easy', value: 'easy' },
    { label: 'Medium', value: 'medium' },
    { label: 'Hard', value: 'hard' },
  ],
  () => aiDiff,
  (v) => { aiDiff = v; }
);

buildSegRow(
  $('#aiNpRow'),
  [2, 3, 4].map((n) => ({ label: `${n} Players`, value: n })),
  () => aiNp,
  (v) => { aiNp = v; }
);

function closeDrawer() {
  const drawer = $('#navDrawer');
  if (drawer) drawer.hidden = true;
  const menuBtn = $('#navMenuBtn');
  if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('drawer-open');
}

function openDrawer() {
  const drawer = $('#navDrawer');
  if (!drawer) return;
  drawer.hidden = false;
  const menuBtn = $('#navMenuBtn');
  if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
  document.body.classList.add('drawer-open');
}

function goHome() {
  closeDrawer();
  if (currentView === 'game' && S && !S.over) {
    $('#leaveModal').hidden = false;
    return;
  }
  destroyActiveArcadeGame();
  cleanupActiveMatch();
  showView('menu');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openGames() {
  closeDrawer();
  const reveal = () => {
    const sec = $('#arcadeHubSection');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  if (currentView !== 'menu') {
    showView('menu');
    requestAnimationFrame(reveal);
  } else {
    reveal();
  }
}

// Home buttons
$('#navHomeBtn').onclick = () => goHome();
const menuBtn = $('#navMenuBtn');
if (menuBtn) menuBtn.onclick = () => openDrawer();
const drawerClose = $('#drawerCloseBtn');
if (drawerClose) drawerClose.onclick = () => closeDrawer();
const drawerBackdrop = $('#drawerBackdrop');
if (drawerBackdrop) drawerBackdrop.onclick = () => closeDrawer();
document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (!go) return;
  const target = go.dataset.go;
  if (target === 'menu') { goHome(); return; }
  if (target === 'games') { openGames(); return; }
  if (target === 'howto') {
    closeDrawer();
    const modal = $('#howToModal');
    if (modal) modal.hidden = false;
    return;
  }
  closeDrawer();
  showView(target);
});
const howToClose = $('#howToCloseBtn');
if (howToClose) howToClose.onclick = () => { $('#howToModal').hidden = true; };
const drawerMus = $('#drawerMusBtn');
if (drawerMus) drawerMus.onclick = () => $('#musBtn').click();
const drawerSnd = $('#drawerSndBtn');
if (drawerSnd) drawerSnd.onclick = () => $('#sndBtn').click();
const seeAllBtn = $('#seeAllGamesBtn');
if (seeAllBtn) {
  seeAllBtn.onclick = () => {
    arcadeFilter = 'all';
    arcadeSearchQuery = '';
    const si = $('#arcadeSearchInput');
    if (si) si.value = '';
    renderArcadeFilters();
    renderArcadeGrid();
    openGames();
  };
}
$('#homePlayNow').onclick = () => showView('localSetup');
$('#homeAIBtn').onclick = () => showView('aiSetup');
$('#homeDailyBtn').onclick = () => showView('daily');
$('#homeFriendsBtn').onclick = () => {
  updateOnlineStatus();
  showView('friendsSetup');
};
$('#homeLeaderboardBtn').onclick = () => showView('leaderboard');
$('#homeProfileBtn').onclick = () => showView('profile');
$('#navProfileBtn').onclick = () => showView('profile');
$('#navSettingsBtn').onclick = () => showView('settings');

$$('[data-back]').forEach((btn) => {
  btn.onclick = () => showView(btn.dataset.back);
});

/* =========================================
   LOCAL & AI GAMEPLAY
   ========================================= */
function clearGameTimers() {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
  if (turnTimer) { clearInterval(turnTimer); turnTimer = null; }
}

function cleanupActiveMatch() {
  clearGameTimers();
  fx.hideWinBanner();
  $('#resultsModal').hidden = true;
  $('#leaveModal').hidden = true;
  if (gameMode === 'online') {
    network.leaveRoom('left');
  }
  S = null;
}

function startLocalOrAI(mode, n) {
  clearGameTimers();
  fx.hideWinBanner();
  $('#resultsModal').hidden = true;
  gameMode = mode;
  mySeat = 0;
  prevMv = -1;
  matchResultRecorded = false;
  matchStartTime = Date.now();
  S = newGame(n);
  logAnalytics('game_started', { mode, playerCount: n, difficulty: mode === 'ai' ? aiDiff : null });
  showView('game');
  renderGame();
  startTurnTimerIfNeeded();
}

$('#startLocalBtn').onclick = () => startLocalOrAI('local', localNp);
$('#startAIBtn').onclick = () => startLocalOrAI('ai', aiNp);

function startTurnTimerIfNeeded() {
  if (turnTimer) { clearInterval(turnTimer); turnTimer = null; }
  const sec = getSettings().turnTimerSec;
  const pill = $('#turnTimerPill');
  if (!sec || !S || S.over) {
    pill.hidden = true;
    return;
  }
  if (gameMode === 'ai' && S.turn !== 0) {
    pill.hidden = true;
    return;
  }
  if (gameMode === 'online' && S.turn !== mySeat) {
    pill.hidden = true;
    return;
  }
  turnSecondsLeft = sec;
  pill.hidden = false;
  pill.textContent = `⏱ ${turnSecondsLeft}s`;
  pill.classList.toggle('urgent', turnSecondsLeft <= 5);

  turnTimer = setInterval(() => {
    if (!S || S.over) {
      clearInterval(turnTimer);
      turnTimer = null;
      pill.hidden = true;
      return;
    }
    turnSecondsLeft -= 1;
    pill.textContent = `⏱ ${Math.max(0, turnSecondsLeft)}s`;
    pill.classList.toggle('urgent', turnSecondsLeft <= 5);
    if (turnSecondsLeft <= 5 && turnSecondsLeft > 0) audio.tick();
    if (turnSecondsLeft <= 0) {
      clearInterval(turnTimer);
      turnTimer = null;
      const valid = getValidColumns(S);
      if (valid.length > 0) {
        const col = valid[Math.floor(Math.random() * valid.length)];
        toast("Time's up! Dropped a random disc.");
        handleGameColumnClick(col);
      }
    }
  }, 1000);
}

function buildGameBoard(s) {
  const b = $('#board');
  b.innerHTML = '';
  cellEls = [];
  for (let c = 0; c < s.cols; c++) {
    const col = document.createElement('button');
    col.className = 'col';
    col.setAttribute('aria-label', `Drop in column ${c + 1}`);
    col.onclick = () => handleGameColumnClick(c);
    for (let r = 0; r < s.rows; r++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.p = '-1';
      cellEls[r * s.cols + c] = cell;
      col.append(cell);
    }
    b.append(col);
  }
  boardKey = `${s.cols}x${s.rows}`;
}

function getSeatLabel(seat) {
  if (gameMode === 'local') return NAMES[seat];
  if (gameMode === 'ai') return seat === 0 ? getProfile().name : `AI ${NAMES[seat]}`;
  const netPlayers = network.getState().players || [];
  const p = netPlayers.find((x) => x.seat === seat);
  return p ? p.name : NAMES[seat];
}

function renderGame() {
  if (!S) return;
  if (!activeGameChat) activeGameChat = mountGameChat($('#dropFourGameChat'), 'drop-four', getProfile().name, {
    onSend: (message) => { if (gameMode === 'online') network.sendChat(message); },
  });
  if (boardKey !== `${S.cols}x${S.rows}`) buildGameBoard(S);

  let moved = S.mv > prevMv;
  if (S.mv < prevMv) {
    prevMv = S.mv;
    moved = S.mv === 0;
  }
  const fresh = moved && S.last >= 0;

  document.documentElement.style.setProperty('--pc', COLORS[S.turn]);

  const netState = gameMode === 'online' ? network.getState() : null;
  const sig = `${S.n}|${S.turn}|${S.over}|${S.gone.join()}|${mySeat}|${gameMode}`;
  if (sig !== barSig) {
    barSig = sig;
    $('#playerBar').innerHTML = Array.from({ length: S.n }, (_, i) => {
      const label = getSeatLabel(i);
      const isYou = gameMode !== 'local' && i === mySeat;
      return `<div class="pl ${i === S.turn && !S.over ? 'on' : ''} ${S.gone.includes(i) ? 'gone' : ''}" style="--pc:${COLORS[i]}">
        <span class="pl-disc" style="background:${COLORS[i]}"></span>
        <span>${label}${isYou ? ' (You)' : ''}</span>
      </div>`;
    }).join('');
  }

  const isMyTurn =
    gameMode === 'local' ||
    (gameMode === 'ai' && S.turn === 0) ||
    (gameMode === 'online' && S.turn === mySeat && !S.gone.includes(mySeat));

  $('#gameMsg').classList.toggle('pending', pendingOnlineAck);
  $('#gameMsg').textContent = S.over
    ? S.alone
      ? 'Everyone else left the match'
      : S.draw
      ? "It's a draw!"
      : `${getSeatLabel(S.turn)} wins!`
    : pendingOnlineAck
    ? 'Confirming your move…'
    : gameMode === 'local'
    ? `${getSeatLabel(S.turn)}'s turn`
    : isMyTurn
    ? 'Your turn'
    : `${getSeatLabel(S.turn)} is thinking…`;

  const cols = $('#board').children;
  for (let c = 0; c < cols.length; c++) {
    cols[c].disabled = S.over || !isMyTurn || pendingOnlineAck;
    cols[c].classList.toggle('pending', pendingOnlineAck);
  }

  for (let i = 0; i < S.g.length; i++) {
    const cell = cellEls[i];
    const p = S.g[i];
    if (Number(cell.dataset.p) !== p) {
      cell.dataset.p = String(p);
      cell.textContent = '';
      if (p >= 0) {
        const d = document.createElement('div');
        d.className = `d${fresh && i === S.last ? ' drop' : ''}`;
        d.style.setProperty('--c', COLORS[p]);
        d.style.setProperty('--r', String(Math.floor(i / S.cols)));
        cell.append(d);
      }
    }
    if (p >= 0 && cell.firstChild) {
      cell.firstChild.classList.toggle('w', Boolean(S.win && S.win.includes(i)));
    }
  }

  if (moved) {
    if (S.mv === 0) {
      fx.hideWinBanner();
      $('#resultsModal').hidden = true;
      matchResultRecorded = false;
      matchStartTime = Date.now();
    }
    if (fresh) {
      audio.drop(S.last % S.cols);
      audio.vibrate(14);
    }
    if (S.over) {
      clearGameTimers();
      $('#turnTimerPill').hidden = true;
      const delay = fresh ? 620 : 0;
      setTimeout(() => finalizeMatch(), delay);
    } else {
      if (gameMode === 'ai' && S.turn !== 0) {
        scheduleAITurn();
      } else if (gameMode === 'online' && isMyTurn) {
        setTimeout(() => audio.turn(), fresh ? 680 : 220);
      }
      startTurnTimerIfNeeded();
    }
  }
  prevMv = S.mv;

  const canReset = gameMode !== 'online' || netState?.isHost;
  $('#playAgainBtn').hidden = !canReset;
  $('#playAgainBtn').disabled = !S.over;
  $('#connPill').hidden = gameMode !== 'online';
  $('#gameNote').textContent =
    gameMode === 'online' && !netState?.isHost
      ? 'The host can start a rematch.'
      : `Tip: press keys 1–${S.cols} to drop a disc.`;
}

function scheduleAITurn() {
  if (aiTimer) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    if (!S || S.over || gameMode !== 'ai' || S.turn === 0) return;
    let col = null;
    try {
      col = chooseAIMove(S, aiDiff);
    } catch (err) {
      console.error('AI move error:', err);
    }
    const valid = getValidColumns(S);
    if (col === null || !valid.includes(col)) {
      col = valid.length > 0 ? valid[Math.floor(Math.random() * valid.length)] : null;
    }
    if (col !== null && playMove(S, col)) {
      renderGame();
    }
  }, 420);
}

function handleGameColumnClick(c) {
  if (!S || S.over) return;
  if (gameMode === 'local') {
    if (playMove(S, c)) renderGame();
    return;
  }
  if (gameMode === 'ai') {
    if (S.turn !== 0) return;
    if (playMove(S, c)) renderGame();
    return;
  }
  if (gameMode === 'online') {
    if (S.turn !== mySeat || pendingOnlineAck) return;
    const netState = network.getState();
    if (!netState.isHost) pendingOnlineAck = true;
    renderGame();
    const sent = network.sendMove(c);
    if (!sent) {
      pendingOnlineAck = false;
      renderGame();
    }
  }
}

function finalizeMatch() {
  if (!S || !S.over) return;
  if (S.draw) {
    audio.draw();
    fx.showWinBanner("It's a draw!", '#7c5cff');
  } else if (!S.alone) {
    const winner = S.turn;
    const iWon = gameMode === 'local' || winner === mySeat;
    if (iWon) audio.win();
    else audio.lose();
    fx.celebrate(COLORS[winner], $('#board'), () => audio.pop());
    fx.showWinBanner(
      gameMode !== 'local' && winner === mySeat ? 'You Win!' : `${getSeatLabel(winner)} Wins!`,
      COLORS[winner]
    );
  }

  if (matchResultRecorded) return;
  matchResultRecorded = true;

  const durationSec = Math.max(1, Math.round((Date.now() - matchStartTime) / 1000));
  const result = S.draw ? 'draw' : gameMode === 'local' || S.turn === mySeat ? 'win' : 'loss';
  const progOutcome = recordMatchOutcome({
    mode: gameMode,
    result,
    difficulty: gameMode === 'ai' ? aiDiff : 'medium',
    playerCount: S.n,
    moves: S.mv,
    durationSec,
  });

  if (progOutcome.leveledUp) audio.levelUp();
  if (progOutcome.newAchievements.length > 0) audio.achievement();
  updateTopBar();
  logAnalytics('game_completed', { mode: gameMode, result, moves: S.mv, durationSec });

  showResultsModal({
    title: S.alone ? 'Opponents Left' : S.draw ? "It's a Draw!" : `${getSeatLabel(S.turn)} Wins!`,
    subtitle: `${S.mv} moves · ${durationSec}s`,
    xpEarned: progOutcome.xpEarned,
    leveledUp: progOutcome.leveledUp,
    newLevel: progOutcome.newLevel,
    newAchievements: progOutcome.newAchievements,
  });
}

function showResultsModal({ title, subtitle, xpEarned, leveledUp, newLevel, newAchievements }) {
  $('#resTitle').textContent = title;
  $('#resSubtitle').textContent = subtitle;
  $('#resStatsGrid').innerHTML = `
    <div class="stat-box"><div class="stat-val">+${xpEarned}</div><div class="stat-lbl">XP Earned</div></div>
    <div class="stat-box"><div class="stat-val">${S.mv}</div><div class="stat-lbl">Total Moves</div></div>
    <div class="stat-box"><div class="stat-val">${S.n}</div><div class="stat-lbl">Players</div></div>
  `;

  let rewardsHtml = '';
  if (leveledUp) {
    rewardsHtml += `<div class="timer-pill" style="display:inline-block;margin:4px">🎉 Level Up! Level ${newLevel}</div>`;
  }
  for (const ach of newAchievements) {
    rewardsHtml += `<div class="timer-pill" style="display:inline-block;margin:4px">${ach.icon} Unlocked: ${ach.title}</div>`;
  }
  $('#resRewardsBox').innerHTML = rewardsHtml;

  const netState = gameMode === 'online' ? network.getState() : null;
  $('#resPlayAgainBtn').hidden = gameMode === 'online' && !netState?.isHost;
  $('#resultsModal').hidden = false;
}

$('#playAgainBtn').onclick = $('#resPlayAgainBtn').onclick = () => {
  $('#resultsModal').hidden = true;
  if (gameMode === 'online') {
    network.requestRematch();
  } else {
    startLocalOrAI(gameMode, S ? S.n : 2);
  }
};

$('#resShareBtn').onclick = () => {
  const txt = `Drop Four (${gameMode.toUpperCase()}): ${$('#resTitle').textContent} in ${S?.mv || 0} moves! Play at ${location.origin}${location.pathname}`;
  shareText(txt);
};

$('#resHomeBtn').onclick = () => {
  cleanupActiveMatch();
  showView('menu');
};

$('#leaveGameBtn').onclick = () => {
  if (S && !S.over) {
    $('#leaveModal').hidden = false;
  } else {
    cleanupActiveMatch();
    showView('menu');
  }
};
$('#cancelLeaveBtn').onclick = () => { $('#leaveModal').hidden = true; };
$('#confirmLeaveBtn').onclick = () => {
  logAnalytics('game_abandoned', { mode: gameMode });
  cleanupActiveMatch();
  showView('menu');
};

/* =========================================
   ONLINE MULTIPLAYER (PeerJS)
   ========================================= */
const ACTIVE_ROOM_KEY = 'df_active_room_v1';

function saveActiveRoomSession(lobby) {
  if (!lobby?.roomCode) return;
  try {
    sessionStorage.setItem(ACTIVE_ROOM_KEY, JSON.stringify({
      role: lobby.isHost ? 'host' : 'guest',
      roomCode: lobby.roomCode,
      ts: Date.now(),
    }));
  } catch {}
}

function clearActiveRoomSession() {
  try { sessionStorage.removeItem(ACTIVE_ROOM_KEY); } catch {}
}

function loadActiveRoomSession() {
  try {
    const raw = sessionStorage.getItem(ACTIVE_ROOM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.roomCode || Date.now() - Number(parsed.ts || 0) > 15 * 60 * 1000) {
      clearActiveRoomSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const network = createNetworkManager({
  onLobbyUpdate(lobby) {
    saveActiveRoomSession(lobby);
    $('#joinLoader').hidden = true;
    showView('lobby');
    $('#lobbyCode').textContent = lobby.roomCode || '····';
    $('#lobbyTitle').textContent = lobby.isHost ? 'Share Room Code' : 'Joined Room';
    $('#copyInviteBtn').hidden = !lobby.isHost;
    $('#shareInviteBtn').hidden = !lobby.isHost;
    $('#lobbyStartBtn').hidden = !lobby.isHost;
    $('#lobbyReadyBtn').hidden = lobby.isHost;

    const myPlayer = lobby.players.find((p) => p.seat === lobby.mySeat);
    if (myPlayer && !lobby.isHost) {
      $('#lobbyReadyBtn').textContent = myPlayer.ready ? 'Not Ready' : 'Ready Up';
    }

    const slotsEl = $('#lobbySlots');
    slotsEl.innerHTML = '';
    for (let seat = 0; seat < 4; seat++) {
      const p = lobby.players.find((x) => x.seat === seat);
      const card = document.createElement('div');
      card.className = `slot-card${p ? ' filled' : ''}`;
      if (p) {
        card.innerHTML = `
          <div class="slot-avatar" style="background:${COLORS[seat]}22;border:2px solid ${COLORS[seat]}">${p.avatar}</div>
          <div class="slot-info">
            <div class="slot-name">${escapeHtml(p.name)}${p.seat === lobby.mySeat ? ' (You)' : ''}</div>
            <div class="slot-meta">
              <span class="conn-dot ${p.connected ? '' : 'off'}"></span>
              <span>${p.seat === 0 ? 'Host' : p.ready ? 'Ready' : 'Waiting'}</span>
            </div>
          </div>
        `;
        if (lobby.isHost && p.seat !== 0) {
          const kickBtn = document.createElement('button');
          kickBtn.className = 'btn alt sm';
          kickBtn.textContent = 'Kick';
          kickBtn.onclick = () => network.kickGuest(p.seat);
          card.append(kickBtn);
        }
      } else {
        card.innerHTML = `
          <div class="slot-avatar">·</div>
          <div class="slot-info"><div class="slot-name" style="color:var(--mute)">Open Slot</div></div>
        `;
      }
      slotsEl.append(card);
    }

    $('#lobbyStatus').textContent =
      lobby.players.length < 2
        ? 'Waiting for at least 1 more player…'
        : lobby.isHost
        ? `${lobby.players.length} players in room. Ready to start!`
        : 'Waiting for host to start the match…';
    $('#lobbyStartBtn').disabled = lobby.players.length < 2;
  },
  onGameState(state, meta) {
    $('#joinLoader').hidden = true;
    pendingOnlineAck = false;
    gameMode = 'online';
    mySeat = meta.mySeat;
    if (!S || S.mv > state.mv) prevMv = -1;
    S = state;
    if (currentView !== 'game') showView('game');
    renderGame();
  },
  onChat(message) {
    window.dispatchEvent(new CustomEvent('dropfour:chat', { detail: message }));
  },
  onConnectionState(status) {
    const pill = $('#connPill');
    pill.textContent = status === 'connected' ? '🟢 Connected' : status === 'slow' ? '🟡 Slow' : '🔴 Disconnected';
  },
  onToast: toast,
  onError(err) {
    $('#joinLoader').hidden = true;
    toast(err.message || 'Connection error');
    audio.err();
    if (currentView === 'lobby') showView('friendsSetup');
  },
  onLeft(reason) {
    clearActiveRoomSession();
    $('#joinLoader').hidden = true;
    if (currentView === 'lobby' || currentView === 'game') {
      if (reason && reason !== 'left') toast('Disconnected from room');
      showView('menu');
    }
  },
});

function recoverRoomOnForeground() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  network.ensureConnected();
}
document.addEventListener('visibilitychange', recoverRoomOnForeground);
window.addEventListener('pageshow', recoverRoomOnForeground);
window.addEventListener('online', recoverRoomOnForeground);

$('#createRoomBtn').onclick = () => {
  const prof = getProfile();
  $('#joinLoaderText').textContent = 'Creating private room…';
  $('#joinLoader').hidden = false;
  network.hostRoom({ name: prof.name, avatar: prof.avatar });
  logAnalytics('room_created');
};

$('#joinRoomBtn').onclick = () => joinByCode($('#roomCodeInput').value);
$('#roomCodeInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinByCode(e.target.value);
});

function joinByCode(raw) {
  const code = String(raw || '').toUpperCase().trim();
  if (code.length !== 4) {
    toast('Enter a 4-letter room code');
    return;
  }
  const prof = getProfile();
  $('#joinLoaderText').textContent = `Joining room ${code}…`;
  $('#joinLoader').hidden = false;
  network.joinRoom(code, { name: prof.name, avatar: prof.avatar });
  logAnalytics('room_joined');
}

$('#cancelJoinBtn').onclick = () => {
  $('#joinLoader').hidden = true;
  network.leaveRoom('cancelled');
};

$('#lobbyLeaveBtn').onclick = () => {
  clearActiveRoomSession();
  network.leaveRoom('left');
  showView('menu');
};

$('#lobbyStartBtn').onclick = () => network.startGame();
$('#lobbyReadyBtn').onclick = () => {
  const st = network.getState();
  const meP = st.players.find((p) => p.seat === st.mySeat);
  network.setReady(!(meP && meP.ready));
};

$('#copyInviteBtn').onclick = () => {
  const code = network.getState().roomCode;
  if (!code) return;
  const url = `${location.origin}${location.pathname}#${code}`;
  shareText(url, 'Invite link copied!');
};

$('#shareInviteBtn').onclick = () => {
  const code = network.getState().roomCode;
  if (!code) return;
  const url = `${location.origin}${location.pathname}#${code}`;
  shareText(`Join my Drop Four room (${code}): ${url}`, 'Invite copied!');
};

/* =========================================
   DAILY DROP
   ========================================= */
function initDailyView() {
  if (!activeGameChat) activeGameChat = mountGameChat($('#dailyGameChat'), 'drop-four-daily', getProfile().name);
  const today = getUTCDateString();
  dailyPuzzle = getDailyPuzzle(today);
  const hist = getDailyHistory();
  const existing = hist[today];
  const stats = getStats();

  $('#dailyTitle').textContent = `Daily Drop #${dailyPuzzle.number}`;
  $('#dailySub').textContent = `${dailyPuzzle.title} · UTC ${today}`;
  $('#dailyDiffBadge').textContent = dailyPuzzle.difficulty;
  $('#dailyStreakBadge').textContent = `🔥 Streak: ${stats.dailyStreak}`;

  dailySolved = Boolean(existing?.solved);
  dailyAttempts = existing?.attempts || 0;
  resetDailyBoard();
  renderDailyCalendar();
}

function resetDailyBoard() {
  if (dailyAiTimer) { clearTimeout(dailyAiTimer); dailyAiTimer = null; }
  dailyState = newGame(2);
  dailyState.g = dailyPuzzle.board.slice();
  dailyState.turn = 0;
  dailyMovesUsed = 0;
  dailyStartTime = Date.now();
  $('#dailyShareBtn').hidden = !dailySolved;
  $('#dailyMsg').textContent = dailySolved
    ? 'Already solved today! Feel free to replay or share.'
    : dailyPuzzle.description;
  buildDailyBoard();
  renderDailyBoard();
}

function buildDailyBoard() {
  const b = $('#dailyBoard');
  b.innerHTML = '';
  dailyCellEls = [];
  for (let c = 0; c < dailyState.cols; c++) {
    const col = document.createElement('button');
    col.className = 'col';
    col.setAttribute('aria-label', `Drop in column ${c + 1}`);
    col.onclick = () => handleDailyMove(c);
    for (let r = 0; r < dailyState.rows; r++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.p = '-1';
      dailyCellEls[r * dailyState.cols + c] = cell;
      col.append(cell);
    }
    b.append(col);
  }
}

function renderDailyBoard() {
  const left = Math.max(0, dailyPuzzle.maxMoves - dailyMovesUsed);
  $('#dailyMovesBadge').textContent = `Moves left: ${left}`;

  const cols = $('#dailyBoard').children;
  for (let c = 0; c < cols.length; c++) {
    cols[c].disabled = dailyState.over || dailyState.turn !== 0;
  }

  for (let i = 0; i < dailyState.g.length; i++) {
    const cell = dailyCellEls[i];
    const p = dailyState.g[i];
    if (Number(cell.dataset.p) !== p) {
      cell.dataset.p = String(p);
      cell.textContent = '';
      if (p >= 0) {
        const d = document.createElement('div');
        d.className = `d${i === dailyState.last ? ' drop' : ''}`;
        d.style.setProperty('--c', COLORS[p]);
        d.style.setProperty('--r', String(Math.floor(i / dailyState.cols)));
        cell.append(d);
      }
    }
    if (p >= 0 && cell.firstChild) {
      cell.firstChild.classList.toggle('w', Boolean(dailyState.win && dailyState.win.includes(i)));
    }
  }
}

function handleDailyMove(c) {
  if (!dailyState || dailyState.over || dailyState.turn !== 0) return;
  if (!playMove(dailyState, c)) return;
  dailyMovesUsed++;
  audio.drop(c);
  audio.vibrate(15);
  renderDailyBoard();

  if (dailyState.over && dailyState.turn === 0 && !dailyState.draw) {
    // Player won!
    dailySolved = true;
    dailyAttempts++;
    const timeSec = Math.max(1, Math.round((Date.now() - dailyStartTime) / 1000));
    const outcome = recordDailyOutcome({
      dateStr: dailyPuzzle.dateStr,
      movesUsed: dailyMovesUsed,
      attempts: dailyAttempts,
      timeSec,
    });
    audio.dailyComplete();
    fx.celebrate(COLORS[0], $('#dailyBoard'), () => audio.pop());
    $('#dailyMsg').textContent = `Solved in ${dailyMovesUsed} move${dailyMovesUsed === 1 ? '' : 's'}! +${outcome.xpEarned} XP`;
    $('#dailyStreakBadge').textContent = `🔥 Streak: ${outcome.streak}`;
    $('#dailyShareBtn').hidden = false;
    updateTopBar();
    renderDailyCalendar();
    logAnalytics('daily_completed', { dateStr: dailyPuzzle.dateStr, movesUsed: dailyMovesUsed });
    return;
  }

  if (dailyMovesUsed >= dailyPuzzle.maxMoves || dailyState.over) {
    dailyAttempts++;
    audio.err();
    $('#dailyMsg').textContent = 'Out of moves! Tap Reset to try again.';
    dailyState.over = true;
    renderDailyBoard();
    return;
  }

  // Opponent responds in multi-move puzzles
  dailyAiTimer = setTimeout(() => {
    if (!dailyState || dailyState.over) return;
    const aiCol = chooseAIMove(dailyState, 'hard');
    if (aiCol !== null && playMove(dailyState, aiCol)) {
      audio.drop(aiCol);
      renderDailyBoard();
      if (dailyState.over) {
        dailyAttempts++;
        audio.lose();
        $('#dailyMsg').textContent = 'Opponent blocked or won! Tap Reset to try again.';
      }
    }
  }, 380);
}

$('#dailyHintBtn').onclick = () => {
  if (!dailyPuzzle) return;
  toast(dailyPuzzle.hint);
};
$('#dailyResetBtn').onclick = resetDailyBoard;
$('#dailyShareBtn').onclick = () => {
  const stats = getStats();
  const txt = formatDailyShareText(dailyPuzzle, {
    solved: dailySolved,
    attempts: Math.max(1, dailyAttempts),
    movesUsed: dailyMovesUsed || dailyPuzzle.maxMoves,
    streak: stats.dailyStreak,
  });
  shareText(txt, 'Daily Drop result copied!');
};

function renderDailyCalendar() {
  const cal = $('#dailyCalendar');
  cal.innerHTML = '';
  const hist = getDailyHistory();
  const now = new Date();
  for (let i = 20; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const ds = getUTCDateString(d);
    const cell = document.createElement('div');
    cell.className = `cal-day${hist[ds]?.solved ? ' done' : ''}${i === 0 ? ' today' : ''}`;
    cell.textContent = String(d.getUTCDate());
    cell.title = `${ds}${hist[ds]?.solved ? ' (Solved)' : ''}`;
    cal.append(cell);
  }
}

/* =========================================
   LEADERBOARD, PROFILE, SETTINGS
   ========================================= */
function renderLeaderboardView() {
  const rows = getLocalLeaderboard();
  const list = $('#leaderboardList');
  list.innerHTML = rows
    .map(
      (r, idx) => `
    <div class="lb-row ${r.isMe ? 'me' : ''}">
      <span class="lb-rank">${idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}</span>
      <span style="font-size:1.3rem">${r.avatar}</span>
      <div style="flex:1;min-width:0">
        <div style="font-weight:700">${escapeHtml(r.name)}${r.isMe ? ' (You)' : ''}</div>
        <div style="font-size:0.78rem;color:var(--mute)">${r.wins} wins · ${r.xp} XP</div>
      </div>
      ${!r.isMe ? `<button class="btn alt sm" data-remove-friend="${escapeHtml(r.id)}">Remove</button>` : ''}
    </div>`
    )
    .join('');

  list.querySelectorAll('[data-remove-friend]').forEach((btn) => {
    btn.onclick = () => {
      removeFriend(btn.dataset.removeFriend);
      renderLeaderboardView();
      toast('Friend removed');
    };
  });
}

$('#addFriendBtn').onclick = () => {
  const val = $('#friendInput').value.trim();
  if (!val) return;
  addFriend({ name: val, avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)] });
  $('#friendInput').value = '';
  renderLeaderboardView();
  toast('Friend added to local leaderboard!');
};

function renderProfileView() {
  const prof = getProfile();
  const stats = getStats();
  const prog = getProgression();
  const lvl = getLevelInfo(prog.xp);

  $('#profLevelTitle').textContent = `Level ${lvl.level} · ${lvl.title}`;
  $('#profIdText').textContent = prof.id;
  $('#profXpText').textContent = `${lvl.currentLevelXp} / ${lvl.nextLevelXp} XP`;
  $('#profXpFill').style.width = `${lvl.progressPct}%`;
  $('#profNameInput').value = prof.name;

  const avGrid = $('#avatarGrid');
  avGrid.innerHTML = '';
  AVATARS.forEach((av) => {
    const b = document.createElement('button');
    b.className = 'avatar-btn';
    b.textContent = av;
    b.setAttribute('aria-pressed', String(prof.avatar === av));
    b.onclick = () => {
      saveProfile({ avatar: av });
      updateTopBar();
      renderProfileView();
    };
    avGrid.append(b);
  });

  const winPct = stats.totalGames > 0 ? Math.round((stats.wins / stats.totalGames) * 100) : 0;
  $('#statsGrid').innerHTML = `
    <div class="stat-box"><div class="stat-val">${stats.totalGames}</div><div class="stat-lbl">Games</div></div>
    <div class="stat-box"><div class="stat-val">${stats.wins}</div><div class="stat-lbl">Wins</div></div>
    <div class="stat-box"><div class="stat-val">${winPct}%</div><div class="stat-lbl">Win Rate</div></div>
    <div class="stat-box"><div class="stat-val">${stats.bestWinStreak}</div><div class="stat-lbl">Best Streak</div></div>
    <div class="stat-box"><div class="stat-val">${stats.dailyCompleted}</div><div class="stat-lbl">Daily Drops</div></div>
    <div class="stat-box"><div class="stat-val">${stats.bestDailyStreak}</div><div class="stat-lbl">Daily Streak</div></div>
  `;

  const wh = getArcadeStats('word-hunt');
  const ut = getArcadeStats('ultimate-tic-tac-toe');
  const rr = getArcadeStats('reflex-rush');
  const mm = getArcadeStats('memory-match');
  $('#arcadeStatsGrid').innerHTML = `
    <div class="stat-box"><div class="stat-val">🔤 ${wh.gamesPlayed}</div><div class="stat-lbl">Word Hunt · ${wh.wordsFound} words</div></div>
    <div class="stat-box"><div class="stat-val">✖️ ${ut.wins}W / ${ut.losses}L</div><div class="stat-lbl">Ultimate TTT</div></div>
    <div class="stat-box"><div class="stat-val">⚡ ${rr.bestMs ? rr.bestMs + 'ms' : '—'}</div><div class="stat-lbl">Reflex Best</div></div>
    <div class="stat-box"><div class="stat-val">🃏 ${mm.bestTimeSec ? mm.bestTimeSec + 's' : mm.gamesPlayed + ' played'}</div><div class="stat-lbl">Memory Match</div></div>
  `;

  $('#achList').innerHTML = ACHIEVEMENTS.map((a) => {
    const unlocked = Boolean(prog.unlockedAchievements[a.id]);
    return `<div class="ach-item ${unlocked ? 'unlocked' : ''}">
      <span style="font-size:1.4rem">${a.icon}</span>
      <div>
        <div style="font-weight:700;font-size:0.88rem">${a.title}</div>
        <div style="font-size:0.75rem;color:var(--mute)">${a.description}</div>
      </div>
    </div>`;
  }).join('');

  const hist = getMatchHistory().slice(0, 8);
  $('#matchHistoryList').innerHTML =
    hist.length === 0
      ? '<p class="note">No matches played yet.</p>'
      : hist
          .map(
            (m) => `<div class="lb-row">
        <span>${m.result === 'win' ? '🏆' : m.result === 'draw' ? '🤝' : '🎮'}</span>
        <div style="flex:1"><strong>${m.mode.toUpperCase()}</strong> · ${m.moves} moves</div>
        <span class="note" style="margin:0">+${m.xpEarned} XP</span>
      </div>`
          )
          .join('');
}

$('#saveProfileBtn').onclick = () => {
  const name = $('#profNameInput').value.trim();
  if (!name) return toast('Enter a display name');
  saveProfile({ name });
  updateTopBar();
  toast('Profile saved!');
};

function renderSettingsView() {
  const s = getSettings();
  $('#sfxVolRange').value = String(audio.sfxVolume);
  $('#musVolRange').value = String(audio.musicVolume);
  $('#hapticsToggle').checked = audio.hapticsOn;
  $('#timerSelect').value = String(s.turnTimerSec || 0);
  const themeSel = $('#themeModeSelect');
  if (themeSel) themeSel.value = getThemeMode();
  $('#reducedMotionToggle').checked = Boolean(s.reducedMotion);
  $('#analyticsToggle').checked = Boolean(s.analyticsConsent);
}

$('#sfxVolRange').oninput = (e) => audio.setSfxVolume(Number(e.target.value));
$('#musVolRange').oninput = (e) => audio.setMusicVolume(Number(e.target.value));
$('#hapticsToggle').onchange = (e) => audio.setHapticsOn(e.target.checked);
$('#timerSelect').onchange = (e) => saveSettings({ turnTimerSec: Number(e.target.value) });
const themeSelEl = $('#themeModeSelect');
if (themeSelEl) {
  themeSelEl.onchange = (e) => {
    const mode = e.target.value;
    try { localStorage.setItem('bg_theme_mode_v1', mode); } catch {}
    applyThemeMode(mode);
  };
}
const bottomNavEl = $('#bottomNav');
if (bottomNavEl) {
  bottomNavEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.bnav-btn');
    if (!btn) return;
    const target = btn.dataset.nav;
    if (target === 'games') { openGames(); return; }
    if (target === 'menu') { goHome(); return; }
    if (target) showView(target);
  });
}
const surpriseBtn = $('#surpriseMeBtn');
if (surpriseBtn) {
  surpriseBtn.onclick = () => {
    const pick = ARCADE_GAMES[Math.floor(Math.random() * ARCADE_GAMES.length)];
    if (pick) launchArcadeGame(pick.id);
  };
}
$('#reducedMotionToggle').onchange = (e) => {
  saveSettings({ reducedMotion: e.target.checked });
  applySettings();
};
$('#analyticsToggle').onchange = (e) => {
  saveSettings({ analyticsConsent: e.target.checked });
  toast(e.target.checked ? 'Local insights enabled' : 'Local insights disabled');
};

$('#exportDataBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(exportAllData(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'drop-four-data.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Data exported!');
};

$('#deleteDataBtn').onclick = () => {
  if (!confirm('Delete all your local Drop Four stats, XP, and profile?')) return;
  deleteAllData();
  updateTopBar();
  applySettings();
  renderProfileView();
  toast('All local data deleted');
};

/* =========================================
   HELPERS & KEYBOARD SHORTCUTS
   ========================================= */
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function shareText(text, fallbackMsg = 'Copied to clipboard!') {
  if (navigator.share) {
    navigator.share({ text }).catch(() => copyFallback(text, fallbackMsg));
  } else {
    copyFallback(text, fallbackMsg);
  }
}

function copyFallback(text, msg) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => toast(msg), () => toast(text));
  } else {
    toast(text);
  }
}

window.addEventListener('keydown', (e) => {
  if (e.target && e.target.matches('input, textarea, select')) return;
  if (e.key === 'Escape') {
    $('#resultsModal').hidden = true;
    $('#leaveModal').hidden = true;
    const howTo = $('#howToModal');
    if (howTo) howTo.hidden = true;
    closeDrawer();
    return;
  }
  if (/^[1-8]$/.test(e.key)) {
    const col = Number(e.key) - 1;
    if (currentView === 'game') handleGameColumnClick(col);
    else if (currentView === 'daily') handleDailyMove(col);
  }
});

window.addEventListener('popstate', () => {
  suppressHistoryPush = true;
  try {
    const h = location.hash;
    if (!h || h === '#' || h === '#/') {
      destroyActiveArcadeGame();
      cleanupActiveMatch();
      showView('menu');
      return;
    }
    if (h.startsWith('#/')) {
      const slug = h.slice(2);
      const arcadeGame = ARCADE_GAMES.find((g) => !g.native && g.id === slug);
      if (arcadeGame) {
        cleanupActiveMatch();
        launchArcadeGame(slug);
        return;
      }
      const slugMap = {
        'drop-four': 'localSetup',
        'drop-four/ai': 'aiSetup',
        'drop-four/online': 'friendsSetup',
        daily: 'daily',
        leaderboard: 'leaderboard',
        profile: 'profile',
        settings: 'settings',
      };
      const targetView = slugMap[slug] || 'menu';
      destroyActiveArcadeGame();
      cleanupActiveMatch();
      showView(targetView);
    }
  } finally {
    suppressHistoryPush = false;
  }
});

/* =========================================
   INIT
   ========================================= */
updateTopBar();
applySettings();
paintAudioButtons();
updateOnlineStatus();
refreshHomeCards();

const params = new URLSearchParams(location.search);
if (params.get('uttt')) {
  launchArcadeGame('ultimate-tic-tac-toe', { joinCode: params.get('uttt') });
} else if (params.get('mem')) {
  launchArcadeGame('memory-match', { joinCode: params.get('mem') });
} else if (/^#[A-Z]{4}$/i.test(location.hash)) {
  joinByCode(location.hash.slice(1));
} else if (location.hash.startsWith('#/')) {
  suppressHistoryPush = true;
  try {
    const slug = location.hash.slice(2);
    const arcadeGame = ARCADE_GAMES.find((g) => !g.native && g.id === slug);
    if (arcadeGame) {
      launchArcadeGame(slug);
    } else {
      const slugMap = {
        'drop-four': 'localSetup',
        'drop-four/ai': 'aiSetup',
        'drop-four/online': 'friendsSetup',
        daily: 'daily',
        leaderboard: 'leaderboard',
        profile: 'profile',
        settings: 'settings',
      };
      if (slug === 'lobby') {
        const saved = loadActiveRoomSession();
        if (saved?.roomCode) {
          const prof = getProfile();
          if (saved.role === 'host') {
            network.hostRoom({ name: prof.name, avatar: prof.avatar }, { code: saved.roomCode });
          } else {
            network.joinRoom(saved.roomCode, { name: prof.name, avatar: prof.avatar });
          }
        } else {
          showView('friendsSetup', { replace: true });
        }
      } else if (slugMap[slug]) {
        showView(slugMap[slug]);
      } else {
        showView('menu', { replace: true });
      }
    }
  } finally {
    suppressHistoryPush = false;
  }
} else {
  const saved = loadActiveRoomSession();
  if (saved?.roomCode && saved.role === 'host') {
    const prof = getProfile();
    network.hostRoom({ name: prof.name, avatar: prof.avatar }, { code: saved.roomCode });
  } else {
    showView('menu', { replace: true });
  }
}
