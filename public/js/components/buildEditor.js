import { api } from '../api.js';
import {
  LANES,
  PRESET_TAGS,
  SKILL_ORDERS,
  STAT_SHARD_ROWS,
  generateSkillLevels,
  getChampion,
  getItem,
  getTrollMeta,
  isOutdatedPatch,
  renderStatsChipsHtml,
  shortPatch,
} from '../ddragon.js';
import { escapeHtml, normalizeText, state } from '../state.js';
import { showToast } from './toast.js';

export function openBuildEditor({
  initialChampionId = null,
  existingBuild = null,
  prefillBuild = null,
  onSaved = null,
} = {}) {
  const root = document.getElementById('modal-root');
  if (!root || !state.gameData) return;

  const gd = state.gameData;
  const seed = existingBuild || prefillBuild || null;
  const defaultChamp = seed?.championId || initialChampionId || gd.champions[0]?.id || 'Malphite';
  const defaultPrimary = seed?.primaryRuneTree || gd.runeTrees[1]?.id || gd.runeTrees[0]?.id || null;
  const primaryTreeObj = gd.runeTrees.find((t) => t.id === defaultPrimary) || gd.runeTrees[0];
  const defaultKeystone = seed?.keystoneId || primaryTreeObj?.keystones[0]?.id || null;
  const defaultSecondary =
    seed?.secondaryRuneTree ||
    gd.runeTrees.find((t) => t.id !== defaultPrimary)?.id ||
    null;

  const defaultPrimaryPerks = (primaryTreeObj?.slots || []).slice(1, 4).map((row) => row[0]?.id || null).filter(Boolean);
  const secTreeObj = gd.runeTrees.find((t) => t.id === defaultSecondary);
  const defaultSecondaryPerks = (secTreeObj?.slots || []).slice(1, 3).map((row) => row[0]?.id || null).filter(Boolean);
  const defaultShards = STAT_SHARD_ROWS.map((row) => row[0].key);

  const currentPatchShort = shortPatch(gd.version || '');
  const existingPatch = existingBuild?.patchVersion || '';
  const hasOlderPatch = Boolean(existingBuild && existingPatch && isOutdatedPatch(existingPatch, gd.version));
  let updatePatchOnSave = true;

  const seedRunes = seed?.runes || {};
  const draft = {
    championId: defaultChamp,
    title: seed?.title || '',
    lane: seed?.lane || 'MID',
    trollLevel: seed?.trollLevel || 3,
    patchVersion: existingBuild ? existingPatch : currentPatchShort,
    items: seed?.items
      ? Array.from({ length: 6 }, (_, i) => seed.items[i] || null)
      : Array(6).fill(null),
    starterItems: seed?.starterItems
      ? Array.from({ length: 2 }, (_, i) => seed.starterItems[i] || null)
      : Array(2).fill(null),
    situationalItems: seed?.situationalItems
      ? Array.from({ length: 4 }, (_, i) => seed.situationalItems[i] || null)
      : Array(4).fill(null),
    primaryRuneTree: defaultPrimary,
    keystoneId: defaultKeystone,
    secondaryRuneTree: defaultSecondary,
    runes: {
      primaryPerks:
        Array.isArray(seedRunes.primaryPerks) && seedRunes.primaryPerks.length === 3
          ? [...seedRunes.primaryPerks]
          : defaultPrimaryPerks,
      secondaryPerks:
        Array.isArray(seedRunes.secondaryPerks) && seedRunes.secondaryPerks.length === 2
          ? [...seedRunes.secondaryPerks]
          : defaultSecondaryPerks,
      shards:
        Array.isArray(seedRunes.shards) && seedRunes.shards.length === 3
          ? [...seedRunes.shards]
          : defaultShards,
    },
    spell1Id: seed?.spell1Id || 'SummonerFlash',
    spell2Id: seed?.spell2Id || 'SummonerDot',
    skillOrder: seed?.skillOrder || 'Q > W > E',
    skillLevels:
      Array.isArray(seed?.skillLevels) && seed.skillLevels.length === 18
        ? [...seed.skillLevels]
        : generateSkillLevels(seed?.skillOrder || 'Q > W > E'),
    tags: seed?.tags ? [...seed.tags] : [],
    guide: seed?.guide || '',
  };

  let slotSection = 'main'; // 'main' | 'starter' | 'situational'
  let activeSlot = 0;
  let itemSearch = '';
  let itemCategory = 'completed';
  let champSearch = '';
  let saving = false;
  let errorMsg = '';
  let isDirty = false;

  function markDirty() {
    isDirty = true;
  }

  function getActiveArray() {
    if (slotSection === 'starter') return draft.starterItems;
    if (slotSection === 'situational') return draft.situationalItems;
    return draft.items;
  }

  function forceClose() {
    root.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  }

  function requestClose() {
    if (isDirty && !saving) {
      if (!confirm('Masz niezapisane zmiany w buildzie. Czy na pewno chcesz zamknąć kreator?')) {
        return;
      }
    }
    forceClose();
  }

  function onEsc(e) {
    if (e.key === 'Escape') requestClose();
  }
  document.addEventListener('keydown', onEsc);

  function getFilteredItems() {
    const q = normalizeText(itemSearch).trim();
    return gd.items.filter((item) => {
      if (item.isAramOnly && draft.lane !== 'ARAM' && itemCategory !== 'all') {
        return false;
      }
      if (
        q &&
        !normalizeText(`${item.name} ${item.plaintext || ''} ${item.description || ''}`).includes(q)
      ) {
        return false;
      }
      if (itemCategory === 'starter') return item.isStarter || item.gold <= 500;
      if (itemCategory === 'completed') return item.isCompleted;
      if (itemCategory === 'ap') return item.isAP && item.isCompleted;
      if (itemCategory === 'ad') return item.isAD && item.isCompleted;
      if (itemCategory === 'crit') return item.isCrit && item.isCompleted;
      if (itemCategory === 'as') return item.isAS && item.isCompleted;
      if (itemCategory === 'tank') return item.isTank && item.isCompleted;
      if (itemCategory === 'boots') return item.isBoot;
      if (itemCategory === 'all') return true;
      return true;
    });
  }

  function totalGold() {
    return draft.items.reduce((sum, id) => {
      if (!id) return sum;
      const it = getItem(id);
      return sum + (it ? it.gold : 0);
    }, 0);
  }

  function randomizeTrollItems() {
    const boots = gd.items.filter((i) => i.isBoot && i.isCompleted);
    const completed = gd.items.filter((i) => i.isCompleted && !i.isBoot);
    const pool = completed.length ? completed : gd.items;
    const picked = [];
    const used = new Set();

    if (boots.length) {
      const b = boots[Math.floor(Math.random() * boots.length)].id;
      picked.push(b);
      used.add(b);
    }
    let guard = 0;
    while (picked.length < 6 && pool.length && guard < 120) {
      guard += 1;
      const candidate = pool[Math.floor(Math.random() * pool.length)].id;
      if (used.has(candidate)) continue;
      picked.push(candidate);
      used.add(candidate);
    }
    draft.items = Array.from({ length: 6 }, (_, i) => picked[i] || null);
    markDirty();
    renderItemsArea();
  }

  function moveActiveMainSlot(delta) {
    if (slotSection !== 'main') return;
    const next = activeSlot + delta;
    if (next < 0 || next > 5) return;
    const tmp = draft.items[activeSlot];
    draft.items[activeSlot] = draft.items[next];
    draft.items[next] = tmp;
    activeSlot = next;
    markDirty();
    renderItemsArea();
  }

  function renderItemsArea() {
    const arr = getActiveArray();
    if (activeSlot >= arr.length) activeSlot = 0;

    const tabsEl = root.querySelector('#ed-slot-tabs');
    if (tabsEl) {
      const mainCount = draft.items.filter(Boolean).length;
      const startCount = draft.starterItems.filter(Boolean).length;
      const sitCount = draft.situationalItems.filter(Boolean).length;
      tabsEl.innerHTML = `
        <button type="button" class="pill-btn ${slotSection === 'main' ? 'active' : ''}" data-slot-sec="main">Główny (${mainCount}/6)</button>
        <button type="button" class="pill-btn ${slotSection === 'starter' ? 'active' : ''}" data-slot-sec="starter">Start (${startCount}/2)</button>
        <button type="button" class="pill-btn ${slotSection === 'situational' ? 'active' : ''}" data-slot-sec="situational">Sytuacyjne (${sitCount}/4)</button>
      `;
      tabsEl.querySelectorAll('[data-slot-sec]').forEach((b) => {
        b.addEventListener('click', () => {
          slotSection = b.dataset.slotSec;
          activeSlot = 0;
          if (slotSection === 'starter') {
            itemCategory = 'starter';
          } else if (itemCategory === 'starter') {
            itemCategory = 'completed';
          }
          root.querySelectorAll('[data-item-cat]').forEach((cb) => {
            cb.classList.toggle('active', cb.dataset.itemCat === itemCategory);
          });
          renderItemsArea();
        });
      });
    }

    const slotsEl = root.querySelector('#editor-slots');
    const goldEl = root.querySelector('#editor-total-gold');
    const gridEl = root.querySelector('#editor-item-grid');
    const reorderEl = root.querySelector('#editor-reorder-bar');

    if (slotsEl) {
      slotsEl.style.gridTemplateColumns = `repeat(${arr.length}, minmax(48px, 68px))`;
      slotsEl.innerHTML = arr
        .map((itemId, idx) => {
          const item = itemId ? getItem(itemId) : null;
          return `
            <div class="editor-slot ${activeSlot === idx ? 'active' : ''}" data-slot-idx="${idx}" ${item ? `data-tt-item="${escapeHtml(item.id)}"` : ''}>
              ${
                item
                  ? `<img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" />
                     <button type="button" class="editor-slot-clear" data-clear-slot="${idx}" title="Usuń przedmiot">×</button>`
                  : `<span class="editor-slot-num">${idx + 1}</span>`
              }
            </div>
          `;
        })
        .join('');

      slotsEl.querySelectorAll('[data-slot-idx]').forEach((el) => {
        el.addEventListener('click', (e) => {
          if (e.target.closest('[data-clear-slot]')) return;
          activeSlot = Number(el.dataset.slotIdx);
          renderItemsArea();
        });
      });

      slotsEl.querySelectorAll('[data-clear-slot]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.clearSlot);
          arr[idx] = null;
          activeSlot = idx;
          markDirty();
          renderItemsArea();
        });
      });
    }

    if (reorderEl) {
      reorderEl.classList.toggle('hidden', slotSection !== 'main');
    }

    if (goldEl) {
      goldEl.textContent = `${totalGold().toLocaleString('pl-PL')} zł`;
    }

    const liveStatsEl = root.querySelector('#editor-live-stats');
    if (liveStatsEl) {
      liveStatsEl.innerHTML = renderStatsChipsHtml(draft.items);
    }

    if (gridEl) {
      const pickedSet = new Set(arr.filter(Boolean));
      const hasOtherBoot =
        slotSection === 'main' &&
        draft.items.some((id, idx) => idx !== activeSlot && id && getItem(id)?.isBoot);

      const filtered = getFilteredItems();
      if (!filtered.length) {
        gridEl.innerHTML = `<div style="grid-column: 1 / -1; text-align:center; padding: 24px; color: var(--text-muted); font-size: 13px;">Brak pasujących przedmiotów.</div>`;
      } else {
        gridEl.innerHTML = filtered
          .map((item) => {
            const isPicked = pickedSet.has(item.id) && arr[activeSlot] !== item.id;
            const isBlockedBoot = slotSection === 'main' && item.isBoot && hasOtherBoot;
            return `
              <button
                type="button"
                class="picker-item-btn ${isPicked || isBlockedBoot ? 'picked' : ''}"
                data-pick-item="${escapeHtml(item.id)}"
                data-tt-item="${escapeHtml(item.id)}"
              >
                <img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" />
              </button>
            `;
          })
          .join('');

        gridEl.querySelectorAll('[data-pick-item]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.pickItem;
            const pickedItem = getItem(id);

            const dupIdx = arr.findIndex((x, i) => i !== activeSlot && x === id);
            if (dupIdx !== -1) {
              showToast('Ten przedmiot jest już w tym zestawie!', 'error');
              return;
            }
            if (slotSection === 'main' && pickedItem?.isBoot) {
              const otherBootIdx = draft.items.findIndex(
                (x, i) => i !== activeSlot && x && getItem(x)?.isBoot
              );
              if (otherBootIdx !== -1) {
                showToast('Możesz mieć maksymalnie 1 parę butów w głównym buildzie!', 'error');
                return;
              }
            }

            arr[activeSlot] = id;
            markDirty();
            const nextEmpty = arr.findIndex((x, i) => i > activeSlot && !x);
            if (nextEmpty !== -1) {
              activeSlot = nextEmpty;
            } else if (activeSlot < arr.length - 1) {
              activeSlot += 1;
            }
            renderItemsArea();
          });
        });
      }
    }
  }

  function renderChampSelect({ autoSelectFirst = false } = {}) {
    const sel = root.querySelector('#ed-champion');
    const preview = root.querySelector('#ed-champ-preview');
    if (!sel) return;
    const q = normalizeText(champSearch).trim();
    const list = gd.champions.filter(
      (c) =>
        !q ||
        normalizeText(`${c.name} ${c.id} ${c.title}`).includes(q)
    );
    if (q) {
      list.sort((a, b) => {
        const aStarts = normalizeText(a.name).startsWith(q) ? 0 : 1;
        const bStarts = normalizeText(b.name).startsWith(q) ? 0 : 1;
        return aStarts - bStarts || a.name.localeCompare(b.name, 'pl');
      });
    }
    if (autoSelectFirst && q && list.length > 0 && !list.some((c) => c.id === draft.championId)) {
      draft.championId = list[0].id;
      markDirty();
    }
    const hasCurrent = list.some((c) => c.id === draft.championId);
    const currentChamp = getChampion(draft.championId);
    const finalOptions = hasCurrent || !currentChamp ? list : [currentChamp, ...list];

    sel.innerHTML = finalOptions
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}" ${c.id === draft.championId ? 'selected' : ''}>${escapeHtml(c.name)} — ${escapeHtml(c.title)}</option>`
      )
      .join('');

    if (preview && currentChamp) {
      preview.innerHTML = `
        <img src="${escapeHtml(currentChamp.iconUrl)}" alt="${escapeHtml(currentChamp.name)}" />
        <div>
          <div style="font-weight:800; color: var(--gold-bright);">${escapeHtml(currentChamp.name)}</div>
          <div style="font-size:12px; color: var(--text-muted);">${escapeHtml(currentChamp.title)}</div>
        </div>
      `;
    }
  }

  function renderRunesAndSpells() {
    const pTreeEl = root.querySelector('#ed-primary-trees');
    const keyEl = root.querySelector('#ed-keystones');
    const pMinorEl = root.querySelector('#ed-primary-minors');
    const sTreeEl = root.querySelector('#ed-secondary-trees');
    const sMinorEl = root.querySelector('#ed-secondary-minors');
    const shardsEl = root.querySelector('#ed-shards');
    const spEl = root.querySelector('#ed-spells');

    const activePrimary = gd.runeTrees.find((t) => t.id === draft.primaryRuneTree) || gd.runeTrees[0];
    const activeSecondary = gd.runeTrees.find((t) => t.id === draft.secondaryRuneTree);

    if (pTreeEl) {
      pTreeEl.innerHTML = gd.runeTrees
        .map(
          (t) => `
          <button type="button" class="icon-choice-btn rune ${t.id === draft.primaryRuneTree ? 'active' : ''}" data-ptree="${t.id}" data-tt-tree="${t.id}">
            <img src="${escapeHtml(t.iconUrl)}" alt="${escapeHtml(t.name)}" />
            <span>${escapeHtml(t.name)}</span>
          </button>
        `
        )
        .join('');
      pTreeEl.querySelectorAll('[data-ptree]').forEach((b) => {
        b.addEventListener('click', () => {
          const nextId = Number(b.dataset.ptree);
          draft.primaryRuneTree = nextId;
          const nextTree = gd.runeTrees.find((t) => t.id === nextId);
          draft.keystoneId = nextTree?.keystones[0]?.id || null;
          draft.runes.primaryPerks = (nextTree?.slots || [])
            .slice(1, 4)
            .map((row) => row[0]?.id)
            .filter(Boolean);
          if (draft.secondaryRuneTree === nextId) {
            const alt = gd.runeTrees.find((t) => t.id !== nextId);
            draft.secondaryRuneTree = alt?.id || null;
            draft.runes.secondaryPerks = (alt?.slots || [])
              .slice(1, 3)
              .map((row) => row[0]?.id)
              .filter(Boolean);
          }
          renderRunesAndSpells();
        });
      });
    }

    if (keyEl && activePrimary) {
      keyEl.innerHTML = activePrimary.keystones
        .map(
          (k) => `
          <button type="button" class="icon-choice-btn rune ${k.id === draft.keystoneId ? 'active' : ''}" data-keystone="${k.id}" data-tt-rune="${k.id}">
            <img src="${escapeHtml(k.iconUrl)}" alt="${escapeHtml(k.name)}" />
            <span>${escapeHtml(k.name)}</span>
          </button>
        `
        )
        .join('');
      keyEl.querySelectorAll('[data-keystone]').forEach((b) => {
        b.addEventListener('click', () => {
          draft.keystoneId = Number(b.dataset.keystone);
          renderRunesAndSpells();
        });
      });
    }

    if (pMinorEl && activePrimary?.slots) {
      pMinorEl.innerHTML = activePrimary.slots
        .slice(1, 4)
        .map(
          (row, rIdx) => `
          <div class="rune-minor-row">
            ${row
              .map(
                (r) => `
                <button type="button" class="rune-dot-btn ${draft.runes.primaryPerks.includes(r.id) ? 'active' : ''}" data-pminor-row="${rIdx}" data-pminor-id="${r.id}" data-tt-rune="${r.id}">
                  <img src="${escapeHtml(r.iconUrl)}" alt="${escapeHtml(r.name)}" />
                </button>
              `
              )
              .join('')}
          </div>
        `
        )
        .join('');
      pMinorEl.querySelectorAll('[data-pminor-id]').forEach((b) => {
        b.addEventListener('click', () => {
          const rIdx = Number(b.dataset.pminorRow);
          const id = Number(b.dataset.pminorId);
          const minorRows = activePrimary.slots.slice(1, 4);
          const pickedByRow = minorRows.map((row) => {
            const rowIds = new Set(row.map((r) => r.id));
            return draft.runes.primaryPerks.find((pid) => rowIds.has(pid)) || row[0]?.id || null;
          });
          pickedByRow[rIdx] = id;
          draft.runes.primaryPerks = pickedByRow.filter(Boolean);
          markDirty();
          renderRunesAndSpells();
        });
      });
    }

    if (sTreeEl) {
      sTreeEl.innerHTML = gd.runeTrees
        .filter((t) => t.id !== draft.primaryRuneTree)
        .map(
          (t) => `
          <button type="button" class="icon-choice-btn rune ${t.id === draft.secondaryRuneTree ? 'active' : ''}" data-stree="${t.id}" data-tt-tree="${t.id}">
            <img src="${escapeHtml(t.iconUrl)}" alt="${escapeHtml(t.name)}" />
            <span>${escapeHtml(t.name)}</span>
          </button>
        `
        )
        .join('');
      sTreeEl.querySelectorAll('[data-stree]').forEach((b) => {
        b.addEventListener('click', () => {
          const nextId = Number(b.dataset.stree);
          draft.secondaryRuneTree = nextId;
          const nextTree = gd.runeTrees.find((t) => t.id === nextId);
          draft.runes.secondaryPerks = (nextTree?.slots || [])
            .slice(1, 3)
            .map((row) => row[0]?.id)
            .filter(Boolean);
          renderRunesAndSpells();
        });
      });
    }

    if (sMinorEl && activeSecondary?.slots) {
      sMinorEl.innerHTML = activeSecondary.slots
        .slice(1, 4)
        .map(
          (row, rIdx) => `
          <div class="rune-minor-row">
            ${row
              .map(
                (r) => `
                <button type="button" class="rune-dot-btn ${draft.runes.secondaryPerks.includes(r.id) ? 'active' : ''}" data-sminor-row="${rIdx + 1}" data-sminor-id="${r.id}" data-tt-rune="${r.id}">
                  <img src="${escapeHtml(r.iconUrl)}" alt="${escapeHtml(r.name)}" />
                </button>
              `
              )
              .join('')}
          </div>
        `
        )
        .join('');
      sMinorEl.querySelectorAll('[data-sminor-id]').forEach((b) => {
        b.addEventListener('click', () => {
          const rowIdx = Number(b.dataset.sminorRow);
          const id = Number(b.dataset.sminorId);
          const sameRowIds = new Set((activeSecondary.slots[rowIdx] || []).map((r) => r.id));
          let next = draft.runes.secondaryPerks.filter((pid) => !sameRowIds.has(pid));
          if (draft.runes.secondaryPerks.includes(id)) {
            draft.runes.secondaryPerks = next;
          } else {
            next.push(id);
            if (next.length > 2) next = next.slice(next.length - 2);
            draft.runes.secondaryPerks = next;
          }
          markDirty();
          renderRunesAndSpells();
        });
      });
    }

    if (shardsEl) {
      shardsEl.innerHTML = STAT_SHARD_ROWS.map(
        (row, rIdx) => `
          <div class="shard-row">
            ${row
              .map(
                (sh) => `
                <button type="button" class="pill-btn shard-btn ${draft.runes.shards[rIdx] === sh.key ? 'active' : ''}" data-shard-row="${rIdx}" data-shard-key="${sh.key}">
                  ${sh.icon} ${escapeHtml(sh.label)}
                </button>
              `
              )
              .join('')}
          </div>
        `
      ).join('');
      shardsEl.querySelectorAll('[data-shard-key]').forEach((b) => {
        b.addEventListener('click', () => {
          const rIdx = Number(b.dataset.shardRow);
          draft.runes.shards[rIdx] = b.dataset.shardKey;
          renderRunesAndSpells();
        });
      });
    }

    if (spEl) {
      spEl.innerHTML = gd.spells
        .slice(0, 9)
        .map((s) => {
          const is1 = draft.spell1Id === s.id;
          const is2 = draft.spell2Id === s.id;
          return `
            <button type="button" class="icon-choice-btn ${is1 || is2 ? 'active' : ''}" data-spell="${escapeHtml(s.id)}" data-tt-spell="${escapeHtml(s.id)}">
              <img src="${escapeHtml(s.iconUrl)}" alt="${escapeHtml(s.name)}" />
              <span>${escapeHtml(s.name)}</span>
            </button>
          `;
        })
        .join('');
      spEl.querySelectorAll('[data-spell]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.dataset.spell;
          if (draft.spell1Id === id || draft.spell2Id === id) return;
          draft.spell1Id = draft.spell2Id;
          draft.spell2Id = id;
          renderRunesAndSpells();
        });
      });
    }
  }

  function validateSkillMatrixChange(levels, idx, nextSkill) {
    const candidate = [...levels];
    candidate[idx] = nextSkill;

    const counts = { Q: 0, W: 0, E: 0, R: 0 };
    for (let i = 0; i < candidate.length; i++) {
      const lvl = i + 1;
      const sk = candidate[i];
      if (!sk) continue;
      counts[sk] = (counts[sk] || 0) + 1;
      if (sk === 'R') {
        if (lvl < 6) {
          return { ok: false, error: 'Superumiejętność (R) można rozwinąć dopiero od 6. poziomu.' };
        }
        if (counts.R > 3) {
          return { ok: false, error: 'Superumiejętność (R) może mieć maksymalnie 3 punkty.' };
        }
        if (lvl <= 10 && counts.R > 1) {
          return { ok: false, error: 'Drugi punkt w R jest dostępny dopiero od 11. poziomu.' };
        }
        if (lvl <= 15 && counts.R > 2) {
          return { ok: false, error: 'Trzeci punkt w R jest dostępny dopiero od 16. poziomu.' };
        }
      } else {
        if (counts[sk] > 5) {
          return { ok: false, error: `Umiejętność ${sk} może mieć maksymalnie 5 punktów.` };
        }
        const maxAtLvl = Math.min(5, Math.ceil(lvl / 2));
        if (counts[sk] > maxAtLvl) {
          return {
            ok: false,
            error: `Na ${lvl}. poziomie umiejętność ${sk} może mieć maksymalnie ${maxAtLvl} pkt (obecnie: ${counts[sk]}).`,
          };
        }
      }
    }
    return { ok: true, counts };
  }

  function renderSkillMatrix() {
    const el = root.querySelector('#ed-skill-matrix');
    if (!el) return;
    const rows = ['Q', 'W', 'E', 'R'];
    const totals = { Q: 0, W: 0, E: 0, R: 0 };
    for (const sk of draft.skillLevels) {
      if (totals[sk] !== undefined) totals[sk] += 1;
    }
    el.innerHTML = `
      <div class="skill-matrix">
        <div class="skill-matrix-head">
          <span></span>
          ${Array.from({ length: 18 }, (_, i) => `<span>${i + 1}</span>`).join('')}
        </div>
        ${rows
          .map(
            (skill) => `
            <div class="skill-matrix-row">
              <strong class="skill-key skill-${skill.toLowerCase()}">${skill}</strong>
              ${draft.skillLevels
                .map((picked, idx) => {
                  const isOn = picked === skill;
                  return `<button type="button" class="skill-cell ${isOn ? `on skill-bg-${skill.toLowerCase()}` : ''}" data-slvl="${idx}" data-skey="${skill}" title="Poziom ${idx + 1}: ${skill}">${isOn ? skill : ''}</button>`;
                })
                .join('')}
            </div>
          `
          )
          .join('')}
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:6px;font-size:11px;color:var(--text-muted);">
        <span>Punkty: <strong class="skill-q">Q ${totals.Q}/5</strong> • <strong class="skill-w">W ${totals.W}/5</strong> • <strong class="skill-e">E ${totals.E}/5</strong> • <strong class="skill-r">R ${totals.R}/3</strong></span>
        <button type="button" class="btn btn-ghost btn-xs" id="btn-reset-skills">Resetuj z priorytetu</button>
      </div>
    `;
    el.querySelectorAll('[data-slvl]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.slvl);
        const nextSkill = b.dataset.skey;
        if (draft.skillLevels[idx] === nextSkill) return;
        const check = validateSkillMatrixChange(draft.skillLevels, idx, nextSkill);
        if (!check.ok) {
          showToast(check.error, 'error');
          return;
        }
        draft.skillLevels[idx] = nextSkill;
        markDirty();
        renderSkillMatrix();
      });
    });
    el.querySelector('#btn-reset-skills')?.addEventListener('click', () => {
      draft.skillLevels = generateSkillLevels(draft.skillOrder);
      markDirty();
      renderSkillMatrix();
    });
  }

  async function saveWithStatus(targetStatus) {
    if (saving) return;
    const titleInput = root.querySelector('#ed-title');
    const guideInput = root.querySelector('#ed-guide');
    draft.title = titleInput ? titleInput.value.trim() : draft.title;
    draft.guide = guideInput ? guideInput.value.trim() : draft.guide;

    if (draft.title.length < 3) {
      errorMsg = 'Podaj nazwę builda (minimum 3 znaki).';
      updateErrorBox();
      titleInput?.focus();
      return;
    }

    if (targetStatus === 'published' && draft.items.filter(Boolean).length === 0) {
      errorMsg = 'Opublikowany build musi zawierać co najmniej 1 przedmiot.';
      updateErrorBox();
      return;
    }

    saving = true;
    errorMsg = '';
    updateErrorBox();
    setSavingButtons(true);

    try {
      const nextPatchVersion = existingBuild
        ? hasOlderPatch && updatePatchOnSave
          ? currentPatchShort
          : existingPatch
        : currentPatchShort;
      const payload = {
        ...draft,
        patchVersion: nextPatchVersion,
        starterItems: draft.starterItems.filter(Boolean),
        situationalItems: draft.situationalItems.filter(Boolean),
        status: targetStatus,
      };
      const res = existingBuild
        ? await api.updateBuild(existingBuild.id, payload)
        : await api.createBuild(payload);
      isDirty = false;
      forceClose();
      showToast(
        targetStatus === 'published'
          ? 'Build zapisany i opublikowany dla społeczności!'
          : 'Build zapisany jako prywatny szkic!',
        'success'
      );
      if (onSaved) onSaved(res.build);
    } catch (err) {
      saving = false;
      errorMsg = err.message || 'Nie udało się zapisać builda.';
      updateErrorBox();
      setSavingButtons(false);
    }
  }

  function updateErrorBox() {
    const box = root.querySelector('#ed-error');
    if (!box) return;
    if (errorMsg) {
      box.textContent = errorMsg;
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }

  function setSavingButtons(disabled) {
    root.querySelectorAll('[data-save-status]').forEach((b) => {
      b.disabled = disabled;
    });
  }

  const itemCategories = [
    ['completed', 'Główne'],
    ['starter', 'Start'],
    ['ap', 'AP'],
    ['ad', 'AD'],
    ['crit', 'Krytyk'],
    ['as', 'AS / On-Hit'],
    ['tank', 'Tank'],
    ['boots', 'Buty'],
    ['all', 'Wszystkie'],
  ];

  root.innerHTML = `
    <div class="modal-backdrop" id="editor-backdrop">
      <div class="modal-card modal-wide" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <div class="modal-header">
          <h2 class="modal-title" id="editor-title">${existingBuild ? 'Edytuj Troll Build' : prefillBuild ? 'Nowy build (szablon / remix)' : 'Kreator Troll Builda'}</h2>
          <button class="modal-close" id="editor-close" aria-label="Zamknij">×</button>
        </div>

        <div class="modal-body">
          <div id="ed-error" class="form-error hidden"></div>

          <div class="editor-grid">
            <div>
              <div class="form-field">
                <label class="form-label">Bohater</label>
                <div id="ed-champ-preview" class="champ-picker-preview"></div>
                <input class="input" id="ed-champ-search" placeholder="Szukaj bohatera..." style="margin-bottom: 6px;" />
                <select class="select" id="ed-champion"></select>
              </div>

              <div class="form-field">
                <label class="form-label" for="ed-title">Nazwa Troll Builda</label>
                <input class="input" id="ed-title" maxlength="80" placeholder="np. Full AP Malphite „Nuklearny Kamień”" value="${escapeHtml(draft.title)}" />
              </div>

              <div class="form-field">
                <label class="form-label">Linia / Rola</label>
                <div class="toolbar-group" id="ed-lanes">
                  ${LANES.map(
                    (lane) =>
                      `<button type="button" class="pill-btn ${draft.lane === lane ? 'active' : ''}" data-lane="${lane}">${lane}</button>`
                  ).join('')}
                </div>
              </div>

              <div class="form-field">
                <label class="form-label">Poziom Trolla</label>
                <div class="troll-selector" id="ed-troll-levels">
                  ${[1, 2, 3, 4, 5]
                    .map((lvl) => {
                      const m = getTrollMeta(lvl);
                      return `<button type="button" class="troll-step-btn ${draft.trollLevel === lvl ? 'active' : ''}" style="color:${m.color}" data-troll-lvl="${lvl}" title="${escapeHtml(m.desc)}">${lvl} 🔥<br><span style="font-size:10px;color:var(--text-soft)">${escapeHtml(m.label)}</span></button>`;
                    })
                    .join('')}
                </div>
              </div>

              <div class="form-field">
                <label class="form-label">Drzewko główne, runa kluczowa i 3 małe runy</label>
                <div id="ed-primary-trees" class="icon-choice-row" style="margin-bottom: 8px;"></div>
                <div id="ed-keystones" class="icon-choice-row" style="margin-bottom: 8px;"></div>
                <div id="ed-primary-minors" class="rune-minors-wrap"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Drzewko drugorzędne (wybierz 2 małe runy)</label>
                <div id="ed-secondary-trees" class="icon-choice-row" style="margin-bottom: 8px;"></div>
                <div id="ed-secondary-minors" class="rune-minors-wrap"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Odłamki statystyk (3 rzędy)</label>
                <div id="ed-shards" class="shards-wrap"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Czary przywoływacza (wybierz 2)</label>
                <div id="ed-spells" class="icon-choice-row"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Priorytet i tabela umiejętności (1–18)</label>
                <div class="toolbar-group" id="ed-skills" style="margin-bottom:8px;">
                  ${SKILL_ORDERS.map(
                    (ord) =>
                      `<button type="button" class="pill-btn ${draft.skillOrder === ord ? 'active' : ''}" data-skill="${ord}">${ord}</button>`
                  ).join('')}
                </div>
                <div id="ed-skill-matrix" style="overflow-x:auto;"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Tagi (maks. 5)</label>
                <div class="toolbar-group" id="ed-tags">
                  ${PRESET_TAGS.map(
                    (tag) =>
                      `<button type="button" class="pill-btn ${draft.tags.includes(tag) ? 'troll-active' : ''}" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`
                  ).join('')}
                </div>
              </div>

              <div class="form-field">
                <label class="form-label" for="ed-guide">Poradnik / Jak tym grać</label>
                <textarea class="textarea" id="ed-guide" rows="4" maxlength="3000" placeholder="Opisz combo, fazy gry i dlaczego drużyna będzie pingować '?'...">${escapeHtml(draft.guide)}</textarea>
              </div>
            </div>

            <div>
              <div class="form-field">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
                  <div class="toolbar-group" id="ed-slot-tabs"></div>
                  <button type="button" class="btn btn-ghost btn-xs" id="btn-random-items">🎲 Losuj legalne</button>
                </div>
                <div style="font-size:12px;color:var(--gold);font-weight:700;margin-bottom:6px;">
                  Koszt głównego builda: <span id="editor-total-gold" style="color:#facc15;">0 zł</span>
                </div>
                <div id="editor-slots" class="editor-slots-row"></div>
                <div id="editor-reorder-bar" class="toolbar-group" style="margin-top:8px;">
                  <span style="font-size:11px;color:var(--text-muted);">Kolejność slotu:</span>
                  <button type="button" class="btn btn-ghost btn-xs" id="btn-slot-left">← W lewo</button>
                  <button type="button" class="btn btn-ghost btn-xs" id="btn-slot-right">W prawo →</button>
                </div>
                <div id="editor-live-stats" style="margin-top:10px;"></div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:6px;">
                  Blokada duplikatów aktywna (maks. 1 szt. każdego itemu i 1 para butów).
                </div>
              </div>

              <div class="item-picker-box">
                <input class="input" id="ed-item-search" placeholder="Szukaj przedmiotu (np. Rabadon, Ostrze, Doran)..." />
                <div class="toolbar-group" id="ed-item-cats">
                  ${itemCategories
                    .map(
                      ([key, label]) =>
                        `<button type="button" class="pill-btn ${itemCategory === key ? 'active' : ''}" data-item-cat="${key}" style="padding:4px 9px;font-size:12px;">${label}</button>`
                    )
                    .join('')}
                </div>
                <div id="editor-item-grid" class="item-picker-grid"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" id="editor-cancel">Anuluj</button>
          <div class="toolbar-group">
            ${
              hasOlderPatch
                ? `<label class="toggle-chip" style="padding:6px 10px;font-size:12px;"><input type="checkbox" id="ed-update-patch" checked /><span>Zaktualizuj patch (${escapeHtml(existingPatch)} → ${escapeHtml(currentPatchShort)})</span></label>`
                : currentPatchShort
                  ? `<span class="patch-pill">Patch ${escapeHtml(existingBuild ? existingPatch || currentPatchShort : currentPatchShort)}</span>`
                  : ''
            }
            <button type="button" class="btn btn-outline" data-save-status="draft">
              Zapisz jako prywatny szkic
            </button>
            <button type="button" class="btn btn-primary" data-save-status="published">
              Zapisz i opublikuj innym
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#editor-close')?.addEventListener('click', requestClose);
  root.querySelector('#editor-cancel')?.addEventListener('click', requestClose);
  root.querySelector('#editor-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'editor-backdrop') requestClose();
  });

  root.querySelector('#ed-title')?.addEventListener('input', markDirty);
  root.querySelector('#ed-guide')?.addEventListener('input', markDirty);
  root.querySelector('#ed-update-patch')?.addEventListener('change', (e) => {
    updatePatchOnSave = e.target.checked;
  });

  root.querySelector('#ed-champ-search')?.addEventListener('input', (e) => {
    champSearch = e.target.value;
    renderChampSelect({ autoSelectFirst: true });
  });

  root.querySelector('#ed-champion')?.addEventListener('change', (e) => {
    draft.championId = e.target.value;
    markDirty();
    renderChampSelect();
  });

  root.querySelectorAll('[data-lane]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.lane = btn.dataset.lane;
      markDirty();
      root.querySelectorAll('[data-lane]').forEach((b) => b.classList.toggle('active', b === btn));
      renderItemsArea();
    });
  });

  root.querySelectorAll('[data-troll-lvl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.trollLevel = Number(btn.dataset.trollLvl);
      markDirty();
      root
        .querySelectorAll('[data-troll-lvl]')
        .forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  root.querySelectorAll('[data-skill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.skillOrder = btn.dataset.skill;
      draft.skillLevels = generateSkillLevels(draft.skillOrder);
      markDirty();
      root.querySelectorAll('[data-skill]').forEach((b) => b.classList.toggle('active', b === btn));
      renderSkillMatrix();
    });
  });

  root.querySelectorAll('[data-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.tag;
      if (draft.tags.includes(tag)) {
        draft.tags = draft.tags.filter((t) => t !== tag);
      } else if (draft.tags.length < 5) {
        draft.tags.push(tag);
      } else {
        showToast('Możesz wybrać maksymalnie 5 tagów.', 'error');
        return;
      }
      markDirty();
      btn.classList.toggle('troll-active', draft.tags.includes(tag));
    });
  });

  root.querySelector('#ed-item-search')?.addEventListener('input', (e) => {
    itemSearch = e.target.value;
    renderItemsArea();
  });

  root.querySelectorAll('[data-item-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      itemCategory = btn.dataset.itemCat;
      root
        .querySelectorAll('[data-item-cat]')
        .forEach((b) => b.classList.toggle('active', b === btn));
      renderItemsArea();
    });
  });

  root.querySelector('#btn-random-items')?.addEventListener('click', randomizeTrollItems);
  root.querySelector('#btn-slot-left')?.addEventListener('click', () => moveActiveMainSlot(-1));
  root.querySelector('#btn-slot-right')?.addEventListener('click', () => moveActiveMainSlot(1));

  root.querySelectorAll('[data-save-status]').forEach((btn) => {
    btn.addEventListener('click', () => saveWithStatus(btn.dataset.saveStatus));
  });

  renderChampSelect();
  renderRunesAndSpells();
  renderSkillMatrix();
  renderItemsArea();
}
