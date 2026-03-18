"use strict";
/**
 * Silent Shield — Stealth Content Script
 *
 * Strategy:
 * 1. COLLAPSE ads (height:0, visibility:hidden) — never use display:none
 * 2. NEVER remove bait elements (they exist to detect us)
 * 3. SPOOF bait element dimensions so getBoundingClientRect() returns real values
 * 4. NEUTRALIZE anti-adblock popups/overlays
 * 5. YouTube-specific: skip ads + fast-forward
 * 6. EgyBest-specific: block popups, remove overlays, kill click-hijacking
 */
(function () {
    'use strict';
    // ═══════════════════════════════════════════════════════
    // SANDBOX GUARD: Exit immediately in sandboxed iframes
    // ═══════════════════════════════════════════════════════
    try {
        // Test if we can do basic DOM operations — sandboxed frames will throw
        if (window.location.href === 'about:blank' || window.location.href === 'about:srcdoc') {
            // We're in a sandboxed/blank iframe, don't bother running
            return;
        }
    }
    catch (e) {
        return; // Can't even read location, definitely sandboxed
    }
    // ═══════════════════════════════════════════════════════
    // CONFIG
    // ═══════════════════════════════════════════════════════
    const AD_SELECTORS = [
        'ins.adsbygoogle',
        'div[id^="div-gpt-ad"]',
        'div[data-google-query-id]',
        'iframe[src*="doubleclick.net"]',
        'iframe[src*="googlesyndication"]',
        'iframe[src*="googleadservices"]',
        'iframe[id^="google_ads"]',
        'iframe[name^="google_ads"]',
        'div[id*="taboola-"]',
        'div[class*="taboola"]',
        'div[class*="outbrain"]',
        'div[class*="mgid"]',
        'div[class*="sponsored-content"]',
        'div[class*="ad-slot"]',
        'div[class*="ad-container"]',
        'div[class*="ad-wrapper"]',
        'div[class*="ad-placement"]',
        'div[class*="ad-banner"]',
        'section[class*="ad-"]',
        'aside[class*="ad-"]',
    ];
    // EgyBest-specific selectors
    const EGYBEST_AD_SELECTORS = [
        '#Advert1',
        '.autoslide',
        '.AutoSlideMsg',
        '.wrap-advert',
        '.vat.td.viewport_left',
        'iframe[src*="m2oz.com"]',
        'iframe[src*="r-v-g.com"]',
        'iframe[src*="p-v-g.com"]',
        'iframe[src*="realsrv.com"]',
        'iframe[src*="adsterra"]',
        'iframe[src*="propellerads"]',
        'iframe[src*="hilltopads"]',
    ];
    // Bait class/id names that anti-adblock scripts use to detect us
    const BAIT_INDICATORS = [
        'banner_ad', 'banner-ad', 'ad-test', 'adsbox', 'ad_box',
        'ad-tester', 'theads', 'AdBlock', 'blockadblock',
    ];
    // Anti-adblock popup selectors
    const ANTI_ADBLOCK_SELECTORS = [
        'div[class*="adblock-notice"]',
        'div[class*="adblock-modal"]',
        'div[class*="adblock-overlay"]',
        'div[class*="adb-overlay"]',
        'div[id*="adblock-"]',
        'div[class*="disable-adblock"]',
        'div[class*="AdblockDetect"]',
        'div[class*="anti-adb"]',
        'div[class*="fc-consent-root"]',
    ];
    // Anti-adblock keywords in text
    const ANTI_ADBLOCK_KEYWORDS = [
        'ad blocker', 'ad-blocker', 'adblocker',
        'disable your ad', 'turn off ad', 'whitelist',
        'مانع الإعلانات', 'حاجب الإعلانات', 'اغلق مانع',
        'please disable', 'we noticed',
        'adblock detected', 'ad block detected',
        'disable your ads blocker' // Specifically for Shahid MBC
    ];
    // Domains used by popups — if window.open targets these, block it
    const POPUP_DOMAINS = [
        'm2oz.com', 'r-v-g.com', 'p-v-g.com', 'realsrv.com',
        'adsterra.com', 'propellerads.com', 'hilltopads.net',
        'notifpush.com', 'pushnotifications.cc', 'egybest.fun',
        'juicyads.com', 'trafficjunky.com', 'exoclick.com',
        'popads.net', 'popcash.net', 'clickadu.com',
        'acscdn.com', 'bvtpk.com', 'profitableratecpm.com',
        'e7cod.com', 'ads.watchit.com', 'watchit.com',
        '734map.net', 'ukankingwithea.com'
    ];
    const isEgyBest = location.hostname.includes('egybest');
    const isYouTube = location.hostname.includes('youtube.com');
    const isShahid = location.hostname.includes('shahid.mbc.net');
    // Detect if we are inside a 3rd-party video player iframe (often used by streaming sites)
    const isVideoPlayer = window.self !== window.top &&
        !isEgyBest &&
        !isYouTube &&
        (location.hostname.includes('vadbom') ||
            location.hostname.includes('asd.pics') ||
            location.hostname.includes('vidstream') ||
            location.hostname.includes('uqload') ||
            document.querySelector('video') !== null);
    // ═══════════════════════════════════════════════════════
    // POPUP BLOCKER — intercept window.open & click-hijacks
    // Must run BEFORE anything else (document_start)
    // ═══════════════════════════════════════════════════════
    function installPopupBlocker() {
        // Override window.open to block ad popups
        const originalOpen = window.open;
        window.open = function (url, name, features) {
            // If we are inside a video player embedded iframe, absolutely NO popups are allowed ever.
            if (isVideoPlayer || location.hostname.includes('asd.pics')) {
                updateCounter('popups', 'Blocked popup from video player');
                return null;
            }
            if (!url)
                return null;
            try {
                const urlStr = url.toString().toLowerCase();
                // Block if URL contains known ad domains
                if (POPUP_DOMAINS.some(d => urlStr.includes(d))) {
                    updateCounter('popups', 'Blocked ad popup: ' + (url || '').toString().substring(0, 40));
                    return null;
                }
                // Block blank popups (common ad technique)
                if (urlStr === 'about:blank' || urlStr === '') {
                    return null;
                }
                // On EgyBest: block ALL popups to external domains
                if (isEgyBest) {
                    const currentDomain = location.hostname.replace('www.', '');
                    if (!urlStr.includes(currentDomain)) {
                        updateCounter('popups', 'Blocked external popup');
                        return null;
                    }
                }
            }
            catch (e) { }
            return originalOpen.call(window, url, name, features);
        };
        // Override createElement to catch dynamically created 'a' tags used for popups
        const originalCreateElement = document.createElement;
        document.createElement = function (tagName, options) {
            const el = originalCreateElement.call(document, tagName, options);
            if (tagName.toLowerCase() === 'a' && (isVideoPlayer || location.hostname.includes('asd.pics'))) {
                // Intercept clicks on dynamically created anchor tags
                el.addEventListener('click', function (e) {
                    if (this.target === '_blank' || !this.href || this.href.includes('javascript:')) {
                        e.preventDefault();
                        e.stopPropagation();
                        updateCounter('popups', 'Blocked dynamic popup link');
                    }
                }, true);
            }
            return el;
        };
        // NOTE: Main-world tracker mocking & console silencing is now handled by
        // main_world.js (registered with world:"MAIN" in manifest.json to bypass CSP)
        // Block click-jacking: transparent full-screen links
        document.addEventListener('click', function (e) {
            const target = e.target.closest('a') || e.target;
            // Explicitly block ANY target="_blank" on asd.pics or video players
            if ((location.hostname.includes('asd.pics') || isVideoPlayer) && target.tagName === 'A') {
                if (target.target === '_blank' || target.href.includes('javascript:') || !target.href || target.href === location.href) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    // Force it to open in same tab if it's a real link, otherwise do nothing
                    if (target.href && !target.href.includes('javascript:') && target.href !== location.href) {
                        location.href = target.href;
                    }
                    updateCounter('popups', 'Blocked blank-target redirect');
                    return false;
                }
            }
            // Block clicks on full-screen transparent anchors
            if (target.tagName === 'A' && target.target === '_blank') {
                const href = (target.href || '').toLowerCase();
                const style = window.getComputedStyle(target);
                const isFullScreen = (parseInt(style.width) > window.innerWidth * 0.8 ||
                    parseInt(style.height) > window.innerHeight * 0.8 ||
                    style.position === 'fixed' || style.position === 'absolute');
                const isTransparent = (parseFloat(style.opacity) < 0.1 ||
                    style.background === 'transparent' ||
                    style.backgroundColor === 'transparent' ||
                    style.backgroundColor === 'rgba(0, 0, 0, 0)');
                if (isFullScreen || isTransparent || POPUP_DOMAINS.some(d => href.includes(d))) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    updateCounter('overlays', 'Blocked transparent click-hijack');
                    return false;
                }
            }
            // On EgyBest: block clicks on any overlay-type element
            if (isEgyBest && target.tagName === 'A') {
                const href = (target.href || '').toLowerCase();
                const currentDomain = location.hostname.replace('www.', '');
                if (href && !href.includes(currentDomain) && !href.startsWith('#') && !href.startsWith('javascript:')) {
                    // Check if this is a real navigation link (has visible text/image)
                    const hasContent = target.innerText.trim().length > 0 || target.querySelector('img');
                    const rect = target.getBoundingClientRect();
                    const isSmallOrHidden = rect.width < 5 || rect.height < 5;
                    if (!hasContent || isSmallOrHidden) {
                        e.preventDefault();
                        e.stopPropagation();
                        e.stopImmediatePropagation();
                        updateCounter('overlays', 'Blocked hidden overlay link');
                        return false;
                    }
                }
            }
        }, true); // capture phase — runs BEFORE the site's click handler
        // Conserative mouseup/mousedown/click blocker for asd.pics & video players
        if (location.hostname.includes('asd.pics') || isVideoPlayer) {
            const blockMouseEvents = (e) => {
                const target = e.target.closest('a') || e.target;
                // If it's a real navigation link inside a player list, let it go
                if (target.tagName === 'A' && target.innerText.length > 5 && !target.target) {
                    return;
                }
                // Only block if it looks like a popup/advert snippet
                if (target.tagName === 'A' && (target.target === '_blank' || (target.href || '').includes('javascript:') || !target.href || target.href === location.href)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return false;
                }
            };
            // Use document (not document.body) since body may not exist at document_start
            document.addEventListener('click', blockMouseEvents, true);
        }
    }
    // ═══════════════════════════════════════════════════════
    // AD SHIELD: First-Click Interceptor for Video Players
    // ═══════════════════════════════════════════════════════
    function injectAdShield() {
        // DISABLED: The Ad Shield was creating a fullscreen transparent overlay
        // that blocked video controls and caused black screen on fullscreen.
        // Popup blocking is now handled by main_world.js in the page's main context.
        return;
    }
    // ═══════════════════════════════════════════════════════
    // EGYBEST & ARABSEED: Remove transparent overlays & ad links
    // ═══════════════════════════════════════════════════════
    function handleEgyBestAds() {
        // Failsafe: never touch the player in fullscreen
        if (document.fullscreenElement || document.webkitFullscreenElement)
            return;
        // Helper to prevent hiding the actual video player — defined FIRST to avoid hoisting issues
        function isSafeVideoContainer(el) {
            if (!el)
                return false;
            if (el.tagName === 'VIDEO' || el.querySelector('video'))
                return true;
            if (el.tagName === 'BODY' || el.tagName === 'HTML')
                return true;
            const idClass = (el.id + ' ' + (typeof el.className === 'string' ? el.className : '')).toLowerCase();
            // Keywords that strongly suggest this is a player or its controls
            const playerKeywords = ['player', 'video', 'vjs-', 'plyr', 'art-', 'jw-', 'control', 'fullscreen', 'volume', 'progress', 'play', 'pause', 'seek', 'server-list'];
            if (playerKeywords.some(kw => idClass.includes(kw)))
                return true;
            // Check parents for player classes
            if (el.closest('.vjs-tech') || el.closest('.plyr') || el.closest('.artplayer') || el.closest('.jwplayer') || el.closest('.video-player') || el.closest('[class*="player"]') || el.closest('[id*="player"]'))
                return true;
            const iframes = el.querySelectorAll('iframe');
            for (let i = 0; i < iframes.length; i++) {
                const src = (iframes[i].src || '').toLowerCase();
                if (src && (src.includes('vidplay') || src.includes('vidstream') || src.includes('embed') || src.includes('player') || src.includes('m-robot'))) {
                    return true;
                }
            }
            return false;
        }
        // 0. Aggressively strip target="_blank" from ALL links on asd.pics
        if (location.hostname.includes('asd.pics') || isVideoPlayer) {
            document.querySelectorAll('a[target="_blank"]').forEach((a) => {
                a.removeAttribute('target');
                // If it's a dummy link, kill it completely
                if (!a.href || a.href.includes('javascript:') || a.href === location.href) {
                    a.style.setProperty('display', 'none', 'important');
                    a.style.setProperty('pointer-events', 'none', 'important');
                }
            });
        }
        // 1. Remove transparent full-screen anchor overlays
        document.querySelectorAll('body > a[target="_blank"]').forEach((el) => {
            const href = (el.href || '').toLowerCase();
            const currentDomain = location.hostname.replace('www.', '');
            if (!href.includes(currentDomain) && !isSafeVideoContainer(el)) {
                el.style.setProperty('display', 'none', 'important');
                el.style.setProperty('pointer-events', 'none', 'important');
                el.style.setProperty('width', '0', 'important');
                el.style.setProperty('height', '0', 'important');
                el.style.setProperty('position', 'absolute', 'important');
                el.style.setProperty('left', '-9999px', 'important');
                updateCounter('overlays', 'Removed fullscreen ad overlay');
            }
        });
        // 2. Remove all fixed/absolute overlays (click-hijackers & empty ad containers)
        document.querySelectorAll('a, div, span').forEach((el) => {
            const style = window.getComputedStyle(el);
            const isFixedOrAbsolute = style.position === 'fixed' || style.position === 'absolute';
            const zIdx = parseInt(style.zIndex);
            if (isFixedOrAbsolute) {
                const isHighZIndex = zIdx > 9000 || style.zIndex === 'auto';
                const isTransparent = parseFloat(style.opacity) < 0.1 || style.visibility === 'hidden' || style.backgroundColor === 'rgba(0, 0, 0, 0)' || style.background === 'transparent' || style.backgroundColor.includes('rgba') && parseFloat(style.backgroundColor.split(',')[3]) < 0.1;
                // Also check if it's completely empty or just contains an iframe that failed to load
                const isEmptyOrIframe = (el.innerText || '').trim().length < 50 && (el.children.length === 0 || el.querySelector('iframe'));
                if ((isTransparent || isEmptyOrIframe) && isHighZIndex) {
                    const rect = el.getBoundingClientRect();
                    const coversScreen = rect.width > window.innerWidth * 0.4 && rect.height > window.innerHeight * 0.4;
                    const isVideoOverlay = isVideoPlayer && rect.width > 300 && rect.height > 200;
                    if ((coversScreen || isVideoOverlay) && !isSafeVideoContainer(el)) {
                        stealthCollapse(el);
                        updateCounter('overlays', 'Removed large overlay/hijacker');
                    }
                }
            }
        });
        // 3. Collapse EgyBest ad containers
        const egySelector = EGYBEST_AD_SELECTORS.join(',');
        document.querySelectorAll(egySelector).forEach(stealthCollapse);
        // 4. Kill any high z-index overlays that don't contain site content or contain iframes
        document.querySelectorAll('div, section').forEach((el) => {
            if (isSafeVideoContainer(el))
                return; // CRITICAL: Spare the video player
            const style = window.getComputedStyle(el);
            const zIdx = parseInt(style.zIndex);
            // Look for the specific Endfield full-screen ad container
            if (style.position === 'fixed' &&
                zIdx > 9999 &&
                (el.style.width === '100%' || style.width === window.innerWidth + 'px' || parseFloat(style.width) > window.innerWidth * 0.8) &&
                (el.style.height === '100%' || style.height === window.innerHeight + 'px' || parseFloat(style.height) > window.innerHeight * 0.8)) {
                // If it contains an iframe (like the Endfield ad), or is effectively empty, nuke it
                if (el.querySelector('iframe') || (el.innerText || '').trim().length < 10) {
                    el.style.setProperty('display', 'none', 'important');
                    el.style.setProperty('pointer-events', 'none', 'important');
                    updateCounter('ads', 'Removed fullscreen ad container');
                    return;
                }
            }
            if ((style.position === 'fixed' || style.position === 'absolute') &&
                zIdx > 999 &&
                el.children.length < 3) {
                const text = (el.innerText || '').trim();
                const hasDarkBg = style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent';
                if (text.length < 30) {
                    stealthCollapse(el);
                    updateCounter('ads', 'Removed high z-index ad element');
                }
            }
        });
        // 5. Remove ad iframes with unknown sources (including about:blank iframes used for injected ads)
        document.querySelectorAll('iframe').forEach((el) => {
            const src = (el.src || '').toLowerCase();
            const currentDomain = location.hostname.replace('www.', '');
            // Block Endfield/Gryphline specific ad iframes (which often use data URIs or empty src with injected content)
            if (!src || src === 'about:blank' || src.startsWith('data:')) {
                // Check if parent looks like a full-screen overlay
                let parent = el.parentElement;
                if (parent) {
                    const pStyle = window.getComputedStyle(parent);
                    if (pStyle.position === 'fixed' && parseInt(pStyle.zIndex) > 1000) {
                        stealthCollapse(parent); // Collapse the whole container
                        return;
                    }
                }
            }
            if (src && !src.includes(currentDomain) && !src.includes('vidstream') && !src.includes('embed') && !src.includes('vidplay') && !src.includes('player')) {
                if (POPUP_DOMAINS.some(d => src.includes(d))) {
                    stealthCollapse(el);
                }
                else {
                    // Aggressive fallback: if it's a huge iframe from a 3rd party, it's an ad
                    const rect = el.getBoundingClientRect();
                    const isProbablyPlayer = src.includes('vid') || src.includes('stream') || src.includes('play') || src.includes('embed');
                    if (rect.width > window.innerWidth * 0.5 && rect.height > window.innerHeight * 0.5 && !isProbablyPlayer) {
                        stealthCollapse(el);
                    }
                }
            }
        });
    }
    // ═══════════════════════════════════════════════════════
    // STEALTH COLLAPSE — never use display:none
    // ═══════════════════════════════════════════════════════
    function isBaitElement(el) {
        const id = (el.id || '').toLowerCase();
        const cls = (el.className || '').toString().toLowerCase();
        return BAIT_INDICATORS.some(b => id.includes(b) || cls.includes(b));
    }
    function stealthCollapse(el) {
        if (!el || el.dataset.ssProcessed)
            return;
        // NEVER touch bait elements
        if (isBaitElement(el))
            return;
        el.dataset.ssProcessed = 'true';
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('height', '0', 'important');
        el.style.setProperty('max-height', '0', 'important');
        el.style.setProperty('overflow', 'hidden', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
        el.style.setProperty('opacity', '0', 'important');
        el.style.setProperty('margin', '0', 'important');
        el.style.setProperty('padding', '0', 'important');
        updateCounter('ads', 'Collapsed ad element');
    }
    // ═══════════════════════════════════════════════════════
    // SCAN & COLLAPSE EXISTING ADS
    // ═══════════════════════════════════════════════════════
    function scanAndCollapse() {
        // CRITICAL: Stop all aggressive DOM manipulation if the user is watching in fullscreen.
        // This prevents hiding the video player's own wrapper and UI controls.
        if (document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement) {
            return;
        }
        const selector = AD_SELECTORS.join(',');
        document.querySelectorAll(selector).forEach(stealthCollapse);
    }
    // ═══════════════════════════════════════════════════════
    // MUTATION OBSERVER — catch dynamically inserted ads
    // ═══════════════════════════════════════════════════════
    let observerTimer = null;
    function startObserver() {
        const observer = new MutationObserver((mutations) => {
            let needsScan = false;
            for (const mutation of mutations) {
                for (let i = 0; i < mutation.addedNodes.length; i++) {
                    const node = mutation.addedNodes[i];
                    if (node.nodeType === Node.ELEMENT_NODE) {
                        needsScan = true;
                        break;
                    }
                }
                if (needsScan)
                    break;
            }
            if (needsScan) {
                if (observerTimer)
                    clearTimeout(observerTimer);
                observerTimer = setTimeout(() => {
                    scanAndCollapse();
                    neutralizeAntiAdblock();
                    if (isYouTube)
                        handleYouTubeAds();
                    if (isEgyBest || location.hostname.includes('asd.pics'))
                        handleEgyBestAds();
                }, 50); // Aggressive 50ms debounce for near-instant removal
            }
        });
        observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
        });
    }
    // ═══════════════════════════════════════════════════════
    // ANTI-ADBLOCK POPUP NEUTRALIZER
    // ═══════════════════════════════════════════════════════
    function neutralizeAntiAdblock() {
        // Method 1: Target known selectors
        const selector = ANTI_ADBLOCK_SELECTORS.join(',');
        document.querySelectorAll(selector).forEach((el) => {
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('visibility', 'hidden', 'important');
            el.style.setProperty('opacity', '0', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
            el.style.setProperty('position', 'fixed', 'important');
            el.style.setProperty('left', '-9999px', 'important');
        });
        // Method 2: Find overlays with adblock/scam-related text
        const SCAM_KEYWORDS = [
            'mcafee', 'quick scan', 'total protection', 'virus detected',
            'system infected', 'renew subscription', 'win32', 'trojan',
            'your pc is infected'
        ];
        document.querySelectorAll('div, section, aside, dialog, iframe').forEach((el) => {
            const text = (el.innerText || '').toLowerCase();
            const style = window.getComputedStyle(el);
            const zIndex = parseInt(style.zIndex) || 0;
            const isOverlay = style.position === 'fixed' || style.position === 'absolute';
            const isSusOverlay = isOverlay && (zIndex > 999 || style.width === '100vw' || style.height === '100vh');
            // 2a. Neutralize Anti-Adblock
            if (isSusOverlay && ANTI_ADBLOCK_KEYWORDS.some(kw => text.includes(kw))) {
                el.style.setProperty('display', 'none', 'important');
                el.style.setProperty('pointer-events', 'none', 'important');
            }
            // 2b. Neutralize Fake AV Scanners (McAfee, Norton, etc.)
            if (isSusOverlay && SCAM_KEYWORDS.some(kw => text.includes(kw))) {
                el.style.setProperty('display', 'none', 'important');
                el.style.setProperty('visibility', 'hidden', 'important');
                el.style.setProperty('opacity', '0', 'important');
                el.style.setProperty('pointer-events', 'none', 'important');
                el.innerHTML = ''; // Nuke contents
                updateCounter('overlays', 'Removed fake AV scanner scam');
            }
            // 2c. Generic massive iframe or maximum z-index iframe killer (AdZilla style)
            if (el.tagName === 'IFRAME' && isOverlay) {
                const rect = el.getBoundingClientRect();
                const isMassive = rect.width > window.innerWidth * 0.5 && rect.height > window.innerHeight * 0.5;
                const isMaxZIndex = zIndex > 2000000000; // e.g. 2147483647
                if (isMassive || isMaxZIndex) {
                    let src = (el.src || '').toLowerCase();
                    // Nuke if it's a blank/data frame, cross-origin, or has a suspicious ID
                    if (src.includes('about:blank') || src.includes('data:') || el.id.includes('container-') || document.domain !== new URL(el.src || location.href).hostname) {
                        el.style.setProperty('display', 'none', 'important');
                        el.style.setProperty('pointer-events', 'none', 'important');
                        updateCounter('ads', 'Killed suspicious ad iframe');
                    }
                }
            }
        });
        // Method 3: Restore body scroll if it was locked
        if (document.body) {
            const bodyStyle = window.getComputedStyle(document.body);
            if (bodyStyle.overflow === 'hidden' || bodyStyle.overflowY === 'hidden') {
                const hasOverlay = document.querySelector(selector);
                if (hasOverlay) {
                    document.body.style.setProperty('overflow', 'auto', 'important');
                    document.documentElement.style.setProperty('overflow', 'auto', 'important');
                }
            }
        }
        // Method 4: Force-play paused videos (Specific to MBC Shahid and similar strict sites)
        if (location.hostname.includes('shahid.mbc.net')) {
            const video = document.querySelector('video');
            if (video && video.paused) {
                // Only try to play if we just destroyed the overlay
                const hasOverlay = document.body.innerText.toLowerCase().includes('disable your ads blocker');
                if (!hasOverlay) {
                    video.play().catch(() => { });
                }
            }
        }
    }
    // ═══════════════════════════════════════════════════════
    // YOUTUBE-SPECIFIC AD HANDLING
    // ═══════════════════════════════════════════════════════
    function handleYouTubeAds() {
        if (!isYouTube || document.fullscreenElement || document.webkitFullscreenElement)
            return;
        // 1. YouTube Anti-Adblock Popup Neutralizer
        const ytAntiAdblock = document.querySelector('ytd-enforcement-message-view-model, tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)');
        if (ytAntiAdblock) {
            ytAntiAdblock.style.setProperty('display', 'none', 'important');
            ytAntiAdblock.remove(); // Nuke it
            // Unpause the video that was paused by the anti-adblock
            const video = document.querySelector('video');
            if (video && video.paused) {
                video.play().catch(() => { });
            }
            // Close the backdrop overlay
            const backdrop = document.querySelector('tp-yt-iron-overlay-backdrop');
            if (backdrop)
                backdrop.remove();
        }
        // 2. Click "Skip Ad" button
        const skipButtons = document.querySelectorAll('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, button[class*="skip"], .ytp-ad-text.ytp-ad-skip-button-text');
        skipButtons.forEach((btn) => {
            if (btn.offsetParent !== null || window.getComputedStyle(btn).display !== 'none') {
                btn.click();
            }
        });
        // 3. Fast-forward video ads silently
        const video = document.querySelector('video.html5-main-video, video');
        if (video) {
            const adOverlay = document.querySelector('.ad-showing, .ytp-ad-player-overlay, .ytp-ad-player-overlay-instream-info');
            if (adOverlay) {
                if (!video.muted) {
                    video.muted = true; // Mute ad immediately
                }
                video.playbackRate = 16;
                if (isFinite(video.duration) && video.duration > 0) {
                    video.currentTime = video.duration - 0.1; // Safely jump to end without triggering NaN errors
                }
            }
        }
        // 4. Hide banner ads on YouTube
        const ytAdSelectors = [
            'ytd-banner-promo-renderer',
            'ytd-statement-banner-renderer',
            'ytd-in-feed-ad-layout-renderer',
            'ytd-ad-slot-renderer',
            'ytd-display-ad-renderer',
            'ytd-promoted-sparkles-web-renderer',
            'ytd-player-legacy-desktop-watch-ads-renderer',
            '#player-ads',
            '#masthead-ad',
            'div[id="banner-shape"]',
        ];
        document.querySelectorAll(ytAdSelectors.join(',')).forEach(stealthCollapse);
    }
    // ═══════════════════════════════════════════════════════
    // SHAHID-SPECIFIC AD HANDLING
    // ═══════════════════════════════════════════════════════
    function handleShahidAds() {
        if (!isShahid || document.fullscreenElement || document.webkitFullscreenElement)
            return;
        // 1. Destroy the "Ad Blocker Detect" modal/overlay
        document.querySelectorAll('div, section').forEach((el) => {
            const text = (el.innerText || '').toLowerCase();
            if (text.includes('disable') && text.includes('ads blocker')) {
                el.style.setProperty('display', 'none', 'important');
                el.remove();
            }
        });
        // 2. Clear Shahid-specific tracking elements from DOM
        document.querySelectorAll('img[src*="trackier"], img[src*="appsflyer"], img[src*="twitter.com/1/i/adsct"]').forEach(img => {
            img.remove();
        });
        // 3. Ensure video is playing
        const video = document.querySelector('video');
        if (video && video.paused) {
            const bodyText = document.body.innerText.toLowerCase();
            if (!bodyText.includes('disable your ads blocker')) {
                video.play().catch(() => { });
            }
        }
    }
    // ═══════════════════════════════════════════════════════
    // BLOCKED ADS COUNTER (communicate with popup)
    // ═══════════════════════════════════════════════════════
    let blockedCount = 0;
    /**
     * Enhanced counter — tracks total, today, session, per-category, per-site, and activity log
     * @param {string} category - 'ads' | 'trackers' | 'popups' | 'overlays' (default: 'ads')
     * @param {string} detail   - Human-readable description for the activity log
     */
    function updateCounter(category, detail) {
        blockedCount++;
        const cat = category || 'ads';
        const logText = detail || `Blocked ${cat} element`;
        try {
            chrome.storage.local.get([
                'totalBlocked', 'todayBlocked', 'todayDate', 'sessionBlocked',
                'categories', 'siteStats', 'activityLog'
            ], (result) => {
                const today = new Date().toDateString();
                const total = (result.totalBlocked || 0) + 1;
                const todayCount = (result.todayDate === today) ? (result.todayBlocked || 0) + 1 : 1;
                const sessionCount = (result.sessionBlocked || 0) + 1;
                // Category breakdown
                const cats = result.categories || { ads: 0, trackers: 0, popups: 0, overlays: 0 };
                cats[cat] = (cats[cat] || 0) + 1;
                // Per-site stats
                const siteStats = result.siteStats || {};
                const hostname = location.hostname;
                if (!siteStats[hostname])
                    siteStats[hostname] = { blocked: 0, requests: 0 };
                siteStats[hostname].blocked++;
                // Note: 'requests' tracks actual network requests, not blocking events
                // Activity log (keep last 50 entries)
                const log = result.activityLog || [];
                log.push({ type: cat, text: logText, time: Date.now() });
                if (log.length > 50)
                    log.splice(0, log.length - 50);
                chrome.storage.local.set({
                    totalBlocked: total,
                    todayBlocked: todayCount,
                    todayDate: today,
                    sessionBlocked: sessionCount,
                    categories: cats,
                    siteStats: siteStats,
                    activityLog: log
                });
            });
        }
        catch (e) {
            // storage may not be available in all frames
        }
    }
    // ═══════════════════════════════════════════════════════
    // BAIT ELEMENT SPOOFING
    // Fake the dimensions so anti-adblock scripts think ads loaded
    // ═══════════════════════════════════════════════════════
    function spoofBaitElements() {
        // Optimized: only select elements that could potentially be bait (by id/class pattern)
        // Avoids iterating ALL elements on the page (costly on YouTube with thousands of nodes)
        const candidateSelector = [
            '[id*="banner"]', '[class*="banner"]',
            '[id*="adbox"]', '[class*="adbox"]',
            '[id*="ad-test"]', '[class*="ad-test"]',
            '[id*="adsbox"]', '[class*="adsbox"]',
            '[id*="AdBlock"]', '[class*="AdBlock"]',
            '[id*="blockadblock"]', '[class*="blockadblock"]',
        ].join(',');
        document.querySelectorAll(candidateSelector).forEach((el) => {
            if (isBaitElement(el)) {
                el.style.setProperty('display', 'block', 'important');
                el.style.setProperty('visibility', 'visible', 'important');
                el.style.setProperty('height', '1px', 'important');
                el.style.setProperty('width', '1px', 'important');
                el.style.setProperty('position', 'absolute', 'important');
                el.style.setProperty('left', '-1px', 'important');
                el.style.setProperty('top', '-1px', 'important');
                el.style.setProperty('opacity', '0.01', 'important');
                el.style.setProperty('pointer-events', 'none', 'important');
                el.style.setProperty('overflow', 'hidden', 'important');
            }
        });
    }
    // ═══════════════════════════════════════════════════════
    // SITE-SPECIFIC: DISABLE SCROLL LOCK & BACKDROP
    // ═══════════════════════════════════════════════════════
    function removeBackdrops() {
        document.querySelectorAll('.modal-backdrop, .overlay-backdrop, [class*="backdrop"]').forEach((el) => {
            const text = (el.innerText || '').toLowerCase();
            if (text.length < 10 ||
                ANTI_ADBLOCK_KEYWORDS.some(kw => text.includes(kw))) {
                el.style.setProperty('display', 'none', 'important');
            }
        });
    }
    // ═══════════════════════════════════════════════════════
    // TURBO MODE: Data Prioritization Hints
    // ═══════════════════════════════════════════════════════
    function applyDataPrioritization() {
        const hints = [
            'https://googlevideo.com',
            'https://www.youtube.com',
            'https://shahid.mbc.net',
            'https://egybest.to',
            'https://asd.pics'
        ];
        hints.forEach(url => {
            const pc = document.createElement('link');
            pc.rel = 'preconnect';
            pc.href = url;
            document.head.appendChild(pc);
            const dns = document.createElement('link');
            dns.rel = 'dns-prefetch';
            dns.href = url;
            document.head.appendChild(dns);
        });
    }
    // ═══════════════════════════════════════════════════════
    // CHECK IF EXTENSION IS ENABLED FOR THIS SITE
    // ═══════════════════════════════════════════════════════
    function checkEnabled(callback) {
        try {
            const hostname = location.hostname;
            chrome.storage.local.get(['disabledSites'], (result) => {
                const disabled = result.disabledSites || [];
                callback(!disabled.includes(hostname));
            });
        }
        catch (e) {
            callback(true); // default: enabled
        }
    }
    // ═══════════════════════════════════════════════════════
    // INIT
    // ═══════════════════════════════════════════════════════
    // Install popup blocker IMMEDIATELY (before DOM is ready)
    installPopupBlocker();
    function init() {
        checkEnabled((enabled) => {
            if (!enabled)
                return;
            // Inject the Ad Shield for video players
            injectAdShield();
            // Initial scan
            scanAndCollapse();
            neutralizeAntiAdblock();
            spoofBaitElements();
            removeBackdrops();
            if (isYouTube) {
                handleYouTubeAds();
                setInterval(handleYouTubeAds, 2500); // Slowed down from 1000
            }
            if (isShahid) {
                handleShahidAds();
                setInterval(handleShahidAds, 2500); // Slowed down from 1000
            }
            if (isEgyBest || location.hostname.includes('asd.pics')) {
                handleEgyBestAds();
                // EgyBest and ArabSeed inject ads dynamically, poll aggressively
                setInterval(handleEgyBestAds, 1500); // Slowed down from 500
            }
            // Watch for new elements
            startObserver();
            // Turbo Mode Signal (for main_world.ts)
            chrome.storage.local.get(['turboMode'], (result) => {
                if (result.turboMode) {
                    document.documentElement.setAttribute('data-ss-turbo', 'true');
                    applyDataPrioritization();
                }
            });
            // Periodic sweep (catch anything the observer missed)
            setInterval(() => {
                scanAndCollapse();
                neutralizeAntiAdblock();
                spoofBaitElements();
                removeBackdrops();
            }, 6000); // Slowed down from 3000
        });
    }
    // Run as early as possible
    if (document.documentElement) {
        init();
    }
    else {
        document.addEventListener('DOMContentLoaded', init);
    }
})();
