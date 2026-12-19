import { api } from '../api.js';
import { getChampion } from '../ddragon.js';
import { escapeHtml, renderAvatarHtml, state } from '../state.js';
import { renderBuildCard } from '../components/buildCard.js';

export async function renderLeaderboardView(container, ctx = {}) {
  container.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Ładowanie rankingu TrollForge...</p></div>`;

  let data = null;
  try {
    data = await api.getLeaderboard();
    if (ctx.isStale?.()) return;
  } catch (err) {
    if (ctx.isStale?.()) return;
    container.innerHTML = `<div class="empty-state"><h3>Błąd ładowania rankingu</h3><p>${escapeHtml(err.message)}</p></div>`;
    return;
  }

  let activeTab = 'builds';

  function render() {
    const { topBuilds = [], hallOfShame = [], topCreators = [], topChampions = [] } = data;
    let bodyHtml = '';

    if (activeTab === 'builds') {
      bodyHtml = topBuilds.length
        ? `<div class="builds-grid">
            ${topBuilds
              .map(
                (b, idx) => `
                <div class="ranked-card-wrap">
                  <div class="rank-medal rank-${idx < 3 ? idx + 1 : 'other'}">#${idx + 1}</div>
                  ${renderBuildCard(b, {
                    showOwnerActions: Boolean(state.user && (b.authorId === state.user.id || state.user.isAdmin)),
                    currentUserId: state.user?.id ?? null,
                    isAdmin: Boolean(state.user?.isAdmin),
                  })}
                </div>
              `
              )
              .join('')}
          </div>`
        : `<div class="empty-state"><h3>Brak buildów w rankingu</h3><p>Opublikuj pierwszy build!</p></div>`;
    } else if (activeTab === 'shame') {
      bodyHtml = hallOfShame.length
        ? `<div class="builds-grid">
            ${hallOfShame
              .map(
                (b, idx) => `
                <div class="ranked-card-wrap">
                  <div class="rank-medal rank-shame">💀 #${idx + 1}</div>
                  ${renderBuildCard(b, {
                    showOwnerActions: Boolean(state.user && (b.authorId === state.user.id || state.user.isAdmin)),
                    currentUserId: state.user?.id ?? null,
                    isAdmin: Boolean(state.user?.isAdmin),
                  })}
                </div>
              `
              )
              .join('')}
          </div>`
        : `<div class="empty-state"><h3>Za mało zgłoszonych gier</h3><p>Zgłaszaj wyniki „Wygrałem / Przegrałem” na buildach (min. 2 gry), żeby pojawiły się w Hall of Shame.</p></div>`;
    } else if (activeTab === 'creators') {
      bodyHtml = topCreators.length
        ? `<div class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Twórca</th>
                  <th>Ranga</th>
                  <th>Buildy</th>
                  <th>Głosy (+1 Troll)</th>
                  <th>Winrate społeczności</th>
                </tr>
              </thead>
              <tbody>
                ${topCreators
                  .map(
                    (c, idx) => `
                    <tr>
                      <td><strong style="color:${idx < 3 ? 'var(--gold-bright)' : 'var(--text-muted)'};">#${idx + 1}</strong></td>
                      <td>
                        <a href="#/user/${encodeURIComponent(c.username)}" class="author-link author-with-avatar">
                          ${renderAvatarHtml(c.username, c.avatarChampion, 'author-avatar-xs')}
                          <strong>${escapeHtml(c.username)}</strong>
                          <span style="color:var(--text-muted);font-size:12px;"> ${escapeHtml(c.riotTag)}</span>
                        </a>
                        ${c.isAdmin ? `<span class="admin-badge" style="margin-left:6px;">ADMIN</span>` : ''}
                      </td>
                      <td><span class="troll-badge" style="color:${c.rank.color};">${escapeHtml(c.rank.title)}</span></td>
                      <td><strong>${c.buildCount}</strong></td>
                      <td style="color:var(--troll);font-weight:800;">▲ ${c.totalVotes}</td>
                      <td>
                        ${
                          c.winrate !== null
                            ? `<span class="wr-pill ${c.winrate >= 50 ? 'good' : 'bad'}">${c.winrate}% WR (${c.winCount}W/${c.lossCount}L)</span>`
                            : `<span style="color:var(--text-muted);">—</span>`
                        }
                      </td>
                    </tr>
                  `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`
        : `<div class="empty-state"><h3>Brak twórców</h3></div>`;
    } else {
      bodyHtml = topChampions.length
        ? `<div class="champions-grid">
            ${topChampions
              .map((row, idx) => {
                const c = getChampion(row.championId);
                return `
                  <a href="#/champion/${encodeURIComponent(row.championId)}" class="champ-card">
                    <div class="champ-card-img-wrap">
                      ${c ? `<img src="${escapeHtml(c.iconUrl)}" alt="${escapeHtml(c.name)}" loading="lazy" />` : ''}
                      <div class="champ-badges">
                        <span class="champ-badge pub">#${idx + 1}</span>
                        <span class="champ-badge mine">🔥 ${row.buildCount} build</span>
                      </div>
                    </div>
                    <div class="champ-card-body">
                      <div class="champ-name">${escapeHtml(c?.name || row.championId)}</div>
                      <div class="champ-title-sub">▲ ${row.totalVotes} głosów łącznie</div>
                    </div>
                  </a>
                `;
              })
              .join('')}
          </div>`
        : `<div class="empty-state"><h3>Brak danych</h3></div>`;
    }

    container.innerHTML = `
      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow" style="color: var(--gold);">🏆 Aleja Sławy & Hall of Shame</div>
            <h1 class="hero-title">Ranking TrollForge</h1>
            <p class="hero-subtitle">
              Najpopularniejsze troll buildy, najgorsze winrate'y społeczności, najwięksi twórcy i najczęściej trollowane postacie.
            </p>
          </div>
          <a href="#/compare" class="btn btn-gold">⚖ Porównaj 2 buildy</a>
        </div>
      </section>

      <div class="tabs">
        <button type="button" class="tab-btn ${activeTab === 'builds' ? 'active' : ''}" data-lb-tab="builds">
          🏆 TOP Buildy <span class="tab-count">${topBuilds.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'shame' ? 'active' : ''}" data-lb-tab="shame">
          💀 Hall of Shame <span class="tab-count">${hallOfShame.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'creators' ? 'active' : ''}" data-lb-tab="creators">
          👑 TOP Twórcy <span class="tab-count">${topCreators.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'champs' ? 'active' : ''}" data-lb-tab="champs">
          🎭 TOP Postacie <span class="tab-count">${topChampions.length}</span>
        </button>
      </div>

      ${bodyHtml}
    `;

    container.querySelectorAll('[data-lb-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.lbTab;
        render();
      });
    });
  }

  render();
}
