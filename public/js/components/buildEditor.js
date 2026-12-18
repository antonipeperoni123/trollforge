import { api } from '../api.js';
import {
  LANES,
  PRESET_TAGS,
  SKILL_ORDERS,
  getChampion,
  getItem,
  getTrollMeta,
  renderStatsChipsHtml,
} from '../ddragon.js';
import { escapeHtml, state } from '../state.js';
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

  const draft = {
    championId: defaultChamp,
    title: seed?.title || '',
    lane: seed?.lane || 'MID',
    trollLevel: seed?.trollLevel || 3,
    items: seed?.items
      ? Array.from({ length: 6 }, (_, i) => seed.items[i] || null)
      : Array(6).fill(null),
    primaryRuneTree: defaultPrimary,
    keystoneId: defaultKeystone,
    secondaryRuneTree: defaultSecondary,
    spell1Id: seed?.spell1Id || 'SummonerFlash',
    spell2Id: seed?.spell2Id || 'SummonerDot',
    skillOrder: seed?.skillOrder || 'Q > W > E',
    tags: seed?.tags ? [...seed.tags] : [],
    guide: seed?.guide || '',
  };

  let activeSlot = 0;
  let itemSearch = '';
  let itemCategory = 'completed';
  let champSearch = '';
  let saving = false;
  let errorMsg = '';

  function close() {
    root.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  }

  function onEsc(e) {
    if (e.key === 'Escape') close();
  }
  document.addEventListener('keydown', onEsc);

  function getFilteredItems() {
    const q = itemSearch.trim().toLowerCase();
    return gd.items.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
        return false;
      }
      if (itemCategory === 'completed') return item.isCompleted;
      if (itemCategory === 'ap') return item.isAP && item.isCompleted;
      if (itemCategory === 'ad') return item.isAD && item.isCompleted;
      if (itemCategory === 'crit') return item.isCrit && item.isCompleted;
      if (itemCategory === 'as') return item.isAS && item.isCompleted;
      if (itemCategory === 'tank') return item.isTank && item.isCompleted;
      if (itemCategory === 'boots') return item.isBoot;
      if (itemCategory === 'memes') return true;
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
    if (boots.length) {
      picked.push(boots[Math.floor(Math.random() * boots.length)].id);
    }
    while (picked.length < 6 && pool.length) {
      const candidate = pool[Math.floor(Math.random() * pool.length)].id;
      picked.push(candidate);
    }
    draft.items = Array.from({ length: 6 }, (_, i) => picked[i] || null);
    renderItemsArea();
  }

  function renderItemsArea() {
    const slotsEl = root.querySelector('#editor-slots');
    const goldEl = root.querySelector('#editor-total-gold');
    const gridEl = root.querySelector('#editor-item-grid');
    if (slotsEl) {
      slotsEl.innerHTML = draft.items
        .map((itemId, idx) => {
          const item = itemId ? getItem(itemId) : null;
          return `
            <div class="editor-slot ${activeSlot === idx ? 'active' : ''}" data-slot-idx="${idx}" title="${item ? `${escapeHtml(item.name)} (${item.gold} zł)` : `Slot ${idx + 1}`}">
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
          draft.items[idx] = null;
          activeSlot = idx;
          renderItemsArea();
        });
      });
    }

    if (goldEl) {
      goldEl.textContent = `${totalGold().toLocaleString('pl-PL')} zł`;
    }

    const liveStatsEl = root.querySelector('#editor-live-stats');
    if (liveStatsEl) {
      liveStatsEl.innerHTML = renderStatsChipsHtml(draft.items);
    }

    if (gridEl) {
      const filtered = getFilteredItems();
      if (!filtered.length) {
        gridEl.innerHTML = `<div style="grid-column: 1 / -1; text-align:center; padding: 24px; color: var(--text-muted); font-size: 13px;">Brak pasujących przedmiotów.</div>`;
      } else {
        gridEl.innerHTML = filtered
          .map(
            (item) => `
            <button type="button" class="picker-item-btn" data-pick-item="${escapeHtml(item.id)}" title="${escapeHtml(item.name)} — ${item.gold} zł&#10;${escapeHtml(item.plaintext || item.description)}">
              <img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" />
            </button>
          `
          )
          .join('');

        gridEl.querySelectorAll('[data-pick-item]').forEach((btn) => {
          btn.addEventListener('click', () => {
            draft.items[activeSlot] = btn.dataset.pickItem;
            const nextEmpty = draft.items.findIndex((x, i) => i > activeSlot && !x);
            if (nextEmpty !== -1) {
              activeSlot = nextEmpty;
            } else if (activeSlot < 5) {
              activeSlot += 1;
            }
            renderItemsArea();
          });
        });
      }
    }
  }

  function renderChampSelect() {
    const sel = root.querySelector('#ed-champion');
    const preview = root.querySelector('#ed-champ-preview');
    if (!sel) return;
    const q = champSearch.trim().toLowerCase();
    const list = gd.champions.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q)
    );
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
    const sTreeEl = root.querySelector('#ed-secondary-trees');
    const spEl = root.querySelector('#ed-spells');

    const activePrimary = gd.runeTrees.find((t) => t.id === draft.primaryRuneTree) || gd.runeTrees[0];

    if (pTreeEl) {
      pTreeEl.innerHTML = gd.runeTrees
        .map(
          (t) => `
          <button type="button" class="icon-choice-btn rune ${t.id === draft.primaryRuneTree ? 'active' : ''}" data-ptree="${t.id}" title="${escapeHtml(t.name)}">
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
          if (draft.secondaryRuneTree === nextId) {
            draft.secondaryRuneTree = gd.runeTrees.find((t) => t.id !== nextId)?.id || null;
          }
          renderRunesAndSpells();
        });
      });
    }

    if (keyEl && activePrimary) {
      keyEl.innerHTML = activePrimary.keystones
        .map(
          (k) => `
          <button type="button" class="icon-choice-btn rune ${k.id === draft.keystoneId ? 'active' : ''}" data-keystone="${k.id}" title="${escapeHtml(k.name)}">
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

    if (sTreeEl) {
      sTreeEl.innerHTML = gd.runeTrees
        .filter((t) => t.id !== draft.primaryRuneTree)
        .map(
          (t) => `
          <button type="button" class="icon-choice-btn rune ${t.id === draft.secondaryRuneTree ? 'active' : ''}" data-stree="${t.id}" title="${escapeHtml(t.name)}">
            <img src="${escapeHtml(t.iconUrl)}" alt="${escapeHtml(t.name)}" />
            <span>${escapeHtml(t.name)}</span>
          </button>
        `
        )
        .join('');
      sTreeEl.querySelectorAll('[data-stree]').forEach((b) => {
        b.addEventListener('click', () => {
          draft.secondaryRuneTree = Number(b.dataset.stree);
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
            <button type="button" class="icon-choice-btn ${is1 || is2 ? 'active' : ''}" data-spell="${escapeHtml(s.id)}" title="${escapeHtml(s.name)}">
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

    saving = true;
    errorMsg = '';
    updateErrorBox();
    setSavingButtons(true);

    try {
      const payload = { ...draft, status: targetStatus };
      const res = existingBuild
        ? await api.updateBuild(existingBuild.id, payload)
        : await api.createBuild(payload);
      close();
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
    ['ap', 'AP'],
    ['ad', 'AD'],
    ['crit', 'Krytyk'],
    ['as', 'AS / On-Hit'],
    ['tank', 'Tank'],
    ['boots', 'Buty'],
    ['memes', 'Wszystkie (Memy)'],
  ];

  root.innerHTML = `
    <div class="modal-backdrop" id="editor-backdrop">
      <div class="modal-card modal-wide" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <div class="modal-header">
          <h2 class="modal-title" id="editor-title">${existingBuild ? 'Edytuj Troll Build' : 'Kreator Troll Builda'}</h2>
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
                <label class="form-label">Runa główna i kluczowa</label>
                <div id="ed-primary-trees" class="icon-choice-row" style="margin-bottom: 8px;"></div>
                <div id="ed-keystones" class="icon-choice-row"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Drzewko drugorzędne</label>
                <div id="ed-secondary-trees" class="icon-choice-row"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Czary przywoływacza (wybierz 2)</label>
                <div id="ed-spells" class="icon-choice-row"></div>
              </div>

              <div class="form-field">
                <label class="form-label">Kolejność maksowania umiejętności</label>
                <div class="toolbar-group" id="ed-skills">
                  ${SKILL_ORDERS.map(
                    (ord) =>
                      `<button type="button" class="pill-btn ${draft.skillOrder === ord ? 'active' : ''}" data-skill="${ord}">${ord}</button>`
                  ).join('')}
                </div>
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
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;gap:8px;flex-wrap:wrap;">
                  <label class="form-label" style="margin:0;">6 Przedmiotów — koszt: <span id="editor-total-gold" style="color:#facc15;">0 zł</span></label>
                  <button type="button" class="btn btn-ghost btn-xs" id="btn-random-items">🎲 Losuj troll itemy</button>
                </div>
                <div id="editor-slots" class="editor-slots-row"></div>
                <div id="editor-live-stats" style="margin-top:10px;"></div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:6px;">
                  Kliknij slot, a potem wybierz przedmiot poniżej. Możesz nawet włożyć 6× ten sam przedmiot!
                </div>
              </div>

              <div class="item-picker-box">
                <input class="input" id="ed-item-search" placeholder="Szukaj przedmiotu (np. Rabadon, Ostrze, Łza)..." />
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

  root.querySelector('#editor-close')?.addEventListener('click', close);
  root.querySelector('#editor-cancel')?.addEventListener('click', close);
  root.querySelector('#editor-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'editor-backdrop') close();
  });

  root.querySelector('#ed-champ-search')?.addEventListener('input', (e) => {
    champSearch = e.target.value;
    renderChampSelect();
  });

  root.querySelector('#ed-champion')?.addEventListener('change', (e) => {
    draft.championId = e.target.value;
    renderChampSelect();
  });

  root.querySelectorAll('[data-lane]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.lane = btn.dataset.lane;
      root.querySelectorAll('[data-lane]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  root.querySelectorAll('[data-troll-lvl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.trollLevel = Number(btn.dataset.trollLvl);
      root
        .querySelectorAll('[data-troll-lvl]')
        .forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  root.querySelectorAll('[data-skill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.skillOrder = btn.dataset.skill;
      root.querySelectorAll('[data-skill]').forEach((b) => b.classList.toggle('active', b === btn));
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

  root.querySelectorAll('[data-save-status]').forEach((btn) => {
    btn.addEventListener('click', () => saveWithStatus(btn.dataset.saveStatus));
  });

  renderChampSelect();
  renderRunesAndSpells();
  renderItemsArea();
}
