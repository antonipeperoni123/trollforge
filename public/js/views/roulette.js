import { api } from '../api.js';
import {
  LANES,
  SKILL_ORDERS,
  STAT_SHARD_ROWS,
  computeBuildStats,
  formatRolePl,
  generateSkillLevels,
  getChampion,
  getItem,
  getKeystone,
  getRune,
  getRuneTree,
  getShardInfo,
  getSpell,
  renderStatsChipsHtml,
} from '../ddragon.js';
import { escapeHtml, state } from '../state.js';
import { renderTrollBadge } from '../components/buildCard.js';
import { showToast } from '../components/toast.js';
import { downloadBuildCardPng, downloadLolItemSet, openLolExportModal } from '../utils/exportTools.js';

const TEAM_ROLES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];

let activeMode = 'community'; // 'community' | 'teams' | 'team5' | 'custom10' | 'random'

let teamsOnlyState = {
  rawInput: '',
  assignRoles: true,
  blue: [], // [{ name, role }]
  red: [],  // [{ name, role }]
};

let team5Opts = {
  source: 'mix', // 'mix' | 'community' | 'random'
  players: { TOP: '', JUNGLE: '', MID: '', ADC: '', SUPPORT: '' },
};
let team5Locks = [false, false, false, false, false];
let lastTeam5 = null;

let custom10Opts = {
  source: 'mix', // 'mix' | 'community' | 'random'
  bluePlayers: { TOP: '', JUNGLE: '', MID: '', ADC: '', SUPPORT: '' },
  redPlayers: { TOP: '', JUNGLE: '', MID: '', ADC: '', SUPPORT: '' },
};
let custom10Locks = Array(10).fill(false);
let lastCustom10 = null;

let communityOpts = {
  source: 'all', // 'all' | 'mine' | 'bookmarked'
  lane: 'ALL',
  minTroll: 0,
  author: 'ALL',
  noRepeat: true,
};

let randomOpts = {
  lane: 'RANDOM',
  role: 'ALL',
  includeBoots: true,
};

let lastCommunityId = null;
let lastRandomBuild = null;

