import { DEFAULT_SETTINGS } from '../config/gameConfig.js';

const SETTINGS_KEY = 'vx99_nightstalker_settings_v3';
const RECORD_KEY = 'vx99_nightstalker_record_v2';

export const DEFAULT_RECORD = {
  highScore: 0,
  bestWave: 0,
  totalKills: 0,
  sortiesPlayed: 0,
  bossesDestroyed: 0,
  buildingsCollapsed: 0,
  unlockedAchievements: [],
  recentSorties: [],
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPilotRecord() {
  try {
    const raw = localStorage.getItem(RECORD_KEY);
    if (!raw) return { ...DEFAULT_RECORD };
    return { ...DEFAULT_RECORD, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_RECORD };
  }
}

export function recordSortieResult(summary) {
  const current = loadPilotRecord();
  const mergedAchievements = Array.from(
    new Set([...(current.unlockedAchievements || []), ...(summary.achievements || [])])
  );
  const entry = {
    id: Date.now(),
    mode: summary.mode,
    difficulty: summary.difficulty,
    score: summary.score,
    kills: summary.kills,
    wave: summary.wave,
    victory: Boolean(summary.victory),
    date: new Date().toLocaleDateString(),
  };

  const next = {
    highScore: Math.max(current.highScore || 0, summary.score || 0),
    bestWave: Math.max(current.bestWave || 0, summary.wave || 0),
    totalKills: (current.totalKills || 0) + (summary.kills || 0),
    sortiesPlayed: (current.sortiesPlayed || 0) + 1,
    bossesDestroyed: (current.bossesDestroyed || 0) + (summary.bossesDestroyed || 0),
    buildingsCollapsed: (current.buildingsCollapsed || 0) + (summary.bldKills || 0),
    unlockedAchievements: mergedAchievements,
    recentSorties: [entry, ...(current.recentSorties || [])].slice(0, 6),
  };

  try {
    localStorage.setItem(RECORD_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
