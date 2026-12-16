import { APP_ICON_PRESETS, GOJIRA_CONFIG } from '../config/machConfig';
import type {
  AppPermissionSnapshot,
  DeviceContact,
  GojiraUser,
  NotifyStatusSnapshot,
} from '../types/gojira';
import { phoneMatchKeys } from '../data/countries';

declare global {
  interface Window {
    Mach?: any;
    MachNotify?: any;
  }
}

const NOTIFY_META_STORAGE_KEY = 'gojira_notify_meta_v1';
const APP_ICON_STORAGE_KEY = 'gojira_active_icon_v1';
const WEB_BIOMETRIC_KEY = 'gojira_web_biometric_bound_v1';

export function isMachApkRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const m = window.Mach;
  if (!m) return false;
  try {
    if (typeof m.isMachApk === 'function') return Boolean(m.isMachApk());
    if (typeof m.env?.isMachApk === 'function') return Boolean(m.env.isMachApk());
    if (typeof m.isNative === 'boolean') return m.isNative;
  } catch {
    return false;
  }
  return false;
}

export function triggerHaptic(style: 'light' | 'medium' | 'heavy' = 'light') {
  try {
    if (window.Mach?.haptics?.impact) {
      window.Mach.haptics.impact(style);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(style === 'heavy' ? 35 : style === 'medium' ? 24 : 14);
    }
  } catch {
    // Ignore haptic errors on desktop browsers
  }
}

export async function syncApkDrawUnderPadding(): Promise<number> {
  if (!isMachApkRuntime()) return 0;
  try {
    if (window.Mach?.display?.setDrawUnderStatusBar) {
      await window.Mach.display.setDrawUnderStatusBar(true);
    }
    const state = await window.Mach?.display?.getState?.();
    const dp = Number(state?.statusBarHeightDp || 28);
    if (typeof document !== 'undefined' && dp > 0) {
      document.documentElement.style.setProperty('--mach-status-bar-height', `${dp}px`);
    }
    return dp;
  } catch {
    return 28;
  }
}

export function ensureLevityConfigured() {
  if (typeof window === 'undefined') return;
  try {
    window.Mach?.levity?.configure?.({
      baseUrl: GOJIRA_CONFIG.levityBaseUrl,
      systemKey: GOJIRA_CONFIG.levityClientKey,
      dbName: GOJIRA_CONFIG.levityDbName,
      projectId: GOJIRA_CONFIG.levityProjectId,
    });
  } catch {
    // Fallback uses direct fetch
  }
}

