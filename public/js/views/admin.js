import { api } from '../api.js';
import { getChampion } from '../ddragon.js';
import { escapeHtml, formatDatePl, formatDateTimePl, state } from '../state.js';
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
  let reportFilter = 'open';
  let overview = null;
  let users = [];
  let builds = [];
  let comments = [];
  let reports = [];
  let auditLogs = [];
  let showCreateUserForm = false;

  async function loadAll() {
    const [ovRes, uRes, bRes, cRes, rRes, aRes] = await Promise.all([
      api.adminOverview(),
      api.adminGetUsers(userSearch),
      api.adminGetBuilds({ search: buildSearch, status: buildStatusFilter }),
      api.adminGetComments(commentSearch),
      api.adminGetReports(reportFilter),
      api.adminGetAuditLogs().catch(() => ({ logs: [] })),
    ]);
    if (ctx.isStale?.()) return;
    overview = ovRes.overview;
    users = uRes.users || [];
    builds = bRes.builds || [];
    comments = cRes.comments || [];
    reports = rRes.reports || [];
    auditLogs = aRes.logs || [];
  }

  async function refreshAuditOnly() {
    try {
      const aRes = await api.adminGetAuditLogs();
      auditLogs = aRes.logs || [];
    } catch {
      // ignore
    }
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

  async function refreshReportsOnly() {
    const [ovRes, rRes] = await Promise.all([api.adminOverview(), api.adminGetReports(reportFilter)]);
    overview = ovRes.overview;
    reports = rRes.reports || [];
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
          <div class="stat-value" style="color: var(--gold);">${overview.featuredBuilds || 0}</div>
          <div class="stat-label">👑 Polecane</div>
        </div>
        <div class="stat-box">
          <div class="stat-value" style="color: ${overview.openReports > 0 ? 'var(--danger)' : 'var(--text-muted)'};">${overview.openReports || 0}</div>
          <div class="stat-label">🚩 Zgłoszenia</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${overview.totalComments}</div>
          <div class="stat-label">Komentarze</div>
        </div>
      </div>
    `;
  }

  function renderUsersTableOnly() {
    return `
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
                            <a href="#/user/${encodeURIComponent(u.username)}" class="author-link"><strong style="color:var(--gold-bright);">${escapeHtml(u.username)}</strong></a>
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
                <input class="input" name="password" type="password" required minlength="6" maxlength="100" placeholder="min. 6 znaków" />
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

      <div id="adm-tab-table">${renderUsersTableOnly()}</div>
    `;
  }

  function renderBuildsTableOnly() {
    return `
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
                                <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(champ?.name || b.championId)} • ${escapeHtml(b.lane)} ${b.patchVersion ? `• P.${escapeHtml(b.patchVersion)}` : ''} ${b.isFeatured ? '• <span style="color:#facc15;font-weight:800;">👑 Polecane</span>' : ''}</div>
                              </div>
                            </div>
                          </td>
                          <td>${escapeHtml(b.authorName)} <span style="color:var(--text-muted);font-size:11px;">${escapeHtml(b.authorTag)}</span></td>
                          <td><span class="status-badge ${b.status}">${b.status === 'draft' ? 'Szkic' : 'Publiczny'}</span></td>
                          <td>${renderTrollBadge(b.trollLevel)}</td>
                          <td>▲ ${b.voteCount} / 💬 ${b.commentCount}</td>
                          <td>
                            <div class="toolbar-group" style="gap:5px;">
                              ${
                                b.status === 'published'
                                  ? `<button type="button" class="btn ${b.isFeatured ? 'btn-gold' : 'btn-outline'} btn-xs" data-adm-feat="${b.id}" data-next-feat="${b.isFeatured ? '0' : '1'}">${b.isFeatured ? '👑 Odepnij' : '👑 Poleć'}</button>`
                                  : ''
                              }
                              <button type="button" class="btn btn-outline btn-xs" data-adm-edit-build="${b.id}">Edytuj</button>
                              <button type="button" class="btn ${b.status === 'draft' ? 'btn-success' : 'btn-ghost'} btn-xs" data-adm-bstatus="${b.id}" data-next-status="${b.status === 'draft' ? 'published' : 'draft'}">
                                ${b.status === 'draft' ? 'Opublikuj' : 'Ukryj'}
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

  function renderBuildsTab() {
    return `
      <div class="toolbar" style="margin-bottom:14px;">
        <div class="toolbar-group" style="flex:1;">
          <input id="adm-build-search" class="input search-input" type="search" placeholder="Szukaj builda (tytuł, postać, autor, patch)..." value="${escapeHtml(buildSearch)}" />
          <select id="adm-build-status" class="select">
            <option value="" ${buildStatusFilter === '' ? 'selected' : ''}>Wszystkie statusy</option>
            <option value="published" ${buildStatusFilter === 'published' ? 'selected' : ''}>Opublikowane</option>
            <option value="draft" ${buildStatusFilter === 'draft' ? 'selected' : ''}>Szkice prywatne</option>
          </select>
        </div>
        <span id="adm-build-count" style="font-size:13px;color:var(--text-muted);">Wyników: ${builds.length}</span>
      </div>

      <div id="adm-tab-table">${renderBuildsTableOnly()}</div>
    `;
  }

  function renderCommentsTableOnly() {
    return `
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

  function renderCommentsTab() {
    return `
      <div class="toolbar" style="margin-bottom:14px;">
        <input id="adm-comment-search" class="input search-input" type="search" placeholder="Szukaj komentarza (treść, autor, build)..." value="${escapeHtml(commentSearch)}" />
        <span id="adm-comment-count" style="font-size:13px;color:var(--text-muted);">Wyników: ${comments.length}</span>
      </div>

      <div id="adm-tab-table">${renderCommentsTableOnly()}</div>
    `;
  }

  function renderAuditTab() {
    return `
      <div class="toolbar" style="margin-bottom:14px;">
        <span style="font-size:13px;color:var(--text-soft);">Ostatnie działania administracyjne i moderacyjne (maks. 120 wpisów).</span>
        <button type="button" class="btn btn-outline btn-xs" id="btn-adm-audit-refresh">↻ Odśwież dziennik</button>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Administrator</th>
              <th>Akcja</th>
              <th>Szczegóły</th>
            </tr>
          </thead>
          <tbody>
            ${
              auditLogs.length
                ? auditLogs
                    .map(
                      (log) => `
                      <tr>
                        <td style="font-size:12px;color:var(--text-muted);white-space:nowrap;">${formatDateTimePl(log.createdAt)}</td>
                        <td><strong style="color:var(--gold-bright);">${escapeHtml(log.actorName)}</strong></td>
                        <td><span class="audit-action-pill">${escapeHtml(log.action)}</span></td>
                        <td style="white-space:normal;">${escapeHtml(log.summary)}</td>
                      </tr>
                    `
                    )
                    .join('')
                : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:24px;">Brak wpisów w dzienniku.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  function renderReportsTab() {
    return `
      <div class="toolbar" style="margin-bottom:14px;">
        <div class="toolbar-group">
          <button type="button" class="pill-btn ${reportFilter === 'open' ? 'active' : ''}" data-rep-filter="open">Otwarte</button>
          <button type="button" class="pill-btn ${reportFilter === 'all' ? 'active' : ''}" data-rep-filter="all">Wszystkie</button>
        </div>
        <span style="font-size:13px;color:var(--text-muted);">Zgłoszeń: ${reports.length}</span>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Zgłaszający</th>
              <th>Cel</th>
              <th>Powód</th>
              <th>Status</th>
              <th>Data</th>
              <th>Akcje</th>
            </tr>
          </thead>
          <tbody>
            ${
              reports.length
                ? reports
                    .map((r) => {
                      const t = r.target;
                      const targetHtml = !t || !t.exists
                        ? `<span style="color:var(--text-muted);font-style:italic;">Usunięty element</span>`
                        : r.targetType === 'build'
                          ? `<a href="#/build/${t.buildId}" style="color:var(--gold-bright);font-weight:700;">Build: ${escapeHtml(t.title)}</a><div style="font-size:11px;color:var(--text-muted);">Autor: ${escapeHtml(t.authorName)}</div>`
                          : `<a href="#/build/${t.buildId}" style="color:var(--cyan);font-weight:600;">Komentarz na „${escapeHtml(t.buildTitle)}”</a><div style="font-size:12px;color:var(--text-soft);max-width:260px;">„${escapeHtml(t.body.slice(0, 110))}” — ${escapeHtml(t.authorName)}</div>`;
                      const statusClass = r.status === 'open' ? 'status-banned' : r.status === 'resolved' ? 'published' : 'draft';
                      const statusLabel = r.status === 'open' ? 'Otwarte' : r.status === 'resolved' ? 'Rozwiązane' : 'Odrzucone';
                      return `
                        <tr>
                          <td><strong>${escapeHtml(r.reporterName)}</strong> <span style="color:var(--text-muted);font-size:11px;">${escapeHtml(r.reporterTag)}</span></td>
                          <td>${targetHtml}</td>
                          <td style="max-width:260px;white-space:normal;">${escapeHtml(r.reason)}</td>
                          <td><span class="status-badge ${statusClass}">${statusLabel}</span></td>
                          <td style="font-size:12px;color:var(--text-muted);">${formatDatePl(r.createdAt)}</td>
                          <td>
                            <div class="toolbar-group" style="gap:5px;">
                              ${
                                t?.exists && r.status === 'open'
                                  ? `<button type="button" class="btn btn-danger btn-xs" data-adm-rep-deltarget="${r.id}" data-ttype="${r.targetType}" data-tid="${r.targetId}">Usuń treść</button>`
                                  : ''
                              }
                              ${
                                r.status === 'open'
                                  ? `<button type="button" class="btn btn-success btn-xs" data-adm-rep-st="${r.id}" data-next-st="resolved">Rozwiązane</button>
                                     <button type="button" class="btn btn-ghost btn-xs" data-adm-rep-st="${r.id}" data-next-st="dismissed">Odrzuć</button>`
                                  : `<button type="button" class="btn btn-ghost btn-xs" data-adm-rep-rm="${r.id}">Usuń wpis</button>`
                              }
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
                : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">Brak zgłoszeń w tej kategorii.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  function bindTableActions() {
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
          await Promise.all([refreshUsersOnly(), refreshAuditOnly()]);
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
          await Promise.all([refreshUsersOnly(), refreshAuditOnly()]);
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
        const newPass = prompt(`Wpisz nowe hasło dla konta ${uname} (min. 6 znaków):`);
        if (newPass === null) return;
        try {
          await api.adminResetPassword(uid, newPass);
          await refreshAuditOnly();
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

    container.querySelectorAll('[data-adm-feat]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bid = Number(btn.dataset.admFeat);
        const nextFeat = btn.dataset.nextFeat === '1';
        try {
          await api.adminSetFeatured(bid, nextFeat);
          await Promise.all([refreshBuildsOnly(), refreshAuditOnly()]);
          showToast(
            nextFeat ? '👑 Build przypięty jako Polecany!' : 'Build odpięty z Polecanych.',
            'success'
          );
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-edit-build]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bid = Number(btn.dataset.admEditBuild);
        try {
          const res = await api.getBuild(bid);
          ctx.openEditBuild(res.build);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-bstatus]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bid = Number(btn.dataset.admBstatus);
        const nextStatus = btn.dataset.nextStatus;
        try {
          await api.updateBuildStatus(bid, nextStatus);
          await ctx.refreshStats();
          await Promise.all([refreshBuildsOnly(), refreshAuditOnly()]);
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

    container.querySelectorAll('[data-adm-del-comment]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cid = Number(btn.dataset.admDelComment);
        try {
          await api.deleteComment(cid);
          await Promise.all([refreshCommentsOnly(), refreshAuditOnly()]);
          showToast('Komentarz usunięty.', 'info');
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function render() {
    let tabContent = '';
    if (activeTab === 'users') tabContent = renderUsersTab();
    else if (activeTab === 'builds') tabContent = renderBuildsTab();
    else if (activeTab === 'comments') tabContent = renderCommentsTab();
    else if (activeTab === 'audit') tabContent = renderAuditTab();
    else tabContent = renderReportsTab();

    container.innerHTML = `
      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow" style="color: var(--troll);">🛡 Administracja TrollForge</div>
            <h1 class="hero-title">Panel Admina</h1>
            <p class="hero-subtitle">
              Zalogowano jako <strong>${escapeHtml(state.user.username)}${escapeHtml(state.user.riotTag)}</strong>.
              Zarządzaj kontami, buildami, zgłoszeniami, dziennikiem zmian i kopiami bazy SQLite.
            </p>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-gold btn-sm" id="btn-adm-backup">⬇ Pobierz backup .db</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-adm-refresh">↻ Odśwież</button>
          </div>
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
        <button type="button" class="tab-btn ${activeTab === 'reports' ? 'active' : ''}" data-adm-tab="reports">
          🚩 Zgłoszenia <span class="tab-count" style="${(overview?.openReports || 0) > 0 ? 'background:rgba(239,68,68,0.45);color:#fff;' : ''}">${overview?.openReports || 0}</span>
        </button>
        <button type="button" class="tab-btn ${activeTab === 'audit' ? 'active' : ''}" data-adm-tab="audit">
          📜 Dziennik <span class="tab-count">${auditLogs.length}</span>
        </button>
      </div>

      ${tabContent}
    `;

    container.querySelector('#btn-adm-backup')?.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = '/api/admin/backup';
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('Rozpoczęto pobieranie kopii bazy SQLite (.db)!', 'success');
      setTimeout(async () => {
        await refreshAuditOnly();
        if (activeTab === 'audit') render();
      }, 900);
    });

    container.querySelector('#btn-adm-refresh')?.addEventListener('click', async () => {
      await loadAll();
      render();
      showToast('Dane panelu odświeżone.', 'info');
    });

    container.querySelector('#btn-adm-audit-refresh')?.addEventListener('click', async () => {
      await refreshAuditOnly();
      render();
      showToast('Dziennik odświeżony.', 'info');
    });

    container.querySelectorAll('[data-adm-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.admTab;
        render();
      });
    });

    // Users tab handlers (partial table update for smooth search)
    let uTimer = null;
    container.querySelector('#adm-user-search')?.addEventListener('input', (e) => {
      userSearch = e.target.value;
      clearTimeout(uTimer);
      uTimer = setTimeout(async () => {
        await refreshUsersOnly();
        const wrap = container.querySelector('#adm-tab-table');
        if (wrap) {
          wrap.innerHTML = renderUsersTableOnly();
          bindTableActions();
        }
      }, 200);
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
        await Promise.all([refreshUsersOnly(), refreshAuditOnly()]);
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Builds tab handlers (partial table update for smooth search)
    let bTimer = null;
    container.querySelector('#adm-build-search')?.addEventListener('input', (e) => {
      buildSearch = e.target.value;
      clearTimeout(bTimer);
      bTimer = setTimeout(async () => {
        await refreshBuildsOnly();
        const wrap = container.querySelector('#adm-tab-table');
        const cnt = container.querySelector('#adm-build-count');
        if (wrap) {
          wrap.innerHTML = renderBuildsTableOnly();
          bindTableActions();
        }
        if (cnt) cnt.textContent = `Wyników: ${builds.length}`;
      }, 200);
    });

    container.querySelector('#adm-build-status')?.addEventListener('change', async (e) => {
      buildStatusFilter = e.target.value;
      await refreshBuildsOnly();
      render();
    });

    // Comments tab handlers (partial table update for smooth search)
    let cTimer = null;
    container.querySelector('#adm-comment-search')?.addEventListener('input', (e) => {
      commentSearch = e.target.value;
      clearTimeout(cTimer);
      cTimer = setTimeout(async () => {
        await refreshCommentsOnly();
        const wrap = container.querySelector('#adm-tab-table');
        const cnt = container.querySelector('#adm-comment-count');
        if (wrap) {
          wrap.innerHTML = renderCommentsTableOnly();
          bindTableActions();
        }
        if (cnt) cnt.textContent = `Wyników: ${comments.length}`;
      }, 200);
    });

    bindTableActions();

    // Reports tab handlers
    container.querySelectorAll('[data-rep-filter]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        reportFilter = btn.dataset.repFilter;
        await refreshReportsOnly();
        render();
      });
    });

    container.querySelectorAll('[data-adm-rep-st]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rid = Number(btn.dataset.admRepSt);
        const nextSt = btn.dataset.nextSt;
        try {
          await api.adminUpdateReport(rid, nextSt);
          await Promise.all([refreshReportsOnly(), refreshAuditOnly()]);
          showToast(nextSt === 'resolved' ? 'Zgłoszenie rozwiązane.' : 'Zgłoszenie odrzucone.', 'success');
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-rep-rm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rid = Number(btn.dataset.admRepRm);
        try {
          await api.adminDeleteReport(rid);
          await Promise.all([refreshReportsOnly(), refreshAuditOnly()]);
          showToast('Wpis usunięty.', 'info');
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-adm-rep-deltarget]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rid = Number(btn.dataset.admRepDeltarget);
        const ttype = btn.dataset.ttype;
        const tid = Number(btn.dataset.tid);
        if (!confirm(`Usunąć zgłoszony ${ttype === 'build' ? 'build' : 'komentarz'} i zamknąć zgłoszenie?`)) return;
        try {
          if (ttype === 'build') {
            await api.deleteBuild(tid);
            await ctx.refreshStats();
          } else {
            await api.deleteComment(tid);
          }
          await api.adminUpdateReport(rid, 'resolved');
          await loadAll();
          showToast('Treść usunięta, zgłoszenie zamknięte.', 'success');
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
    if (ctx.isStale?.()) return;
    render();
  } catch (err) {
    if (ctx.isStale?.()) return;
    container.innerHTML = `<div class="empty-state"><h3>Błąd panelu admina</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
}
