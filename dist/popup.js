"use strict";
/**
 * Silent Shield — Enhanced Popup Script v2.1
 * Optimized for persistence and reliability.
 */
document.addEventListener('DOMContentLoaded', () => {
    var _a;
    // ═══════════ DOM ELEMENTS ═══════════
    const totalBlockedEl = document.getElementById('total-blocked');
    const todayBlockedEl = document.getElementById('today-blocked');
    const sessionBlockedEl = document.getElementById('session-blocked');
    const currentSiteEl = document.getElementById('current-site');
    const siteFaviconEl = document.getElementById('site-favicon');
    const siteThreatsEl = document.getElementById('site-threats');
    const siteToggle = document.getElementById('site-toggle');
    const statusText = document.getElementById('status-text');
    const uptimeEl = document.getElementById('uptime');
    const activityLog = document.getElementById('activity-log');
    const clearLogBtn = document.getElementById('btn-clear-log');
    const siteBlockedEl = document.getElementById('site-blocked');
    const requestsSavedEl = document.getElementById('requests-saved');
    const pageBoostEl = document.getElementById('page-boost');
    const activeRulesEl = document.getElementById('active-rules');
    const turboToggle = document.getElementById('turbo-toggle');
    const turboStatus = document.getElementById('turbo-status');
    const playbackSpeedEl = document.getElementById('playback-speed');
    const dataPriorityEl = document.getElementById('data-priority');
    const countAds = document.getElementById('count-ads');
    const countTrackers = document.getElementById('count-trackers');
    const countPopups = document.getElementById('count-popups');
    const countOverlays = document.getElementById('count-overlays');
    const barAds = document.getElementById('bar-ads');
    const barTrackers = document.getElementById('bar-trackers');
    const barPopups = document.getElementById('bar-popups');
    const barOverlays = document.getElementById('bar-overlays');
    let currentHostname = 'N/A';
    const sessionStart = Date.now();
    // ═══════════ FAST LOAD (TURBO FIRST) ═══════════
    // High-priority load for Turbo Mode to prevent flickers or reset
    chrome.storage.local.get(['turboMode'], (result) => {
        const isTurbo = result.turboMode === true;
        console.log('[Silent Shield] Turbo state loaded (Fast):', isTurbo);
        if (turboToggle) {
            turboToggle.checked = isTurbo;
            updateTurboUI(isTurbo);
        }
    });
    // ═══════════ INIT REST ═══════════
    function initialize() {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0] && tabs[0].url) {
                try {
                    const url = new URL(tabs[0].url);
                    currentHostname = url.hostname;
                    if (currentSiteEl)
                        currentSiteEl.textContent = currentHostname;
                    const faviconUrl = `https://www.google.com/s2/favicons?domain=${currentHostname}&sz=32`;
                    if (siteFaviconEl) {
                        siteFaviconEl.innerHTML = `<img src="${faviconUrl}" width="16" height="16" style="border-radius:3px;" onerror="this.parentElement!.textContent='🌐'" />`;
                    }
                }
                catch (e) {
                    console.error('[Silent Shield] URL parsing error:', e);
                }
            }
            chrome.storage.local.get(null, (result) => {
                // 1. Site Enabled State
                if (siteToggle) {
                    const disabled = result.disabledSites || [];
                    const isEnabled = !disabled.includes(currentHostname);
                    siteToggle.checked = isEnabled;
                    updateStatusUI(isEnabled);
                }
                // 2. Sync Turbo state again just in case
                const isTurbo = result.turboMode === true;
                console.log('[Silent Shield] Turbo state synced (Init):', isTurbo);
                if (turboToggle) {
                    turboToggle.checked = isTurbo;
                    updateTurboUI(isTurbo);
                }
                // 3. Load All Stats
                refreshUIFromData(result);
            });
        });
    }
    initialize();
    function refreshUIFromData(result) {
        if (!totalBlockedEl || !todayBlockedEl || !sessionBlockedEl)
            return;
        totalBlockedEl.textContent = formatNumber(result.totalBlocked || 0);
        const today = new Date().toDateString();
        todayBlockedEl.textContent = formatNumber(result.todayDate === today ? (result.todayBlocked || 0) : 0);
        sessionBlockedEl.textContent = formatNumber(result.sessionBlocked || 0);
        const cats = result.categories || { ads: 0, trackers: 0, popups: 0, overlays: 0 };
        if (countAds)
            countAds.textContent = formatNumber(cats.ads || 0);
        if (countTrackers)
            countTrackers.textContent = formatNumber(cats.trackers || 0);
        if (countPopups)
            countPopups.textContent = formatNumber(cats.popups || 0);
        if (countOverlays)
            countOverlays.textContent = formatNumber(cats.overlays || 0);
        const maxCat = Math.max(cats.ads || 0, cats.trackers || 0, cats.popups || 0, cats.overlays || 0, 1);
        if (barAds)
            barAds.style.width = ((cats.ads || 0) / maxCat * 100) + '%';
        if (barTrackers)
            barTrackers.style.width = ((cats.trackers || 0) / maxCat * 100) + '%';
        if (barPopups)
            barPopups.style.width = ((cats.popups || 0) / maxCat * 100) + '%';
        if (barOverlays)
            barOverlays.style.width = ((cats.overlays || 0) / maxCat * 100) + '%';
        const siteStats = result.siteStats || {};
        const currentSite = siteStats[currentHostname] || { blocked: 0, requests: 0 };
        if (siteBlockedEl)
            siteBlockedEl.textContent = formatNumber(currentSite.blocked || 0);
        if (requestsSavedEl)
            requestsSavedEl.textContent = formatNumber(currentSite.requests || result.totalBlocked || 0);
        const boost = Math.min(Math.round((currentSite.requests || result.totalBlocked || 0) * 0.15), 85);
        if (pageBoostEl)
            pageBoostEl.textContent = boost > 0 ? `~${boost}% faster` : '—';
        updateThreatUI(currentSite.blocked || 0);
        if (result.activityLog)
            renderActivityLog(result.activityLog);
        if (activeRulesEl)
            activeRulesEl.textContent = '78 rules';
    }
    function updateThreatUI(count) {
        if (!siteThreatsEl)
            return;
        if (count > 50) {
            siteThreatsEl.textContent = '⚠️ High threat site — heavy protection active';
            siteThreatsEl.style.color = '#ff5252';
        }
        else if (count > 10) {
            siteThreatsEl.textContent = '🔶 Moderate threats detected';
            siteThreatsEl.style.color = '#ffab00';
        }
        else if (count > 0) {
            siteThreatsEl.textContent = '✅ Low threat — minimal ads found';
            siteThreatsEl.style.color = '#00e676';
        }
        else {
            siteThreatsEl.textContent = '🛡️ Clean site — no threats detected';
            siteThreatsEl.style.color = '#00d2ff';
        }
    }
    // ═══════════ EVENTS ═══════════
    if (siteToggle) {
        siteToggle.addEventListener('change', () => {
            const isEnabled = siteToggle.checked;
            updateStatusUI(isEnabled);
            chrome.storage.local.get(['disabledSites'], (result) => {
                let disabled = result.disabledSites || [];
                if (isEnabled) {
                    disabled = disabled.filter(s => s !== currentHostname);
                }
                else if (!disabled.includes(currentHostname)) {
                    disabled.push(currentHostname);
                }
                chrome.storage.local.set({ disabledSites: disabled }, () => {
                    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                        var _a;
                        if ((_a = tabs[0]) === null || _a === void 0 ? void 0 : _a.id)
                            chrome.tabs.reload(tabs[0].id);
                    });
                });
            });
        });
    }
    if (turboToggle) {
        turboToggle.addEventListener('change', () => {
            const isTurbo = turboToggle.checked;
            console.log('[Silent Shield] Manual Turbo Toggle:', isTurbo);
            updateTurboUI(isTurbo);
            chrome.storage.local.set({ turboMode: isTurbo }, () => {
                chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    var _a;
                    if ((_a = tabs[0]) === null || _a === void 0 ? void 0 : _a.id)
                        chrome.tabs.reload(tabs[0].id);
                });
            });
        });
    }
    if (clearLogBtn) {
        clearLogBtn.addEventListener('click', () => {
            chrome.storage.local.set({ activityLog: [] }, () => {
                if (activityLog)
                    activityLog.innerHTML = '<div class="log-empty">No recent activity</div>';
            });
        });
    }
    (_a = document.getElementById('btn-settings')) === null || _a === void 0 ? void 0 : _a.addEventListener('click', () => {
        chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id });
    });
    // ═══════════ HELPERS ═══════════
    function updateStatusUI(enabled) {
        if (!statusText)
            return;
        statusText.className = enabled ? 'status active' : 'status disabled';
        statusText.innerHTML = `<span class="dot"></span><span>${enabled ? 'Actively protecting' : 'Protection disabled'}</span>`;
    }
    function updateTurboUI(active) {
        if (!turboStatus || !playbackSpeedEl || !dataPriorityEl)
            return;
        if (active) {
            turboStatus.textContent = 'Active';
            turboStatus.style.background = 'rgba(0, 230, 118, 0.15)';
            turboStatus.style.color = '#00e676';
            playbackSpeedEl.textContent = 'Active (Loading Boost)';
            dataPriorityEl.textContent = 'High';
            dataPriorityEl.style.color = '#00e676';
        }
        else {
            turboStatus.textContent = 'Ready';
            turboStatus.style.background = 'rgba(255, 171, 0, 0.15)';
            turboStatus.style.color = '#ffab00';
            playbackSpeedEl.textContent = '1.0x';
            dataPriorityEl.textContent = 'Normal';
            dataPriorityEl.style.color = '#fff';
        }
    }
    function renderActivityLog(entries) {
        if (!activityLog)
            return;
        if (!entries.length) {
            activityLog.innerHTML = '<div class="log-empty">No recent activity</div>';
            return;
        }
        const recent = entries.slice(-10).reverse();
        activityLog.innerHTML = recent.map(entry => `
      <div class="log-item">
        <span class="log-icon">${getLogIcon(entry.type)}</span>
        <span class="log-text">${escapeHtml(entry.text)}</span>
        <span class="log-time">${getTimeAgo(entry.time)}</span>
      </div>
    `).join('');
    }
    function getLogIcon(type) {
        const icons = { ad: '🛑', tracker: '🔍', popup: '🪟', overlay: '🎭', script: '⚡' };
        return icons[type] || '🚫';
    }
    function getTimeAgo(ts) {
        const diff = Math.floor((Date.now() - ts) / 1000);
        if (diff < 60)
            return `${diff}s`;
        if (diff < 3600)
            return `${Math.floor(diff / 60)}m`;
        if (diff < 86400)
            return `${Math.floor(diff / 3600)}h`;
        return `${Math.floor(diff / 86400)}d`;
    }
    function formatNumber(num) {
        if (num >= 1000000)
            return (num / 1000000).toFixed(1) + 'M';
        if (num >= 1000)
            return (num / 1000).toFixed(1) + 'K';
        return num.toString();
    }
    function escapeHtml(str) {
        const d = document.createElement('div');
        d.textContent = str;
        return d.innerHTML;
    }
    function updateUptime() {
        if (!uptimeEl)
            return;
        const mins = Math.floor((Date.now() - sessionStart) / 60000);
        uptimeEl.textContent = mins >= 60 ? `Session: ${Math.floor(mins / 60)}h ${mins % 60}m` : `Session: ${mins}m`;
    }
    setInterval(updateUptime, 30000);
    updateUptime();
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.turboMode) {
            const isTurbo = changes.turboMode.newValue === true;
            if (turboToggle)
                turboToggle.checked = isTurbo;
            updateTurboUI(isTurbo);
        }
    });
});
