import { useState, useEffect, useCallback, useRef } from 'react';

const META_CACHE_NAME = 'irontracker-sw-meta';
const META_VERSION_KEY = '/__irontracker_sw_version__';
const AUTO_CHECK_THROTTLE_MS = 5 * 60 * 1000; // 5 min
const BOOT_CHECK_DELAY_MS = 1500;

function readRunningBundleVersion() {
  try {
    if (typeof document === 'undefined') return '';
    const meta =
      document.querySelector('meta[name="irontracker-version"]')?.getAttribute('content')?.trim() ||
      '';
    if (meta && !meta.includes('__IRONTRACKER')) {
      return meta;
    }
  } catch {
    // ignore
  }
  return '';
}

async function readActiveSwVersion() {
  try {
    if (typeof caches === 'undefined') return '';
    const cache = await caches.open(META_CACHE_NAME);
    const res = await cache.match(META_VERSION_KEY);
    if (res) {
      return (await res.text()).trim();
    }
  } catch {
    // ignore
  }
  return '';
}

function waitForInstallingWorker(reg, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const installing = reg?.installing;
    if (!installing) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      installing.removeEventListener?.('statechange', onState);
      resolve();
    };
    const onState = () => {
      if (
        installing.state === 'installed' ||
        installing.state === 'activated' ||
        installing.state === 'redundant'
      ) {
        finish();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    installing.addEventListener?.('statechange', onState);
    if (
      installing.state === 'installed' ||
      installing.state === 'activated' ||
      installing.state === 'redundant'
    ) {
      finish();
    }
  });
}

function formatShortVersion(rawVersion) {
  if (!rawVersion) return '';
  const cleaned = String(rawVersion).replace(/^irontracker-shell-/, '').trim();
  return cleaned ? `v${cleaned.slice(0, 7)}` : '';
}

