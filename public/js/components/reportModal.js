import { api } from '../api.js';
import { escapeHtml } from '../state.js';
import { showToast } from './toast.js';

const PRESET_REASONS = [
  'Spam lub reklama',
  'Wulgarne / obraźliwe treści',
  'Pusty lub bezsensowny wpis',
  'Podszywanie się / trollowanie forum',
];

export function openReportModal({ targetType, targetId, targetLabel = '' }) {
  const root = document.getElementById('modal-root');
  if (!root) return;

  let selectedReason = PRESET_REASONS[0];
  let customText = '';
  let submitting = false;
  let errorMsg = '';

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
      <div class="modal-backdrop" id="rep-backdrop">
        <div class="modal-card" style="max-width:460px;" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h2 class="modal-title">🚩 Report x9 — Zgłoś treść</h2>
            <button class="modal-close" id="rep-close" aria-label="Zamknij">×</button>
          </div>
          <div class="modal-body">
            <p style="margin:0 0 12px;font-size:13px;color:var(--text-soft);">
              Zgłaszasz ${targetType === 'build' ? 'build' : 'komentarz'}: <strong>${escapeHtml(targetLabel)}</strong>
            </p>
            ${errorMsg ? `<div class="form-error">${escapeHtml(errorMsg)}</div>` : ''}
            <form id="rep-form">
              <div class="form-field">
                <label class="form-label">Powód zgłoszenia</label>
                <div style="display:flex;flex-direction:column;gap:6px;">
                  ${PRESET_REASONS.map(
                    (r) => `
                    <label class="toggle-chip" style="border-radius:var(--radius-sm);justify-content:flex-start;">
                      <input type="radio" name="preset" value="${escapeHtml(r)}" ${selectedReason === r ? 'checked' : ''} />
                      <span>${escapeHtml(r)}</span>
                    </label>
                  `
                  ).join('')}
                  <label class="toggle-chip" style="border-radius:var(--radius-sm);justify-content:flex-start;">
                    <input type="radio" name="preset" value="CUSTOM" ${selectedReason === 'CUSTOM' ? 'checked' : ''} />
                    <span>Inny powód...</span>
                  </label>
                </div>
              </div>

              <div class="form-field">
                <label class="form-label" for="rep-details">Szczegóły (opcjonalnie)</label>
                <textarea class="textarea" id="rep-details" rows="3" maxlength="250" placeholder="Krótko wyjaśnij, co jest nie tak...">${escapeHtml(customText)}</textarea>
              </div>

              <div style="display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" class="btn btn-ghost btn-sm" id="rep-cancel">Anuluj</button>
                <button type="submit" class="btn btn-danger btn-sm" ${submitting ? 'disabled' : ''}>
                  ${submitting ? 'Wysyłanie...' : '🚩 Wyślij zgłoszenie'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;

    root.querySelector('#rep-close')?.addEventListener('click', close);
    root.querySelector('#rep-cancel')?.addEventListener('click', close);
    root.querySelector('#rep-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'rep-backdrop') close();
    });

    root.querySelectorAll('input[name="preset"]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        selectedReason = e.target.value;
      });
    });

    root.querySelector('#rep-details')?.addEventListener('input', (e) => {
      customText = e.target.value;
    });

    root.querySelector('#rep-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitting) return;
      const details = customText.trim();
      const reason =
        selectedReason === 'CUSTOM'
          ? details
          : details
            ? `${selectedReason}: ${details}`
            : selectedReason;

      if (reason.length < 3) {
        errorMsg = 'Opisz krótko powód zgłoszenia (min. 3 znaki).';
        render();
        return;
      }

      submitting = true;
      errorMsg = '';
      render();
      try {
        await api.createReport({ targetType, targetId, reason });
        close();
        showToast('Zgłoszenie wysłane do Panelu Admina!', 'success');
      } catch (err) {
        submitting = false;
        errorMsg = err.message || 'Nie udało się wysłać zgłoszenia.';
        render();
      }
    });
  }

  render();
}
