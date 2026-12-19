import { api } from '../api.js';
import { escapeHtml, formatDatePl, state } from '../state.js';
import { renderBuildCard } from '../components/buildCard.js';

export async function renderUserProfileView(container, username) {
  container.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Ładowanie profilu gracza...</p></div>`;

  let profile = null;
  try {
    profile = await api.getUserProfile(username);
  } catch (err) {
    container.innerHTML = `
      <a href="#/explore" class="back-link">← Wróć do przeglądania</a>
      <div class="empty-state">
        <h3>Nie znaleziono profilu</h3>
        <p>${escapeHtml(err.message || 'Ten gracz nie istnieje.')}</p>
        <a href="#/leaderboard" class="btn btn-gold">Zobacz Ranking Twórców</a>
      </div>
    `;
    return;
  }

  const { user, stats, builds } = profile;
  const initial = (user.username || '?')[0].toUpperCase();
  const isSelf = state.user && Number(state.user.id) === Number(user.id);

  container.innerHTML = `
    <a href="#/leaderboard" class="back-link">← Wróć do rankingu</a>

    <section class="hero-card">
      <div class="hero-inner" style="align-items:center;">
        <div style="display:flex;align-items:center;gap:20px;">
          <div class="profile-avatar-lg">${escapeHtml(initial)}</div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
              <span class="troll-badge" style="color:${user.rank.color};">${escapeHtml(user.rank.title)}</span>
              ${user.isAdmin ? `<span class="admin-badge">ADMIN</span>` : ''}
              ${isSelf ? `<span class="lane-badge">TWÓJ PROFIL</span>` : ''}
            </div>
            <h1 class="hero-title" style="margin-bottom:4px;">
              ${escapeHtml(user.username)} <span style="color:var(--text-muted);font-family:var(--font-ui);font-size:20px;font-weight:600;">${escapeHtml(user.riotTag)}</span>
            </h1>
            <div style="color:var(--text-muted);font-size:13px;">W TrollForge od ${formatDatePl(user.createdAt)}</div>
          </div>
        </div>

        <div class="hero-stats">
          <div class="stat-box">
            <div class="stat-value">${stats.publishedCount}</div>
            <div class="stat-label">Buildów</div>
          </div>
          <div class="stat-box">
            <div class="stat-value" style="color:var(--troll);">${stats.totalVotes}</div>
            <div class="stat-label">Głosów</div>
          </div>
          <div class="stat-box">
            <div class="stat-value" style="color:${stats.winrate !== null && stats.winrate >= 50 ? '#4ade80' : '#f87171'};">
              ${stats.winrate !== null ? `${stats.winrate}%` : '—'}
            </div>
            <div class="stat-label">Winrate (${stats.totalGames})</div>
          </div>
          <div class="stat-box">
            <div class="stat-value" style="color:var(--warning);">${stats.avgTrollLevel || '—'}</div>
            <div class="stat-label">Śr. Troll</div>
          </div>
        </div>
      </div>
    </section>

    <h2 class="panel-title" style="margin-bottom:14px;">Opublikowane buildy (${builds.length})</h2>
    ${
      builds.length
        ? `<div class="builds-grid">
            ${builds
              .map((b) =>
                renderBuildCard(b, {
                  showOwnerActions: Boolean(isSelf || state.user?.isAdmin),
                  currentUserId: state.user?.id ?? null,
                })
              )
              .join('')}
          </div>`
        : `<div class="empty-state">
            <h3>Brak opublikowanych buildów</h3>
            <p>${escapeHtml(user.username)} nie opublikował jeszcze żadnego troll builda.</p>
          </div>`
    }
  `;
}
