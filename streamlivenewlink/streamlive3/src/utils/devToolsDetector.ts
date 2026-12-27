/**
 * Developer Tools Protection & Real-time Detector
 * - Automatically bypasses & disables detection on Smart TVs, Android TV, Fire TV, and Set-Top Boxes
 * - Blocks devtools keyboard shortcuts (F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+U, etc.) on desktop browsers
 * - Blocks context menu (Inspect Element) on desktop browsers
 * - Detects open Developer Tools accurately without false positives in iframe preview environments
 * - Pauses/stops video streaming while open, and resumes automatically when closed
 */

import { useState, useEffect } from 'react';

type DevToolsListener = (isOpen: boolean) => void;

let isDevToolsOpen = false;
const listeners = new Set<DevToolsListener>();

/**
 * Accurately detects iPhone, iPad, iPod (including iPadOS 13+ desktop Safari UA)
 * and third-party iOS browsers (Chrome/Firefox/Edge on iOS, which all use WebKit).
 */
export function isIOSDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod|crios|fxios|edgios|opios/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh with touch points > 1
  if (/macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;
  return false;
}

/**
 * Detects whether the current client is a mobile device or tablet
 * (iOS, iPhone, iPad, Android phone, Android tablet, touch screen devices)
 */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator === 'undefined') return false;
  if (isIOSDevice()) return true;

  const ua = (navigator.userAgent || '').toLowerCase();

  // 1. Mobile & tablet user agent strings
  const mobileRegex = /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile|tablet|silk|fennec|windows phone/i;
  if (mobileRegex.test(ua)) {
    return true;
  }

  // 2. UserAgentData check (Modern Chromium on Android / mobile)
  try {
    const navAny = navigator as any;
    if (navAny.userAgentData && typeof navAny.userAgentData.mobile === 'boolean') {
      if (navAny.userAgentData.mobile) return true;
    }
  } catch {}

  // 3. Touch device check (mobile phones, tablets, touch devices)
  try {
    const hasTouch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
    if (hasTouch) return true;
  } catch {}

  return false;
}

/**
 * Checks if the client is exempt from DevTools checks (Mobile, Tablet, Smart TV, Android TV)
 */
export function isExemptClient(): boolean {
  return isTvOrAndroidTv() || isMobileDevice();
}

/**
 * Detects whether the current client is running on a Smart TV, Android TV,
 * Fire TV, Set-top box, or TV browser environment.
 */
export function isTvOrAndroidTv(): boolean {
  if (typeof window === 'undefined') return false;

  // 1. Manual user override or URL param (?tv=1, ?mode=tv, ?device=tv)
  try {
    const manualFlag = localStorage.getItem('streamlive_device_is_tv');
    if (manualFlag === 'true') return true;
    if (manualFlag === 'false') return false;

    if (window.location && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tv') === '1' || params.get('device') === 'tv' || params.get('mode') === 'tv') {
        localStorage.setItem('streamlive_device_is_tv', 'true');
        return true;
      }
    }
  } catch {}

  if (typeof navigator === 'undefined') return false;

  const ua = (navigator.userAgent || '').toLowerCase();

  // 2. Android TV / Google TV / Fire TV / TV streaming devices
  const isAndroidOrGoogleTv =
    ua.includes('android tv') ||
    ua.includes('androidtv') ||
    ua.includes('googletv') ||
    ua.includes('google tv') ||
    ua.includes('google-tv') ||
    ua.includes('aft') || // Amazon Fire TV (AFTM, AFTT, AFTS, AFTB, AFTMM, etc.)
    ua.includes('firetv') ||
    ua.includes('fire tv') ||
    ua.includes('fire_tv') ||
    ua.includes('silk/') || // Amazon Silk browser on Fire TV / Fire Stick
    ua.includes('bravia') || // Sony Bravia Android TV
    ua.includes('sonydtv') ||
    ua.includes('mitv') || // Xiaomi Mi TV
    ua.includes('mi box') ||
    ua.includes('mibox') ||
    ua.includes('shield android tv') || // NVIDIA Shield TV
    ua.includes('crkey') || // Chromecast
    ua.includes('chromecast') ||
    ua.includes('nexus player') ||
    ua.includes('dtv') ||
    ua.includes('stb') ||
    ua.includes('settopbox');

  if (isAndroidOrGoogleTv) return true;

  // 3. Android without "mobile": Standard W3C/Chromium signature of Android TV / large screen TV
  if (ua.includes('android') && !ua.includes('mobile')) {
    return true;
  }

  // 4. Other Smart TV operating systems and TV-specialized browsers
  const isSmartTvPlatform =
    ua.includes('smarttv') ||
    ua.includes('smart-tv') ||
    ua.includes('smart_tv') ||
    ua.includes('smart tv') ||
    ua.includes('tizen') || // Samsung Smart TV
    ua.includes('web0s') || // LG WebOS
    ua.includes('webos') ||
    ua.includes('netcast') ||
    ua.includes('hbbtv') ||
    ua.includes('viera') || // Panasonic Viera
    ua.includes('appletv') || // Apple TV
    ua.includes('apple tv') ||
    ua.includes('roku') ||
    ua.includes('hisense') ||
    ua.includes('vidaa') ||
    ua.includes('opera tv') ||
    ua.includes('whaletv') ||
    ua.includes('puffin/') || // Puffin TV browser
    ua.includes('jiopages') || // Jio TV / JioPages TV mode
    ua.includes('tv safari') ||
    ua.includes('tv;') ||
    ua.includes('tv/') ||
    ua.includes(' tv ');

  if (isSmartTvPlatform) return true;

  // 5. UserAgentData check (Modern Chromium on TV)
  try {
    const navAny = navigator as any;
    if (navAny.userAgentData) {
      if (navAny.userAgentData.platform === 'Android' && navAny.userAgentData.mobile === false) {
        return true;
      }
    }
  } catch {}

  // 6. CSS TV media feature check
  try {
    if (
      window.matchMedia &&
      (window.matchMedia('(tv)').matches ||
       window.matchMedia('(display-mode: tv)').matches)
    ) {
      return true;
    }
  } catch {}

  return false;
}

