import { api } from '../api.js';
import { LANES } from '../ddragon.js';
import { escapeHtml, normalizeText, renderAvatarHtml, state } from '../state.js';
import { showToast } from './toast.js';

export function openAccountModal({ onUpdated = null } = {}) {
  const root = document.getElementById('modal-root');
  if (!root || !state.user) return;

  const user = { ...state.user };
  const champions = state.gameData?.champions || [];
  let selectedAvatar = user.avatarChampion || '';
  let selectedTag = user.riotTag || '#EUNE';
  let selectedLane = user.mainLane || '';
  let bioText = user.bio || '';
  let avatarSearch = '';
  let profileMsg = '';
  let passMsg = '';
  let passIsErr = false;

  function close() {
    root.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  }

  function onEsc(e) {
    if (e.key === 'Escape') close();
  }
  document.addEventListener('keydown', onEsc);

  function renderAvatarOptions() {
    const q = normalizeText(avatarSearch).trim();
    const list = champions.filter(
      (c) => !q || normalizeText(`${c.name} ${c.id}`).includes(q)
    );
    const current = selectedAvatar ? champions.find((c) => c.id === selectedAvatar) : null;
    const opts = current && !list.some((c) => c.id === current.id) ? [current, ...list] : list;
    return `
      <option value="" ${!selectedAvatar ? 'selected' : ''}>— Domyślna literka —</option>
      ${opts
        .map(
          (c) =>
            `<option value="${escapeHtml(c.id)}" ${c.id === selectedAvatar ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
        )
        .join('')}
    `;
  }

  function refreshAvatarPreview() {
    const prev = root.querySelector('#acc-avatar-preview');
    if (prev) {
      prev.innerHTML = renderAvatarHtml(user.username, selectedAvatar, 'user-avatar acc-avatar-lg');
    }
  }

  function render() {
    root.innerHTML = `
      <div class="modal-backdrop" id="acc-backdrop">
        <div class="modal-card" style="max-width:520px;" role="dialog" aria-modal="true" aria-labelledby="acc-title">
          <div class="modal-header">
            <h2 class="modal-title" id="acc-title">⚙ Ustawienia konta i profilu</h2>
            <button class="modal-close" id="acc-close" aria-label="Zamknij">×</button>
          </div>
          <div class="modal-body">
            <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px;padding:12px;border-radius:var(--radius-sm);background:var(--bg-0);border:1px solid var(--border-subtle);">
              <div id="acc-avatar-preview">
                ${renderAvatarHtml(user.username, selectedAvatar, 'user-avatar acc-avatar-lg')}
              </div>
              <div style="min-width:0;flex:1;">
                <div style="font-weight:800;color:var(--gold-bright);font-size:16px;">
                  ${escapeHtml(user.username)} <span style="color:var(--text-muted);">${escapeHtml(selectedTag)}</span>
                </div>
                <div style="font-size:12px;color:var(--text-muted);">
                  Rola: ${user.isAdmin ? '<strong style="color:var(--troll);">Administrator</strong>' : 'Użytkownik'}
                  ${selectedLane ? ` • Main: <strong style="color:var(--cyan);">${escapeHtml(selectedLane)}</strong>` : ''}
                </div>
                <a href="#/user/${encodeURIComponent(user.username)}" id="acc-view-profile" style="font-size:12px;color:var(--gold);text-decoration:underline;">Zobacz mój publiczny profil →</a>
              </div>
            </div>

            <form id="acc-profile-form" style="margin-bottom:20px;padding-bottom:18px;border-bottom:1px solid var(--border-subtle);">
              <div class="form-field">
                <label class="form-label" for="acc-tag">Tag regionu (np. #EUNE, #EUW, #NA1)</label>
                <input class="input" id="acc-tag" name="riotTag" value="${escapeHtml(selectedTag)}" maxlength="9" required />
                <div class="toolbar-group" style="gap:6px;margin-top:6px;">
                  ${['#EUNE', '#EUW', '#NA1', '#KR']
                    .map(
                      (t) => `<button type="button" class="pill-btn" style="padding:4px 9px;font-size:11px;" data-quick-tag="${t}">${t}</button>`
                    )
                    .join('')}
                </div>
              </div>

              <div class="form-field">
                <label class="form-label" for="acc-avatar-sel">Avatar bohatera LoL</label>
                <input class="input" id="acc-avatar-search" placeholder="Szukaj bohatera na avatar..." value="${escapeHtml(avatarSearch)}" style="margin-bottom:6px;padding:7px 11px;font-size:13px;" />
                <select class="select" id="acc-avatar-sel" name="avatarChampion">
                  ${renderAvatarOptions()}
                </select>
              </div>

              <div class="form-field">
                <label class="form-label" for="acc-main-lane">Ulubiona linia (Main)</label>
                <select class="select" id="acc-main-lane" name="mainLane">
                  <option value="" ${!selectedLane ? 'selected' : ''}>Nie wybrano</option>
                  ${[...LANES, 'FILL']
                    .map(
                      (l) => `<option value="${l}" ${selectedLane === l ? 'selected' : ''}>${l === 'FILL' ? 'FILL (Wszystko)' : l}</option>`
                    )
                    .join('')}
                </select>
              </div>

              <div class="form-field">
                <label class="form-label" for="acc-bio">Krótkie bio (maks. 160 znaków)</label>
                <textarea class="textarea" id="acc-bio" name="bio" rows="2" maxlength="160" placeholder="np. Main Support, gram AP Yasuo na flexach...">${escapeHtml(bioText)}</textarea>
              </div>

              ${profileMsg ? `<div style="font-size:12px;color:#86efac;margin-bottom:8px;">${escapeHtml(profileMsg)}</div>` : ''}
              <button type="submit" class="btn btn-gold btn-sm" style="width:100%;">Zapisz profil</button>
            </form>

            <form id="acc-pass-form">
              <div class="form-label" style="margin-bottom:10px;">Zmiana hasła</div>
              ${passMsg ? `<div class="${passIsErr ? 'form-error' : 'demo-hint'}" style="margin-top:0;margin-bottom:10px;">${escapeHtml(passMsg)}</div>` : ''}
              <div class="form-field">
                <input class="input" name="currentPassword" type="password" required placeholder="Aktualne hasło" autocomplete="current-password" />
              </div>
              <div class="form-field">
                <input class="input" name="newPassword" type="password" required minlength="6" maxlength="100" placeholder="Nowe hasło (min. 6 znaków)" autocomplete="new-password" />
              </div>
              <div class="form-field">
                <input class="input" name="confirmPassword" type="password" required minlength="6" maxlength="100" placeholder="Powtórz nowe hasło" autocomplete="new-password" />
              </div>
              <button type="submit" class="btn btn-primary btn-sm" style="width:100%;">Zmień hasło (wyloguje inne sesje)</button>
            </form>
          </div>
        </div>
      </div>
    `;

    root.querySelector('#acc-close')?.addEventListener('click', close);
    root.querySelector('#acc-view-profile')?.addEventListener('click', close);
    root.querySelector('#acc-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'acc-backdrop') close();
    });

    root.querySelectorAll('[data-quick-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedTag = btn.dataset.quickTag;
        const inp = root.querySelector('#acc-tag');
        if (inp) inp.value = selectedTag;
      });
    });

    root.querySelector('#acc-tag')?.addEventListener('input', (e) => {
      selectedTag = e.target.value;
    });

    root.querySelector('#acc-main-lane')?.addEventListener('change', (e) => {
      selectedLane = e.target.value;
    });

    root.querySelector('#acc-bio')?.addEventListener('input', (e) => {
      bioText = e.target.value;
    });

    root.querySelector('#acc-avatar-search')?.addEventListener('input', (e) => {
      avatarSearch = e.target.value;
      const sel = root.querySelector('#acc-avatar-sel');
      if (sel) {
        const q = normalizeText(avatarSearch).trim();
        const matches = champions.filter(
          (c) => !q || normalizeText(`${c.name} ${c.id}`).includes(q)
        );
        if (q && matches.length > 0 && !matches.some((c) => c.id === selectedAvatar)) {
          selectedAvatar = matches[0].id;
        }
        sel.innerHTML = renderAvatarOptions();
        refreshAvatarPreview();
      }
    });

    root.querySelector('#acc-avatar-sel')?.addEventListener('change', (e) => {
      selectedAvatar = e.target.value;
      refreshAvatarPreview();
    });

    root.querySelector('#acc-profile-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api.updateProfile({
          riotTag: selectedTag.trim() || '#EUNE',
          avatarChampion: selectedAvatar,
          mainLane: selectedLane,
          bio: bioText.trim(),
        });
        state.user = res.user;
        Object.assign(user, res.user);
        selectedTag = res.user.riotTag;
        selectedAvatar = res.user.avatarChampion || '';
        selectedLane = res.user.mainLane || '';
        bioText = res.user.bio || '';
        profileMsg = 'Profil został zaktualizowany!';
        showToast('Zapisano ustawienia profilu!', 'success');
        if (onUpdated) onUpdated(res.user);
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    root.querySelector('#acc-pass-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const currentPassword = String(fd.get('currentPassword') || '');
      const newPassword = String(fd.get('newPassword') || '');
      const confirmPassword = String(fd.get('confirmPassword') || '');
      if (newPassword !== confirmPassword) {
        passIsErr = true;
        passMsg = 'Nowe hasła nie są identyczne.';
        render();
        return;
      }
      try {
        await api.changePassword({ currentPassword, newPassword });
        passIsErr = false;
        passMsg = 'Hasło zostało zmienione (inne sesje zostały wylogowane).';
        showToast('Hasło zostało zmienione!', 'success');
        render();
      } catch (err) {
        passIsErr = true;
        passMsg = err.message || 'Nie udało się zmienić hasła.';
        render();
      }
    });
  }

  render();
}
