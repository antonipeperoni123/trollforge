import { api } from './api.js';
import { loadGameData } from './ddragon.js';
import { escapeHtml, navigate, parseRoute, renderAvatarHtml, state } from './state.js';
import { openAuthModal } from './components/authModal.js';
import { openAccountModal } from './components/accountModal.js';
import { openBuildEditor } from './components/buildEditor.js';
import { showToast } from './components/toast.js';
import { renderChampionsView } from './views/champions.js';
import { renderChampionDetailView } from './views/championDetail.js';
import { renderExploreView } from './views/explore.js';
import { renderMyBuildsView } from './views/myBuilds.js';
import { renderBuildDetailView } from './views/buildDetail.js';
import { renderAdminView } from './views/admin.js';
import { renderRouletteView } from './views/roulette.js';
import { renderUserProfileView } from './views/userProfile.js';
import { renderLeaderboardView } from './views/leaderboard.js';
import { renderCompareView } from './views/compare.js';
import { initGlobalTooltips } from './components/tooltip.js';

const mainEl = document.getElementById('app-main');
const authWidgetEl = document.getElementById('auth-widget');
const patchBadgeEl = document.getElementById('patch-badge');
const offlineBannerEl = document.getElementById('offline-banner');

async function refreshStats() {
  try {
    const res = await api.getStats();
    state.stats = res.stats || {};
  } catch {
    state.stats = {};
  }
}

function updateNavActive() {
  const { name } = state.currentRoute;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const target = a.dataset.nav;
    const isActive =
      target === name || (target === 'champions' && name === 'champion');
    a.classList.toggle('active', isActive);
  });
}

function syncAdminNavLink() {
  const nav = document.querySelector('.nav-links');
  if (!nav) return;
  let link = nav.querySelector('[data-nav="admin"]');
  if (state.user?.isAdmin) {
    if (!link) {
      link = document.createElement('a');
      link.href = '#/admin';
      link.className = 'nav-link nav-link-admin';
      link.dataset.nav = 'admin';
      link.textContent = 'Panel Admina';
      nav.appendChild(link);
    }
  } else if (link) {
    link.remove();
  }
}

function renderAuthWidget() {
  syncAdminNavLink();
  if (!authWidgetEl) return;
  if (state.user) {
    authWidgetEl.innerHTML = `
      <a href="${state.user.isAdmin ? '#/admin' : '#/my-builds'}" class="user-pill" title="${state.user.isAdmin ? 'Panel Admina' : 'Moje buildy'}">
        ${renderAvatarHtml(state.user.username, state.user.avatarChampion, 'user-avatar')}
        <span style="font-weight:700;">${escapeHtml(state.user.username)}</span>
        <span class="user-tag">${escapeHtml(state.user.riotTag)}</span>
        ${state.user.isAdmin ? `<span class="admin-badge">ADMIN</span>` : ''}
      </a>
      <button type="button" class="btn btn-ghost btn-xs" id="btn-account-settings" title="Ustawienia konta i profilu">⚙</button>
      <button type="button" class="btn btn-ghost btn-xs" id="btn-logout">Wyloguj</button>
    `;
    authWidgetEl.querySelector('#btn-account-settings')?.addEventListener('click', () => {
      openAccountModal({
        onUpdated: () => {
          renderAuthWidget();
          renderCurrentRoute();
        },
      });
    });
    authWidgetEl.querySelector('#btn-logout')?.addEventListener('click', async () => {
      try {
        await api.logout();
      } catch {
        // ignore
      }
      state.user = null;
      await refreshStats();
      renderAuthWidget();
      showToast('Wylogowano.', 'info');
      renderCurrentRoute();
    });
  } else {
    authWidgetEl.innerHTML = `
      <button type="button" class="btn btn-ghost btn-sm" id="btn-nav-login">Zaloguj się</button>
    `;
    authWidgetEl.querySelector('#btn-nav-login')?.addEventListener('click', () => {
      openLogin('login');
    });
  }
}

function openLogin(initialTab = 'login', afterAuth = null) {
  openAuthModal({
    initialTab,
    onSuccess: async (user) => {
      state.user = user;
      await refreshStats();
      renderAuthWidget();
      if (afterAuth) {
        afterAuth(user);
      } else {
        renderCurrentRoute();
      }
    },
  });
}

function openCreateBuild(championId = null) {
  const launch = () => {
    openBuildEditor({
      initialChampionId: championId,
      onSaved: async (savedBuild) => {
        await refreshStats();
        navigate(`#/build/${savedBuild.id}`);
      },
    });
  };
  if (!state.user) {
    showToast('Zaloguj się lub załóż konto, aby zapisać build.', 'info');
    openLogin('login', launch);
    return;
  }
  launch();
}

function openEditBuild(existingBuild) {
  if (!state.user) return openLogin('login');
  openBuildEditor({
    existingBuild,
    onSaved: async (savedBuild) => {
      await refreshStats();
      if (state.currentRoute.name === 'build') {
        navigate(`#/build/${savedBuild.id}`);
      } else {
        renderCurrentRoute();
      }
    },
  });
}

function openCreateBuildFromPrefill(prefillBuild) {
  const launch = () => {
    openBuildEditor({
      prefillBuild,
      onSaved: async (savedBuild) => {
        await refreshStats();
        navigate(`#/build/${savedBuild.id}`);
      },
    });
  };
  if (!state.user) {
    showToast('Zaloguj się lub załóż konto, aby zapisać wylosowany build.', 'info');
    openLogin('login', launch);
    return;
  }
  launch();
}