/**
 * Manually toggle or whitelist TV mode so developer tools detection is permanently disabled
 */
export function setDeviceTvMode(isTv: boolean) {
  try {
    localStorage.setItem('streamlive_device_is_tv', isTv ? 'true' : 'false');
    if (isTv) {
      isDevToolsOpen = false;
      notifyListeners(false);
    }
  } catch {}
}

function notifyListeners(open: boolean) {
  if (isDevToolsOpen !== open) {
    isDevToolsOpen = open;
    listeners.forEach((listener) => {
      try {
        listener(open);
      } catch (err) {
        console.warn('Error in devtools listener:', err);
      }
    });
  }
}

// 1. Keyboard & Context Menu Blocker (Disabled completely on Mobile, Tablet, TV & Android TV)
export function setupDevToolsKeyBlocker(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (isExemptClient()) return () => {}; // Never block keys or gestures on mobile, tablet, or TV

  const handleKeyDown = (e: KeyboardEvent) => {
    if (isExemptClient()) return;

    const keyCode = e.keyCode || e.which;
    const isCtrlOrCmd = e.ctrlKey || e.metaKey;
    const key = (e.key || '').toLowerCase();

    // F12
    if (e.key === 'F12' || keyCode === 123) {
      e.preventDefault();
      e.stopPropagation();
      notifyListeners(true);
      return false;
    }

    // Ctrl+Shift+I (Inspect), Ctrl+Shift+J (Console), Ctrl+Shift+C (Inspect Element), Ctrl+Shift+K, Ctrl+Shift+L
    if (
      isCtrlOrCmd &&
      e.shiftKey &&
      (key === 'i' ||
        key === 'j' ||
        key === 'c' ||
        key === 'k' ||
        key === 'l' ||
        keyCode === 73 ||
        keyCode === 74 ||
        keyCode === 67 ||
        keyCode === 75 ||
        keyCode === 76)
    ) {
      e.preventDefault();
      e.stopPropagation();
      notifyListeners(true);
      return false;
    }

    // Cmd+Option+I / Cmd+Option+J / Cmd+Option+C (macOS)
    if (
      e.metaKey &&
      e.altKey &&
      (key === 'i' ||
        key === 'j' ||
        key === 'c' ||
        keyCode === 73 ||
        keyCode === 74 ||
        keyCode === 67)
    ) {
      e.preventDefault();
      e.stopPropagation();
      notifyListeners(true);
      return false;
    }

    // Ctrl+U / Cmd+U (View Source)
    if (isCtrlOrCmd && (key === 'u' || keyCode === 85)) {
      e.preventDefault();
      e.stopPropagation();
      notifyListeners(true);
      return false;
    }

    // Ctrl+S / Cmd+S (Save Page)
    if (isCtrlOrCmd && (key === 's' || keyCode === 83)) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
  };

  const handleContextMenu = (e: MouseEvent) => {
    if (isExemptClient()) return;
    e.preventDefault();
    e.stopPropagation();
    return false;
  };

  window.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
  document.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
  window.addEventListener('contextmenu', handleContextMenu, { capture: true, passive: false });
  document.addEventListener('contextmenu', handleContextMenu, { capture: true, passive: false });

  return () => {
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    document.removeEventListener('keydown', handleKeyDown, { capture: true });
    window.removeEventListener('contextmenu', handleContextMenu, { capture: true });
    document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
  };
}

