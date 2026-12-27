import { useCallback, useEffect, useRef, useState } from 'react';
import type { BallOutcomeType, MatchSnapshot } from '../types/match.ts';

const PREF_KEY = 'krikbuzz_wicket_alerts_enabled';

function readInitialPref(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useWicketAlerts(
  snapshot: MatchSnapshot | null,
  lastBallFlash: { id: string; outcome: BallOutcomeType } | null,
) {
  const supported =
    typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState<NotificationPermission>(
    supported ? Notification.permission : 'denied',
  );
  const [enabled, setEnabled] = useState<boolean>(
    () => supported && Notification.permission === 'granted' && readInitialPref(),
  );
  const [alertNotice, setAlertNotice] = useState<string | null>(null);
  const lastNotifiedBallIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!supported) return;
    setPermission(Notification.permission);
  }, [supported]);

  const toggleAlerts = useCallback(async () => {
    setAlertNotice(null);
    if (!supported) {
      setAlertNotice('Browser notifications are not supported on this device.');
      return;
    }

    if (enabled) {
      setEnabled(false);
      try {
        localStorage.setItem(PREF_KEY, 'false');
      } catch {
        // ignore storage errors
      }
      return;
    }

    let currentPerm = Notification.permission;
    if (currentPerm === 'default') {
      currentPerm = await Notification.requestPermission();
    }
    setPermission(currentPerm);

    if (currentPerm !== 'granted') {
      setEnabled(false);
      setAlertNotice('Notification permission denied. Enable alerts in browser settings for wicket push notifications.');
      return;
    }

    setEnabled(true);
    try {
      localStorage.setItem(PREF_KEY, 'true');
    } catch {
      // ignore storage errors
    }

    // Send a subtle confirmation push via Service Worker when available
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification('Krikbuzz Live alerts active', {
          body: 'You will get instant push alerts whenever a wicket falls.',
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: 'krikbuzz-alerts-enabled',
        });
      } else {
        new Notification('Krikbuzz Live alerts active', {
          body: 'You will get instant push alerts whenever a wicket falls.',
          icon: '/pwa-192x192.png',
          tag: 'krikbuzz-alerts-enabled',
        });
      }
    } catch {
      // Non-fatal in restricted iframe contexts
    }
  }, [enabled, supported]);

  // Fire a real push notification whenever a LIVE wicket arrives (never on replay/catch-up)
  useEffect(() => {
    if (!enabled || !supported || !snapshot || !lastBallFlash) return;
    if (lastBallFlash.outcome !== 'W') return;
    if (lastNotifiedBallIdRef.current === lastBallFlash.id) return;
    lastNotifiedBallIdRef.current = lastBallFlash.id;

    const inn = snapshot.secondInnings;
    const title = `WICKET! ${inn.teamCode} ${inn.runs}/${inn.wickets}`;
    const body =
      inn.lastWicketText
        ? `${inn.lastWicketText} · ${Math.floor(inn.balls / 6)}.${inn.balls % 6} ov`
        : `${snapshot.title} · Over ${Math.floor(inn.balls / 6)}.${inn.balls % 6}`;

    void (async () => {
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: `wicket-${snapshot.id}-${inn.wickets}`,
          });
        } else if (Notification.permission === 'granted') {
          new Notification(title, {
            body,
            icon: '/pwa-192x192.png',
            tag: `wicket-${snapshot.id}-${inn.wickets}`,
          });
        }
      } catch {
        // Ignore browser-restricted notification errors (e.g. background iframe)
      }
    })();
  }, [enabled, lastBallFlash, snapshot, supported]);

  return {
    supported,
    permission,
    enabled,
    alertNotice,
    dismissAlertNotice: () => setAlertNotice(null),
    toggleAlerts,
  };
}
