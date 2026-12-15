/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* Offline-by-default Internet access gate and restricted-country security notice.
 * By default all Internet activity (startup app update checks, online module downloads,
 * live module updates, cloud sync, DNS-over-HTTPS) is OFF until explicitly enabled. */
(function () {
  const DEFAULT_ENABLED = false;

  const WARNING_TEXT =
    'By default, all Internet activity in Timotheos is disabled (no automatic app update checks, ' +
    'no online module downloads, no live module updates, and no cloud sync). ' +
    'Warning for users in restricted countries: Enabling Internet access allows Timotheos to contact ' +
    'external servers such as GitHub, module repositories, cloud storage providers, and public DNS. ' +
    'In countries or networks where Bible software or downloads are monitored or restricted, ' +
    'these connections may be visible to your internet provider or local authorities. ' +
    'Keep Internet access OFF and import module files locally, or use a trusted VPN if privacy is a concern.';

  const WARNING_HTML = `<div class="pm-warn" role="alert">
    <div class="pm-warn-title">Security notice for restricted countries</div>
    <p style="margin:4px 0 0">By default, <b>all Internet activity in Timotheos is disabled</b> (no automatic app updates, no online module downloads, no live module updates, and no cloud sync).</p>
    <p style="margin:6px 0 0">If you enable Internet access, Timotheos can connect to external websites and services (such as GitHub, Bible module repositories, cloud sync providers, and public DNS). <b>If you live in a country or network where Christian materials or Bible software are restricted or monitored, leave Internet access disabled</b> and import modules from local files, or use a trusted VPN before enabling online features.</p>
  </div>`;

  function isAllowed(settings) {
    return !!(settings && settings.internetEnabled === true);
  }

  function isTestEnv() {
    try {
      const info = typeof window !== 'undefined' && window.TimotheosHost && TimotheosHost.info ? TimotheosHost.info() : null;
      return !!(info && info.env && info.env.TIMOTHEOS_SCRIPT);
    } catch (e) { return false; }
  }

  function syncUi() {
    try {
      const cb = document.getElementById('optInternetEnabled');
      const st = document.getElementById('optInternetStatus');
      const upd = document.getElementById('optUpdAuto');
      const amb = document.getElementById('optAmbAuto');
      const on = typeof state !== 'undefined' && isAllowed(state.settings);
      if (cb) cb.checked = on;
      if (st) {
        st.textContent = on ? 'Internet access is ENABLED' : 'Currently OFFLINE (all Internet activity is disabled)';
        st.classList.toggle('on', on);
      }
      if (upd) { upd.disabled = !on; upd.checked = typeof state !== 'undefined' && state.settings && state.settings.updAuto !== false; }
      if (amb) { amb.disabled = !on; amb.checked = typeof state !== 'undefined' && state.settings && state.settings.ambAutoUpdate !== false; }
    } catch (e) { /* ignore if DOM not ready */ }
  }

  async function setEnabled(on, opts = {}) {
    const val = !!on;
    if (typeof state !== 'undefined' && state.settings) {
      state.settings.internetEnabled = val;
      if (opts.prompted) state.settings.internetPrompted = true;
    }
    if (typeof save === 'function') {
      const patch = { internetEnabled: val };
      if (opts.prompted) patch.internetPrompted = true;
      await save(patch);
    }
    syncUi();
    return val;
  }

  async function promptFirstRun() {
    if (typeof state === 'undefined' || !state.settings) return isAllowed(null);
    if (state.settings.internetPrompted === true) return isAllowed(state.settings);
    if (isTestEnv()) return isAllowed(state.settings);
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dlgwin')) return isAllowed(state.settings);
    if (typeof TimotheosModules === 'undefined' || !TimotheosModules.modal) return isAllowed(state.settings);
    const html = `<p>Timotheos runs <b>100% offline by default</b>. You can import modules from local files without ever going online.</p>
      ${WARNING_HTML}
      <p class="small">You can change this setting at any time in <b>Options → Internet &amp; Privacy</b>.</p>`;
    const choice = await TimotheosModules.modal('Offline Mode & Internet Access', html, [
      { label: 'Keep Offline (Recommended)', value: false, primary: true },
      { label: 'Enable Internet Access', value: true }
    ], true);
    await setEnabled(choice === true, { prompted: true });
    return isAllowed(state.settings);
  }

  async function confirmEnable() {
    if (typeof TimotheosModules === 'undefined' || !TimotheosModules.modal) return true;
    const html = `<p>Are you sure you want to enable Internet access for updates, online module downloads, and cloud sync?</p>${WARNING_HTML}`;
    const choice = await TimotheosModules.modal('Enable Internet Access?', html, [
      { label: 'Keep Offline', value: false, primary: true },
      { label: 'Enable Internet Access', value: true }
    ], true);
    return choice === true;
  }

  async function requireOnline(featureName) {
    if (typeof state !== 'undefined' && isAllowed(state.settings)) return true;
    if (typeof TimotheosModules === 'undefined' || !TimotheosModules.modal) return false;
    const name = featureName || 'This feature';
    const html = `<p><b>${String(name).replace(/[<>&"]/g, '')}</b> requires Internet access, which is currently disabled (Offline Mode).</p>
      ${WARNING_HTML}
      <p class="small">You can also manage this later in <b>Options → Internet &amp; Privacy</b>.</p>`;
    const choice = await TimotheosModules.modal('Internet Access is Disabled', html, [
      { label: 'Keep Offline', value: false, primary: true },
      { label: 'Enable Internet Access & Continue', value: true }
    ], true);
    if (choice === true) {
      await setEnabled(true, { prompted: true });
      return true;
    }
    return false;
  }

  const apiObj = {
    DEFAULT_ENABLED,
    WARNING_TEXT,
    WARNING_HTML,
    isAllowed,
    setEnabled,
    syncUi,
    promptFirstRun,
    confirmEnable,
    requireOnline
  };
  if (typeof window !== 'undefined') window.TimotheosNet = apiObj;
  if (typeof module !== 'undefined' && module.exports) module.exports = apiObj;
})();
