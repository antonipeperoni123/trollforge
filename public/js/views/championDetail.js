import { api } from '../api.js';
import { formatRolePl, getChampion } from '../ddragon.js';
import { escapeHtml, state } from '../state.js';
import { renderBuildCard } from '../components/buildCard.js';

export async function renderChampionDetailView(container, championId, ctx) {
  const champ = getChampion(championId);
  if (!champ) {
    container.innerHTML = `
      <a href="#/champions" class="back-link">← Wróć do listy bohaterów</a>
      <div class="empty-state">
        <h3>Nie znaleziono bohatera</h3>
        <p>Bohater „${escapeHtml(championId)}” nie istnieje w aktualnych danych gry.</p>
        <a href="#/champions" class="btn btn-gold">Przeglądaj wszystkich bohaterów</a>
      </div>
    `;
    return;
  }

  let activeTab = 'community';
  let sort = 'popular';
  let communityBuilds = [];
  let myChampBuilds = [];
  let loading = true;

  async function fetchData() {
    loading = true;
    try {
      const pubRes = await api.getBuilds({ championId: champ.id, sort });
      if (ctx.isStale?.()) return;
      communityBuilds = pubRes.builds || [];
      if (state.user) {
        const mineRes = await api.getMine();
        if (ctx.isStale?.()) return;
        myChampBuilds = (mineRes.authored || []).filter((b) => b.championId === champ.id);
      } else {
        myChampBuilds = [];
      }
    } catch (err) {
      communityBuilds = [];
      console.error(err);
    } finally {
      loading = false;
    }
  }

  function renderContent() {
    const rolesHtml = (champ.tags || [])
      .map((t) => `<span class="role-pill">${escapeHtml(formatRolePl(t))}</span>`)
      .join('');

    let bodyHtml = '';
    if (loading) {
      bodyHtml = `<div class="loading-screen" style="min-height:220px;"><div class="spinner"></div></div>`;
    } else if (activeTab === 'community') {
      if (!communityBuilds.length) {
        bodyHtml = `
          <div class="empty-state">
            <h3>Jeszcze nikt nie opublikował troll builda na ${escapeHtml(champ.name)}</h3>
            <p>Bądź pierwszy! Zapisz swój autorski build i pokaż innym graczom, jak zepsuć metę tą postacią.</p>
            <button type="button" class="btn btn-primary" id="btn-empty-new-champ">+ Zapisz pierwszy build na ${escapeHtml(champ.name)}</button>
          </div>
        `;
      } else {
        bodyHtml = `
          <div class="toolbar" style="margin-bottom:16px;">
            <span style="font-size:13px; color: var(--text-muted);">Opublikowane buildy: <strong style="color:var(--gold-bright);">${communityBuilds.length}</strong></span>
            <select id="champ-sort" class="select" style="padding:7px 12px;font-size:13px;">
              <option value="popular" ${sort === 'popular' ? 'selected' : ''}>Najpopularniejsze</option>
              <option value="newest" ${sort === 'newest' ? 'selected' : ''}>Najnowsze</option>
              <option value="troll" ${sort === 'troll' ? 'selected' : ''}>Największy Troll</option>
            </select>
          </div>
          <div class="builds-grid">
            ${communityBuilds
              .map((b) =>
                renderBuildCard(b, {
                  showOwnerActions: Boolean(state.user && (b.authorId === state.user.id || state.user.isAdmin)),
                  currentUserId: state.user?.id ?? null,
                  isAdmin: Boolean(state.user?.isAdmin),
                })
              )
              .join('')}
          </div>
        `;
      }
    } else {
      if (!state.user) {
        bodyHtml = `
          <div class="empty-state">
            <h3>Zaloguj się, aby zapisywać własne buildy</h3>
            <p>Po zalogowaniu możesz prywatnie zapisywać szkice buildów na ${escapeHtml(champ.name)} i jednym kliknięciem publikować je innym graczom.</p>
            <button type="button" class="btn btn-primary" id="btn-champ-login">Zaloguj się / Załóż konto</button>
          </div>
        `;
      } else if (!myChampBuilds.length) {
        bodyHtml = `
          <div class="empty-state">
            <h3>Nie masz jeszcze zapisanego builda na ${escapeHtml(champ.name)}</h3>
            <p>Stwórz swój prywatny build lub od razu opublikuj go społeczności.</p>
            <button type="button" class="btn btn-primary" id="btn-empty-new-champ">+ Zapisz build na ${escapeHtml(champ.name)}</button>
          </div>
        `;
      } else {
        bodyHtml = `
          <div class="builds-grid">
            ${myChampBuilds
              .map((b) =>
                renderBuildCard(b, {
                  showOwnerActions: true,
                  currentUserId: state.user.id,
                })
              )
              .join('')}
          </div>
        `;
      }
    }

    container.innerHTML = `
      <a href="#/champions" class="back-link">← Wróć do wszystkich bohaterów</a>

      <section class="champ-hero">
        <img class="champ-hero-bg" src="${escapeHtml(champ.splashUrl)}" alt="${escapeHtml(champ.name)}" onerror="this.style.display='none';" />
        <div class="champ-hero-scrim"></div>
        <div class="champ-hero-content">
          <div class="champ-hero-left">
            <img class="champ-hero-avatar" src="${escapeHtml(champ.iconUrl)}" alt="${escapeHtml(champ.name)}" />
            <div>
              <h1 class="hero-title" style="margin-bottom:4px;">${escapeHtml(champ.name)}</h1>
              <div style="color: var(--text-soft); font-size: 15px;">${escapeHtml(champ.title)}</div>
              <div class="champ-roles">${rolesHtml}</div>
            </div>
          </div>
          <button type="button" class="btn btn-primary" id="btn-champ-create">
            + Zapisz build na ${escapeHtml(champ.name)}
          </button>
        </div>
      </section>

      <div class="tabs">
        <button type="button" class="tab-btn ${activeTab === 'community' ? 'active' : ''}" data-champ-tab="community">
          Opublikowane przez społeczność
          <span class="tab-count">${communityBuilds.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'mine' ? 'active' : ''}" data-champ-tab="mine">
          Moje zapisane na tej postaci
          <span class="tab-count">${state.user ? myChampBuilds.length : 0}</span>
        </button>
      </div>

      ${bodyHtml}
    `;

    container.querySelector('#btn-champ-create')?.addEventListener('click', () => {
      ctx.openCreateBuild(champ.id);
    });
    container.querySelector('#btn-empty-new-champ')?.addEventListener('click', () => {
      ctx.openCreateBuild(champ.id);
    });
    container.querySelector('#btn-champ-login')?.addEventListener('click', () => {
      ctx.openLogin();
    });

    container.querySelectorAll('[data-champ-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.champTab;
        renderContent();
      });
    });

    container.querySelector('#champ-sort')?.addEventListener('change', async (e) => {
      sort = e.target.value;
      await fetchData();
      renderContent();
    });
  }

  renderContent();
  await fetchData();
  if (ctx.isStale?.()) return;
  renderContent();
}
