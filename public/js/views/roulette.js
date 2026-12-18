import {
  LANES,
  SKILL_ORDERS,
  computeBuildStats,
  formatRolePl,
  getChampion,
  getItem,
  getKeystone,
  getRuneTree,
  getSpell,
  renderStatsChipsHtml,
} from '../ddragon.js';
import { escapeHtml, state } from '../state.js';
import { renderTrollBadge } from '../components/buildCard.js';
import { copyLolItemSet, downloadBuildCardPng, downloadLolItemSet } from '../utils/exportTools.js';

let rouletteOpts = {
  lane: 'RANDOM',
  role: 'ALL',
  includeBoots: true,
  allowDuplicates: false,
};

let lastRolled = null;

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

function buildRandomRoll() {
  const gd = state.gameData;
  if (!gd || !gd.champions.length) return null;

  const champPool =
    rouletteOpts.role === 'ALL'
      ? gd.champions
      : gd.champions.filter((c) => c.tags.includes(rouletteOpts.role));
  const champ = pickRandom(champPool.length ? champPool : gd.champions);
  const lane = rouletteOpts.lane === 'RANDOM' ? pickRandom(LANES) : rouletteOpts.lane;

  const bootPool = gd.items.filter((i) => i.isBoot && i.isCompleted);
  const mainPool = gd.items.filter((i) => i.isCompleted && !i.isBoot);
  const fallbackPool = gd.items;

  const items = [];
  if (rouletteOpts.includeBoots && bootPool.length) {
    items.push(pickRandom(bootPool).id);
  }

  const used = new Set(items);
  let attempts = 0;
  while (items.length < 6 && attempts < 100) {
    attempts += 1;
    const candidate = pickRandom(mainPool.length ? mainPool : fallbackPool);
    if (!candidate) break;
    if (!rouletteOpts.allowDuplicates && used.has(candidate.id)) continue;
    items.push(candidate.id);
    used.add(candidate.id);
  }

  const pTree = pickRandom(gd.runeTrees);
  const keystone = pTree?.keystones?.length ? pickRandom(pTree.keystones) : null;
  const sTreePool = gd.runeTrees.filter((t) => t.id !== pTree?.id);
  const sTree = sTreePool.length ? pickRandom(sTreePool) : null;

  const classicSpells = gd.spells.slice(0, 9);
  const spellPool = lane === 'JUNGLE' ? classicSpells : classicSpells.filter((s) => s.id !== 'SummonerSmite');
  const sp1 = lane === 'JUNGLE' && gd.spellsById['SummonerSmite']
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

  const trollLevel = Math.floor(Math.random() * 3) + 3; // 3..5

  return {
    championId: champ.id,
    title: generateFunnyTitle(champ.name, lane, items),
    lane,
    trollLevel,
    items,
    primaryRuneTree: pTree?.id ?? null,
    keystoneId: keystone?.id ?? null,
    secondaryRuneTree: sTree?.id ?? null,
    spell1Id: sp1?.id ?? 'SummonerFlash',
    spell2Id: sp2?.id ?? 'SummonerDot',
    skillOrder,
    tags: tags.slice(0, 5),
    guide: `Wylosowano w Troll Roulette! Zagraj ${champ.name} na ${lane} z maksowaniem ${skillOrder} i powodzenia w lobby — wyłącz pingi przed 1:30.`,
  };
}

