import { api } from '../api.js';
import { escapeHtml, state } from '../state.js';
import { showToast } from './toast.js';

export function openAccountModal({ onUpdated = null } = {}) {
  const root = document.getElementById('modal-root');
  if (!root || !state.user) return;

  const user = state.user;
  let tagMsg = '';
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

  function render() {
    root.innerHTML = `
      <div class="modal-backdrop" id="acc-backdrop">
        <div class="modal-card" style="max-width:480px;" role="dialog" aria-modal="true" aria-labelledby="acc-title">
          <div class="modal-header">
            <h2 class="modal-title" id="acc-title">⚙ Ustawienia konta</h2>
            <button class="modal-close" id="acc-close" aria-label="Zamknij">×</button>
          </div>
          <div class="modal-body">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px;padding:12px;border-radius:var(--radius-sm);background:var(--bg-0);border:1px solid var(--border-subtle);">
              <div class="user-avatar" style="width:40px;height:40px;font-size:17px;">${escapeHtml((user.username || '?')[0].toUpperCase())}</div>
              <div>
                <div style="font-weight:800;color:var(--gold-bright);font-size:15px;">
                  ${escapeHtml(user.username)} <span style="color:var(--text-muted);">${escapeHtml(user.riotTag)}</span>
                </div>
                <div style="font-size:12px;color:var(--text-muted);">Rola: ${user.isAdmin ? '<strong style="color:var(--troll);">Administrator</strong>' : 'Użytkownik'}</div>
              </div>
            </div>

            <form id="acc-tag-form" style="margin-bottom:20px;padding-bottom:18px;border-bottom:1px solid var(--border-subtle);">
              <div class="form-field">
                <label class="form-label" for="acc-tag">Tag regionu (np. #EUNE, #EUW, #NA1)</label>
                <div style="display:flex;gap:8px;">
                  <input class="input" id="acc-tag" name="riotTag" value="${escapeHtml(user.riotTag)}" maxlength="9" required />
                  <button type="submit" class="btn btn-gold btn-sm">Zapisz tag</button>
                </div>
              </div>
              <div class="toolbar-group" style="gap:6px;">
                ${['#EUNE', '#EUW', '#NA1', '#KR']
                  .map(
                    (t) => `<button type="button" class="pill-btn" style="padding:4px 9px;font-size:11px;" data-quick-tag="${t}">${t}</button>`
                  )
                  .join('')}
              </div>
              ${tagMsg ? `<div style="font-size:12px;color:#86efac;margin-top:8px;">${escapeHtml(tagMsg)}</div>` : ''}
            </form>

            <form id="acc-pass-form">
              <div class="form-label" style="margin-bottom:10px;">Zmiana hasła</div>
              ${passMsg ? `<div class="${passIsErr ? 'form-error' : 'demo-hint'}" style="margin-top:0;margin-bottom:10px;">${escapeHtml(passMsg)}</div>` : ''}
              <div class="form-field">
                <input class="input" name="currentPassword" type="password" required placeholder="Aktualne hasło" autocomplete="current-password" />
              </div>
              <div class="form-field">
                <input class="input" name="newPassword" type="password" required minlength="4" maxlength="100" placeholder="Nowe hasło (min. 4 znaki)" autocomplete="new-password" />
              </div>
              <div class="form-field">
                <input class="input" name="confirmPassword" type="password" required minlength="4" maxlength="100" placeholder="Powtórz nowe hasło" autocomplete="new-password" />
              </div>
              <button type="submit" class="btn btn-primary btn-sm" style="width:100%;">Zmień hasło</button>
            </form>
          </div>
        </div>
      </div>
    `;

    root.querySelector('#acc-close')?.addEventListener('click', close);
    root.querySelector('#acc-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'acc-backdrop') close();
    });

    root.querySelectorAll('[data-quick-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = root.querySelector('#acc-tag');
        if (inp) inp.value = btn.dataset.quickTag;
      });
    });

    root.querySelector('#acc-tag-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const riotTag = String(fd.get('riotTag') || '#EUNE').trim();
      try {
        const res = await api.updateProfile({ riotTag });
        state.user = res.user;
        user.riotTag = res.user.riotTag;
        tagMsg = `Zaktualizowano tag na ${res.user.riotTag}!`;
        showToast(`Tag zmieniony na ${res.user.riotTag}!`, 'success');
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
        passMsg = 'Hasło zostało zmienione!';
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
