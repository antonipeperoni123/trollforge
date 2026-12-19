import { api } from '../api.js';
import {
  getChampion,
  getItem,
  getKeystone,
  getRune,
  getRuneTree,
  getShardInfo,
  getSpell,
  getTrollMeta,
  isOutdatedPatch,
  renderStatsChipsHtml,
  shortPatch,
} from '../ddragon.js';
import { escapeHtml, formatDatePl, formatDateTimePl, navigate, renderAvatarHtml, state } from '../state.js';
import { renderTrollBadge } from '../components/buildCard.js';
import { showToast } from '../components/toast.js';
import { openReportModal } from '../components/reportModal.js';
import { downloadBuildCardPng, downloadLolItemSet, openLolExportModal } from '../utils/exportTools.js';

export async function renderBuildDetailView(container, buildId, ctx) {
  container.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Ładowanie builda...</p></div>`;

  let build = null;
  try {
    const res = await api.getBuild(buildId);
    if (ctx.isStale?.()) return;
    build = res.build;
  } catch (err) {
    if (ctx.isStale?.()) return;
    container.innerHTML = `
      <a href="#/explore" class="back-link">← Wróć do przeglądania</a>
      <div class="empty-state">
        <h3>Nie można wyświetlić builda</h3>
        <p>${escapeHtml(err.message || 'Build nie istnieje lub jest prywatnym szkicem innego gracza.')}</p>
        <a href="#/champions" class="btn btn-gold">Przejdź do bohaterów</a>
      </div>
    `;
    return;
  }

  let matchFormOpen = false;

  function render() {
    const champ = getChampion(build.championId);
    const champName = champ ? champ.name : build.championId;
    const isOwner = Boolean(state.user && Number(build.authorId) === Number(state.user.id));
    const canModerate = Boolean(isOwner || state.user?.isAdmin);
    const trollMeta = getTrollMeta(build.trollLevel);
    const patchShort = shortPatch(build.patchVersion);
    const outdated = isOutdatedPatch(build.patchVersion, state.gameData?.version);
    const showUpdated = Boolean(build.updatedAt && build.createdAt && build.updatedAt !== build.createdAt);

    const primaryTree = getRuneTree(build.primaryRuneTree);
    const keystone = getKeystone(build.keystoneId);
    const secondaryTree = getRuneTree(build.secondaryRuneTree);
    const spell1 = getSpell(build.spell1Id);
    const spell2 = getSpell(build.spell2Id);

    let totalGold = 0;
    const itemsHtml = (build.items || Array(6).fill(null))
      .slice(0, 6)
      .map((itemId, idx) => {
        if (!itemId) {
          return `
            <div class="detail-item-card" style="opacity:0.5;">
              <div style="width:48px;height:48px;border-radius:7px;border:1px dashed var(--border);display:grid;place-items:center;">${idx + 1}</div>
              <div>
                <div class="detail-item-name">Pusty slot</div>
                <div class="detail-item-gold" style="color:var(--text-muted);">—</div>
              </div>
            </div>
          `;
        }
        const item = getItem(itemId);
        if (item) totalGold += item.gold;
        if (!item) {
          return `
            <div class="detail-item-card item-removed-warn" title="Ten przedmiot nie istnieje już w aktualnym patchu Data Dragon">
              <div style="width:48px;height:48px;border-radius:7px;border:1px solid #f59e0b;display:grid;place-items:center;color:#fde68a;font-size:11px;font-weight:800;">⚠</div>
              <div>
                <div class="detail-item-name" style="color:#fde68a;">Usunięty / stary item</div>
                <div class="detail-item-gold" style="color:#fcd34d;">ID #${escapeHtml(itemId)}</div>
              </div>
            </div>
          `;
        }
        return `
          <div class="detail-item-card" data-tt-item="${escapeHtml(item.id)}">
            <img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" />
            <div>
              <div class="detail-item-name">${escapeHtml(item.name)}</div>
              <div class="detail-item-gold">${item.gold.toLocaleString('pl-PL')} zł</div>
            </div>
          </div>
        `;
      })
      .join('');

    const commentsHtml = (build.comments || []).length
      ? build.comments
          .map(
            (c) => `
            <div class="comment-item">
              <div class="comment-head">
                <div class="author-with-avatar">
                  ${renderAvatarHtml(c.authorName, c.authorAvatar, 'author-avatar-xs')}
                  <a href="#/user/${encodeURIComponent(c.authorName)}" class="author-link"><strong style="color:var(--gold-bright);">${escapeHtml(c.authorName)}</strong></a>
                  <span style="color:var(--text-muted);font-size:12px;"> ${escapeHtml(c.authorTag)} • ${formatDatePl(c.createdAt)}</span>
                </div>
                <div class="toolbar-group" style="gap:6px;">
                  ${
                    state.user && Number(c.authorId) !== Number(state.user.id)
                      ? `<button type="button" class="btn btn-ghost btn-xs" data-report-comment="${c.id}" data-rlabel="Komentarz od ${escapeHtml(c.authorName)}" title="Zgłoś komentarz">🚩</button>`
                      : ''
                  }
                  ${
                    state.user && (Number(c.authorId) === Number(state.user.id) || state.user.isAdmin)
                      ? `<button type="button" class="btn btn-danger btn-xs" data-del-comment="${c.id}">Usuń</button>`
                      : ''
                  }
                </div>
              </div>
              <p class="comment-body">${escapeHtml(c.body)}</p>
            </div>
          `
          )
          .join('')
      : `<p style="color:var(--text-muted);font-size:14px;margin:0;">Brak komentarzy. Napisz pierwszy!</p>`;

    container.innerHTML = `
      <a href="#/champion/${encodeURIComponent(build.championId)}" class="back-link">← Wróć do buildów na ${escapeHtml(champName)}</a>

      <section class="champ-hero" style="min-height:220px;">
        ${champ ? `<img class="champ-hero-bg" src="${escapeHtml(champ.splashUrl)}" alt="${escapeHtml(champName)}" onerror="this.style.display='none';" />` : ''}
        <div class="champ-hero-scrim"></div>
        <div class="champ-hero-content">
          <div class="champ-hero-left">
            ${champ ? `<img class="champ-hero-avatar" src="${escapeHtml(champ.iconUrl)}" alt="${escapeHtml(champName)}" />` : ''}
            <div>
              <div class="build-meta-row" style="margin-bottom:6px;">
                ${build.isFeatured ? `<span class="featured-badge">👑 Polecane</span>` : ''}
                <span class="lane-badge">${escapeHtml(build.lane)}</span>
                ${
                  patchShort
                    ? `<span class="patch-pill ${outdated ? 'outdated' : ''}" title="${outdated ? `Build utworzony na starszym patchu (aktualny: ${shortPatch(state.gameData?.version)})` : 'Aktualny patch'}">${outdated ? '⚠ ' : ''}Patch ${escapeHtml(patchShort)}</span>`
                    : ''
                }
                <span class="status-badge ${build.status}">${build.status === 'draft' ? 'Szkic prywatny (widoczny tylko dla Ciebie)' : 'Opublikowany'}</span>
                ${renderTrollBadge(build.trollLevel)}
              </div>
              <h1 class="hero-title" style="font-size:clamp(22px,3.2vw,34px);margin-bottom:6px;">${escapeHtml(build.title)}</h1>
              <div style="color:var(--text-soft);font-size:14px;display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
                <span>Bohater: <strong>${escapeHtml(champName)}</strong></span>
                <span>•</span>
                <a href="#/user/${encodeURIComponent(build.authorName)}" class="author-link author-with-avatar">
                  ${renderAvatarHtml(build.authorName, build.authorAvatar, 'author-avatar-xs')}
                  <strong>${escapeHtml(build.authorName)}</strong>
                </a>
                <span style="color:var(--text-muted);">${escapeHtml(build.authorTag)}</span>
                <span>•</span>
                <span title="Data utworzenia">Dodano: <strong>${formatDateTimePl(build.createdAt)}</strong></span>
                ${showUpdated ? `<span style="color:var(--text-muted);" title="Ostatnia aktualizacja">• Edytowano: ${formatDateTimePl(build.updatedAt)}</span>` : ''}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="detail-action-bar">
        <div class="toolbar-group">
          ${
            build.status === 'published'
              ? `
                <button type="button" class="vote-btn ${build.hasVoted ? 'voted' : ''}" id="btn-detail-vote" style="padding:8px 14px;font-size:14px;">
                  ▲ +1 Troll (${build.voteCount})
                </button>
                <button type="button" class="btn ${build.hasBookmarked ? 'btn-gold' : 'btn-outline'} btn-sm" id="btn-detail-bookmark">
                  ${build.hasBookmarked ? '★ W ulubionych' : '☆ Zapisz'}
                </button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-copy-link">🔗 Link</button>
              `
              : `<span style="color:#e9d5ff;font-size:13px;font-weight:600;">Szkic prywatny — widoczny tylko dla Ciebie.</span>`
          }
          <button type="button" class="btn btn-gold btn-sm" id="btn-export-copy" title="Kopiuj JSON i pokaż instrukcję importu w kliencie LoL-a">📋 Do LoL-a</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-export-json" title="Pobierz plik JSON zestawu przedmiotów">⬇ .json</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-export-png" title="Pobierz grafikę PNG gotową na Discorda">🖼 Karta PNG</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-remix-build" title="Sklonuj ten build do kreatora jako własny wariant">🧬 Remixuj</button>
          ${build.status === 'published' ? `<a href="#/compare/${build.id}" class="btn btn-ghost btn-sm" title="Porównaj z innym buildem">⚖ Porównaj</a>` : ''}
          ${build.status === 'published' && !isOwner ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-report-build" title="Zgłoś build do admina">🚩 Zgłoś</button>` : ''}
        </div>
        ${
          canModerate
            ? `
            <div class="toolbar-group">
              ${
                build.status === 'draft'
                  ? `<button type="button" class="btn btn-success btn-sm" id="btn-detail-publish">Opublikuj dla innych</button>`
                  : `<button type="button" class="btn btn-ghost btn-sm" id="btn-detail-unpublish">Cofnij do szkicu</button>`
              }
              ${canModerate ? `<button type="button" class="btn btn-outline btn-sm" id="btn-detail-edit">${isOwner ? 'Edytuj' : 'Edytuj (Admin)'}</button>` : ''}
              <button type="button" class="btn btn-danger btn-sm" id="btn-detail-delete">Usuń</button>
            </div>
          `
            : ''
        }
      </div>

      <div class="detail-grid">
        <div>
          <section class="panel">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
              <h2 class="panel-title" style="margin:0;">Pełny build (6 przedmiotów)</h2>
              <span style="font-size:14px;font-weight:700;color:#facc15;">Łączny koszt: ${totalGold.toLocaleString('pl-PL')} zł</span>
            </div>
            <div class="detail-items-grid">${itemsHtml}</div>
            <div style="margin-top:16px;">
              <div class="form-label" style="margin-bottom:8px;">Suma statystyk z przedmiotów</div>
              ${renderStatsChipsHtml(build.items)}
            </div>
            ${
              (build.starterItems || []).length || (build.situationalItems || []).length
                ? `<div class="extra-items-grid">
                    ${
                      (build.starterItems || []).length
                        ? `<div>
                            <div class="form-label" style="margin-bottom:6px;">Itemy startowe</div>
                            <div class="toolbar-group">
                              ${build.starterItems
                                .map((id) => {
                                  const it = getItem(id);
                                  return it
                                    ? `<div class="item-slot-mini" style="width:46px;height:46px;" data-tt-item="${escapeHtml(it.id)}"><img src="${escapeHtml(it.iconUrl)}" alt="${escapeHtml(it.name)}" /></div>`
                                    : '';
                                })
                                .join('')}
                            </div>
                          </div>`
                        : ''
                    }
                    ${
                      (build.situationalItems || []).length
                        ? `<div>
                            <div class="form-label" style="margin-bottom:6px;">Zamienniki sytuacyjne</div>
                            <div class="toolbar-group">
                              ${build.situationalItems
                                .map((id) => {
                                  const it = getItem(id);
                                  return it
                                    ? `<div class="item-slot-mini" style="width:46px;height:46px;" data-tt-item="${escapeHtml(it.id)}"><img src="${escapeHtml(it.iconUrl)}" alt="${escapeHtml(it.name)}" /></div>`
                                    : '';
                                })
                                .join('')}
                            </div>
                          </div>`
                        : ''
                    }
                  </div>`
                : ''
            }
          </section>

          ${
            build.status === 'published'
              ? (() => {
                  const wins = Number(build.winCount || 0);
                  const losses = Number(build.lossCount || 0);
                  const totalG = wins + losses;
                  const wr = totalG > 0 ? Math.round((wins / totalG) * 100) : null;
                  const avgKda = build.avgKda || null;
                  const myM = build.myMatch || {};
                  const recent = Array.isArray(build.recentMatches) ? build.recentMatches : [];
                  return `
                    <section class="panel winrate-box">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
                        <div>
                          <h2 class="panel-title" style="margin:0;">Społecznościowy Winrate i Historia Gier</h2>
                          <div style="font-size:13px;color:var(--text-muted);margin-top:4px;display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
                            ${
                              totalG > 0
                                ? `<span><strong style="color:${wr >= 50 ? '#4ade80' : '#f87171'};font-size:16px;">${wr}% WR</strong> • ${wins}W / ${losses}L (${totalG} gier)</span>`
                                : '<span>Brak zgłoszonych gier. Zagraj i oznacz wynik!</span>'
                            }
                            ${
                              avgKda
                                ? `<span class="kda-pill" title="Średnie KDA z ${avgKda.count} gier">⚔ Śr. KDA: ${avgKda.kills} / ${avgKda.deaths} / ${avgKda.assists} (${avgKda.ratio})</span>`
                                : ''
                            }
                          </div>
                        </div>
                        <div class="toolbar-group">
                          <button type="button" class="btn ${build.myMatchResult === 'win' ? 'btn-success' : 'btn-ghost'} btn-sm" id="btn-match-win">🏆 Wygrałem</button>
                          <button type="button" class="btn ${build.myMatchResult === 'loss' ? 'btn-danger' : 'btn-ghost'} btn-sm" id="btn-match-loss">💀 Przegrałem</button>
                          <button type="button" class="btn btn-outline btn-xs" id="btn-toggle-match-form">${matchFormOpen ? 'Ukryj KDA' : '📝 Dodaj KDA / notatkę'}</button>
                        </div>
                      </div>
                      <div class="winrate-bar">
                        <div class="winrate-fill" style="width:${totalG > 0 ? wr : 0}%;background:${wr !== null && wr >= 50 ? '#22c55e' : '#ef4444'};"></div>
                      </div>

                      ${
                        matchFormOpen
                          ? `
                          <form id="match-detail-form" class="match-form-box">
                            <div class="match-form-row">
                              <select class="select" name="result" style="padding:7px 10px;font-size:13px;">
                                <option value="win" ${(myM.result || build.myMatchResult || 'win') === 'win' ? 'selected' : ''}>🏆 Wygrana</option>
                                <option value="loss" ${(myM.result || build.myMatchResult) === 'loss' ? 'selected' : ''}>💀 Przegrana</option>
                              </select>
                              <div class="kda-inputs-row">
                                <input class="input" name="kills" type="number" min="0" max="99" placeholder="K" value="${myM.kills ?? ''}" title="Zabójstwa (Kills)" />
                                <span>/</span>
                                <input class="input" name="deaths" type="number" min="0" max="99" placeholder="D" value="${myM.deaths ?? ''}" title="Śmierci (Deaths)" />
                                <span>/</span>
                                <input class="input" name="assists" type="number" min="0" max="99" placeholder="A" value="${myM.assists ?? ''}" title="Asysty (Assists)" />
                              </div>
                              <select class="select" name="gameMode" style="padding:7px 10px;font-size:13px;">
                                <option value="" ${!myM.gameMode ? 'selected' : ''}>Tryb (opcj.)</option>
                                ${['Ranked', 'Normal', 'ARAM', 'Flex', 'Custom']
                                  .map(
                                    (m) => `<option value="${m}" ${myM.gameMode === m ? 'selected' : ''}>${m}</option>`
                                  )
                                  .join('')}
                              </select>
                            </div>
                            <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                              <input class="input" name="note" maxlength="180" placeholder="Krótka notatka z meczu (np. Enemy ADC wyszedł w 12 min)..." value="${escapeHtml(myM.note || '')}" style="flex:1;min-width:200px;padding:7px 11px;font-size:13px;" />
                              <button type="submit" class="btn btn-gold btn-sm">Zapisz grę</button>
                            </div>
                          </form>
                        `
                          : ''
                      }

                      ${(() => {
                        const reacts = build.reactions || { ping: 0, iq: 0, report: 0 };
                        const mine = new Set(build.myReactions || []);
                        return `
                          <div class="reactions-detail-bar">
                            <span style="font-size:12px;color:var(--text-muted);font-weight:700;text-transform:uppercase;">Reakcje:</span>
                            <button type="button" class="react-btn react-lg ${mine.has('ping') ? 'active' : ''}" data-detail-react="ping">❓ Ping ? <strong>${reacts.ping || 0}</strong></button>
                            <button type="button" class="react-btn react-lg ${mine.has('iq') ? 'active' : ''}" data-detail-react="iq">🧠 200 IQ <strong>${reacts.iq || 0}</strong></button>
                            <button type="button" class="react-btn react-lg ${mine.has('report') ? 'active' : ''}" data-detail-react="report">💀 Report x9 <strong>${reacts.report || 0}</strong></button>
                          </div>
                        `;
                      })()}

                      ${
                        recent.length
                          ? `
                          <div class="match-history-list">
                            <div class="form-label" style="margin:14px 0 8px;">Ostatnie zgłoszone gry (${recent.length})</div>
                            ${recent
                              .map(
                                (m) => `
                                <div class="match-history-item ${m.result}">
                                  <span class="match-res-badge ${m.result}">${m.result === 'win' ? 'WIN' : 'LOSS'}</span>
                                  <a href="#/user/${encodeURIComponent(m.username)}" class="author-link author-with-avatar" style="font-size:12.5px;">
                                    ${renderAvatarHtml(m.username, m.avatarChampion, 'author-avatar-xs')}
                                    <strong>${escapeHtml(m.username)}</strong>
                                  </a>
                                  ${
                                    m.kills !== null && m.deaths !== null && m.assists !== null
                                      ? `<span class="kda-pill">${m.kills}/${m.deaths}/${m.assists}</span>`
                                      : ''
                                  }
                                  ${m.gameMode ? `<span class="lane-badge">${escapeHtml(m.gameMode)}</span>` : ''}
                                  ${m.note ? `<span class="match-note">„${escapeHtml(m.note)}”</span>` : ''}
                                  <span style="margin-left:auto;font-size:11px;color:var(--text-muted);">${formatDatePl(m.updatedAt)}</span>
                                </div>
                              `
                              )
                              .join('')}
                          </div>
                        `
                          : ''
                      }
                    </section>
                  `;
                })()
              : ''
          }

          <section class="panel">
            <h2 class="panel-title">Poradnik / Jak tym grać</h2>
            <p class="guide-text">${build.guide ? escapeHtml(build.guide) : 'Autor nie dodał jeszcze opisu. Wygląda na to, że musisz improwizować na linii!'}</p>
            ${
              (build.tags || []).length
                ? `<div class="tags-row" style="margin-top:16px;">${build.tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join('')}</div>`
                : ''
            }
          </section>

          ${
            build.status === 'published'
              ? `
              <section class="panel">
                <h2 class="panel-title">Komentarze (${(build.comments || []).length})</h2>
                ${
                  state.user
                    ? `
                    <form id="comment-form" style="margin-bottom:16px;">
                      <textarea class="textarea" id="comment-body" rows="2" maxlength="600" placeholder="Jak poszło na linii tym buildem? Podziel się wrażeniami..." style="width:100%;margin-bottom:8px;" required></textarea>
                      <button type="submit" class="btn btn-primary btn-sm">Dodaj komentarz</button>
                    </form>
                  `
                    : `
                    <div style="margin-bottom:16px;padding:12px;border-radius:var(--radius-sm);background:var(--bg-0);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                      <span style="color:var(--text-muted);font-size:13px;">Zaloguj się, aby dodać komentarz.</span>
                      <button type="button" class="btn btn-outline btn-xs" id="btn-comment-login">Zaloguj się</button>
                    </div>
                  `
                }
                ${commentsHtml}
              </section>
            `
              : ''
          }
        </div>

        <div>
          <section class="panel">
            <h2 class="panel-title">Runy</h2>
            <div class="rune-detail-row" ${keystone ? `data-tt-rune="${keystone.id}"` : ''}>
              ${keystone ? `<img src="${escapeHtml(keystone.iconUrl)}" alt="${escapeHtml(keystone.name)}" />` : ''}
              <div>
                <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Główna (${escapeHtml(primaryTree?.name || '—')})</div>
                <div style="font-weight:800;color:var(--gold-bright);">${escapeHtml(keystone?.name || 'Brak')}</div>
              </div>
            </div>
            ${
              (build.runes?.primaryPerks || []).length
                ? `<div class="toolbar-group" style="margin-bottom:12px;">
                    ${build.runes.primaryPerks
                      .map((id) => {
                        const r = getRune(id);
                        return r
                          ? `<img class="rune-mini" style="width:36px;height:36px;" src="${escapeHtml(r.iconUrl)}" alt="${escapeHtml(r.name)}" data-tt-rune="${r.id}" />`
                          : '';
                      })
                      .join('')}
                  </div>`
                : ''
            }
            <div class="rune-detail-row" ${secondaryTree ? `data-tt-tree="${secondaryTree.id}"` : ''} style="margin-bottom:${(build.runes?.secondaryPerks || []).length || (build.runes?.shards || []).length ? '10px' : '0'};">
              ${secondaryTree ? `<img src="${escapeHtml(secondaryTree.iconUrl)}" alt="${escapeHtml(secondaryTree.name)}" />` : ''}
              <div>
                <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Drugorzędna</div>
                <div style="font-weight:800;color:var(--gold-bright);">${escapeHtml(secondaryTree?.name || 'Brak')}</div>
              </div>
            </div>
            ${
              (build.runes?.secondaryPerks || []).length
                ? `<div class="toolbar-group" style="margin-bottom:12px;">
                    ${build.runes.secondaryPerks
                      .map((id) => {
                        const r = getRune(id);
                        return r
                          ? `<img class="rune-mini" style="width:34px;height:34px;" src="${escapeHtml(r.iconUrl)}" alt="${escapeHtml(r.name)}" data-tt-rune="${r.id}" />`
                          : '';
                      })
                      .join('')}
                  </div>`
                : ''
            }
            ${
              (build.runes?.shards || []).length
                ? `<div class="tags-row" style="margin-top:8px;">
                    ${build.runes.shards
                      .map((k) => {
                        const sh = getShardInfo(k);
                        return sh ? `<span class="stat-chip" style="font-size:11px;">${sh.icon} ${escapeHtml(sh.label)}</span>` : '';
                      })
                      .join('')}
                  </div>`
                : ''
            }
          </section>

          <section class="panel">
            <h2 class="panel-title">Czary przywoływacza</h2>
            <div style="display:flex;gap:12px;flex-wrap:wrap;">
              ${[spell1, spell2]
                .filter(Boolean)
                .map(
                  (s) => `
                  <div class="detail-item-card" style="flex:1;min-width:120px;" data-tt-spell="${escapeHtml(s.id)}">
                    <img src="${escapeHtml(s.iconUrl)}" alt="${escapeHtml(s.name)}" style="border-color:var(--border);" />
                    <div class="detail-item-name">${escapeHtml(s.name)}</div>
                  </div>
                `
                )
                .join('') || '<span style="color:var(--text-muted);">Nie wybrano</span>'}
            </div>
          </section>

          <section class="panel">
            <h2 class="panel-title">Umiejętności i ryzyko</h2>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
              <span style="color:var(--text-muted);font-size:13px;">Maksowanie</span>
              <strong style="font-size:16px;color:var(--cyan);letter-spacing:0.06em;">${escapeHtml(build.skillOrder)}</strong>
            </div>
            ${
              (build.skillLevels || []).length === 18
                ? `<div style="overflow-x:auto;margin-bottom:12px;">
                    <div class="skill-matrix skill-matrix-readonly">
                      <div class="skill-matrix-head">
                        <span></span>
                        ${Array.from({ length: 18 }, (_, i) => `<span>${i + 1}</span>`).join('')}
                      </div>
                      ${['Q', 'W', 'E', 'R']
                        .map(
                          (skill) => `
                          <div class="skill-matrix-row">
                            <strong class="skill-key skill-${skill.toLowerCase()}">${skill}</strong>
                            ${build.skillLevels
                              .map((picked) =>
                                `<span class="skill-cell ${picked === skill ? `on skill-bg-${skill.toLowerCase()}` : ''}">${picked === skill ? skill : ''}</span>`
                              )
                              .join('')}
                          </div>
                        `
                        )
                        .join('')}
                    </div>
                  </div>`
                : ''
            }
            <div style="padding:12px;border-radius:var(--radius-sm);background:var(--bg-0);border:1px solid ${trollMeta.color};">
              <div style="font-weight:800;color:${trollMeta.color};margin-bottom:4px;">${'🔥'.repeat(build.trollLevel)} ${escapeHtml(trollMeta.label)} (${build.trollLevel}/5)</div>
              <div style="font-size:13px;color:var(--text-soft);">${escapeHtml(trollMeta.desc)}</div>
            </div>
          </section>
        </div>
      </div>
    `;

    container.querySelector('#btn-detail-vote')?.addEventListener('click', async () => {
      if (!state.user) return ctx.openLogin();
      try {
        const res = await api.toggleVote(build.id);
        build.hasVoted = res.hasVoted;
        build.voteCount = res.voteCount;
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-detail-bookmark')?.addEventListener('click', async () => {
      if (!state.user) return ctx.openLogin();
      try {
        const res = await api.toggleBookmark(build.id);
        build.hasBookmarked = res.hasBookmarked;
        showToast(
          res.hasBookmarked ? 'Dodano do ulubionych!' : 'Usunięto z ulubionych.',
          'success'
        );
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-copy-link')?.addEventListener('click', async () => {
      const shareUrl = `${window.location.origin}/b/${build.id}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Link na Discorda (z podglądem!) skopiowany do schowka!', 'success');
      } catch {
        showToast(`Link: ${shareUrl}`, 'info');
      }
    });

    container.querySelector('#btn-export-copy')?.addEventListener('click', () => openLolExportModal(build));
    container.querySelector('#btn-export-json')?.addEventListener('click', () => downloadLolItemSet(build));
    container.querySelector('#btn-export-png')?.addEventListener('click', () => downloadBuildCardPng(build));
    container.querySelector('#btn-remix-build')?.addEventListener('click', () => {
      ctx.openCreateBuildFromPrefill({
        ...build,
        title: `${build.title} (Mój wariant)`.slice(0, 80),
      });
    });

    const handleMatchReport = async (result) => {
      if (!state.user) return ctx.openLogin();
      try {
        const res = await api.reportMatch(build.id, result);
        build.myMatchResult = res.myMatchResult;
        build.winCount = res.winCount;
        build.lossCount = res.lossCount;
        build.avgKda = res.avgKda;
        build.recentMatches = res.recentMatches;
        build.myMatch = res.myMatch;
        showToast(
          res.myMatchResult === 'win'
            ? 'Zapisano: wygrana tym buildem!'
            : res.myMatchResult === 'loss'
              ? 'Zapisano: przegrana tym buildem (bywa i tak 😅)'
              : 'Cofnięto zgłoszony wynik gry.',
          'success'
        );
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
    container.querySelector('#btn-match-win')?.addEventListener('click', () => handleMatchReport('win'));
    container.querySelector('#btn-match-loss')?.addEventListener('click', () => handleMatchReport('loss'));
    container.querySelector('#btn-toggle-match-form')?.addEventListener('click', () => {
      if (!state.user) return ctx.openLogin();
      matchFormOpen = !matchFormOpen;
      render();
    });
    container.querySelector('#match-detail-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.user) return ctx.openLogin();
      const fd = new FormData(e.currentTarget);
      try {
        const res = await api.reportMatch(build.id, {
          result: String(fd.get('result') || 'win'),
          kills: fd.get('kills') === '' ? null : Number(fd.get('kills')),
          deaths: fd.get('deaths') === '' ? null : Number(fd.get('deaths')),
          assists: fd.get('assists') === '' ? null : Number(fd.get('assists')),
          gameMode: String(fd.get('gameMode') || ''),
          note: String(fd.get('note') || '').trim(),
          hasDetails: true,
        });
        build.myMatchResult = res.myMatchResult;
        build.winCount = res.winCount;
        build.lossCount = res.lossCount;
        build.avgKda = res.avgKda;
        build.recentMatches = res.recentMatches;
        build.myMatch = res.myMatch;
        matchFormOpen = false;
        showToast('Zapisano wynik gry z KDA i notatką!', 'success');
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-detail-react]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!state.user) return ctx.openLogin();
        try {
          const res = await api.toggleReaction(build.id, btn.dataset.detailReact);
          build.reactions = res.reactions;
          build.myReactions = res.myReactions;
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#btn-report-build')?.addEventListener('click', () => {
      if (!state.user) return ctx.openLogin();
      openReportModal({ targetType: 'build', targetId: build.id, targetLabel: build.title });
    });

    container.querySelectorAll('[data-report-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.user) return ctx.openLogin();
        openReportModal({
          targetType: 'comment',
          targetId: Number(btn.dataset.reportComment),
          targetLabel: btn.dataset.rlabel || 'Komentarz',
        });
      });
    });

    container.querySelector('#btn-detail-publish')?.addEventListener('click', async () => {
      try {
        const res = await api.updateBuildStatus(build.id, 'published');
        build = res.build;
        await ctx.refreshStats();
        showToast('Build został opublikowany dla innych graczy!', 'success');
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-detail-unpublish')?.addEventListener('click', async () => {
      try {
        const res = await api.updateBuildStatus(build.id, 'draft');
        build = res.build;
        await ctx.refreshStats();
        showToast('Build przeniesiony do prywatnych szkiców.', 'info');
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-detail-edit')?.addEventListener('click', () => {
      ctx.openEditBuild(build);
    });

    container.querySelector('#btn-detail-delete')?.addEventListener('click', async () => {
      if (!confirm(`Czy na pewno chcesz usunąć build „${build.title}”?`)) return;
      try {
        await api.deleteBuild(build.id);
        await ctx.refreshStats();
        showToast('Build został usunięty.', 'info');
        navigate('#/my-builds');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-comment-login')?.addEventListener('click', () => ctx.openLogin());

    container.querySelector('#comment-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = container.querySelector('#comment-body');
      const text = input?.value.trim();
      if (!text) return;
      try {
        const res = await api.addComment(build.id, text);
        build.comments = [res.comment, ...(build.comments || [])];
        build.commentCount = build.comments.length;
        showToast('Dodano komentarz!', 'success');
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-del-comment]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cid = Number(btn.dataset.delComment);
        try {
          await api.deleteComment(cid);
          build.comments = (build.comments || []).filter((c) => c.id !== cid);
          build.commentCount = build.comments.length;
          showToast('Komentarz usunięty.', 'info');
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  render();
}