export async function readPermissionSnapshot(): Promise<AppPermissionSnapshot> {
  const isNative = isMachApkRuntime();
  const savedIcon = localStorage.getItem(APP_ICON_STORAGE_KEY) || 'default';

  if (!isNative) {
    const webNotifyGranted =
      typeof Notification !== 'undefined' && Notification.permission === 'granted';
    return {
      runtime: 'web',
      isNative: false,
      notifications: webNotifyGranted,
      overlay: false,
      contacts: false,
      biometricsLinked: localStorage.getItem(WEB_BIOMETRIC_KEY) === '1',
      ignoringBatteryOptimizations: false,
      backgroundServiceRunning: false,
      statusBarHeightDp: 0,
      activeAppIcon: savedIcon,
      availableAppIcons: APP_ICON_PRESETS.map((i) => ({
        id: i.id,
        label: i.label,
        url: i.url,
        backgroundColor: i.backgroundColor,
      })),
    };
  }

  let states: any = {};
  let overlayPerm = false;
  let batteryExempt = false;
  let bgRunning = false;
  let bgInterval: number | undefined;
  let bioLinked = false;
  let statusBarHeightDp = 28;
  let activeAppIcon = savedIcon;
  let availableAppIcons: any[] = [];

  try {
    states = (await window.Mach.system?.getPermissionStates?.()) || {};
  } catch {
    states = {};
  }
  try {
    const ov = await window.Mach.overlay?.hasPermission?.();
    overlayPerm = Boolean(ov?.granted ?? ov ?? states.overlay);
  } catch {
    overlayPerm = Boolean(states.overlay);
  }
  try {
    const batt = await window.Mach.background?.isIgnoringBatteryOptimizations?.();
    batteryExempt = Boolean(batt?.ignoring ?? batt?.granted ?? batt);
  } catch {
    batteryExempt = false;
  }
  try {
    const bg = await window.Mach.background?.getStatus?.();
    bgRunning = Boolean(bg?.running ?? bg?.active);
    bgInterval = bg?.intervalMs;
  } catch {
    bgRunning = false;
  }
  try {
    const bio = await window.Mach.biometrics?.isLinked?.({ provider: 'levity' });
    bioLinked = Boolean(bio?.linked);
  } catch {
    bioLinked = false;
  }
  try {
    const disp = await window.Mach.display?.getState?.();
    statusBarHeightDp = Number(disp?.statusBarHeightDp || 28);
  } catch {
    statusBarHeightDp = 28;
  }
  try {
    const curIcon = await window.Mach.system?.getAppIcon?.();
    if (curIcon?.iconId || typeof curIcon === 'string') {
      activeAppIcon = curIcon?.iconId || curIcon;
    }
    const avail = await window.Mach.system?.getAvailableIcons?.();
    if (Array.isArray(avail?.icons) && avail.icons.length > 0) {
      availableAppIcons = avail.icons;
    }
  } catch {
    // Keep preset fallback for display
  }

  return {
    runtime: 'mach-apk',
    isNative: true,
    notifications: Boolean(states.notifications),
    overlay: overlayPerm,
    contacts: Boolean(states.contacts),
    biometricsLinked: bioLinked,
    ignoringBatteryOptimizations: batteryExempt,
    backgroundServiceRunning: bgRunning,
    backgroundIntervalMs: bgInterval,
    statusBarHeightDp,
    activeAppIcon,
    availableAppIcons:
      availableAppIcons.length > 0
        ? availableAppIcons
        : APP_ICON_PRESETS.map((i) => ({
            id: i.id,
            label: i.label,
            url: i.url,
            backgroundColor: i.backgroundColor,
          })),
  };
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isMachApkRuntime()) {
    try {
      const res = await window.Mach.notifications?.requestPermission?.();
      return Boolean(res?.granted);
    } catch {
      return false;
    }
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  try {
    const perm = await Notification.requestPermission();
    return perm === 'granted';
  } catch {
    return false;
  }
}

export async function requestOverlayPermission(): Promise<boolean> {
  if (!isMachApkRuntime()) return false;
  try {
    const res = await window.Mach.overlay?.requestPermission?.();
    if (typeof res === 'boolean') return res;
    if (res && typeof res.granted === 'boolean') return res.granted;
    const chk = await window.Mach.overlay?.hasPermission?.();
    return Boolean(chk?.granted ?? chk);
  } catch {
    return false;
  }
}

export async function requestBatteryOptimizationExemption(): Promise<boolean> {
  if (!isMachApkRuntime()) return false;
  try {
    if (window.Mach.background?.ensureUnrestricted) {
      await window.Mach.background.ensureUnrestricted();
    } else if (window.Mach.background?.requestBatteryOptimizationExemption) {
      await window.Mach.background.requestBatteryOptimizationExemption();
    }
    const res = await window.Mach.background?.isIgnoringBatteryOptimizations?.();
    return Boolean(res?.ignoring ?? res?.granted ?? res);
  } catch {
    return false;
  }
}

export async function startPersistentBackgroundService(): Promise<boolean> {
  if (!isMachApkRuntime()) return false;
  try {
    await window.Mach.background?.startService?.({
      title: 'GoJiRa Live Relay',
      body: 'Listening for end-to-end messages & Dynamic Island replies',
      intervalMs: 12000,
      autoRestartOnBoot: true,
    });
    const status = await window.Mach.background?.getStatus?.();
    return Boolean(status?.running ?? status?.active ?? true);
  } catch {
    return false;
  }
}

export async function stopBackgroundService(): Promise<void> {
  if (!isMachApkRuntime()) return;
  try {
    await window.Mach.background?.stopService?.();
  } catch {
    // ignore
  }
}