export function usePwaUpdate() {
  const [currentVersion, setCurrentVersion] = useState(() => readRunningBundleVersion());
  const [latestVersion, setLatestVersion] = useState('');
  const [hasPwaUpdate, setHasPwaUpdate] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');
  const [isBannerDismissed, setIsBannerDismissed] = useState(false);

  const registrationRef = useRef(null);
  const reloadingRef = useRef(false);
  const lastAutoCheckRef = useRef(0);

  const markUpdateAvailable = useCallback((remoteVer = '', msg = 'Nova versão pronta para instalar.') => {
    setHasPwaUpdate(true);
    setUpdateStatusMsg(msg);
    if (remoteVer) {
      setLatestVersion((prev) => {
        if (prev !== remoteVer) setIsBannerDismissed(false);
        return remoteVer;
      });
    }
  }, []);

  const attachRegistration = useCallback(
    (reg) => {
      if (!reg) return undefined;
      registrationRef.current = reg;

      if (reg.waiting && navigator.serviceWorker?.controller) {
        markUpdateAvailable('', 'Nova versão pronta para instalar.');
      }

      const handleUpdateFound = () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener?.('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker?.controller) {
            markUpdateAvailable('', 'Nova versão pronta para instalar.');
          }
        });
      };

      reg.addEventListener?.('updatefound', handleUpdateFound);
      return () => {
        reg.removeEventListener?.('updatefound', handleUpdateFound);
      };
    },
    [markUpdateAvailable]
  );

  useEffect(() => {
    let cleanupReg = null;
    let mounted = true;

    const metaVer = readRunningBundleVersion();
    if (metaVer) {
      setCurrentVersion(metaVer);
    } else {
      readActiveSwVersion().then((ver) => {
        if (mounted && ver) setCurrentVersion(ver);
      });
    }

    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return undefined;
    }

    const initRegistration = async () => {
      try {
        const existing =
          window.__irontrackerSwRegistration ||
          (await navigator.serviceWorker.getRegistration('/'));
        if (mounted && existing) {
          cleanupReg = attachRegistration(existing);
        }
      } catch {
        // ignore
      }
    };
    initRegistration();

    const handleSwRegistered = (e) => {
      if (cleanupReg) cleanupReg();
      cleanupReg = attachRegistration(e.detail);
    };

    const handleControllerChange = () => {
      if (reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    };

    window.addEventListener('irontracker:sw-registered', handleSwRegistered);
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => {
      mounted = false;
      if (cleanupReg) cleanupReg();
      window.removeEventListener('irontracker:sw-registered', handleSwRegistered);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, [attachRegistration]);

  const checkForUpdates = useCallback(
    async ({ manual = false } = {}) => {
      if (typeof window === 'undefined') return false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (manual) {
          setUpdateStatusMsg('Sem conexão — app pronto para uso offline.');
        }
        return false;
      }

      const now = Date.now();
      if (!manual && now - lastAutoCheckRef.current < AUTO_CHECK_THROTTLE_MS) {
        return false;
      }
      lastAutoCheckRef.current = now;

      if (manual) {
        setIsCheckingUpdate(true);
        setUpdateStatusMsg('');
      }

      try {
        let reg = registrationRef.current;
        if (!reg && 'serviceWorker' in navigator) {
          reg =
            window.__irontrackerSwRegistration ||
            (await navigator.serviceWorker.getRegistration('/'));
          if (reg) registrationRef.current = reg;
        }

        if (reg && typeof reg.update === 'function') {
          await reg.update().catch(() => {});
          if (reg.installing) {
            await waitForInstallingWorker(reg, manual ? 8000 : 5000);
          }
          if (reg.waiting && navigator.serviceWorker?.controller) {
            markUpdateAvailable('', 'Nova versão pronta para instalar.');
            return true;
          }
        }

        // Compara manifesto remoto (bypass CDN/SW) contra a versão imutável do HTML em execução
        const runningVer =
          readRunningBundleVersion() || (await readActiveSwVersion()) || currentVersion;
        if (runningVer && runningVer !== currentVersion) {
          setCurrentVersion(runningVer);
        }

        const res = await fetch(`/precache-manifest.json?ts=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const remoteVer = typeof data?.version === 'string' ? data.version.trim() : '';
          if (remoteVer) {
            setLatestVersion(remoteVer);
            if (
              runningVer &&
              remoteVer !== runningVer &&
              !remoteVer.endsWith('-dev') &&
              !runningVer.endsWith('-dev') &&
              !runningVer.includes('fallback')
            ) {
              markUpdateAvailable(remoteVer, 'Nova versão disponível.');
              return true;
            }
          }
        }

        if (manual) {
          setUpdateStatusMsg('Você já está na versão mais recente.');
        }
        return false;
      } catch {
        if (manual) {
          setUpdateStatusMsg('Não foi possível verificar agora. Tente novamente online.');
        }
        return false;
      } finally {
        if (manual) setIsCheckingUpdate(false);
      }
    },
    [currentVersion, markUpdateAvailable]
  );

  // Checagem silenciosa no boot + retorno ao app (visibilitychange) + recuperação de rede (online)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const bootTimer = setTimeout(() => {
      checkForUpdates({ manual: false });
    }, BOOT_CHECK_DELAY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates({ manual: false });
      }
    };
    const onOnline = () => {
      checkForUpdates({ manual: false });
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      clearTimeout(bootTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [checkForUpdates]);

  const applyUpdate = useCallback(async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    setUpdateStatusMsg('Aplicando atualização...');

    try {
      let reg = registrationRef.current;
      if (!reg && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        reg =
          window.__irontrackerSwRegistration ||
          (await navigator.serviceWorker.getRegistration('/'));
        if (reg) registrationRef.current = reg;
      }

      const activateWorker = (worker) => {
        if (!worker) return false;
        worker.postMessage({ type: 'SKIP_WAITING' });
        // Fallback para iOS Safari standalone caso controllerchange atrase
        setTimeout(() => {
          if (!reloadingRef.current) {
            reloadingRef.current = true;
            window.location.reload();
          }
        }, 2500);
        return true;
      };

      if (reg?.waiting) {
        activateWorker(reg.waiting);
        return;
      }

      if (reg && typeof reg.update === 'function') {
        await reg.update().catch(() => {});
        if (reg.waiting) {
          activateWorker(reg.waiting);
          return;
        }
        if (reg.installing) {
          await waitForInstallingWorker(reg, 12000);
          if (reg.waiting) {
            activateWorker(reg.waiting);
            return;
          }
        }
      }

      // Se atualização veio via manifesto sem SW waiting, limpa caches de shell e recarrega do servidor
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(
          keys
            .filter((k) => k.startsWith('irontracker-shell-'))
            .map((k) => caches.delete(k).catch(() => false))
        );
      }

      if (!reloadingRef.current) {
        reloadingRef.current = true;
        window.location.reload();
      }
    } catch {
      setIsUpdating(false);
      setUpdateStatusMsg('Falha ao atualizar. Tente novamente.');
    }
  }, [isUpdating]);

  const dismissBanner = useCallback(() => {
    setIsBannerDismissed(true);
  }, []);

  return {
    currentVersion,
    currentShortVersion: formatShortVersion(currentVersion),
    latestVersion,
    latestShortVersion: formatShortVersion(latestVersion),
    hasPwaUpdate,
    isCheckingUpdate,
    isUpdating,
    updateStatusMsg,
    isBannerDismissed,
    dismissBanner,
    checkForUpdates,
    applyUpdate
  };
}
