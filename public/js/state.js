import { getChampion } from './ddragon.js';

export const state = {
  user: null,
  demoAvailable: false,
  gameData: null,
  stats: {},
  currentRoute: { name: 'champions', param: null },
};

export function normalizeText(str) {
  return String(str ?? '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function renderAvatarHtml(username, avatarChampion, className = 'user-avatar') {
  const champ = avatarChampion ? getChampion(avatarChampion) : null;
  if (champ?.iconUrl) {
    return `<span class="${className} has-img"><img src="${escapeHtml(champ.iconUrl)}" alt="${escapeHtml(champ.name)}" class="avatar-champ-img" /></span>`;
  }
  const initial = (username || '?')[0].toUpperCase();
  return `<span class="${className}">${escapeHtml(initial)}</span>`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDatePl(sqliteDateStr) {
  if (!sqliteDateStr) return '';
  const normalized = sqliteDateStr.includes('T') ? sqliteDateStr : `${sqliteDateStr.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return sqliteDateStr;
  return d.toLocaleDateString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTimePl(sqliteDateStr) {
  if (!sqliteDateStr) return '';
  const normalized = sqliteDateStr.includes('T') ? sqliteDateStr : `${sqliteDateStr.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return sqliteDateStr;
  return d.toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function navigate(hash) {
  if (window.location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = hash;
  }
}

export function parseRoute(hash) {
  const clean = (hash || '#/champions').replace(/^#/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 0 || parts[0] === 'champions') {
    return { name: 'champions', param: null };
  }
  if (parts[0] === 'champion' && parts[1]) {
    return { name: 'champion', param: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === 'explore') {
    return { name: 'explore', param: null };
  }
  if (parts[0] === 'roulette') {
    return { name: 'roulette', param: null };
  }
  if (parts[0] === 'leaderboard') {
    return { name: 'leaderboard', param: null };
  }
  if (parts[0] === 'compare') {
    return { name: 'compare', param: parts.slice(1).join('/') || null };
  }
  if (parts[0] === 'user' && parts[1]) {
    return { name: 'user', param: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === 'my-builds') {
    return { name: 'my-builds', param: null };
  }
  if (parts[0] === 'build' && parts[1]) {
    return { name: 'build', param: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === 'admin') {
    return { name: 'admin', param: null };
  }
  return { name: 'champions', param: null };
}