function parseTeamPlayerNames(raw) {
  return String(raw || '')
    .split(/\r?\n|,|;/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function rollTeamsOnly(names) {
  const shuffled = [...names];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const blueCount = Math.ceil(shuffled.length / 2);
  const blue = shuffled.slice(0, Math.min(5, blueCount)).map((name, idx) => ({
    name,
    role: TEAM_ROLES[idx] || 'FLEX',
  }));
  const red = shuffled.slice(Math.min(5, blueCount), 10).map((name, idx) => ({
    name,
    role: TEAM_ROLES[idx] || 'FLEX',
  }));
  teamsOnlyState.blue = blue;
  teamsOnlyState.red = red;
}

function copyTeamsOnlyToDiscord() {
  const formatSide = (list) =>
    list
      .map((p) =>
        teamsOnlyState.assignRoles ? `• **${p.role}**: ${p.name}` : `• ${p.name}`
      )
      .join('\n');
  const lines = [
    '**🎲 TrollForge — Wylosowane drużyny 5v5!**',
    '',
    '🔵 **BLUE SIDE**',
    formatSide(teamsOnlyState.blue) || '*brak*',
    '',
    '🔴 **RED SIDE**',
    formatSide(teamsOnlyState.red) || '*brak*',
  ];
  navigator.clipboard
    .writeText(lines.join('\n'))
    .then(() => showToast('Składy drużyn skopiowane na Discorda!', 'success'))
    .catch(() => showToast('Nie udało się skopiować automatycznie.', 'error'));
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateFunnyTitle(champName, lane, itemIds) {
  const { totals } = computeBuildStats(itemIds);
  const prefixes = [];
  if (totals.ap >= 250) prefixes.push('Full AP', 'Nuklearny', 'Czarodziej');
  if (totals.crit >= 50) prefixes.push('Full Crit', 'Krytyczny', 'Snajper');
  if (totals.as >= 90) prefixes.push('Karabin', 'Turbo AS', 'Młynek');
  if (totals.hp >= 1200 || totals.armor >= 110) prefixes.push('Nieśmiertelny', 'Betonowy', 'Ściana');
  if (totals.msPct >= 14) prefixes.push('Speed Demon', 'F1', 'Pocisk');
  if (totals.lethality >= 25) prefixes.push('One-Shot', 'Zabójczy', 'Cień');

  const fallbackPrefixes = ['Zakazany', 'Sekretny', 'Totalny Troll', 'Report x9', 'Zaskakujący', 'Szalony'];
  const prefix = pickRandom(prefixes.length ? prefixes : fallbackPrefixes);

  const suffixes = [
    'z EUNE',
    '„Co on buduje?”',
    '0% Winrate',
    'Łamacz Mety',
    'Bicz Soloki',
    'Dla Odważnych',
  ];
  return `${prefix} ${champName} ${lane} — ${pickRandom(suffixes)}`.slice(0, 80);
}

function buildRandomRoll(forcedLane = null, excludeChampIds = null) {
  const gd = state.gameData;
  if (!gd || !gd.champions.length) return null;

  let champPool =
    forcedLane || randomOpts.role === 'ALL'
      ? gd.champions
      : gd.champions.filter((c) => c.tags.includes(randomOpts.role));
  if (excludeChampIds && excludeChampIds.size) {
    const filtered = champPool.filter((c) => !excludeChampIds.has(c.id));
    if (filtered.length) champPool = filtered;
  }
  const champ = pickRandom(champPool.length ? champPool : gd.champions);
  const lane = forcedLane || (randomOpts.lane === 'RANDOM' ? pickRandom(LANES) : randomOpts.lane);

  const bootPool = gd.items.filter(
    (i) => i.isBoot && i.isCompleted && (lane === 'ARAM' || !i.isAramOnly)
  );
  const mainPool = gd.items.filter(
    (i) => i.isCompleted && !i.isBoot && (lane === 'ARAM' || !i.isAramOnly)
  );
  const fallbackPool = gd.items.filter((i) => lane === 'ARAM' || !i.isAramOnly);

  const items = [];
  if (randomOpts.includeBoots && bootPool.length) {
    items.push(pickRandom(bootPool).id);
  }

  const used = new Set(items);
  let attempts = 0;
  while (items.length < 6 && attempts < 150) {
    attempts += 1;
    const candidate = pickRandom(mainPool.length ? mainPool : fallbackPool);
    if (!candidate) break;
    if (used.has(candidate.id)) continue;
    items.push(candidate.id);
    used.add(candidate.id);
  }

  const starterPool = gd.items.filter((i) => i.isStarter);
  const starterItems = starterPool.length ? [pickRandom(starterPool).id] : [];

  const pTree = pickRandom(gd.runeTrees);
  const keystone = pTree?.keystones?.length ? pickRandom(pTree.keystones) : null;
  const primaryPerks = (pTree?.slots || [])
    .slice(1, 4)
    .map((row) => (row.length ? pickRandom(row).id : null))
    .filter(Boolean);
  const sTreePool = gd.runeTrees.filter((t) => t.id !== pTree?.id);
  const sTree = sTreePool.length ? pickRandom(sTreePool) : null;
  const secondaryRows = [1, 2, 3].sort(() => Math.random() - 0.5).slice(0, 2);
  const secondaryPerks = secondaryRows
    .map((idx) => (sTree?.slots?.[idx]?.length ? pickRandom(sTree.slots[idx]).id : null))
    .filter(Boolean);
  const shards = STAT_SHARD_ROWS.map((row) => pickRandom(row).key);

  const classicSpells = gd.spells.slice(0, 9);
  const spellPool = lane === 'JUNGLE' ? classicSpells : classicSpells.filter((s) => s.id !== 'SummonerSmite');
  const sp1 =
    lane === 'JUNGLE' && gd.spellsById['SummonerSmite']
      ? gd.spellsById['SummonerSmite']
      : pickRandom(spellPool.length ? spellPool : classicSpells);
  const sp2Pool = (spellPool.length ? spellPool : classicSpells).filter((s) => s.id !== sp1?.id);
  const sp2 = sp2Pool.length ? pickRandom(sp2Pool) : sp1;

  const skillOrder = pickRandom(SKILL_ORDERS);
  const { totals } = computeBuildStats(items);
  const tags = [];
  if (totals.ap >= 250) tags.push('Full AP');
  if (totals.crit >= 50) tags.push('Full Crit');
  if (totals.as >= 90) tags.push('On-Hit');
  if (totals.hp >= 1200) tags.push('Tank');
  if (totals.msPct >= 14) tags.push('Speed Demon');
  if (totals.lethality >= 25) tags.push('One-Shot');
  if (!tags.length) tags.push('Działa w Ironie');

  const trollLevel = Math.floor(Math.random() * 3) + 3;

  return {
    championId: champ.id,
    title: generateFunnyTitle(champ.name, lane, items),
    lane,
    trollLevel,
    items,
    starterItems,
    situationalItems: [],
    primaryRuneTree: pTree?.id ?? null,
    keystoneId: keystone?.id ?? null,
    secondaryRuneTree: sTree?.id ?? null,
    runes: { primaryPerks, secondaryPerks, shards },
    spell1Id: sp1?.id ?? 'SummonerFlash',
    spell2Id: sp2?.id ?? 'SummonerDot',
    skillOrder,
    skillLevels: generateSkillLevels(skillOrder),
    tags: tags.slice(0, 5),
    guide: `Wylosowano w Generatorze Losowym! Zagraj ${champ.name} na ${lane} z maksowaniem ${skillOrder} i powodzenia w lobby — wyłącz pingi przed 1:30.`,
  };
}

function renderBuildShowcase(build, { isCommunity = false, isSpinning = false } = {}) {
  if (!build) return '';
  const champ = getChampion(build.championId);
  if (!champ) return '';

  const primaryTree = getRuneTree(build.primaryRuneTree);
  const keystone = getKeystone(build.keystoneId);
  const secondaryTree = getRuneTree(build.secondaryRuneTree);
  const spell1 = getSpell(build.spell1Id);
  const spell2 = getSpell(build.spell2Id);
  const statsInfo = computeBuildStats(build.items);

  const wins = Number(build.winCount || 0);
  const losses = Number(build.lossCount || 0);
  const totalGames = wins + losses;
  const wrPct = totalGames > 0 ? Math.round((wins / totalGames) * 100) : null;

  const itemsHtml = (build.items || Array(6).fill(null))
    .slice(0, 6)
    .map((itemId, idx) => {
      const item = itemId ? getItem(itemId) : null;
      if (!item) {
        return `<div class="detail-item-card" style="opacity:0.55;"><div style="width:48px;height:48px;border-radius:7px;border:1px dashed var(--border);display:grid;place-items:center;">${idx + 1}</div><div class="detail-item-name">Pusty slot</div></div>`;
      }
      return `
        <div class="detail-item-card" data-tt-item="${escapeHtml(item.id)}">
          <img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" />
          <div>
            <div class="detail-item-name">${escapeHtml(item.name)}</div>
            <div class="detail-item-gold">${item.gold.toLocaleString('pl-PL')} zł</div>
          </div>
        </div>
      `;
    })
    .join('');

  const extraItemsHtml =
    (build.starterItems || []).length || (build.situationalItems || []).length
      ? `<div class="extra-items-grid">
          ${
            (build.starterItems || []).length
              ? `<div>
                  <div class="form-label" style="margin-bottom:6px;">Itemy startowe</div>
                  <div class="toolbar-group">
                    ${build.starterItems
                      .map((id) => {
                        const it = getItem(id);
                        return it
                          ? `<div class="item-slot-mini" style="width:44px;height:44px;" data-tt-item="${escapeHtml(it.id)}"><img src="${escapeHtml(it.iconUrl)}" alt="${escapeHtml(it.name)}" /></div>`
                          : '';
                      })
                      .join('')}
                  </div>
                </div>`
              : ''
          }
          ${
            (build.situationalItems || []).length
              ? `<div>
                  <div class="form-label" style="margin-bottom:6px;">Zamienniki sytuacyjne</div>
                  <div class="toolbar-group">
                    ${build.situationalItems
                      .map((id) => {
                        const it = getItem(id);
                        return it
                          ? `<div class="item-slot-mini" style="width:44px;height:44px;" data-tt-item="${escapeHtml(it.id)}"><img src="${escapeHtml(it.iconUrl)}" alt="${escapeHtml(it.name)}" /></div>`
                          : '';
                      })
                      .join('')}
                  </div>
                </div>`
              : ''
          }
        </div>`
      : '';

  return `
    <div class="roulette-stage ${isSpinning ? 'roulette-spinning' : ''}">
      <section class="champ-hero" style="min-height:220px;">
        <img class="champ-hero-bg" src="${escapeHtml(champ.splashUrl)}" alt="${escapeHtml(champ.name)}" onerror="this.style.display='none';" />
        <div class="champ-hero-scrim"></div>
        <div class="champ-hero-content">
          <div class="champ-hero-left">
            <img class="champ-hero-avatar" src="${escapeHtml(champ.iconUrl)}" alt="${escapeHtml(champ.name)}" />
            <div>
              <div class="build-meta-row" style="margin-bottom:6px;">
                <span class="lane-badge">${escapeHtml(build.lane)}</span>
                ${renderTrollBadge(build.trollLevel)}
                ${isCommunity && build.status === 'draft' ? `<span class="status-badge draft">Szkic prywatny</span>` : ''}
                ${isCommunity && wrPct !== null ? `<span class="wr-pill ${wrPct >= 50 ? 'good' : 'bad'}">${wrPct}% WR (${totalGames})</span>` : ''}
              </div>
              <h2 class="hero-title" style="font-size:clamp(22px,3vw,32px);margin-bottom:4px;">${escapeHtml(build.title)}</h2>
              <div style="color:var(--text-soft);font-size:14px;">
                ${escapeHtml(champ.name)} — ${escapeHtml(champ.title)}
                ${
                  isCommunity && build.authorName
                    ? ` • Autor: <a href="#/user/${encodeURIComponent(build.authorName)}" class="author-link"><strong>${escapeHtml(build.authorName)}</strong></a> <span style="color:var(--text-muted);">${escapeHtml(build.authorTag || '')}</span>`
                    : ''
                }
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="detail-action-bar">
        <div class="toolbar-group">
          ${
            isCommunity && build.id
              ? `
                <a href="#/build/${build.id}" class="btn btn-primary btn-sm">👁 Otwórz pełną stronę builda</a>
                <button type="button" class="btn btn-outline btn-sm" id="btn-rul-save">🧬 Remixuj</button>
              `
              : `<button type="button" class="btn btn-primary btn-sm" id="btn-rul-save">💾 Zapisz / Opublikuj ten build</button>`
          }
          <button type="button" class="btn btn-gold btn-sm" id="btn-rul-copy-lol">📋 Do LoL-a</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-rul-dl-json">⬇ .json</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-rul-png">🖼 Karta PNG</button>
        </div>
        <a href="#/champion/${encodeURIComponent(champ.id)}" class="btn btn-ghost btn-sm">Inne buildy na ${escapeHtml(champ.name)}</a>
      </div>

      <div class="detail-grid">
        <div>
          <section class="panel">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
              <h3 class="panel-title" style="margin:0;">Przedmioty (${(build.items || []).filter(Boolean).length}/6)</h3>
              <span style="font-size:14px;font-weight:700;color:#facc15;">Łączny koszt: ${statsInfo.totalGold.toLocaleString('pl-PL')} zł</span>
            </div>
            <div class="detail-items-grid">${itemsHtml}</div>
            <div style="margin-top:16px;">
              <div class="form-label" style="margin-bottom:8px;">Suma statystyk z przedmiotów</div>
              ${renderStatsChipsHtml(build.items)}
            </div>
            ${extraItemsHtml}
          </section>

          ${
            isCommunity && build.guide
              ? `<section class="panel">
                  <h3 class="panel-title">Opis / Poradnik autora</h3>
                  <p class="guide-text">${escapeHtml(build.guide)}</p>
                </section>`
              : ''
          }
        </div>

        <div>
          <section class="panel">
            <h3 class="panel-title">Runy & Czary</h3>
            <div class="rune-detail-row" ${keystone ? `data-tt-rune="${keystone.id}"` : ''}>
              ${keystone ? `<img src="${escapeHtml(keystone.iconUrl)}" alt="${escapeHtml(keystone.name)}" />` : ''}
              <div>
                <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Główna (${escapeHtml(primaryTree?.name || '—')})</div>
                <div style="font-weight:800;color:var(--gold-bright);">${escapeHtml(keystone?.name || '—')}</div>
              </div>
            </div>
            ${
              (build.runes?.primaryPerks || []).length
                ? `<div class="toolbar-group" style="margin-bottom:10px;">
                    ${build.runes.primaryPerks
                      .map((id) => {
                        const r = getRune(id);
                        return r
                          ? `<img class="rune-mini" style="width:32px;height:32px;" src="${escapeHtml(r.iconUrl)}" alt="${escapeHtml(r.name)}" data-tt-rune="${r.id}" />`
                          : '';
                      })
                      .join('')}
                  </div>`
                : ''
            }
            <div class="rune-detail-row" ${secondaryTree ? `data-tt-tree="${secondaryTree.id}"` : ''} style="margin-bottom:10px;">
              ${secondaryTree ? `<img src="${escapeHtml(secondaryTree.iconUrl)}" alt="${escapeHtml(secondaryTree.name)}" />` : ''}
              <div>
                <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Drugorzędna</div>
                <div style="font-weight:800;color:var(--gold-bright);">${escapeHtml(secondaryTree?.name || '—')}</div>
              </div>
            </div>
            ${
              (build.runes?.secondaryPerks || []).length
                ? `<div class="toolbar-group" style="margin-bottom:10px;">
                    ${build.runes.secondaryPerks
                      .map((id) => {
                        const r = getRune(id);
                        return r
                          ? `<img class="rune-mini" style="width:30px;height:30px;" src="${escapeHtml(r.iconUrl)}" alt="${escapeHtml(r.name)}" data-tt-rune="${r.id}" />`
                          : '';
                      })
                      .join('')}
                  </div>`
                : ''
            }
            ${
              (build.runes?.shards || []).length
                ? `<div class="tags-row" style="margin-bottom:10px;">
                    ${build.runes.shards
                      .map((k) => {
                        const sh = getShardInfo(k);
                        return sh ? `<span class="stat-chip" style="font-size:11px;">${sh.icon} ${escapeHtml(sh.label)}</span>` : '';
                      })
                      .join('')}
                  </div>`
                : ''
            }
            <div style="display:flex;gap:10px;margin:12px 0;">
              ${[spell1, spell2]
                .filter(Boolean)
                .map(
                  (s) => `
                  <div class="detail-item-card" style="flex:1;" data-tt-spell="${escapeHtml(s.id)}">
                    <img src="${escapeHtml(s.iconUrl)}" alt="${escapeHtml(s.name)}" style="width:40px;height:40px;border-color:var(--border);" />
                    <div class="detail-item-name">${escapeHtml(s.name)}</div>
                  </div>
                `
                )
                .join('')}
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;padding-top:10px;border-top:1px solid var(--border-subtle);">
              <span style="color:var(--text-muted);font-size:13px;">Maksowanie skilli</span>
              <strong style="color:var(--cyan);font-size:16px;">${escapeHtml(build.skillOrder)}</strong>
            </div>
            ${
              (build.tags || []).length
                ? `<div class="tags-row" style="margin-top:12px;">${build.tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join('')}</div>`
                : ''
            }
          </section>
        </div>
      </div>
    </div>
  `;
}

export async function renderRouletteView(container, ctx) {
  container.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Ładowanie puli buildów do ruletki...</p></div>`;

  let publishedBuilds = [];
  let myAuthored = [];
  let myBookmarked = [];

  try {
    const pubRes = await api.getBuilds({ sort: 'newest' });
    if (ctx.isStale?.()) return;
    publishedBuilds = pubRes.builds || [];
    if (state.user) {
      const mineRes = await api.getMine();
      if (ctx.isStale?.()) return;
      myAuthored = mineRes.authored || [];
      myBookmarked = mineRes.bookmarked || [];
    }
  } catch (err) {
    if (ctx.isStale?.()) return;
    console.error(err);
  }

  let isSpinning = false;
  let activeTimer = null;

  const stopTimer = () => {
    if (activeTimer) {
      clearInterval(activeTimer);
      activeTimer = null;
    }
  };
  ctx.onCleanup?.(stopTimer);

  // Ensure valid source if logged out
  if (!state.user && communityOpts.source !== 'all') {
    communityOpts.source = 'all';
  }

  function getBasePool() {
    if (communityOpts.source === 'mine') return myAuthored;
    if (communityOpts.source === 'bookmarked') return myBookmarked;
    return publishedBuilds;
  }

  function getFilteredPool() {
    return getBasePool().filter((b) => {
      if (communityOpts.lane !== 'ALL' && b.lane !== communityOpts.lane) return false;
      if (communityOpts.minTroll > 0 && Number(b.trollLevel) < communityOpts.minTroll) return false;
      if (communityOpts.author !== 'ALL' && b.authorName !== communityOpts.author) return false;
      return true;
    });
  }

  function pickCommunityBuild(pool) {
    if (!pool.length) return null;
    if (communityOpts.noRepeat && pool.length >= 2 && lastCommunityId !== null) {
      const alt = pool.filter((b) => b.id !== lastCommunityId);
      if (alt.length) return pickRandom(alt);
    }
    return pickRandom(pool);
  }

  if (!lastRandomBuild) {
    lastRandomBuild = buildRandomRoll();
  }

  function getActiveCommunityBuild(pool) {
    if (!pool.length) return null;
    const found = pool.find((b) => b.id === lastCommunityId);
    if (found) return found;
    const picked = pickCommunityBuild(pool);
    lastCommunityId = picked?.id ?? null;
    return picked;
  }

  function pickOneForRole(role, usedChampIds, pool, sourceMode = team5Opts.source) {
    const pickFromCommunity = (candidates) => {
      const unique = candidates.filter((b) => !usedChampIds.has(b.championId));
      return unique.length ? pickRandom(unique) : null;
    };

    if (sourceMode === 'community' || sourceMode === 'mix') {
      const sameLane = pool.filter((b) => b.lane === role);
      let picked = pickFromCommunity(sameLane);
      if (!picked) picked = pickFromCommunity(pool);
      if (picked) {
        return { role, build: picked, isCommunity: true };
      }
      if (sourceMode === 'community') {
        return { role, build: null, isCommunity: true };
      }
    }

    const randomBuild = buildRandomRoll(role, usedChampIds);
    return { role, build: randomBuild, isCommunity: false };
  }

  function rollFullTeam5(pool) {
    const used = new Set();
    if (lastTeam5) {
      for (let i = 0; i < TEAM_ROLES.length; i++) {
        if (team5Locks[i] && lastTeam5[i]?.build?.championId) {
          used.add(lastTeam5[i].build.championId);
        }
      }
    }
    const out = [];
    for (let i = 0; i < TEAM_ROLES.length; i++) {
      if (team5Locks[i] && lastTeam5?.[i]) {
        out.push(lastTeam5[i]);
        continue;
      }
      const entry = pickOneForRole(TEAM_ROLES[i], used, pool, team5Opts.source);
      if (entry.build?.championId) used.add(entry.build.championId);
      out.push(entry);
    }
    return out;
  }

  function rollCustom10(pool) {
    const used = new Set();
    if (lastCustom10) {
      for (let i = 0; i < 10; i++) {
        if (custom10Locks[i] && lastCustom10[i]?.build?.championId) {
          used.add(lastCustom10[i].build.championId);
        }
      }
    }
    const out = [];
    for (let i = 0; i < 10; i++) {
      const team = i < 5 ? 'blue' : 'red';
      const role = TEAM_ROLES[i % 5];
      if (custom10Locks[i] && lastCustom10?.[i]) {
        out.push(lastCustom10[i]);
        continue;
      }
      const entry = pickOneForRole(role, used, pool, custom10Opts.source);
      if (entry.build?.championId) used.add(entry.build.championId);
      out.push({ ...entry, team });
    }
    return out;
  }

  function formatRosterLines(entries, playersMap) {
    const lines = [];
    for (const entry of entries) {
      const nick = (playersMap[entry.role] || '').trim();
      const label = nick ? `**${entry.role}** (${nick})` : `**${entry.role}**`;
      if (!entry.build) {
        lines.push(`• ${label}: *brak wolnego buildu w puli*`);
        continue;
      }
      const b = entry.build;
      const champ = getChampion(b.championId);
      const itemNames = (b.items || [])
        .filter(Boolean)
        .map((id) => getItem(id)?.name || `#${id}`)
        .join(', ');
      const sp1 = getSpell(b.spell1Id)?.name || '';
      const sp2 = getSpell(b.spell2Id)?.name || '';
      const keyName = getKeystone(b.keystoneId)?.name || '';
      const url = entry.isCommunity && b.id ? ` — ${window.location.origin}/b/${b.id}` : '';
      lines.push(
        `• ${label}: **${champ?.name || b.championId}** — *${b.title}*${url}\n  Itemy: ${itemNames}\n  Runa/Czary: ${keyName} | ${[sp1, sp2].filter(Boolean).join(' + ')} | ${b.skillOrder}`
      );
    }
    return lines;
  }

  function copyTeam5ToDiscord(roster) {
    const text = ['**🎰 TrollForge — Skład 5v5 dla ekipy!**', '', ...formatRosterLines(roster, team5Opts.players)].join('\n');
    navigator.clipboard
      .writeText(text)
      .then(() => showToast('Skład 5v5 skopiowany — wklej prosto na Discorda!', 'success'))
      .catch(() => showToast('Nie udało się skopiować automatycznie.', 'error'));
  }

  function copyCustom10ToDiscord(roster) {
    const blue = roster.slice(0, 5);
    const red = roster.slice(5, 10);
    const text = [
      '**⚔ TrollForge — Custom 5v5 (10 unikalnych postaci)!**',
      '',
      '🔵 **BLUE SIDE**',
      ...formatRosterLines(blue, custom10Opts.bluePlayers),
      '',
      '🔴 **RED SIDE**',
      ...formatRosterLines(red, custom10Opts.redPlayers),
    ].join('\n');
    navigator.clipboard
      .writeText(text)
      .then(() => showToast('Skład Custom 5v5 skopiowany na Discorda!', 'success'))
      .catch(() => showToast('Nie udało się skopiować automatycznie.', 'error'));
  }

  function renderRosterCard(entry, idx, { isLocked, playerNick, prefix }) {
    const b = entry.build;
    if (!b) {
      return `
        <article class="panel team5-card ${isLocked ? 'team5-card-locked' : ''}" style="opacity:0.7;">
          <div class="team5-head">
            <span class="lane-badge">${entry.role}</span>
            <div class="toolbar-group" style="gap:4px;">
              <button type="button" class="btn btn-ghost btn-xs" data-${prefix}-reroll="${idx}" ${isLocked ? 'disabled' : ''}>🎲</button>
            </div>
          </div>
          <div style="color:var(--text-muted);font-size:13px;padding:18px 0;text-align:center;">
            Za mało unikalnych buildów w puli — przełącz na <strong>Mix</strong>!
          </div>
        </article>
      `;
    }
    const champ = getChampion(b.championId);
    const keystone = getKeystone(b.keystoneId);
    const sp1 = getSpell(b.spell1Id);
    const sp2 = getSpell(b.spell2Id);
    return `
      <article class="panel team5-card ${isLocked ? 'team5-card-locked' : ''}">
        <div class="team5-head">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="lane-badge">${entry.role}</span>
            ${playerNick ? `<strong style="font-size:13px;color:var(--cyan);">${escapeHtml(playerNick)}</strong>` : ''}
            <span class="status-badge ${entry.isCommunity ? 'published' : 'draft'}">${entry.isCommunity ? 'Nasz' : 'Losowy'}</span>
          </div>
          <div class="toolbar-group" style="gap:4px;">
            <button type="button" class="lock-btn ${isLocked ? 'locked' : ''}" data-${prefix}-lock="${idx}" title="${isLocked ? 'Odblokuj rolę (będzie losowana)' : 'Zablokuj rolę (nie zmieni się przy losowaniu)'}">
              ${isLocked ? '🔒' : '🔓'}
            </button>
            <button type="button" class="btn btn-ghost btn-xs" data-${prefix}-reroll="${idx}" title="Przelosuj tylko tę rolę" ${isLocked ? 'disabled' : ''}>🎲</button>
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:12px;margin:10px 0;">
          ${champ ? `<img src="${escapeHtml(champ.iconUrl)}" alt="${escapeHtml(champ.name)}" style="width:52px;height:52px;border-radius:10px;border:2px solid var(--gold);flex-shrink:0;" />` : ''}
          <div style="min-width:0;flex:1;">
            ${
              entry.isCommunity && b.id
                ? `<a href="#/build/${b.id}" class="build-card-title" style="font-size:14.5px;">${escapeHtml(b.title)}</a>`
                : `<div class="build-card-title" style="font-size:14.5px;">${escapeHtml(b.title)}</div>`
            }
            <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
              <strong>${escapeHtml(champ?.name || b.championId)}</strong> • ${escapeHtml(b.skillOrder)}
            </div>
          </div>
        </div>

        <div class="items-strip" style="margin-bottom:10px;grid-template-columns:repeat(6, 36px);">
          ${(b.items || Array(6).fill(null))
            .slice(0, 6)
            .map((id) => {
              const it = id ? getItem(id) : null;
              return it
                ? `<div class="item-slot-mini" style="width:36px;height:36px;" data-tt-item="${escapeHtml(it.id)}"><img src="${escapeHtml(it.iconUrl)}" alt="${escapeHtml(it.name)}" /></div>`
                : `<div class="item-slot-mini" style="width:36px;height:36px;">·</div>`;
            })
            .join('')}
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-top:auto;">
          <div class="runes-spells-mini">
            ${keystone ? `<img class="rune-mini" style="width:26px;height:26px;" src="${escapeHtml(keystone.iconUrl)}" alt="" data-tt-rune="${keystone.id}" />` : ''}
            ${sp1 ? `<img class="spell-mini" style="width:24px;height:24px;" src="${escapeHtml(sp1.iconUrl)}" alt="" data-tt-spell="${escapeHtml(sp1.id)}" />` : ''}
            ${sp2 ? `<img class="spell-mini" style="width:24px;height:24px;" src="${escapeHtml(sp2.iconUrl)}" alt="" data-tt-spell="${escapeHtml(sp2.id)}" />` : ''}
          </div>
          <div class="toolbar-group" style="gap:4px;">
            <button type="button" class="btn btn-gold btn-xs" data-${prefix}-lol="${idx}" title="Eksportuj do klienta LoL-a">📋 LoL</button>
            ${!entry.isCommunity ? `<button type="button" class="btn btn-outline btn-xs" data-${prefix}-save="${idx}" title="Zapisz jako build">💾</button>` : ''}
          </div>
        </div>
      </article>
    `;
  }

  function renderTeamsOnlySection() {
    const parsed = parseTeamPlayerNames(teamsOnlyState.rawInput);
    const totalRolled = teamsOnlyState.blue.length + teamsOnlyState.red.length;
    const renderSide = (list, label, bannerClass) => `
      <div class="panel" style="margin-bottom:0;padding:16px;">
        <div class="team-banner ${bannerClass}">${label} (${list.length})</div>
        <div class="team-roster-list">
          ${list
            .map(
              (p, idx) => `
              <div class="team-roster-row">
                ${
                  teamsOnlyState.assignRoles
                    ? `<span class="lane-badge">${escapeHtml(p.role)}</span>`
                    : `<span class="role-pill">#${idx + 1}</span>`
                }
                <strong class="team-roster-name">${escapeHtml(p.name)}</strong>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;

    return `
      <section class="panel" style="margin-bottom:18px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <label class="form-label" for="teams-raw-input" style="margin:0;">Nicki graczy (po jednym w linii lub oddzielone przecinkiem)</label>
          <span id="teams-player-count" class="role-pill">Wpisano graczy: ${parsed.length} / 10</span>
        </div>
        <textarea
          id="teams-raw-input"
          class="textarea"
          rows="4"
          style="width:100%;"
          placeholder="np.&#10;Kamil&#10;Marek&#10;Ania&#10;Bartek&#10;Kuba&#10;Zosia..."
        >${escapeHtml(teamsOnlyState.rawInput)}</textarea>
        <div class="toolbar-group" style="justify-content:space-between;margin-top:12px;">
          <label class="toggle-chip">
            <input type="checkbox" id="teams-assign-roles" ${teamsOnlyState.assignRoles ? 'checked' : ''} />
            <span>Losuj również role (TOP / JUNGLE / MID / ADC / SUPPORT)</span>
          </label>
          <div class="toolbar-group">
            <button type="button" class="btn btn-ghost btn-xs" id="btn-teams-clear">Wyczyść</button>
            ${
              totalRolled > 0
                ? `<button type="button" class="btn btn-gold btn-sm" id="btn-teams-discord">📋 Kopiuj składy na Discorda</button>`
                : ''
            }
          </div>
        </div>
      </section>

      ${
        totalRolled > 0
          ? `
          <div class="custom5v5-grid ${isSpinning ? 'roulette-spinning' : ''}" style="margin-bottom:18px;">
            ${renderSide(teamsOnlyState.blue, '🔵 BLUE SIDE', 'team-banner-blue')}
            ${renderSide(teamsOnlyState.red, '🔴 RED SIDE', 'team-banner-red')}
          </div>

          <section class="toolbar" style="justify-content:center;gap:12px;">
            <button type="button" class="btn btn-primary" id="btn-teams-to-custom10">
              ⚔ Przenieś składy do Custom 5v5 i wylosuj buildy →
            </button>
            ${
              totalRolled <= 5
                ? `<button type="button" class="btn btn-outline" id="btn-teams-to-team5">👥 Przenieś do Team 5v5 (1 drużyna)</button>`
                : ''
            }
          </section>
        `
          : `
          <div class="empty-state">
            <h3>Gotowi na Customa?</h3>
            <p>Wpisz od 2 do 10 nicków znajomych powyżej i kliknij <strong>„🎲 Wylosuj drużyny!”</strong>. Gdy składy Ci się spodobają, jednym kliknięciem przeniesiesz je do losowania troll buildów!</p>
          </div>
        `
      }
    `;
  }

  function renderTeam5Section() {
    const pool = publishedBuilds;
    if (!lastTeam5) {
      lastTeam5 = rollFullTeam5(pool);
    }

    return `
      <section class="toolbar" style="margin-bottom:16px;gap:12px;">
        <div class="toolbar-group">
          <label style="font-size:12px;color:var(--gold);font-weight:700;text-transform:uppercase;">Źródło buildów</label>
          <select id="t5-source" class="select">
            <option value="mix" ${team5Opts.source === 'mix' ? 'selected' : ''}>Mix: Nasze buildy + Losowe uzupełnienie</option>
            <option value="community" ${team5Opts.source === 'community' ? 'selected' : ''}>Tylko nasze buildy (${pool.length})</option>
            <option value="random" ${team5Opts.source === 'random' ? 'selected' : ''}>5× Losowy chaos (Ultimate Bravery)</option>
          </select>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-ghost btn-xs" id="btn-t5-unlock-all">🔓 Odblokuj wszystkie</button>
          <button type="button" class="btn btn-gold btn-sm" id="btn-t5-discord">📋 Kopiuj skład na Discorda</button>
        </div>
      </section>

      <div class="team5-players-bar">
        ${TEAM_ROLES.map(
          (r) => `
          <div class="team5-player-input">
            <label>${r}</label>
            <input class="input" data-t5-player="${r}" placeholder="Nick kolegi..." value="${escapeHtml(team5Opts.players[r] || '')}" style="padding:6px 10px;font-size:12.5px;" />
          </div>
        `
        ).join('')}
      </div>

      <div class="team5-grid ${isSpinning ? 'roulette-spinning' : ''}">
        ${lastTeam5
          .map((entry, idx) =>
            renderRosterCard(entry, idx, {
              isLocked: team5Locks[idx],
              playerNick: (team5Opts.players[entry.role] || '').trim(),
              prefix: 't5',
            })
          )
          .join('')}
      </div>
    `;
  }

  function renderCustom10Section() {
    const pool = publishedBuilds;
    if (!lastCustom10) {
      lastCustom10 = rollCustom10(pool);
    }

    return `
      <section class="toolbar" style="margin-bottom:16px;gap:12px;">
        <div class="toolbar-group">
          <label style="font-size:12px;color:var(--gold);font-weight:700;text-transform:uppercase;">Źródło</label>
          <select id="c10-source" class="select">
            <option value="mix" ${custom10Opts.source === 'mix' ? 'selected' : ''}>Mix: Nasze + Losowe</option>
            <option value="community" ${custom10Opts.source === 'community' ? 'selected' : ''}>Tylko nasze buildy (${pool.length})</option>
            <option value="random" ${custom10Opts.source === 'random' ? 'selected' : ''}>10× Losowy chaos</option>
          </select>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-outline btn-sm" id="btn-c10-shuffle-players">🔀 Losuj drużyny z nicków</button>
          <button type="button" class="btn btn-ghost btn-xs" id="btn-c10-unlock-all">🔓 Odblokuj</button>
          <button type="button" class="btn btn-gold btn-sm" id="btn-c10-discord">📋 Kopiuj 10-tkę na Discorda</button>
        </div>
      </section>

      <div class="custom5v5-grid ${isSpinning ? 'roulette-spinning' : ''}">
        <div>
          <div class="team-banner team-banner-blue">🔵 BLUE SIDE (5 graczy)</div>
          <div class="team5-players-bar" style="grid-template-columns:repeat(auto-fit,minmax(100px,1fr));margin-bottom:12px;">
            ${TEAM_ROLES.map(
              (r) => `
              <div class="team5-player-input">
                <label>${r}</label>
                <input class="input" data-c10-blue="${r}" placeholder="Nick..." value="${escapeHtml(custom10Opts.bluePlayers[r] || '')}" style="padding:5px 8px;font-size:12px;" />
              </div>
            `
            ).join('')}
          </div>
          <div class="custom-team-col">
            ${lastCustom10
              .slice(0, 5)
              .map((entry, idx) =>
                renderRosterCard(entry, idx, {
                  isLocked: custom10Locks[idx],
                  playerNick: (custom10Opts.bluePlayers[entry.role] || '').trim(),
                  prefix: 'c10',
                })
              )
              .join('')}
          </div>
        </div>

        <div>
          <div class="team-banner team-banner-red">🔴 RED SIDE (5 graczy)</div>
          <div class="team5-players-bar" style="grid-template-columns:repeat(auto-fit,minmax(100px,1fr));margin-bottom:12px;">
            ${TEAM_ROLES.map(
              (r) => `
              <div class="team5-player-input">
                <label>${r}</label>
                <input class="input" data-c10-red="${r}" placeholder="Nick..." value="${escapeHtml(custom10Opts.redPlayers[r] || '')}" style="padding:5px 8px;font-size:12px;" />
              </div>
            `
            ).join('')}
          </div>
          <div class="custom-team-col">
            ${lastCustom10
              .slice(5, 10)
              .map((entry, i) =>
                renderRosterCard(entry, i + 5, {
                  isLocked: custom10Locks[i + 5],
                  playerNick: (custom10Opts.redPlayers[entry.role] || '').trim(),
                  prefix: 'c10',
                })
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const basePool = getBasePool();
    const authors = [...new Set(basePool.map((b) => b.authorName))].sort((a, b) =>
      a.localeCompare(b, 'pl')
    );
    if (communityOpts.author !== 'ALL' && !authors.includes(communityOpts.author)) {
      communityOpts.author = 'ALL';
    }

    const filteredPool = getFilteredPool();
    const currentBuild =
      activeMode === 'community' ? getActiveCommunityBuild(filteredPool) : lastRandomBuild;

    const controlsHtml =
      activeMode === 'teams' || activeMode === 'team5' || activeMode === 'custom10'
        ? ''
        : activeMode === 'community'
        ? `
          <section class="toolbar" style="margin-bottom:20px;gap:12px;">
            <div class="toolbar-group">
              <select id="rul-source" class="select">
                <option value="all" ${communityOpts.source === 'all' ? 'selected' : ''}>Wszystkie opublikowane (${publishedBuilds.length})</option>
                ${state.user ? `<option value="mine" ${communityOpts.source === 'mine' ? 'selected' : ''}>Tylko moje buildy (${myAuthored.length})</option>` : ''}
                ${state.user ? `<option value="bookmarked" ${communityOpts.source === 'bookmarked' ? 'selected' : ''}>Moje ulubione (${myBookmarked.length})</option>` : ''}
              </select>

              <select id="rul-c-lane" class="select">
                <option value="ALL" ${communityOpts.lane === 'ALL' ? 'selected' : ''}>Dowolna linia</option>
                ${LANES.map((l) => `<option value="${l}" ${communityOpts.lane === l ? 'selected' : ''}>${l}</option>`).join('')}
              </select>

              <select id="rul-c-troll" class="select">
                <option value="0" ${communityOpts.minTroll === 0 ? 'selected' : ''}>Dowolny poziom trolla</option>
                <option value="3" ${communityOpts.minTroll === 3 ? 'selected' : ''}>Min. 3 🔥 (Certyfikowany)</option>
                <option value="4" ${communityOpts.minTroll === 4 ? 'selected' : ''}>Min. 4 🔥 (Report x9)</option>
                <option value="5" ${communityOpts.minTroll === 5 ? 'selected' : ''}>Tylko 5 🔥 (Permaban)</option>
              </select>

              <select id="rul-c-author" class="select">
                <option value="ALL" ${communityOpts.author === 'ALL' ? 'selected' : ''}>Wszyscy autorzy</option>
                ${authors.map((a) => `<option value="${escapeHtml(a)}" ${communityOpts.author === a ? 'selected' : ''}>${escapeHtml(a)}</option>`).join('')}
              </select>
            </div>

            <div class="toolbar-group">
              <label class="toggle-chip">
                <input type="checkbox" id="rul-c-norepeat" ${communityOpts.noRepeat ? 'checked' : ''} />
                <span>Bez powtórek</span>
              </label>
              <span class="role-pill">W puli: ${filteredPool.length}</span>
            </div>
          </section>
        `
        : `
          <section class="toolbar" style="margin-bottom:20px;">
            <div class="toolbar-group">
              <label style="font-size:12px;color:var(--gold);font-weight:700;text-transform:uppercase;">Linia</label>
              <select id="rul-lane" class="select">
                <option value="RANDOM" ${randomOpts.lane === 'RANDOM' ? 'selected' : ''}>Losowa linia</option>
                ${LANES.map((l) => `<option value="${l}" ${randomOpts.lane === l ? 'selected' : ''}>${l}</option>`).join('')}
              </select>

              <label style="font-size:12px;color:var(--gold);font-weight:700;text-transform:uppercase;margin-left:8px;">Klasa</label>
              <select id="rul-role" class="select">
                <option value="ALL" ${randomOpts.role === 'ALL' ? 'selected' : ''}>Dowolna postać</option>
                ${['Fighter', 'Mage', 'Assassin', 'Marksman', 'Support', 'Tank']
                  .map(
                    (r) => `<option value="${r}" ${randomOpts.role === r ? 'selected' : ''}>${formatRolePl(r)}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="toolbar-group">
              <label class="toggle-chip">
                <input type="checkbox" id="rul-boots" ${randomOpts.includeBoots ? 'checked' : ''} />
                <span>Gwarantowane buty</span>
              </label>
              <span style="font-size:12px;color:var(--text-muted);">Zawsze unikalne, legalne itemy</span>
            </div>
          </section>
        `;

    let bodyHtml = '';
    if (activeMode === 'teams') {
      bodyHtml = renderTeamsOnlySection();
    } else if (activeMode === 'team5') {
      bodyHtml = renderTeam5Section();
    } else if (activeMode === 'custom10') {
      bodyHtml = renderCustom10Section();
    } else if (activeMode === 'community' && !currentBuild) {
      bodyHtml = `
        <div class="empty-state">
          <h3>Brak buildów w wybranej puli</h3>
          <p>Żaden z zapisanych buildów nie pasuje do ustawionych filtrów (lub jeszcze nie dodałeś własnych buildów).</p>
          <div class="toolbar-group" style="justify-content:center;">
            <button type="button" class="btn btn-outline btn-sm" id="btn-rul-reset">Wyczyść filtry</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-rul-create-new">+ Stwórz nowy build</button>
          </div>
        </div>
      `;
    } else {
      bodyHtml = renderBuildShowcase(currentBuild, {
        isCommunity: activeMode === 'community',
        isSpinning,
      });
    }

    container.innerHTML = `
      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow" style="color: var(--troll);">🎰 Troll Roulette</div>
            <h1 class="hero-title">${activeMode === 'teams' ? 'Losowanie Drużyn 5v5 (Bez buildów)' : activeMode === 'custom10' ? 'Custom 5v5 — Blue vs Red (10 graczy)' : activeMode === 'team5' ? 'Team Roulette 5v5 (Dla Ekipy)' : activeMode === 'community' ? 'Ruletka Naszych Buildów' : 'Generator Losowy (Ultimate Bravery)'}</h1>
            <p class="hero-subtitle">
              ${
                activeMode === 'teams'
                  ? 'Wpisz nicki znajomych (2–10 graczy), wylosuj losowe składy Blue vs Red z rolami, a potem jednym kliknięciem przenieś ich do Custom 5v5 i wylosuj im troll buildy!'
                  : activeMode === 'custom10'
                  ? 'Wylosuj 10 różnych postaci na obie drużyny (Blue vs Red), przypnij kłódką 🔒 role, przetasuj nicki znajomych i skopiuj cały mecz na Discorda!'
                  : activeMode === 'team5'
                  ? 'Wylosuj cały 5-osobowy skład (TOP, JUNGLE, MID, ADC, SUPPORT) bez powtarzania postaci, przypnij wybrane role kłódką 🔒 i skopiuj listę na Discorda!'
                  : activeMode === 'community'
                    ? 'Losuj spośród prawdziwych buildów stworzonych przez Waszą ekipę i społeczność — filtruj po puli, linii, autorze lub poziomie trolla!'
                    : 'Wylosuj całkowicie losowy, legalny zestaw na losową postać — ze wszystkimi przedmiotami, runami, czarami i statystykami.'
              }
            </p>
          </div>
          <button type="button" class="btn btn-primary" id="btn-roulette-spin" style="padding:14px 26px;font-size:16px;" ${isSpinning || (activeMode === 'community' && filteredPool.length === 0) ? 'disabled' : ''}>
            ${isSpinning ? '🎲 Losowanie...' : activeMode === 'teams' ? '🎲 Wylosuj drużyny!' : activeMode === 'custom10' ? '⚔ Wylosuj Custom 5v5!' : activeMode === 'team5' ? '🎰 Wylosuj skład 5v5!' : activeMode === 'community' ? '🎰 Wylosuj nasz build!' : '🎰 Losuj Troll Build!'}
          </button>
        </div>
      </section>

      <div class="tabs">
        <button type="button" class="tab-btn ${activeMode === 'community' ? 'active' : ''}" data-rul-mode="community">
          🏆 Nasze buildy <span class="tab-count">${publishedBuilds.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeMode === 'teams' ? 'active' : ''}" data-rul-mode="teams">
          🎲 Losuj Teamy
        </button>
        <button type="button" class="tab-btn ${activeMode === 'team5' ? 'active' : ''}" data-rul-mode="team5">
          👥 Team 5v5
        </button>
        <button type="button" class="tab-btn ${activeMode === 'custom10' ? 'active' : ''}" data-rul-mode="custom10">
          ⚔ Custom 5v5 (10)
        </button>
        <button type="button" class="tab-btn ${activeMode === 'random' ? 'active' : ''}" data-rul-mode="random">
          🎲 Generator losowy
        </button>
      </div>

      ${controlsHtml}
      ${bodyHtml}
    `;

    // Mode switch
    container.querySelectorAll('[data-rul-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMode = btn.dataset.rulMode;
        render();
      });
    });

    // Community filters
    container.querySelector('#rul-source')?.addEventListener('change', (e) => {
      communityOpts.source = e.target.value;
      communityOpts.author = 'ALL';
      lastCommunityId = null;
      render();
    });
    container.querySelector('#rul-c-lane')?.addEventListener('change', (e) => {
      communityOpts.lane = e.target.value;
      lastCommunityId = null;
      render();
    });
    container.querySelector('#rul-c-troll')?.addEventListener('change', (e) => {
      communityOpts.minTroll = Number(e.target.value);
      lastCommunityId = null;
      render();
    });
    container.querySelector('#rul-c-author')?.addEventListener('change', (e) => {
      communityOpts.author = e.target.value;
      lastCommunityId = null;
      render();
    });
    container.querySelector('#rul-c-norepeat')?.addEventListener('change', (e) => {
      communityOpts.noRepeat = e.target.checked;
    });

    container.querySelector('#btn-rul-reset')?.addEventListener('click', () => {
      communityOpts = { source: 'all', lane: 'ALL', minTroll: 0, author: 'ALL', noRepeat: true };
      lastCommunityId = null;
      render();
    });
    container.querySelector('#btn-rul-create-new')?.addEventListener('click', () => {
      ctx.openCreateBuild(null);
    });

    // Random filters
    container.querySelector('#rul-lane')?.addEventListener('change', (e) => {
      randomOpts.lane = e.target.value;
    });
    container.querySelector('#rul-role')?.addEventListener('change', (e) => {
      randomOpts.role = e.target.value;
    });
    container.querySelector('#rul-boots')?.addEventListener('change', (e) => {
      randomOpts.includeBoots = e.target.checked;
    });

    // Teams-only shuffler handlers
    container.querySelector('#teams-raw-input')?.addEventListener('input', (e) => {
      teamsOnlyState.rawInput = e.target.value;
      const cnt = container.querySelector('#teams-player-count');
      if (cnt) {
        cnt.textContent = `Wpisano graczy: ${parseTeamPlayerNames(teamsOnlyState.rawInput).length} / 10`;
      }
    });
    container.querySelector('#teams-assign-roles')?.addEventListener('change', (e) => {
      teamsOnlyState.assignRoles = e.target.checked;
      render();
    });
    container.querySelector('#btn-teams-clear')?.addEventListener('click', () => {
      teamsOnlyState.rawInput = '';
      teamsOnlyState.blue = [];
      teamsOnlyState.red = [];
      render();
    });
    container.querySelector('#btn-teams-discord')?.addEventListener('click', () => {
      copyTeamsOnlyToDiscord();
    });
    container.querySelector('#btn-teams-to-custom10')?.addEventListener('click', () => {
      TEAM_ROLES.forEach((r) => {
        custom10Opts.bluePlayers[r] = '';
        custom10Opts.redPlayers[r] = '';
      });
      teamsOnlyState.blue.forEach((p, idx) => {
        const role = TEAM_ROLES[idx];
        if (role) custom10Opts.bluePlayers[role] = p.name;
      });
      teamsOnlyState.red.forEach((p, idx) => {
        const role = TEAM_ROLES[idx];
        if (role) custom10Opts.redPlayers[role] = p.name;
      });
      custom10Locks = Array(10).fill(false);
      lastCustom10 = rollCustom10(publishedBuilds);
      activeMode = 'custom10';
      showToast('Składy przeniesione do Custom 5v5 — wylosowano buildy!', 'success');
      render();
    });
    container.querySelector('#btn-teams-to-team5')?.addEventListener('click', () => {
      const allPlayers = [...teamsOnlyState.blue, ...teamsOnlyState.red];
      TEAM_ROLES.forEach((r) => {
        team5Opts.players[r] = '';
      });
      allPlayers.slice(0, 5).forEach((p, idx) => {
        const role = TEAM_ROLES[idx];
        if (role) team5Opts.players[role] = p.name;
      });
      team5Locks = [false, false, false, false, false];
      lastTeam5 = rollFullTeam5(publishedBuilds);
      activeMode = 'team5';
      showToast('Skład przeniesiony do Team 5v5 — wylosowano buildy!', 'success');
      render();
    });

    // Team 5v5 handlers
    container.querySelector('#t5-source')?.addEventListener('change', (e) => {
      team5Opts.source = e.target.value;
      lastTeam5 = rollFullTeam5(publishedBuilds);
      render();
    });
    container.querySelectorAll('[data-t5-player]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        team5Opts.players[e.target.dataset.t5Player] = e.target.value;
      });
    });
    container.querySelector('#btn-t5-unlock-all')?.addEventListener('click', () => {
      team5Locks = [false, false, false, false, false];
      render();
    });
    container.querySelector('#btn-t5-discord')?.addEventListener('click', () => {
      if (lastTeam5) copyTeam5ToDiscord(lastTeam5);
    });
    container.querySelectorAll('[data-t5-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.t5Lock);
        team5Locks[idx] = !team5Locks[idx];
        render();
      });
    });
    container.querySelectorAll('[data-t5-reroll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.t5Reroll);
        if (!lastTeam5 || !lastTeam5[idx] || team5Locks[idx]) return;
        const used = new Set();
        lastTeam5.forEach((en, i) => {
          if (i !== idx && en.build?.championId) used.add(en.build.championId);
        });
        const oldChamp = lastTeam5[idx].build?.championId;
        if (oldChamp) used.add(oldChamp);
        lastTeam5[idx] = pickOneForRole(lastTeam5[idx].role, used, publishedBuilds, team5Opts.source);
        render();
      });
    });
    container.querySelectorAll('[data-t5-lol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = lastTeam5?.[Number(btn.dataset.t5Lol)];
        if (entry?.build) openLolExportModal(entry.build);
      });
    });
    container.querySelectorAll('[data-t5-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = lastTeam5?.[Number(btn.dataset.t5Save)];
        if (entry?.build) ctx.openCreateBuildFromPrefill(entry.build);
      });
    });

    // Custom 10 (5v5) handlers
    container.querySelector('#c10-source')?.addEventListener('change', (e) => {
      custom10Opts.source = e.target.value;
      lastCustom10 = rollCustom10(publishedBuilds);
      render();
    });
    container.querySelectorAll('[data-c10-blue]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        custom10Opts.bluePlayers[e.target.dataset.c10Blue] = e.target.value;
      });
    });
    container.querySelectorAll('[data-c10-red]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        custom10Opts.redPlayers[e.target.dataset.c10Red] = e.target.value;
      });
    });
    container.querySelector('#btn-c10-unlock-all')?.addEventListener('click', () => {
      custom10Locks = Array(10).fill(false);
      render();
    });
    container.querySelector('#btn-c10-discord')?.addEventListener('click', () => {
      if (lastCustom10) copyCustom10ToDiscord(lastCustom10);
    });
    container.querySelector('#btn-c10-shuffle-players')?.addEventListener('click', () => {
      const names = [
        ...TEAM_ROLES.map((r) => (custom10Opts.bluePlayers[r] || '').trim()),
        ...TEAM_ROLES.map((r) => (custom10Opts.redPlayers[r] || '').trim()),
      ].filter(Boolean);
      if (names.length < 2) {
        showToast('Wpisz co najmniej 2 nicki, żeby przetasować drużyny.', 'error');
        return;
      }
      for (let i = names.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [names[i], names[j]] = [names[j], names[i]];
      }
      TEAM_ROLES.forEach((r, idx) => {
        custom10Opts.bluePlayers[r] = '';
        custom10Opts.redPlayers[r] = '';
        if (names[idx * 2] !== undefined) custom10Opts.bluePlayers[r] = names[idx * 2];
        if (names[idx * 2 + 1] !== undefined) custom10Opts.redPlayers[r] = names[idx * 2 + 1];
      });
      showToast('Drużyny przetasowane losowo!', 'success');
      render();
    });
    container.querySelectorAll('[data-c10-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.c10Lock);
        custom10Locks[idx] = !custom10Locks[idx];
        render();
      });
    });
    container.querySelectorAll('[data-c10-reroll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.c10Reroll);
        if (!lastCustom10 || !lastCustom10[idx] || custom10Locks[idx]) return;
        const used = new Set();
        lastCustom10.forEach((en, i) => {
          if (i !== idx && en.build?.championId) used.add(en.build.championId);
        });
        const oldChamp = lastCustom10[idx].build?.championId;
        if (oldChamp) used.add(oldChamp);
        const replacement = pickOneForRole(
          lastCustom10[idx].role,
          used,
          publishedBuilds,
          custom10Opts.source
        );
        lastCustom10[idx] = { ...replacement, team: lastCustom10[idx].team };
        render();
      });
    });
    container.querySelectorAll('[data-c10-lol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = lastCustom10?.[Number(btn.dataset.c10Lol)];
        if (entry?.build) openLolExportModal(entry.build);
      });
    });
    container.querySelectorAll('[data-c10-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = lastCustom10?.[Number(btn.dataset.c10Save)];
        if (entry?.build) ctx.openCreateBuildFromPrefill(entry.build);
      });
    });

    // Spin button
    container.querySelector('#btn-roulette-spin')?.addEventListener('click', () => {
      if (isSpinning) return;
      stopTimer();
      if (activeMode === 'teams') {
        const names = parseTeamPlayerNames(teamsOnlyState.rawInput);
        if (names.length < 2) {
          showToast('Wpisz co najmniej 2 nicki (po jednym w linii lub po przecinku).', 'error');
          return;
        }
        isSpinning = true;
        let ticks = 0;
        activeTimer = setInterval(() => {
          if (ctx.isStale?.()) {
            stopTimer();
            return;
          }
          rollTeamsOnly(names);
          ticks += 1;
          if (ticks >= 5) {
            stopTimer();
            isSpinning = false;
          }
          render();
        }, 80);
      } else if (activeMode === 'custom10') {
        isSpinning = true;
        let ticks = 0;
        activeTimer = setInterval(() => {
          if (ctx.isStale?.()) {
            stopTimer();
            return;
          }
          lastCustom10 = rollCustom10(publishedBuilds);
          ticks += 1;
          if (ticks >= 5) {
            stopTimer();
            isSpinning = false;
          }
          render();
        }, 95);
      } else if (activeMode === 'team5') {
        isSpinning = true;
        let ticks = 0;
        activeTimer = setInterval(() => {
          if (ctx.isStale?.()) {
            stopTimer();
            return;
          }
          lastTeam5 = rollFullTeam5(publishedBuilds);
          ticks += 1;
          if (ticks >= 5) {
            stopTimer();
            isSpinning = false;
          }
          render();
        }, 90);
      } else if (activeMode === 'community') {
        const pool = getFilteredPool();
        if (!pool.length) return;
        const targetWinner = pickCommunityBuild(pool);
        if (pool.length === 1) {
          lastCommunityId = targetWinner.id;
          render();
          return;
        }
        isSpinning = true;
        let ticks = 0;
        activeTimer = setInterval(() => {
          if (ctx.isStale?.()) {
            stopTimer();
            return;
          }
          ticks += 1;
          if (ticks >= 6) {
            stopTimer();
            lastCommunityId = targetWinner.id;
            isSpinning = false;
          } else {
            lastCommunityId = pickRandom(pool).id;
          }
          render();
        }, 85);
      } else {
        isSpinning = true;
        let ticks = 0;
        activeTimer = setInterval(() => {
          if (ctx.isStale?.()) {
            stopTimer();
            return;
          }
          lastRandomBuild = buildRandomRoll();
          ticks += 1;
          if (ticks >= 5) {
            stopTimer();
            isSpinning = false;
          }
          render();
        }, 90);
      }
    });

    // Showcase actions
    container.querySelector('#btn-rul-save')?.addEventListener('click', () => {
      if (!currentBuild) return;
      if (activeMode === 'community') {
        ctx.openCreateBuildFromPrefill({
          ...currentBuild,
          title: `${currentBuild.title} (Mój wariant)`.slice(0, 80),
        });
      } else {
        ctx.openCreateBuildFromPrefill(currentBuild);
      }
    });
    container.querySelector('#btn-rul-copy-lol')?.addEventListener('click', () => {
      if (currentBuild) openLolExportModal(currentBuild);
    });
    container.querySelector('#btn-rul-dl-json')?.addEventListener('click', () => {
      if (currentBuild) downloadLolItemSet(currentBuild);
    });
    container.querySelector('#btn-rul-png')?.addEventListener('click', () => {
      if (currentBuild) downloadBuildCardPng(currentBuild);
    });
  }

  render();
}