const ctx = {
  refreshStats,
  openLogin,
  openCreateBuild,
  openCreateBuildFromPrefill,
  openEditBuild,
};

let routeToken = 0;
let routeCleanup = null;

async function renderCurrentRoute() {
  if (!mainEl) return;
  if (routeCleanup) {
    try {
      routeCleanup();
    } catch {
      // ignore cleanup error
    }
    routeCleanup = null;
  }
  const myToken = ++routeToken;
  const routeCtx = {
    ...ctx,
    isStale: () => myToken !== routeToken,
    onCleanup: (fn) => {
      if (myToken === routeToken && typeof fn === 'function') {
        routeCleanup = fn;
      }
    },
  };

  state.currentRoute = parseRoute(window.location.hash);
  updateNavActive();

  const { name, param } = state.currentRoute;
  if (name === 'champions') {
    renderChampionsView(mainEl);
  } else if (name === 'champion') {
    await renderChampionDetailView(mainEl, param, routeCtx);
  } else if (name === 'explore') {
    await renderExploreView(mainEl, routeCtx);
  } else if (name === 'roulette') {
    await renderRouletteView(mainEl, routeCtx);
  } else if (name === 'leaderboard') {
    await renderLeaderboardView(mainEl, routeCtx);
  } else if (name === 'compare') {
    await renderCompareView(mainEl, param, routeCtx);
  } else if (name === 'user') {
    await renderUserProfileView(mainEl, param, routeCtx);
  } else if (name === 'my-builds') {
    await renderMyBuildsView(mainEl, routeCtx);
  } else if (name === 'build') {
    await renderBuildDetailView(mainEl, param, routeCtx);
  } else if (name === 'admin') {
    await renderAdminView(mainEl, routeCtx);
  } else {
    renderChampionsView(mainEl);
  }
}

// Delegated actions for build cards across all views
mainEl?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = Number(btn.dataset.id);
  if (!id) return;

  if (action === 'vote') {
    if (!state.user) return openLogin('login');
    try {
      const res = await api.toggleVote(id);
      btn.classList.toggle('voted', res.hasVoted);
      const countSpan = btn.querySelector(`[data-vote-count="${id}"]`);
      if (countSpan) countSpan.textContent = String(res.voteCount);
    } catch (err) {
      showToast(err.message, 'error');
    }
    return;
  }

  if (action === 'react') {
    if (!state.user) return openLogin('login');
    const kind = btn.dataset.kind;
    try {
      const res = await api.toggleReaction(id, kind);
      const group = btn.closest('[data-react-group]');
      if (group) {
        const mySet = new Set(res.myReactions || []);
        for (const k of ['ping', 'iq', 'report']) {
          const b = group.querySelector(`[data-kind="${k}"]`);
          if (b) {
            b.classList.toggle('active', mySet.has(k));
            const sp = b.querySelector(`[data-react-count="${k}"]`);
            if (sp) sp.textContent = String(res.reactions?.[k] ?? 0);
          }
        }
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
    return;
  }

  if (action === 'publish' || action === 'unpublish') {
    const nextStatus = action === 'publish' ? 'published' : 'draft';
    try {
      await api.updateBuildStatus(id, nextStatus);
      await refreshStats();
      showToast(
        nextStatus === 'published'
          ? 'Build opublikowany dla innych graczy!'
          : 'Build przeniesiony do prywatnych szkiców.',
        'success'
      );
      renderCurrentRoute();
    } catch (err) {
      showToast(err.message, 'error');
    }
    return;
  }

  if (action === 'edit') {
    try {
      const res = await api.getBuild(id);
      openEditBuild(res.build);
    } catch (err) {
      showToast(err.message, 'error');
    }
    return;
  }

  if (action === 'delete') {
    if (!confirm('Czy na pewno chcesz usunąć ten build?')) return;
    try {
      await api.deleteBuild(id);
      await refreshStats();
      showToast('Build został usunięty.', 'info');
      renderCurrentRoute();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }
});

document.getElementById('btn-new-build')?.addEventListener('click', () => {
  const champId = state.currentRoute.name === 'champion' ? state.currentRoute.param : null;
  openCreateBuild(champId);
});

document.getElementById('btn-retry-ddragon')?.addEventListener('click', async () => {
  const gd = await loadGameData(true);
  state.gameData = gd;
  if (patchBadgeEl) patchBadgeEl.textContent = `Patch ${gd.version}`;
  offlineBannerEl?.classList.toggle('hidden', !gd.isOfflineFallback);
  if (!gd.isOfflineFallback) {
    showToast(`Załadowano pełne dane (Patch ${gd.version})!`, 'success');
  }
  renderCurrentRoute();
});

window.addEventListener('hashchange', () => {
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderCurrentRoute();
});

async function bootstrap() {
  initGlobalTooltips();
  const [gd, meRes] = await Promise.all([
    loadGameData(false),
    api.getMe().catch(() => ({ user: null })),
  ]);

  state.gameData = gd;
  state.user = meRes.user || null;
  state.demoAvailable = Boolean(meRes.demoAvailable);

  if (patchBadgeEl) {
    patchBadgeEl.textContent = gd.isOfflineFallback
      ? `Offline (${gd.version})`
      : `Patch ${gd.version}`;
  }
  offlineBannerEl?.classList.toggle('hidden', !gd.isOfflineFallback);

  await refreshStats();
  renderAuthWidget();

  if (!window.location.hash) {
    window.location.hash = '#/champions';
  }
  await renderCurrentRoute();
}

bootstrap();