// 2. Real-time Multi-Probe DevTools Detector
let detectorTimer: any = null;
let activeDetectors = 0;
let consecutiveDetections = 0;

export function forceCheckDevTools(): boolean {
  if (typeof window === 'undefined') return false;

  // On Mobile, Tablet, TV and Android TV, always report false to avoid false-positive blocking
  if (isExemptClient()) {
    consecutiveDetections = 0;
    notifyListeners(false);
    return false;
  }

  let detected = false;

  // Check 1: Top-level Window Dimension Delta (Docked DevTools on desktop only)
  // ONLY test if we are top-level desktop browser (not in preview iframe, not mobile/tablet)
  try {
    const isTopLevel = window.self === window.top;
    if (isTopLevel && !isMobileDevice()) {
      const widthDiff = window.outerWidth - window.innerWidth;
      const heightDiff = window.outerHeight - window.innerHeight;
      const threshold = 180;

      // Only evaluate if screen is typical desktop size and delta is significant
      if (
        (widthDiff > threshold || heightDiff > threshold) &&
        window.outerWidth > 640 &&
        window.outerHeight > 500 &&
        window.screen &&
        window.screen.width >= 1024
      ) {
        detected = true;
      }
    }
  } catch {}

  // Check 2: Timing-based debugger execution probe (Top-level Desktop only)
  try {
    const isTopLevel = window.self === window.top;
    if (isTopLevel && !isMobileDevice()) {
      const t0 = performance.now();
      const checkFn = new Function('debugger');
      checkFn();
      const t1 = performance.now();

      if (t1 - t0 > 100) {
        detected = true;
      }
    }
  } catch {}

  if (detected) {
    consecutiveDetections++;
    if (consecutiveDetections >= 2) {
      notifyListeners(true);
      return true;
    }
  } else {
    consecutiveDetections = 0;
    notifyListeners(false);
    return false;
  }

  return isDevToolsOpen;
}

export function startDevToolsDetector(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (isExemptClient()) return () => {}; // Never run detector on Mobile, Tablet, TV & Android TV

  activeDetectors++;
  // Run periodic detector loop
  if (!detectorTimer) {
    detectorTimer = setInterval(() => {
      forceCheckDevTools();
    }, 600);
  }

  const handleResize = () => {
    forceCheckDevTools();
  };
  window.addEventListener('resize', handleResize);

  return () => {
    window.removeEventListener('resize', handleResize);
    activeDetectors = Math.max(0, activeDetectors - 1);
    if (activeDetectors === 0 && detectorTimer) {
      clearInterval(detectorTimer);
      detectorTimer = null;
    }
  };
}

/**
 * Hook to consume real-time DevTools open status in React components
 */
export function useDevToolsDetector(): boolean {
  const [isOpen, setIsOpen] = useState<boolean>(() => {
    if (isExemptClient()) return false;
    return isDevToolsOpen;
  });

  useEffect(() => {
    // If on Mobile, Tablet, TV or Android TV, never listen or flag devtools
    if (isExemptClient()) {
      setIsOpen(prev => (prev ? false : prev));
      return;
    }

    const cleanupBlocker = setupDevToolsKeyBlocker();
    const cleanupDetector = startDevToolsDetector();

    const listener: DevToolsListener = (open) => {
      const next = isExemptClient() ? false : open;
      setIsOpen(prev => (prev === next ? prev : next));
    };

    listeners.add(listener);
    const initial = isExemptClient() ? false : isDevToolsOpen;
    setIsOpen(prev => (prev === initial ? prev : initial));

    return () => {
      listeners.delete(listener);
      cleanupBlocker();
      cleanupDetector();
    };
  }, []);

  return isExemptClient() ? false : isOpen;
}