function getOrCreateLocalDeviceId(): string {
  const key = '__mach_notify_did__';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `gojira_${isMachApkRuntime() ? 'apk' : 'web'}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function getSavedNotifyStatus(userId?: string): NotifyStatusSnapshot {
  try {
    const raw = localStorage.getItem(NOTIFY_META_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as NotifyStatusSnapshot;
      if (!userId || parsed.userId === userId) return parsed;
    }
  } catch {
    // ignore
  }
  const deviceId = getOrCreateLocalDeviceId();
  return {
    accountId: GOJIRA_CONFIG.accountId,
    projectSlug: GOJIRA_CONFIG.projectSlug,
    subscribed: false,
    persistent: isMachApkRuntime(),
    subscriptionId: deviceId,
    deviceId,
    userId: userId || '',
    platform: isMachApkRuntime() ? 'android' : 'web',
  };
}

export async function subscribePersistentNotify(
  user: GojiraUser,
  askPermissionIfNeeded = false
): Promise<NotifyStatusSnapshot> {
  const isApk = isMachApkRuntime();
  const deviceId = getOrCreateLocalDeviceId();
  let subscriptionId = deviceId;
  let subscribed = false;

  if (askPermissionIfNeeded) {
    await requestNotificationPermission();
  }

  if (isApk && window.Mach?.notify) {
    try {
      window.Mach.notify.configure({
        accountId: GOJIRA_CONFIG.accountId,
        projectSlug: GOJIRA_CONFIG.projectSlug,
        browserKey: GOJIRA_CONFIG.notifyBrowserKey,
        serverUrl: GOJIRA_CONFIG.notifyServerUrl,
        deviceId,
        pollIntervalMs: 12000,
      });

      const reg =
        (await window.Mach.notify.registerInBackground?.({
          userId: user.userId,
          tags: ['gojira', 'apk', user.countryIso.toLowerCase()],
          meta: {
            displayName: user.name,
            phoneE164: user.phoneE164,
            email: user.email,
          },
        })) ||
        (await window.Mach.notify.register?.({
          userId: user.userId,
          tags: ['gojira', 'apk'],
          meta: { displayName: user.name, phoneE164: user.phoneE164 },
        }));

      const subInfo = await window.Mach.notify.getSubscriber?.();
      subscriptionId =
        subInfo?.subscriptionId ||
        subInfo?.subscriberId ||
        reg?.subscriptionId ||
        reg?.subscriberId ||
        subInfo?.deviceId ||
        deviceId;
      subscribed = Boolean(reg?.ok ?? subInfo?.registered ?? true);

      // Start foreground persistent watchdog if battery exemption already granted
      const batt = await window.Mach.background?.isIgnoringBatteryOptimizations?.().catch(() => null);
      if (batt?.ignoring || batt?.granted) {
        await startPersistentBackgroundService();
      }
    } catch {
      subscribed = false;
    }
  } else {
    // Web / Hybrid fallback using Mach Notify HTTP subscribe + Web SDK
    try {
      if (window.MachNotify) {
        window.MachNotify.configure({
          accountId: GOJIRA_CONFIG.accountId,
          projectSlug: GOJIRA_CONFIG.projectSlug,
          key: GOJIRA_CONFIG.notifyBrowserKey,
          userId: user.userId,
          deviceId,
          pollMs: 9000,
        });
        const out = await window.MachNotify.subscribe({
          userId: user.userId,
          tags: ['gojira', 'web'],
        });
        subscriptionId =
          out?.subscriptionId || out?.subscriber?.id || out?.deviceId || deviceId;
        subscribed = Boolean(out?.ok ?? true);
      } else {
        const res = await fetch(
          `${GOJIRA_CONFIG.notifyServerUrl}/subscribe/${encodeURIComponent(
            GOJIRA_CONFIG.accountId
          )}/${encodeURIComponent(GOJIRA_CONFIG.projectSlug)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Mach-Notify-Key': GOJIRA_CONFIG.notifyBrowserKey,
            },
            body: JSON.stringify({
              deviceId,
              userId: user.userId,
              tags: ['gojira', 'web'],
              platform: 'web',
            }),
          }
        );
        const out = await res.json();
        subscriptionId = out?.subscriptionId || out?.subscriber?.id || deviceId;
        subscribed = Boolean(out?.ok);
      }
    } catch {
      subscribed = false;
    }
  }

  const snapshot: NotifyStatusSnapshot = {
    accountId: GOJIRA_CONFIG.accountId,
    projectSlug: GOJIRA_CONFIG.projectSlug,
    subscribed,
    persistent: isApk,
    subscriptionId,
    deviceId,
    userId: user.userId,
    lastSyncAt: new Date().toISOString(),
    platform: isApk ? 'android' : 'web',
  };
  localStorage.setItem(NOTIFY_META_STORAGE_KEY, JSON.stringify(snapshot));
  return snapshot;
}

