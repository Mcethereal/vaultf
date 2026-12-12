import * as api from '../client.js';
import { logoMark } from '../logo.js';

interface UnlockOptions {
  mode: 'unlock' | 'init';
  onSuccess: () => void;
}

export function renderUnlock(root: HTMLElement, opts: UnlockOptions) {
  const isInit = opts.mode === 'init';

  root.innerHTML = `
    <div class="unlock-screen unlock-hero">
      <div class="unlock-bg" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="unlock-wrap">
        <div style="text-align:center;margin-bottom:8px">
          <div class="unlock-logo">${logoMark(64)}</div>
        </div>
        <div class="unlock-card">
          <div class="unlock-title">VaultF</div>
          <div class="unlock-tagline">Local-first credential vault for AI agents</div>
          <div class="unlock-sub">${isInit
            ? 'Set a master passphrase to initialize your vault.'
            : 'Enter your master passphrase to unlock.'
          }</div>

          <div class="form-row" style="text-align:left">
            <label>${isInit ? 'Master Passphrase' : 'Passphrase'}</label>
            <input type="password" id="passphrase-input"
              placeholder="Enter passphrase"
              autocomplete="${isInit ? 'new-password' : 'current-password'}" />
          </div>
          ${isInit ? `
          <div class="form-row" style="text-align:left">
            <label>Confirm Passphrase</label>
            <input type="password" id="passphrase-confirm"
              placeholder="Confirm passphrase"
              autocomplete="new-password" />
          </div>
          <div class="form-row" style="text-align:left">
            <label>First Profile Name</label>
            <input id="first-profile" placeholder="e.g. Work, Personal, Client A" autocomplete="off" />
            <div style="font-size:11px;color:var(--muted);margin-top:4px">You can add more profiles after setup.</div>
          </div>` : ''}

          <button class="btn-primary w-full" id="btn-submit" style="margin-top:4px;padding:11px">
            ${isInit ? 'Initialize Vault' : 'Unlock'}
          </button>
          <div class="unlock-error" id="error-msg"></div>
          ${!isInit
            ? `<div style="font-size:11px;color:var(--muted);margin-top:14px">Auto-locks after 60 min of inactivity.</div>`
            : ''}
        </div>
        <div class="trust-chips">
          <span>Argon2id</span><span>XSalsa20-Poly1305</span><span>127.0.0.1 only</span><span>No telemetry</span>
        </div>
      </div>
    </div>
  `;

  const input    = root.querySelector<HTMLInputElement>('#passphrase-input')!;
  const confirm  = root.querySelector<HTMLInputElement>('#passphrase-confirm');
  const btn      = root.querySelector<HTMLButtonElement>('#btn-submit')!;
  const errorMsg = root.querySelector<HTMLElement>('#error-msg')!;

  input.focus();

  async function submit() {
    errorMsg.textContent = '';
    const passphrase = input.value;
    if (!passphrase) { errorMsg.textContent = 'Passphrase required'; return; }

    if (isInit) {
      if (passphrase.length < 8) { errorMsg.textContent = 'Minimum 8 characters'; return; }
      if (confirm && passphrase !== confirm.value) {
        errorMsg.textContent = 'Passphrases do not match'; return;
      }
    }

    btn.disabled = true;
    btn.textContent = isInit ? 'Initializing...' : 'Unlocking...';

    try {
      if (isInit) {
        const firstProfile = root.querySelector<HTMLInputElement>('#first-profile')?.value.trim();
        await api.initialize(passphrase, firstProfile);
        const { session_token } = await api.unlock(passphrase);
        api.setSessionToken(session_token);
      } else {
        const { session_token } = await api.unlock(passphrase);
        api.setSessionToken(session_token);
      }
      opts.onSuccess();
    } catch (e: unknown) {
      errorMsg.textContent = e instanceof Error ? e.message : 'Failed';
      btn.disabled = false;
      btn.textContent = isInit ? 'Initialize Vault' : 'Unlock';
      input.value = '';
      if (confirm) confirm.value = '';
      input.focus();
    }
  }

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  confirm?.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
}