export function renderRouletteView(container, ctx) {
  let isSpinning = false;

  if (!lastRolled) {
    lastRolled = buildRandomRoll();
  }

  function render() {
    const rolled = lastRolled;
    const champ = rolled ? getChampion(rolled.championId) : null;
    const primaryTree = rolled ? getRuneTree(rolled.primaryRuneTree) : null;
    const keystone = rolled ? getKeystone(rolled.keystoneId) : null;
    const secondaryTree = rolled ? getRuneTree(rolled.secondaryRuneTree) : null;
    const spell1 = rolled ? getSpell(rolled.spell1Id) : null;
    const spell2 = rolled ? getSpell(rolled.spell2Id) : null;
    const statsInfo = rolled ? computeBuildStats(rolled.items) : { totalGold: 0, entries: [] };

    const itemsHtml = (rolled?.items || Array(6).fill(null))
      .map((itemId, idx) => {
        const item = itemId ? getItem(itemId) : null;
        if (!item) {
          return `<div class="detail-item-card"><div style="width:48px;height:48px;border-radius:7px;border:1px dashed var(--border);display:grid;place-items:center;">${idx + 1}</div><div class="detail-item-name">Losowanie...</div></div>`;
        }
        return `
          <div class="detail-item-card" title="${escapeHtml(item.description)}">
            <img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" />
            <div>
              <div class="detail-item-name">${escapeHtml(item.name)}</div>
              <div class="detail-item-gold">${item.gold.toLocaleString('pl-PL')} zł</div>
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow" style="color: var(--troll);">🎰 Ultimate Bravery • Generator Chaosu</div>
            <h1 class="hero-title">Troll Roulette</h1>
            <p class="hero-subtitle">
              Wylosuj kompletny, absurdalny build na losową postać — ze wszystkimi przedmiotami, runami, czarami i statystykami. Idealne na ekipę 5v5!
            </p>
          </div>
          <button type="button" class="btn btn-primary" id="btn-roulette-spin" style="padding:14px 26px;font-size:16px;" ${isSpinning ? 'disabled' : ''}>
            ${isSpinning ? '🎲 Losowanie...' : '🎰 Losuj Troll Build!'}
          </button>
        </div>
      </section>

      <section class="toolbar" style="margin-bottom:20px;">
        <div class="toolbar-group">
          <label style="font-size:12px;color:var(--gold);font-weight:700;text-transform:uppercase;">Linia</label>
          <select id="rul-lane" class="select">
            <option value="RANDOM" ${rouletteOpts.lane === 'RANDOM' ? 'selected' : ''}>Losowa linia</option>
            ${LANES.map((l) => `<option value="${l}" ${rouletteOpts.lane === l ? 'selected' : ''}>${l}</option>`).join('')}
          </select>

          <label style="font-size:12px;color:var(--gold);font-weight:700;text-transform:uppercase;margin-left:8px;">Klasa</label>
          <select id="rul-role" class="select">
            <option value="ALL" ${rouletteOpts.role === 'ALL' ? 'selected' : ''}>Dowolna postać</option>
            ${['Fighter', 'Mage', 'Assassin', 'Marksman', 'Support', 'Tank']
              .map(
                (r) => `<option value="${r}" ${rouletteOpts.role === r ? 'selected' : ''}>${formatRolePl(r)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="toolbar-group">
          <label class="toggle-chip">
            <input type="checkbox" id="rul-boots" ${rouletteOpts.includeBoots ? 'checked' : ''} />
            <span>Gwarantowane buty</span>
          </label>
          <label class="toggle-chip">
            <input type="checkbox" id="rul-dups" ${rouletteOpts.allowDuplicates ? 'checked' : ''} />
            <span>Chaos duplikatów</span>
          </label>
        </div>
      </section>

      ${
        rolled && champ
          ? `
          <div class="roulette-stage ${isSpinning ? 'roulette-spinning' : ''}">
            <section class="champ-hero" style="min-height:220px;">
              <img class="champ-hero-bg" src="${escapeHtml(champ.splashUrl)}" alt="${escapeHtml(champ.name)}" onerror="this.style.display='none';" />
              <div class="champ-hero-scrim"></div>
              <div class="champ-hero-content">
                <div class="champ-hero-left">
                  <img class="champ-hero-avatar" src="${escapeHtml(champ.iconUrl)}" alt="${escapeHtml(champ.name)}" />
                  <div>
                    <div class="build-meta-row" style="margin-bottom:6px;">
                      <span class="lane-badge">${escapeHtml(rolled.lane)}</span>
                      ${renderTrollBadge(rolled.trollLevel)}
                    </div>
                    <h2 class="hero-title" style="font-size:clamp(22px,3vw,32px);margin-bottom:4px;">${escapeHtml(rolled.title)}</h2>
                    <div style="color:var(--text-soft);font-size:14px;">
                      ${escapeHtml(champ.name)} — ${escapeHtml(champ.title)}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <div class="detail-action-bar">
              <div class="toolbar-group">
                <button type="button" class="btn btn-primary btn-sm" id="btn-rul-save">💾 Zapisz / Opublikuj ten build</button>
                <button type="button" class="btn btn-gold btn-sm" id="btn-rul-copy-lol">📋 Kopiuj do LoL-a</button>
                <button type="button" class="btn btn-outline btn-sm" id="btn-rul-dl-json">⬇ .json</button>
                <button type="button" class="btn btn-outline btn-sm" id="btn-rul-png">🖼 Karta PNG</button>
              </div>
              <a href="#/champion/${encodeURIComponent(champ.id)}" class="btn btn-ghost btn-sm">Zobacz inne buildy na ${escapeHtml(champ.name)}</a>
            </div>

            <div class="detail-grid">
              <div>
                <section class="panel">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
                    <h3 class="panel-title" style="margin:0;">Wylosowane przedmioty (6)</h3>
                    <span style="font-size:14px;font-weight:700;color:#facc15;">Łączny koszt: ${statsInfo.totalGold.toLocaleString('pl-PL')} zł</span>
                  </div>
                  <div class="detail-items-grid">${itemsHtml}</div>
                  <div style="margin-top:16px;">
                    <div class="form-label" style="margin-bottom:8px;">Suma statystyk z przedmiotów</div>
                    ${renderStatsChipsHtml(rolled.items)}
                  </div>
                </section>
              </div>

              <div>
                <section class="panel">
                  <h3 class="panel-title">Runy & Czary</h3>
                  <div class="rune-detail-row">
                    ${keystone ? `<img src="${escapeHtml(keystone.iconUrl)}" alt="${escapeHtml(keystone.name)}" />` : ''}
                    <div>
                      <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Główna (${escapeHtml(primaryTree?.name || '—')})</div>
                      <div style="font-weight:800;color:var(--gold-bright);">${escapeHtml(keystone?.name || '—')}</div>
                    </div>
                  </div>
                  <div class="rune-detail-row">
                    ${secondaryTree ? `<img src="${escapeHtml(secondaryTree.iconUrl)}" alt="${escapeHtml(secondaryTree.name)}" />` : ''}
                    <div>
                      <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Drugorzędna</div>
                      <div style="font-weight:800;color:var(--gold-bright);">${escapeHtml(secondaryTree?.name || '—')}</div>
                    </div>
                  </div>
                  <div style="display:flex;gap:10px;margin:14px 0;">
                    ${[spell1, spell2]
                      .filter(Boolean)
                      .map(
                        (s) => `
                        <div class="detail-item-card" style="flex:1;">
                          <img src="${escapeHtml(s.iconUrl)}" alt="${escapeHtml(s.name)}" style="width:40px;height:40px;border-color:var(--border);" />
                          <div class="detail-item-name">${escapeHtml(s.name)}</div>
                        </div>
                      `
                      )
                      .join('')}
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;padding-top:10px;border-top:1px solid var(--border-subtle);">
                    <span style="color:var(--text-muted);font-size:13px;">Maksowanie skilli</span>
                    <strong style="color:var(--cyan);font-size:16px;">${escapeHtml(rolled.skillOrder)}</strong>
                  </div>
                  ${
                    rolled.tags.length
                      ? `<div class="tags-row" style="margin-top:12px;">${rolled.tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join('')}</div>`
                      : ''
                  }
                </section>
              </div>
            </div>
          </div>
        `
          : `<div class="empty-state"><h3>Brak danych gry</h3><p>Spróbuj odświeżyć stronę.</p></div>`
      }
    `;

    container.querySelector('#rul-lane')?.addEventListener('change', (e) => {
      rouletteOpts.lane = e.target.value;
    });
    container.querySelector('#rul-role')?.addEventListener('change', (e) => {
      rouletteOpts.role = e.target.value;
    });
    container.querySelector('#rul-boots')?.addEventListener('change', (e) => {
      rouletteOpts.includeBoots = e.target.checked;
    });
    container.querySelector('#rul-dups')?.addEventListener('change', (e) => {
      rouletteOpts.allowDuplicates = e.target.checked;
    });

    container.querySelector('#btn-roulette-spin')?.addEventListener('click', () => {
      if (isSpinning) return;
      isSpinning = true;
      let ticks = 0;
      const timer = setInterval(() => {
        lastRolled = buildRandomRoll();
        ticks += 1;
        if (ticks >= 5) {
          clearInterval(timer);
          isSpinning = false;
        }
        render();
      }, 90);
    });

    container.querySelector('#btn-rul-save')?.addEventListener('click', () => {
      if (!lastRolled) return;
      ctx.openCreateBuildFromPrefill(lastRolled);
    });
    container.querySelector('#btn-rul-copy-lol')?.addEventListener('click', () => {
      if (lastRolled) copyLolItemSet(lastRolled);
    });
    container.querySelector('#btn-rul-dl-json')?.addEventListener('click', () => {
      if (lastRolled) downloadLolItemSet(lastRolled);
    });
    container.querySelector('#btn-rul-png')?.addEventListener('click', () => {
      if (lastRolled) downloadBuildCardPng(lastRolled);
    });
  }

  render();
}
