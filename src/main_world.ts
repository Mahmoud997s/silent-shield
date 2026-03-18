/**
 * Silent Shield — Main World Script
 * 
 * Runs in the MAIN world (not isolated), so it has direct access
 * to the page's JavaScript objects. Bypasses CSP restrictions.
 * 
 * Purpose: Block popups, mock trackers, fake network responses, silence console.
 */

(function() {
    'use strict';

    var hostname = location.hostname.toLowerCase();
    var isArabSeed = hostname.indexOf('asd.pics') !== -1;
    var isEgyBest = hostname.indexOf('egybest') !== -1;
    var isShahid = hostname.indexOf('shahid.mbc.net') !== -1;
    var isStreaming = isArabSeed || isEgyBest;

    // ═══════════════════════════════════════════════════════
    // 1. NUCLEAR POPUP BLOCKER for streaming sites (asd.pics, egybest, etc)
    // ═══════════════════════════════════════════════════════

    if (isStreaming) {
        // A. Neuter window.open completely
        // Streaming sites almost never legitimately need window.open. It's used 99% for popunders.
        window.open = function(url?: string | URL, target?: string, features?: string) {
            console.log('[Silent Shield] Blocked window.open:', url);
            return { close: function(){}, focus: function(){}, closed: false } as any;
        };

        // B. Intercept dynamic <a> tags (Click Hijacking)
        var _realCreate = document.createElement.bind(document);
        document.createElement = function<K extends keyof HTMLElementTagNameMap>(tagName: K, options?: ElementCreationOptions): HTMLElementTagNameMap[K] {
            var el = _realCreate(tagName, options) as HTMLElementTagNameMap[K];
            
            if (tagName.toLowerCase() === 'a') {
                // Intercept clicks on dynamically created anchor tags
                el.addEventListener('click', function(this: HTMLAnchorElement, e: Event) {
                    var href = this.href || '';
                    var target = this.target || '';
                    
                    var isExternal = href && href.indexOf(hostname) === -1 && href.indexOf('/') !== 0 && !href.startsWith('javascript:');
                    
                    // If the click is NOT triggered by a real human (e.isTrusted is false)
                    // OR if it's pointing to an external domain with target=_blank
                    if (!e.isTrusted || (target === '_blank' && isExternal)) {
                        e.preventDefault();
                        e.stopPropagation();
                        console.log('[Silent Shield] Blocked hijacked click on dynamic <a> to:', href);
                    }
                }, true);
                
                // Also override the .click() method itself just in case
                var _origClick = el.click;
                el.click = function(this: HTMLAnchorElement) {
                    var href = (this.href || '').toLowerCase();
                    var isExternal = href && href.indexOf(hostname) === -1 && href.indexOf('/') !== 0 && !href.startsWith('javascript:');
                    if (isExternal) {
                        console.log('[Silent Shield] Blocked dynamic .click() to', href);
                        return; // do nothing
                    }
                    return _origClick.apply(this, arguments as any);
                };
            }
            return el;
        } as typeof document.createElement;

        // C. Kill existing target="_blank" links pointing to external domains
        function killBlankTargets() {
            var links = document.querySelectorAll('a[target="_blank"]');
            for (var i = 0; i < links.length; i++) {
                var link = links[i] as HTMLAnchorElement;
                if (link.dataset.ssProcessed) continue;
                
                var href = (link.href || '').toLowerCase();
                var isExternal = href && href.indexOf(hostname) === -1 && href.indexOf('/') !== 0 && !href.startsWith('javascript:');
                
                if (isExternal) {
                    link.dataset.ssProcessed = 'true';
                    link.removeAttribute('target');
                    link.addEventListener('click', function(e) {
                        e.preventDefault();
                        e.stopPropagation();
                        console.log('[Silent Shield] Blocked click on external link (ad banner)');
                    }, true);
                }
            }
        }
        if (document.readyState !== 'loading') killBlankTargets();
        document.addEventListener('DOMContentLoaded', killBlankTargets);
        setInterval(killBlankTargets, 2000);
    }

    // ═══════════════════════════════════════════════════════
    // 1b. IFRAME CLICK PROTECTION
    // Prevents ad iframes from hijacking clicks or navigating the parent
    // ═══════════════════════════════════════════════════════

    if (isStreaming) {
        // A. If THIS script is running inside an iframe, lock down outbound navigation
        if (window.self !== window.top) {
            // Prevent the iframe from navigating the parent page via top.location
            try {
                Object.defineProperty(window, 'top', {
                    get: function() { return window.self; }
                });
            } catch(e) {}
        }

        // B. If we are the TOP frame: watch for injected ad iframes and nuke them
        if (window.self === window.top) {
            function nukeAdIframes() {
                var frames = document.querySelectorAll('iframe');
                for (var i = 0; i < frames.length; i++) {
                    var f = frames[i] as HTMLIFrameElement;
                    if ((f as any).dataset.ssChecked) continue;
                    (f as any).dataset.ssChecked = 'true';

                    var src = (f.src || '').toLowerCase();
                    var currentDomain = location.hostname;

                    // Skip legitimate player iframes
                    var isPlayer = src.includes('embed') || src.includes('player') ||
                                   src.includes('vid') || src.includes('stream') ||
                                   src.includes('m-robot') || src === '' || src === 'about:blank';
                    if (isPlayer) continue;

                    var isExternalAd = src && src.indexOf(currentDomain) === -1;
                    if (isExternalAd) {
                        var rect = f.getBoundingClientRect();
                        var style = window.getComputedStyle(f);
                        var isBig = rect.width > window.innerWidth * 0.3 && rect.height > 50;
                        var isFixed = style.position === 'fixed' || style.position === 'absolute';
                        var isHidden = parseFloat(style.opacity) < 0.1 || style.visibility === 'hidden';

                        if (isBig || isFixed || isHidden) {
                            f.style.setProperty('display', 'none', 'important');
                            f.style.setProperty('pointer-events', 'none', 'important');
                            f.removeAttribute('src');
                            console.log('[Silent Shield] Nuked ad iframe:', src.substring(0, 60));
                        }
                    }
                }
            }
            if (document.readyState !== 'loading') nukeAdIframes();
            document.addEventListener('DOMContentLoaded', nukeAdIframes);
            setInterval(nukeAdIframes, 1500);
        }
    }

    // ═══════════════════════════════════════════════════════
    // 1c. NUCLEAR EVENT LISTENER PROXY (Inspired by uBlock Origin)
    // Intercepts and blocks hidden click trackers and popunder registrations
    // ═══════════════════════════════════════════════════════

    if (isStreaming) {
        var _origAddEventListener = EventTarget.prototype.addEventListener;
        
        // Proxy the addEventListener to catch ad-scripts trying to bind clicks
        EventTarget.prototype.addEventListener = function(type, listener, options) {
            var eventType = (type || '').toLowerCase();
            if (eventType === 'click' || eventType === 'mousedown' || eventType === 'pointerdown' || eventType === 'mouseup') {
                var listenerStr = '';
                try {
                    // Extract the text of the callback function
                    listenerStr = listener ? listener.toString().toLowerCase() : '';
                } catch(e) {}
                
                // If the callback contains typical popunder/ad instructions, drop it.
                var isAdListener = listenerStr.indexOf('window.open') !== -1 || 
                                   listenerStr.indexOf('popunder') !== -1 ||
                                   listenerStr.indexOf('adblock') !== -1 ||
                                   listenerStr.indexOf('onclick') !== -1;
                
                // If attaching to an external dynamic anchor tag, drop it.
                var isExternalAnchor = false;
                if (this instanceof HTMLAnchorElement) {
                    var href = (this.href || '').toLowerCase();
                    isExternalAnchor = href.length > 0 && href.indexOf(hostname) === -1 && href.indexOf('/') !== 0 && !href.startsWith('javascript:');
                }

                if (isAdListener || isExternalAnchor) {
                    console.log('[Silent Shield] Prevented ad-related addEventListener:', eventType, isExternalAnchor ? 'on External Anchor' : 'matched Ad Pattern');
                    return; // Silently drop the listener registration
                }
            }
            return _origAddEventListener.call(this, type, listener, options);
        };
        
        // Protect our override from being undone (Sealing it)
        try {
            Object.defineProperty(EventTarget.prototype, 'addEventListener', {
                configurable: false,
                writable: false
            });
        } catch(e) {}
    }

    // ═══════════════════════════════════════════════════════
    // 2. Mock tracker objects (Shahid-specific)
    // ═══════════════════════════════════════════════════════

    if (isShahid) {
        var noop = function() {};
        var mockTrackers: Record<string, any> = {
            'clevertap': { event: {push: noop}, profile: {push: noop}, onUserLogin: {push: noop}, notifications: {push: noop}, privacy: {push: noop} },
            'fbq': noop,
            'ttq': { track: noop, page: noop, load: noop },
            'dataLayer': (window as any).dataLayer || [],
            'gtag': noop
        };

        // Seal the trackers inspired by uBlock's set-constant.js
        for (var key in mockTrackers) {
            (function(k, val) {
                try {
                    Object.defineProperty(window, k, {
                        get: function() { return val; },
                        set: function(newVal) { 
                            console.log('[Silent Shield] Prevented overwrite of sealed tracker:', k); 
                        },
                        configurable: false
                    });
                } catch(e) {}
            })(key, mockTrackers[key]);
        }
    }

    // ═══════════════════════════════════════════════════════
    // 3. NUCLEAR FETCH & XHR INTERCEPTOR
    // Handles both Ad-Blocking and Turbo Mode (Bandwidth Priority)
    // ═══════════════════════════════════════════════════════
    
    var adKeywords = [
        'clevertap', 'appsflyer', 'trackier', 'fcm', 'imasdk', 
        'doubleclick', 'pagead', 'googlesyndication', 'securepubads', 
        'proxy/v1/log', 'googletagmanager', 'moatads', 'scorecardresearch'
    ];

    var originalFetch = window.fetch;
    window.fetch = function(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        var url = '';
        if (typeof input === 'string') url = input;
        else if (input && 'url' in input) url = (input as Request).url;
        else if (input instanceof URL) url = input.toString();

        var urlLower = url.toLowerCase();

        // A. AD BLOCKING (Priority 1)
        if (url && adKeywords.some(function(kw) { return urlLower.indexOf(kw) !== -1; })) {
            return Promise.resolve(new Response('{}', { status: 200, statusText: 'OK', headers: { 'Content-Type': 'application/json' } }));
        }

        // B. TURBO MODE (Priority 2)
        var isTurbo = document.documentElement.getAttribute('data-ss-turbo') === 'true';
        if (isTurbo) {
            // Media/Essential detection
            var isMedia = /\.(mp4|m4v|m3u8|ts|mpd|webm|googlevideo|shahid|egybest|asd\.pics|arabseed)/i.test(urlLower);
            var isEssential = urlLower.includes(location.hostname) || isMedia;

            if (!isEssential) {
                // Delay non-essential requests by 3 seconds
                return new Promise(function(resolve) {
                    setTimeout(function() {
                        resolve(originalFetch(input, init));
                    }, 3000);
                });
            }
        }

        return originalFetch(input, init);
    };

    var originalXHROpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method: string, url: string | URL, async?: boolean, username?: string | null, password?: string | null) {
        (this as any)._ssUrl = url;
        return originalXHROpen.apply(this, arguments as any);
    };

    var originalXHRSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function(body?: Document | XMLHttpRequestBodyInit | null) {
        var self = this as any;
        if (!self._ssUrl) return originalXHRSend.call(this, body);

        var urlStr = self._ssUrl.toString().toLowerCase();

        // A. AD BLOCKING
        if (adKeywords.some(function(kw) { return urlStr.indexOf(kw) !== -1; })) {
            Object.defineProperty(this, 'status', { writable: true, value: 200 });
            Object.defineProperty(this, 'readyState', { writable: true, value: 4 });
            Object.defineProperty(this, 'responseText', { writable: true, value: '{}' });
            setTimeout(function() {
                if (self.onreadystatechange) self.onreadystatechange(new Event('readystatechange'));
                if (self.onload) self.onload(new ProgressEvent('load'));
            }, 1);
            return;
        }

        // B. TURBO MODE (XHR Support)
        var isTurbo = document.documentElement.getAttribute('data-ss-turbo') === 'true';
        if (isTurbo) {
            var isMedia = /\.(mp4|m4v|m3u8|ts|mpd|webm|googlevideo|shahid|egybest|asd\.pics|arabseed)/i.test(urlStr);
            var isEssential = urlStr.includes(location.hostname) || isMedia;

            if (!isEssential) {
                setTimeout(function() {
                    originalXHRSend.call(self, body);
                }, 3000);
                return;
            }
        }

        return originalXHRSend.call(this, body);
    };

    // ═══════════════════════════════════════════════════════
    // 4. VIDEO BUFFERING BOOST
    // ═══════════════════════════════════════════════════════

    function applyTurboVideo() {
        var isTurbo = document.documentElement.getAttribute('data-ss-turbo') === 'true';
        if (!isTurbo) return;

        var videos = document.querySelectorAll('video');
        for (var i = 0; i < videos.length; i++) {
            var v = videos[i];
            if (v.preload !== 'auto') v.preload = 'auto';
            if (v.getAttribute('importance') !== 'high') v.setAttribute('importance', 'high');
        }
    }
    setInterval(applyTurboVideo, 1500);

    // ═══════════════════════════════════════════════════════
    // 5. Silence ALL tracker console noise
    // ═══════════════════════════════════════════════════════

    var trackerKeywords = ['CleverTap', 'clevertap', 'appsflyer', 'trackier', 'fcm', 'fbq', 'ttq', 'Null value for key'];
    var consoleMethods = ['log', 'info', 'debug', 'warn'] as const;
    
    consoleMethods.forEach(function(method) {
        var original = console[method];
        console[method] = function(...args: any[]) {
            try {
                var str = args.map(function(a) { return String(a); }).join(' ');
                if (trackerKeywords.some(function(kw) { return str.indexOf(kw) !== -1; })) return;
            } catch(e) {}
            original.apply(console, args);
        };
    });
})();
