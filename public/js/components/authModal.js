import { api } from '../api.js';
import { escapeHtml, state } from '../state.js';
import { showToast } from './toast.js';

export function openAuthModal({ initialTab = 'login', onSuccess = null } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return;

  let tab = initialTab;
  let errorMsg = '';
  let submitting = false;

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
      <div class="modal-backdrop" id="auth-backdrop">
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
          <div class="modal-header">
            <h2 class="modal-title" id="auth-modal-title">${tab === 'login' ? 'Logowanie' : 'Załóż konto przywoływacza'}</h2>
            <button class="modal-close" id="auth-close" aria-label="Zamknij">×</button>
          </div>
          <div class="modal-body">
            <div class="tabs" style="margin-bottom: 16px; padding-bottom: 10px;">
              <button type="button" class="tab-btn ${tab === 'login' ? 'active' : ''}" data-auth-tab="login">Logowanie</button>
              <button type="button" class="tab-btn ${tab === 'register' ? 'active' : ''}" data-auth-tab="register">Rejestracja</button>
            </div>

            ${errorMsg ? `<div class="form-error">${escapeHtml(errorMsg)}</div>` : ''}

            <form id="auth-form">
              <div class="form-field">
                <label class="form-label" for="auth-username">${tab === 'login' ? 'Login lub Nick#Tag' : 'Nick przywoływacza'}</label>
                <input class="input" id="auth-username" name="username" required minlength="3" maxlength="34" placeholder="${tab === 'login' ? 'np. TwójNick#EUNE' : 'np. KamilTopDiff'}" autocomplete="username" />
              </div>

              ${
                tab === 'register'
                  ? `
                <div class="form-field">
                  <label class="form-label" for="auth-tag">Tag regionu</label>
                  <input class="input" id="auth-tag" name="riotTag" value="#EUNE" maxlength="8" placeholder="#EUNE" />
                </div>
              `
                  : ''
              }

              <div class="form-field">
                <label class="form-label" for="auth-password">Hasło</label>
                <input class="input" id="auth-password" name="password" type="password" required minlength="${tab === 'register' ? '6' : '1'}" maxlength="100" placeholder="${tab === 'register' ? 'min. 6 znaków' : 'Twoje hasło'}" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}" />
              </div>

              <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 4px;" ${submitting ? 'disabled' : ''}>
                ${submitting ? 'Przetwarzanie...' : tab === 'login' ? 'Zaloguj się' : 'Załóż konto i zacznij tworzyć'}
              </button>
            </form>

            ${
              tab === 'login' && state.demoAvailable
                ? `
              <div class="demo-hint">
                <span>Konto testowe: <strong>SzalonyTeemo</strong> / <code>troll123</code></span>
                <button type="button" class="btn btn-ghost btn-xs" id="btn-fill-demo">Wypełnij</button>
              </div>
            `
                : ''
            }
          </div>
        </div>
      </div>
    `;

    root.querySelector('#auth-close')?.addEventListener('click', close);
    root.querySelector('#auth-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'auth-backdrop') close();
    });

    root.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tab = btn.dataset.authTab;
        errorMsg = '';
        render();
      });
    });

    root.querySelector('#btn-fill-demo')?.addEventListener('click', () => {
      const u = root.querySelector('#auth-username');
      const p = root.querySelector('#auth-password');
      if (u) u.value = 'SzalonyTeemo';
      if (p) p.value = 'troll123';
    });

    root.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitting) return;
      const fd = new FormData(e.currentTarget);
      const username = String(fd.get('username') || '').trim();
      const password = String(fd.get('password') || '');
      const riotTag = String(fd.get('riotTag') || '#EUNE').trim();

      submitting = true;
      errorMsg = '';
      render();

      try {
        const res =
          tab === 'login'
            ? await api.login({ username, password })
            : await api.register({ username, riotTag, password });
        close();
        showToast(
          tab === 'login'
            ? `Zalogowano jako ${res.user.username}!`
            : `Witaj w TrollForge, ${res.user.username}!`,
          'success'
        );
        if (onSuccess) onSuccess(res.user);
      } catch (err) {
        submitting = false;
        errorMsg = err.message || 'Nie udało się uwierzytelnić.';
        render();
      }
    });

    setTimeout(() => root.querySelector('#auth-username')?.focus(), 10);
  }

  render();
}
