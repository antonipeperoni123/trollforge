import { api } from '../api.js';
import { getChampion } from '../ddragon.js';
import { escapeHtml, formatDatePl, state } from '../state.js';
import { renderTrollBadge } from '../components/buildCard.js';
import { showToast } from '../components/toast.js';

export async function renderAdminView(container, ctx) {
  if (!state.user || !state.user.isAdmin) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>🛡 Brak dostępu</h3>
        <p>Ta sekcja jest dostępna wyłącznie dla administratorów TrollForge.</p>
        <button type="button" class="btn btn-primary" id="btn-admin-login">Zaloguj się jako administrator</button>
      </div>
    `;
    container.querySelector('#btn-admin-login')?.addEventListener('click', () => ctx.openLogin('login'));
    return;
  }

  let activeTab = 'users';
  let userSearch = '';
  let buildSearch = '';
  let buildStatusFilter = '';
  let commentSearch = '';
  let overview = null;
  let users = [];
  let builds = [];
  let comments = [];
  let showCreateUserForm = false;

  async function loadAll() {
    const [ovRes, uRes, bRes, cRes] = await Promise.all([
      api.adminOverview(),
      api.adminGetUsers(userSearch),
      api.adminGetBuilds({ search: buildSearch, status: buildStatusFilter }),
      api.adminGetComments(commentSearch),
    ]);
    overview = ovRes.overview;
    users = uRes.users || [];
    builds = bRes.builds || [];
    comments = cRes.comments || [];
  }

  async function refreshUsersOnly() {
    const [ovRes, uRes] = await Promise.all([api.adminOverview(), api.adminGetUsers(userSearch)]);
    overview = ovRes.overview;
    users = uRes.users || [];
  }

  async function refreshBuildsOnly() {
    const [ovRes, bRes] = await Promise.all([
      api.adminOverview(),
      api.adminGetBuilds({ search: buildSearch, status: buildStatusFilter }),
    ]);
    overview = ovRes.overview;
    builds = bRes.builds || [];
  }

  async function refreshCommentsOnly() {
    const [ovRes, cRes] = await Promise.all([api.adminOverview(), api.adminGetComments(commentSearch)]);
    overview = ovRes.overview;
    comments = cRes.comments || [];
  }

  function renderStats() {
    if (!overview) return '';
    return `
      <div class="admin-stats-grid">
        <div class="stat-box">
          <div class="stat-value">${overview.totalUsers}</div>
          <div class="stat-label">Konta (${overview.adminCount} admin)</div>
        </div>
        <div class="stat-box">
          <div class="stat-value" style="color: ${overview.bannedUsers > 0 ? 'var(--danger)' : 'var(--text-muted)'};">${overview.bannedUsers}</div>
          <div class="stat-label">Zbanowani</div>
        </div>
        <div class="stat-box">
          <div class="stat-value" style="color: var(--cyan);">${overview.publishedBuilds}</div>
          <div class="stat-label">Opublikowane</div>
        </div>
        <div class="stat-box">
          <div class="stat-value" style="color: var(--troll);">${overview.draftBuilds}</div>
          <div class="stat-label">Szkice prywatne</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${overview.totalComments}</div>
          <div class="stat-label">Komentarze</div>
        </div>
        <div class="stat-box">
          <div class="stat-value" style="color: var(--gold);">${overview.totalVotes}</div>
          <div class="stat-label">Głosy (+1 Troll)</div>
        </div>
      </div>
    `;
  }

  function renderUsersTab() {
    return `
      <div class="toolbar" style="margin-bottom:14px;">
        <input id="adm-user-search" class="input search-input" type="search" placeholder="Szukaj konta (nick, #tag, rola)..." value="${escapeHtml(userSearch)}" />
        <button type="button" class="btn btn-primary btn-sm" id="btn-toggle-create-user">
          ${showCreateUserForm ? 'Anuluj' : '+ Dodaj nowe konto'}
        </button>
      </div>

      ${
        showCreateUserForm
          ? `
          <form id="adm-create-user-form" class="panel admin-inline-form">
            <h3 class="panel-title" style="font-size:15px;">Tworzenie konta</h3>
            <div class="admin-form-row">
              <div>
                <label class="form-label">Nick / Login#Tag</label>
                <input class="input" name="username" required minlength="3" maxlength="34" placeholder="np. GraczLoL" />
              </div>
              <div>
                <label class="form-label">Tag</label>
                <input class="input" name="riotTag" value="#EUNE" maxlength="9" />
              </div>
              <div>
                <label class="form-label">Hasło</label>
                <input class="input" name="password" type="password" required minlength="4" maxlength="100" placeholder="min. 4 znaki" />
              </div>
              <div>
                <label class="form-label">Rola</label>
                <select class="select" name="role">
                  <option value="user">Użytkownik</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              <button type="submit" class="btn btn-gold btn-sm" style="align-self:flex-end;">Utwórz konto</button>
            </div>
          </form>
        `
          : ''
      }

      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Konto</th>
              <th>Rola</th>
              <th>Status</th>
              <th>Buildy / Kom.</th>
              <th>Data</th>
              <th>Akcje</th>
            </tr>
          </thead>
          <tbody>
            ${
              users.length
                ? users
                    .map((u) => {
                      const isSelf = Number(u.id) === Number(state.user.id);
                      return `
                        <tr>
                          <td>
                            <strong style="color:var(--gold-bright);">${escapeHtml(u.username)}</strong>
                            <span style="color:var(--text-muted);font-size:12px;">${escapeHtml(u.riotTag)}</span>
                            ${isSelf ? `<span class="lane-badge" style="margin-left:6px;">TY</span>` : ''}
                          </td>
                          <td>
                            <span class="${u.isAdmin ? 'admin-badge' : 'role-pill'}">${u.isAdmin ? 'ADMIN' : 'USER'}</span>
                          </td>
                          <td>
                            ${
                              u.isBanned
                                ? `<span class="status-badge status-banned" title="${escapeHtml(u.banReason || 'Zbanowany')}">Zbanowany</span>`
                                : `<span class="status-badge published">Aktywny</span>`
                            }
                            ${u.banReason ? `<div style="font-size:11px;color:#fca5a5;margin-top:2px;">${escapeHtml(u.banReason)}</div>` : ''}
                          </td>
                          <td>${u.buildCount} / ${u.commentCount}</td>
                          <td style="font-size:12px;color:var(--text-muted);">${formatDatePl(u.createdAt)}</td>
                          <td>
                            <div class="toolbar-group" style="gap:5px;">
                              ${
                                !isSelf
                                  ? `
                                  <button type="button" class="btn btn-outline btn-xs" data-adm-role="${u.id}" data-next-role="${u.isAdmin ? 'user' : 'admin'}">
                                    ${u.isAdmin ? 'Odbierz admina' : 'Daj admina'}
                                  </button>
                                `
                                  : ''
                              }
                              ${
                                !isSelf && (!u.isAdmin || u.isBanned)
                                  ? `
                                  <button type="button" class="btn ${u.isBanned ? 'btn-success' : 'btn-ghost'} btn-xs" data-adm-ban="${u.id}" data-next-ban="${u.isBanned ? '0' : '1'}">
                                    ${u.isBanned ? 'Odbanuj' : 'Zbanuj'}
                                  </button>
                                `
                                  : ''
                              }
                              <button type="button" class="btn btn-ghost btn-xs" data-adm-pass="${u.id}" data-uname="${escapeHtml(u.username)}">Hasło</button>
                              ${
                                !isSelf
                                  ? `<button type="button" class="btn btn-danger btn-xs" data-adm-del-user="${u.id}" data-uname="${escapeHtml(u.username)}">Usuń</button>`
                                  : ''
                              }
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
                : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">Brak pasujących kont.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  function renderBuildsTab() {
    return `
      <div class="toolbar" style="margin-bottom:14px;">
        <div class="toolbar-group" style="flex:1;">
          <input id="adm-build-search" class="input search-input" type="search" placeholder="Szukaj builda (tytuł, postać, autor)..." value="${escapeHtml(buildSearch)}" />
          <select id="adm-build-status" class="select">
            <option value="" ${buildStatusFilter === '' ? 'selected' : ''}>Wszystkie statusy</option>
            <option value="published" ${buildStatusFilter === 'published' ? 'selected' : ''}>Opublikowane</option>
            <option value="draft" ${buildStatusFilter === 'draft' ? 'selected' : ''}>Szkice prywatne</option>
          </select>
        </div>
        <span style="font-size:13px;color:var(--text-muted);">Wyników: ${builds.length}</span>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Build</th>
              <th>Autor</th>
              <th>Status</th>
              <th>Poziom trolla</th>
              <th>Głosy / Kom.</th>
              <th>Akcje</th>
            </tr>
          </thead>
          <tbody>
            ${
              builds.length
                ? builds
                    .map((b) => {
                      const champ = getChampion(b.championId);
                      return `
                        <tr>
                          <td>
                            <div style="display:flex;align-items:center;gap:10px;">
                              ${champ ? `<img src="${escapeHtml(champ.iconUrl)}" alt="" style="width:34px;height:34px;border-radius:7px;border:1px solid var(--gold);" />` : ''}
                              <div>
                                <a href="#/build/${b.id}" style="font-weight:700;color:var(--gold-bright);">${escapeHtml(b.title)}</a>
                                <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(champ?.name || b.championId)} • ${escapeHtml(b.lane)}</div>
                              </div>
                            </div>
                          </td>
                          <td>${escapeHtml(b.authorName)} <span style="color:var(--text-muted);font-size:11px;">${escapeHtml(b.authorTag)}</span></td>
                          <td><span class="status-badge ${b.status}">${b.status === 'draft' ? 'Szkic' : 'Publiczny'}</span></td>
                          <td>${renderTrollBadge(b.trollLevel)}</td>
                          <td>▲ ${b.voteCount} / 💬 ${b.commentCount}</td>
                          <td>
                            <div class="toolbar-group" style="gap:5px;">
                              <button type="button" class="btn ${b.status === 'draft' ? 'btn-success' : 'btn-ghost'} btn-xs" data-adm-bstatus="${b.id}" data-next-status="${b.status === 'draft' ? 'published' : 'draft'}">
                                ${b.status === 'draft' ? 'Opublikuj' : 'Ukryj (Szkic)'}
                              </button>
                              <button type="button" class="btn btn-danger btn-xs" data-adm-del-build="${b.id}" data-btitle="${escapeHtml(b.title)}">Usuń</button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
                : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">Brak buildów.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  function renderCommentsTab() {
    return `
      <div class="toolbar" style="margin-bottom:14px;">
        <input id="adm-comment-search" class="input search-input" type="search" placeholder="Szukaj komentarza (treść, autor, build)..." value="${escapeHtml(commentSearch)}" />
        <span style="font-size:13px;color:var(--text-muted);">Wyników: ${comments.length}</span>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Autor</th>
              <th>Build</th>
              <th>Treść</th>
              <th>Data</th>
              <th>Akcja</th>
            </tr>
          </thead>
          <tbody>
            ${
              comments.length
                ? comments
                    .map(
                      (c) => `
                      <tr>
                        <td><strong>${escapeHtml(c.authorName)}</strong> <span style="color:var(--text-muted);font-size:11px;">${escapeHtml(c.authorTag)}</span></td>
                        <td><a href="#/build/${c.buildId}" style="color:var(--cyan);font-weight:600;">${escapeHtml(c.buildTitle)}</a></td>
                        <td style="max-width:420px;white-space:normal;">${escapeHtml(c.body)}</td>
                        <td style="font-size:12px;color:var(--text-muted);">${formatDatePl(c.createdAt)}</td>
                        <td><button type="button" class="btn btn-danger btn-xs" data-adm-del-comment="${c.id}">Usuń</button></td>
                      </tr>
                    `
                    )
                    .join('')
                : `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">Brak komentarzy.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  function render() {
    let tabContent = '';
    if (activeTab === 'users') tabContent = renderUsersTab();
    else if (activeTab === 'builds') tabContent = renderBuildsTab();
    else tabContent = renderCommentsTab();

    container.innerHTML = `
      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow" style="color: var(--troll);">🛡 Administracja TrollForge</div>
            <h1 class="hero-title">Panel Admina</h1>
            <p class="hero-subtitle">
              Zalogowano jako <strong>${escapeHtml(state.user.username)}${escapeHtml(state.user.riotTag)}</strong>.
              Zarządzaj kontami, rolami, banami, buildami i komentarzami.
            </p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-refresh">↻ Odśwież</button>
        </div>
        <div style="position:relative;z-index:1;margin-top:20px;">
          ${renderStats()}
        </div>
      </section>

      <div class="tabs">
        <button type="button" class="tab-btn ${activeTab === 'users' ? 'active' : ''}" data-adm-tab="users">
          Konta użytkowników <span class="tab-count">${overview?.totalUsers ?? users.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'builds' ? 'active' : ''}" data-adm-tab="builds">
          Moderacja buildów <span class="tab-count">${overview?.totalBuilds ?? builds.length}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'comments' ? 'active' : ''}" data-adm-tab="comments">
          Moderacja komentarzy <span class="tab-count">${overview?.totalComments ?? comments.length}</span>
        </button>
      </div>

      ${tabContent}
    `;

    // Global tab / refresh handlers
    container.querySelector('#btn-adm-refresh')?.addEventListener('click', async () => {
      await loadAll();
      render();
      showToast('Dane panelu odświeżone.', 'info');
    });

    container.querySelectorAll('[data-adm-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.admTab;
        render();
      });
    });

    // Users tab handlers
    let uTimer = null;
    container.querySelector('#adm-user-search')?.addEventListener('input', (e) => {
      userSearch = e.target.value;
      clearTimeout(uTimer);
      uTimer = setTimeout(async () => {
        await refreshUsersOnly();
        render();
        const inp = container.querySelector('#adm-user-search');
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      }, 220);
    });

    container.querySelector('#btn-toggle-create-user')?.addEventListener('click', () => {
      showCreateUserForm = !showCreateUserForm;
      render();
    });

    container.querySelector('#adm-create-user-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api.adminCreateUser({
          username: String(fd.get('username') || '').trim(),
          riotTag: String(fd.get('riotTag') || '#EUNE').trim(),
          password: String(fd.get('password') || ''),
          role: String(fd.get('role') || 'user'),
        });
        showCreateUserForm = false;
        showToast('Nowe konto zostało utworzone!', 'success');
        await refreshUsersOnly();
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-adm-role]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = Number(btn.dataset.admRole);
        const nextRole = btn.dataset.nextRole;
        try {
          await api.adminSetRole(uid, nextRole);
          showToast(
            nextRole === 'admin' ? 'Nadano uprawnienia administratora.' : 'Odebrano uprawnienia administratora.',
            'success'
          );
          await refreshUsersOnly();
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-ban]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = Number(btn.dataset.admBan);
        const shouldBan = btn.dataset.nextBan === '1';
        let reason = '';
        if (shouldBan) {
          const input = prompt('Podaj powód bana (opcjonalnie):', 'Naruszenie zasad społeczności');
          if (input === null) return;
          reason = input;
        }
        try {
          await api.adminSetBan(uid, shouldBan, reason);
          showToast(shouldBan ? 'Konto zostało zbanowane.' : 'Konto zostało odbanowane.', 'success');
          await refreshUsersOnly();
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-pass]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = Number(btn.dataset.admPass);
        const uname = btn.dataset.uname;
        const newPass = prompt(`Wpisz nowe hasło dla konta ${uname} (min. 4 znaki):`);
        if (newPass === null) return;
        try {
          await api.adminResetPassword(uid, newPass);
          showToast(`Hasło dla ${uname} zostało zmienione.`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-del-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = Number(btn.dataset.admDelUser);
        const uname = btn.dataset.uname;
        if (!confirm(`Usunąć trwale konto ${uname} oraz wszystkie jego buildy i komentarze?`)) return;
        try {
          await api.adminDeleteUser(uid);
          await ctx.refreshStats();
          await loadAll();
          showToast(`Konto ${uname} zostało usunięte.`, 'info');
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Builds tab handlers
    let bTimer = null;
    container.querySelector('#adm-build-search')?.addEventListener('input', (e) => {
      buildSearch = e.target.value;
      clearTimeout(bTimer);
      bTimer = setTimeout(async () => {
        await refreshBuildsOnly();
        render();
        const inp = container.querySelector('#adm-build-search');
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      }, 220);
    });

    container.querySelector('#adm-build-status')?.addEventListener('change', async (e) => {
      buildStatusFilter = e.target.value;
      await refreshBuildsOnly();
      render();
    });

    container.querySelectorAll('[data-adm-bstatus]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bid = Number(btn.dataset.admBstatus);
        const nextStatus = btn.dataset.nextStatus;
        try {
          await api.updateBuildStatus(bid, nextStatus);
          await ctx.refreshStats();
          await refreshBuildsOnly();
          showToast(
            nextStatus === 'published' ? 'Build opublikowany.' : 'Build cofnięty do szkicu.',
            'success'
          );
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-del-build]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bid = Number(btn.dataset.admDelBuild);
        const title = btn.dataset.btitle;
        if (!confirm(`Usunąć build „${title}”?`)) return;
        try {
          await api.deleteBuild(bid);
          await ctx.refreshStats();
          await loadAll();
          showToast('Build usunięty.', 'info');
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Comments tab handlers
    let cTimer = null;
    container.querySelector('#adm-comment-search')?.addEventListener('input', (e) => {
      commentSearch = e.target.value;
      clearTimeout(cTimer);
      cTimer = setTimeout(async () => {
        await refreshCommentsOnly();
        render();
        const inp = container.querySelector('#adm-comment-search');
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      }, 220);
    });

    container.querySelectorAll('[data-adm-del-comment]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cid = Number(btn.dataset.admDelComment);
        try {
          await api.deleteComment(cid);
          await refreshCommentsOnly();
          showToast('Komentarz usunięty.', 'info');
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  container.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Ładowanie Panelu Admina...</p></div>`;
  try {
    await loadAll();
    render();
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><h3>Błąd panelu admina</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
}
