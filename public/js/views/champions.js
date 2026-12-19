import { formatRolePl } from '../ddragon.js';
import { escapeHtml, normalizeText, state } from '../state.js';

let filterState = {
  search: '',
  role: 'ALL',
  onlyWithBuilds: false,
};

const ROLE_OPTIONS = [
  ['ALL', 'Wszystkie'],
  ['Fighter', 'Wojownik'],
  ['Mage', 'Mag'],
  ['Assassin', 'Zabójca'],
  ['Marksman', 'Strzelec'],
  ['Support', 'Wsparcie'],
  ['Tank', 'Obrońca'],
];

export function renderChampionsView(container) {
  const gd = state.gameData;
  if (!gd) return;

  const totalPublished = Object.values(state.stats || {}).reduce(
    (sum, s) => sum + Number(s.published || 0),
    0
  );
  const totalMine = Object.values(state.stats || {}).reduce(
    (sum, s) => sum + Number(s.mine || 0),
    0
  );

  container.innerHTML = `
    <section class="hero-card">
      <div class="hero-inner">
        <div>
          <div class="hero-eyebrow">⚔ League of Legends • Polski Katalog</div>
          <h1 class="hero-title">Każda postać. Zero litości dla mety.</h1>
          <p class="hero-subtitle">
            Wybierz dowolnego bohatera z League of Legends, zapisz własny troll build jako prywatny szkic
            albo opublikuj go innym graczom w społeczności.
          </p>
        </div>
        <div class="hero-stats">
          <div class="stat-box">
            <div class="stat-value">${gd.champions.length}</div>
            <div class="stat-label">Bohaterów</div>
          </div>
          <div class="stat-box">
            <div class="stat-value" style="color: var(--cyan);">${totalPublished}</div>
            <div class="stat-label">Opublikowanych</div>
          </div>
          ${
            state.user
              ? `
            <div class="stat-box">
              <div class="stat-value" style="color: var(--troll);">${totalMine}</div>
              <div class="stat-label">Moich buildów</div>
            </div>
          `
              : ''
          }
        </div>
      </div>
    </section>

    <section class="toolbar">
      <div class="toolbar-group" style="flex: 1;">
        <input
          id="champ-search"
          class="input search-input"
          type="search"
          placeholder="Szukaj bohatera (np. Malphite, Teemo, Braum)..."
          value="${escapeHtml(filterState.search)}"
        />
        <button
          id="champ-only-builds"
          type="button"
          class="pill-btn ${filterState.onlyWithBuilds ? 'troll-active' : ''}"
        >
          Tylko z buildami
        </button>
        <button id="champ-clear-filters" type="button" class="btn btn-ghost btn-xs">✕ Wyczyść</button>
      </div>
      <div class="toolbar-group" id="champ-role-filters">
        ${ROLE_OPTIONS.map(
          ([key, label]) => `
            <button
              type="button"
              class="pill-btn ${filterState.role === key ? 'active' : ''}"
              data-role="${key}"
            >${label}</button>
          `
        ).join('')}
      </div>
    </section>

    <div id="champ-grid-count" style="font-size:13px; color: var(--text-muted); margin-bottom: 12px;"></div>
    <div id="champions-grid" class="champions-grid"></div>
  `;

  function updateGrid() {
    const grid = container.querySelector('#champions-grid');
    const countEl = container.querySelector('#champ-grid-count');
    if (!grid) return;

    const q = normalizeText(filterState.search).trim();
    const filtered = gd.champions.filter((c) => {
      if (filterState.role !== 'ALL' && !c.tags.includes(filterState.role)) {
        return false;
      }
      if (q) {
        const hay = normalizeText(`${c.name} ${c.id} ${c.title} ${c.tags.map(formatRolePl).join(' ')}`);
        if (!hay.includes(q)) return false;
      }
      if (filterState.onlyWithBuilds) {
        const st = state.stats[c.id];
        if (!st || (st.published === 0 && st.mine === 0)) return false;
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = `Pokazano ${filtered.length} z ${gd.champions.length} bohaterów`;
    }

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>Brak wyników</h3>
          <p>Żaden bohater nie pasuje do wybranych filtrów.</p>
          <button type="button" class="btn btn-outline btn-sm" id="btn-reset-champ-filters">Wyczyść filtry</button>
        </div>
      `;
      grid.querySelector('#btn-reset-champ-filters')?.addEventListener('click', () => {
        filterState = { search: '', role: 'ALL', onlyWithBuilds: false };
        renderChampionsView(container);
      });
      return;
    }

    grid.innerHTML = filtered
      .map((c) => {
        const st = state.stats[c.id] || { published: 0, mine: 0 };
        const badges = [];
        if (st.published > 0) {
          badges.push(`<span class="champ-badge pub" title="Opublikowane buildy społeczności">🔥 ${st.published}</span>`);
        }
        if (state.user && st.mine > 0) {
          badges.push(`<span class="champ-badge mine" title="Twoje zapisane buildy na tej postaci">Moje: ${st.mine}</span>`);
        }
        return `
          <a href="#/champion/${encodeURIComponent(c.id)}" class="champ-card" title="${escapeHtml(c.name)} — ${escapeHtml(c.title)}">
            <div class="champ-card-img-wrap">
              <img src="${escapeHtml(c.iconUrl)}" alt="${escapeHtml(c.name)}" loading="lazy" />
              ${badges.length ? `<div class="champ-badges">${badges.join('')}</div>` : ''}
            </div>
            <div class="champ-card-body">
              <div class="champ-name">${escapeHtml(c.name)}</div>
              <div class="champ-title-sub">${escapeHtml(c.title)}</div>
            </div>
          </a>
        `;
      })
      .join('');
  }

  container.querySelector('#champ-search')?.addEventListener('input', (e) => {
    filterState.search = e.target.value;
    updateGrid();
  });

  container.querySelector('#champ-only-builds')?.addEventListener('click', (e) => {
    filterState.onlyWithBuilds = !filterState.onlyWithBuilds;
    e.currentTarget.classList.toggle('troll-active', filterState.onlyWithBuilds);
    updateGrid();
  });

  container.querySelector('#champ-clear-filters')?.addEventListener('click', () => {
    filterState = { search: '', role: 'ALL', onlyWithBuilds: false };
    renderChampionsView(container);
  });

  container.querySelectorAll('[data-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filterState.role = btn.dataset.role;
      container
        .querySelectorAll('[data-role]')
        .forEach((b) => b.classList.toggle('active', b === btn));
      updateGrid();
    });
  });

  updateGrid();
}
