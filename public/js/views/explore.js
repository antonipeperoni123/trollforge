import { api } from '../api.js';
import { LANES, PRESET_TAGS, getChampion, getItem } from '../ddragon.js';
import { escapeHtml, normalizeText, state } from '../state.js';
import { renderBuildCard } from '../components/buildCard.js';

const PAGE_SIZE = 18;

let exploreFilters = {
  search: '',
  lane: '',
  trollLevel: '',
  tag: '',
  sort: 'popular',
};

export async function renderExploreView(container, ctx) {
  let rawBuilds = [];
  let builds = [];
  let visibleLimit = PAGE_SIZE;
  let loading = true;

  function applyLocalSearch() {
    const q = normalizeText(exploreFilters.search).trim();
    if (!q) {
      builds = rawBuilds;
      return;
    }
    builds = rawBuilds.filter((b) => {
      const champ = getChampion(b.championId);
      const itemNames = (b.items || [])
        .filter(Boolean)
        .map((id) => getItem(id)?.name || '')
        .join(' ');
      const hay = normalizeText(
        `${b.title} ${b.championId} ${champ?.name || ''} ${champ?.title || ''} ${b.authorName} ${b.authorTag} ${b.guide} ${(b.tags || []).join(' ')} ${b.patchVersion || ''} ${itemNames}`
      );
      return hay.includes(q);
    });
  }

  async function fetchBuilds() {
    loading = true;
    try {
      const apiParams = {
        lane: exploreFilters.lane,
        trollLevel: exploreFilters.trollLevel,
        tag: exploreFilters.tag,
        sort: exploreFilters.sort,
      };
      const res = await api.getBuilds(apiParams);
      if (ctx.isStale?.()) return;
      rawBuilds = res.builds || [];
      visibleLimit = PAGE_SIZE;
      applyLocalSearch();
    } catch (err) {
      if (ctx.isStale?.()) return;
      console.error(err);
      rawBuilds = [];
      builds = [];
    } finally {
      loading = false;
    }
  }

  function renderResultsOnly() {
    const resEl = container.querySelector('#explore-results');
    const countEl = container.querySelector('#explore-count');
    if (!resEl) return;

    if (loading) {
      resEl.innerHTML = `<div class="loading-screen" style="min-height:220px;"><div class="spinner"></div></div>`;
      if (countEl) countEl.textContent = '';
      return;
    }

    if (countEl) {
      countEl.textContent = `Znaleziono ${builds.length} opublikowanych buildów`;
    }

    if (!builds.length) {
      resEl.innerHTML = `
        <div class="empty-state">
          <h3>Brak buildów pasujących do filtrów</h3>
          <p>Spróbuj zmienić filtry albo sam opublikuj nowy troll build!</p>
          <div class="toolbar-group" style="justify-content:center;">
            <button type="button" class="btn btn-outline btn-sm" id="btn-explore-reset">Wyczyść filtry</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-explore-new">+ Nowy Build</button>
          </div>
        </div>
      `;
      resEl.querySelector('#btn-explore-reset')?.addEventListener('click', async () => {
        exploreFilters = { search: '', lane: '', trollLevel: '', tag: '', sort: 'popular' };
        renderExploreView(container, ctx);
      });
      resEl.querySelector('#btn-explore-new')?.addEventListener('click', () => {
        ctx.openCreateBuild(null);
      });
      return;
    }

    const shown = builds.slice(0, visibleLimit);
    const hasMore = builds.length > visibleLimit;

    resEl.innerHTML = `
      <div class="builds-grid">
        ${shown
          .map((b) =>
            renderBuildCard(b, {
              showOwnerActions: Boolean(state.user && (b.authorId === state.user.id || state.user.isAdmin)),
              currentUserId: state.user?.id ?? null,
              isAdmin: Boolean(state.user?.isAdmin),
            })
          )
          .join('')}
      </div>
      ${
        hasMore
          ? `<div style="text-align:center;margin-top:22px;">
              <button type="button" class="btn btn-outline" id="btn-explore-more">
                Pokaż więcej (${builds.length - visibleLimit} pozostało)
              </button>
            </div>`
          : ''
      }
    `;
    resEl.querySelector('#btn-explore-more')?.addEventListener('click', () => {
      visibleLimit += PAGE_SIZE;
      renderResultsOnly();
    });
  }

  container.innerHTML = `
    <section class="hero-card">
      <div class="hero-inner">
        <div>
          <div class="hero-eyebrow">🔥 Społeczność TrollForge</div>
          <h1 class="hero-title">Odkrywaj najdziksze buildy</h1>
          <p class="hero-subtitle">
            Przeglądaj buildy opublikowane przez innych graczy, filtruj po linii, tagach lub poziomie trolla i głosuj na największe perełki.
          </p>
        </div>
        <div class="toolbar-group">
          <a href="#/compare" class="btn btn-gold">⚖ Porównaj buildy</a>
          <button type="button" class="btn btn-primary" id="btn-explore-hero-new">+ Opublikuj własny build</button>
        </div>
      </div>
    </section>

    <section class="toolbar" style="flex-direction:column; align-items:stretch; gap:12px;">
      <div class="toolbar-group" style="justify-content:space-between;">
        <div class="toolbar-group" style="flex:1;">
          <input id="exp-search" class="input search-input" type="search" placeholder="Szukaj po nazwie, postaci, itemie, autorze..." value="${escapeHtml(exploreFilters.search)}" />
          <button type="button" class="btn btn-ghost btn-xs" id="btn-exp-clear-top" title="Wyczyść filtry">✕ Wyczyść</button>
          <select id="exp-lane" class="select">
            <option value="">Wszystkie linie</option>
            ${LANES.map((l) => `<option value="${l}" ${exploreFilters.lane === l ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <select id="exp-troll" class="select">
            <option value="">Dowolny poziom trolla</option>
            <option value="1" ${exploreFilters.trollLevel === '1' ? 'selected' : ''}>1 — Off-Meta</option>
            <option value="2" ${exploreFilters.trollLevel === '2' ? 'selected' : ''}>2 — Lekki Troll</option>
            <option value="3" ${exploreFilters.trollLevel === '3' ? 'selected' : ''}>3 — Certyfikowany Troll</option>
            <option value="4" ${exploreFilters.trollLevel === '4' ? 'selected' : ''}>4 — Report x9</option>
            <option value="5" ${exploreFilters.trollLevel === '5' ? 'selected' : ''}>5 — Permaban Ryzyko</option>
          </select>
        </div>
        <select id="exp-sort" class="select">
          <option value="popular" ${exploreFilters.sort === 'popular' ? 'selected' : ''}>Najpopularniejsze</option>
          <option value="newest" ${exploreFilters.sort === 'newest' ? 'selected' : ''}>Najnowsze</option>
          <option value="troll" ${exploreFilters.sort === 'troll' ? 'selected' : ''}>Największy Troll</option>
        </select>
      </div>
      <div class="toolbar-group" id="exp-tags">
        <button type="button" class="pill-btn ${exploreFilters.tag === '' ? 'active' : ''}" data-exp-tag="">Wszystkie tagi</button>
        ${PRESET_TAGS.map(
          (tag) => `
            <button type="button" class="pill-btn ${exploreFilters.tag === tag ? 'troll-active' : ''}" data-exp-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>
          `
        ).join('')}
      </div>
    </section>

    <div id="explore-count" style="font-size:13px; color: var(--text-muted); margin-bottom: 12px;"></div>
    <div id="explore-results"></div>
  `;

  container.querySelector('#btn-explore-hero-new')?.addEventListener('click', () => {
    ctx.openCreateBuild(null);
  });

  container.querySelector('#btn-exp-clear-top')?.addEventListener('click', () => {
    exploreFilters = { search: '', lane: '', trollLevel: '', tag: '', sort: 'popular' };
    renderExploreView(container, ctx);
  });

  container.querySelector('#exp-search')?.addEventListener('input', (e) => {
    exploreFilters.search = e.target.value;
    visibleLimit = PAGE_SIZE;
    applyLocalSearch();
    renderResultsOnly();
  });

  container.querySelector('#exp-lane')?.addEventListener('change', async (e) => {
    exploreFilters.lane = e.target.value;
    await fetchBuilds();
    renderResultsOnly();
  });

  container.querySelector('#exp-troll')?.addEventListener('change', async (e) => {
    exploreFilters.trollLevel = e.target.value;
    await fetchBuilds();
    renderResultsOnly();
  });

  container.querySelector('#exp-sort')?.addEventListener('change', async (e) => {
    exploreFilters.sort = e.target.value;
    await fetchBuilds();
    renderResultsOnly();
  });

  container.querySelectorAll('[data-exp-tag]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      exploreFilters.tag = btn.dataset.expTag;
      container.querySelectorAll('[data-exp-tag]').forEach((b) => {
        const val = b.dataset.expTag;
        b.classList.toggle('active', val === '' && exploreFilters.tag === '');
        b.classList.toggle('troll-active', val !== '' && exploreFilters.tag === val);
      });
      await fetchBuilds();
      renderResultsOnly();
    });
  });

  renderResultsOnly();
  await fetchBuilds();
  if (ctx.isStale?.()) return;
  renderResultsOnly();
}