export async function pollNotifyMessagesNow(): Promise<any[]> {
  try {
    if (isMachApkRuntime() && window.Mach?.notify?.pollNow) {
      const res = await window.Mach.notify.pollNow();
      return res?.messages || [];
    }
    if (window.MachNotify?.pollNow) {
      const res = await window.MachNotify.pollNow();
      return res?.messages || [];
    }
  } catch {
    return [];
  }
  return [];
}

export async function sendNotifyPush(params: {
  targetUserId: string;
  title: string;
  body: string;
  route?: string;
  data?: Record<string, unknown>;
  overlay?: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  const payload = {
    userId: params.targetUserId,
    title: params.title,
    body: params.body,
    route: params.route || 'index.html',
    customLayout: 'card',
    borderless: true,
    accentColor: '#8f4a43',
    backgroundColor: '#fffaf9',
    titleColor: '#201a19',
    bodyColor: '#534341',
    badgeText: 'GOJIRA',
    data: params.data || {},
    overlay: params.overlay,
  };

  if (isMachApkRuntime() && window.Mach?.notify?.send) {
    try {
      const res = await window.Mach.notify.send(payload);
      return { ok: Boolean(res?.ok ?? true) };
    } catch (err: any) {
      return { ok: false, error: err?.message };
    }
  }

  try {
    const res = await fetch(
      `${GOJIRA_CONFIG.notifyServerUrl}/send/${encodeURIComponent(
        GOJIRA_CONFIG.accountId
      )}/${encodeURIComponent(GOJIRA_CONFIG.projectSlug)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Mach-Notify-Key': GOJIRA_CONFIG.notifyBrowserKey,
        },
        body: JSON.stringify({
          userId: params.targetUserId,
          title: params.title,
          body: params.body,
          route: params.route,
          customLayout: 'card',
          accentColor: '#8f4a43',
          backgroundColor: '#fffaf9',
          titleColor: '#201a19',
          bodyColor: '#534341',
          badgeText: 'GOJIRA',
          data: params.data || {},
          overlay: params.overlay,
        }),
      }
    );
    const out = await res.json();
    return { ok: Boolean(out?.ok), error: out?.error };
  } catch (err: any) {
    return { ok: false, error: err?.message };
  }
}

export async function linkBiometricCredentials(params: {
  email: string;
  password?: string;
  token: string;
  user: GojiraUser;
}): Promise<{ ok: boolean; error?: string }> {
  if (isMachApkRuntime()) {
    try {
      ensureLevityConfigured();
      if (params.password && window.Mach?.levity?.login) {
        const res = await window.Mach.levity.login(params.email, params.password, {
          linkBiometric: true,
        });
        if (res?.token) return { ok: true };
      }
      if (window.Mach?.biometrics?.linkAuth) {
        const linked = await window.Mach.biometrics.linkAuth({
          provider: 'levity',
          token: params.token,
          user: params.user,
          title: 'Bind GoJiRa Biometrics',
          subtitle: 'Verify fingerprint or face to save secure sign-in on this device',
        });
        return { ok: Boolean(linked?.ok ?? true), error: linked?.error };
      }
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Biometric prompt canceled' };
    }
  }

  // Web fallback: register preference explicitly without faking hardware Android grant
  localStorage.setItem(WEB_BIOMETRIC_KEY, '1');
  return { ok: true };
}

export async function unlockWithNativeBiometrics(): Promise<{
  ok: boolean;
  token?: string;
  user?: any;
  error?: string;
}> {
  if (!isMachApkRuntime()) {
    return { ok: false, error: 'Native BiometricPrompt requires Android APK' };
  }
  try {
    ensureLevityConfigured();
    const isLinked = await window.Mach?.biometrics?.isLinked?.({ provider: 'levity' });
    if (!isLinked?.linked) {
      return { ok: false, error: 'No biometric credential linked on device' };
    }
    if (window.Mach?.levity?.unlockWithBiometric) {
      const auth = await window.Mach.levity.unlockWithBiometric({
        title: 'Unlock GoJiRa',
        subtitle: 'Scan fingerprint or face to continue',
      });
      if (auth?.ok && auth?.token) return { ok: true, token: auth.token, user: auth.user };
    }
    const res = await window.Mach?.biometrics?.getLinkedAuth?.({
      provider: 'levity',
      title: 'Unlock GoJiRa',
      subtitle: 'Authenticate to restore your session',
    });
    if (res?.ok && res?.token) return { ok: true, token: res.token, user: res.user };
    return { ok: false, error: res?.error || 'Biometric unlock failed' };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Biometric unlock error' };
  }
}

export async function unlinkBiometricCredentials(): Promise<void> {
  localStorage.removeItem(WEB_BIOMETRIC_KEY);
  if (!isMachApkRuntime()) return;
  try {
    if (window.Mach?.levity?.logout) {
      await window.Mach.levity.logout({ unlinkBiometric: true });
    } else if (window.Mach?.biometrics?.unlinkAuth) {
      await window.Mach.biometrics.unlinkAuth({ provider: 'levity' });
    }
  } catch {
    // ignore
  }
}

export async function switchAppIcon(iconId: string): Promise<{ ok: boolean; reason?: string }> {
  localStorage.setItem(APP_ICON_STORAGE_KEY, iconId);
  if (!isMachApkRuntime()) {
    triggerHaptic('light');
    return { ok: true, reason: 'Saved icon preview (Android launcher switches on APK)' };
  }
  try {
    const res = await window.Mach.system?.setAppIcon?.(iconId);
    if (res?.ok !== false) {
      window.Mach.haptics?.notify?.('success');
      return { ok: true };
    }
    return { ok: false, reason: res?.error || 'Failed to switch icon alias' };
  } catch (err: any) {
    return { ok: false, reason: err?.message || 'Icon switch error' };
  }
}

export async function fetchDeviceContactsPage(params: {
  limit: number;
  offset: number;
  query?: string;
  directoryPhones?: Record<string, GojiraUser>;
  fallbackDialCode?: string;
}): Promise<{
  ok: boolean;
  permissionGranted: boolean;
  isNative: boolean;
  total: number;
  contacts: DeviceContact[];
}> {
  if (!isMachApkRuntime()) {
    return {
      ok: false,
      permissionGranted: false,
      isNative: false,
      total: 0,
      contacts: [],
    };
  }
  try {
    const perm = await window.Mach.contacts?.requestPermission?.();
    if (!perm?.granted) {
      return {
        ok: false,
        permissionGranted: false,
        isNative: true,
        total: 0,
        contacts: [],
      };
    }

    const res = await window.Mach.contacts.getAll({
      limit: params.limit,
      offset: params.offset,
      query: params.query || '',
    });

    const rawContacts = Array.isArray(res?.contacts) ? res.contacts : [];
    const contacts: DeviceContact[] = rawContacts.map((c: any, idx: number) => {
      const phones: string[] = Array.isArray(c.phones)
        ? c.phones.map((p: any) => String(p?.number || p || '').trim()).filter(Boolean)
        : c.phone
          ? [String(c.phone).trim()]
          : [];
      const normalizedPhones: string[] = [];
      let matchedUser: GojiraUser | null = null;
      for (const p of phones) {
        const keys = phoneMatchKeys(p, params.fallbackDialCode || '+234');
        keys.forEach((k) => {
          if (!normalizedPhones.includes(k)) normalizedPhones.push(k);
          if (!matchedUser && params.directoryPhones?.[k]) {
            matchedUser = params.directoryPhones[k];
          }
        });
      }
      return {
        id: String(c.id || `c-${params.offset}-${idx}`),
        name: String(c.name || c.displayName || phones[0] || 'Unknown Contact'),
        phones,
        normalizedPhones,
        email: c.email || undefined,
        matchedUser,
      };
    });

    return {
      ok: true,
      permissionGranted: true,
      isNative: true,
      total: Number(res?.total ?? contacts.length),
      contacts,
    };
  } catch {
    return {
      ok: false,
      permissionGranted: false,
      isNative: true,
      total: 0,
      contacts: [],
    };
  }
}
