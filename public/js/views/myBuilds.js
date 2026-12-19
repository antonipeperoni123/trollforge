import { api } from '../api.js';
import { escapeHtml, state } from '../state.js';
import { renderBuildCard } from '../components/buildCard.js';

export async function renderMyBuildsView(container, ctx) {
  if (!state.user) {
    container.innerHTML = `
      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow">📒 Twoja prywatna księga buildów</div>
            <h1 class="hero-title">Zapisuj prywatnie. Publikuj, kiedy chcesz.</h1>
            <p class="hero-subtitle">
              Załóż darmowe konto przywoływacza, aby trzymać własne szkice buildów na każdej postaci, edytować je i jednym kliknięciem udostępniać społeczności.
            </p>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-outline" id="btn-my-login">Zaloguj się</button>
            <button type="button" class="btn btn-primary" id="btn-my-register">Załóż konto</button>
          </div>
        </div>
      </section>
      <div class="empty-state">
        <h3>Wymagane logowanie</h3>
        <p>${
          state.demoAvailable
            ? 'Nie jesteś zalogowany. Zaloguj się na swoje konto (lub konto testowe <strong>SzalonyTeemo</strong> / <code>troll123</code>), aby zobaczyć zapisane buildy.'
            : 'Nie jesteś zalogowany. Zaloguj się na swoje konto, aby zobaczyć zapisane buildy.'
        }</p>
      </div>
    `;
    container.querySelector('#btn-my-login')?.addEventListener('click', () => ctx.openLogin('login'));
    container.querySelector('#btn-my-register')?.addEventListener('click', () => ctx.openLogin('register'));
    return;
  }

  let activeTab = 'all';
  let authored = [];
  let bookmarked = [];
  let loading = true;

  async function fetchMine() {
    loading = true;
    try {
      const res = await api.getMine();
      if (ctx.isStale?.()) return;
      authored = res.authored || [];
      bookmarked = res.bookmarked || [];
    } catch (err) {
      if (ctx.isStale?.()) return;
      console.error(err);
      authored = [];
      bookmarked = [];
    } finally {
      loading = false;
    }
  }

  function renderContent() {
    const drafts = authored.filter((b) => b.status === 'draft');
    const published = authored.filter((b) => b.status === 'published');

    let list = authored;
    let showOwner = true;
    let emptyTitle = 'Nie masz jeszcze żadnych buildów';
    let emptyDesc = 'Wybierz dowolną postać i zapisz swój pierwszy troll build jako prywatny szkic lub opublikuj go od razu!';

    if (activeTab === 'drafts') {
      list = drafts;
      emptyTitle = 'Brak prywatnych szkiców';
      emptyDesc = 'Tutaj pojawią się buildy zapisane tylko dla Ciebie, zanim zdecydujesz się je opublikować.';
    } else if (activeTab === 'published') {
      list = published;
      emptyTitle = 'Nie opublikowałeś jeszcze żadnego builda';
      emptyDesc = 'Kliknij „Opublikuj innym” na jednym ze szkiców albo stwórz nowy i udostępnij go społeczności.';
    } else if (activeTab === 'bookmarked') {
      list = bookmarked;
      showOwner = false;
      emptyTitle = 'Brak zapisanych ulubionych';
      emptyDesc = 'Przeglądaj zakładkę „Odkrywaj” i dodawaj najlepsze buildy innych graczy do ulubionych.';
    }

    container.innerHTML = `
      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow">📒 Konto: ${escapeHtml(state.user.username)} ${escapeHtml(state.user.riotTag)}</div>
            <h1 class="hero-title">Moje Buildy</h1>
            <p class="hero-subtitle">
              Zarządzaj swoimi prywatnymi szkicami, publikuj buildy dla innych graczy oraz wracaj do zapisanych ulubionych.
            </p>
          </div>
          <button type="button" class="btn btn-primary" id="btn-my-create">+ Nowy Build</button>
        </div>
      </section>

      <div class="tabs">
        <button type="button" class="tab-btn ${activeTab === 'all' ? 'active' : ''}" data-my-tab="all">
          Wszystkie moje <span class="tab-count">${authored.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'drafts' ? 'active' : ''}" data-my-tab="drafts">
          Prywatne szkice <span class="tab-count">${drafts.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'published' ? 'active' : ''}" data-my-tab="published">
          Opublikowane <span class="tab-count">${published.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'bookmarked' ? 'active' : ''}" data-my-tab="bookmarked">
          Ulubione <span class="tab-count">${bookmarked.length}</span>
        </button>
      </div>

      ${
        loading
          ? `<div class="loading-screen" style="min-height:220px;"><div class="spinner"></div></div>`
          : list.length
            ? `
              <div class="builds-grid">
                ${list
                  .map((b) =>
                    renderBuildCard(b, {
                      showOwnerActions: showOwner || b.authorId === state.user.id,
                      currentUserId: state.user.id,
                    })
                  )
                  .join('')}
              </div>
            `
            : `
              <div class="empty-state">
                <h3>${emptyTitle}</h3>
                <p>${emptyDesc}</p>
                ${
                  activeTab === 'bookmarked'
                    ? `<a href="#/explore" class="btn btn-gold">Odkrywaj buildy społeczności</a>`
                    : `<button type="button" class="btn btn-primary" id="btn-my-empty-new">+ Stwórz swój troll build</button>`
                }
              </div>
            `
      }
    `;

    container.querySelector('#btn-my-create')?.addEventListener('click', () => ctx.openCreateBuild(null));
    container.querySelector('#btn-my-empty-new')?.addEventListener('click', () => ctx.openCreateBuild(null));
    container.querySelectorAll('[data-my-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.myTab;
        renderContent();
      });
    });
  }

  renderContent();
  await fetchMine();
  if (ctx.isStale?.()) return;
  renderContent();
}
