import React, { useEffect, useState } from 'react';
import { APP_ICON_PRESETS } from '../config/machConfig';
import type {
  AppPermissionSnapshot,
  GojiraUser,
  NotifyStatusSnapshot,
} from '../types/gojira';
import { AvatarCircle } from './AvatarCircle';
import {
  pollNotifyMessagesNow,
  readPermissionSnapshot,
  requestBatteryOptimizationExemption,
  requestNotificationPermission,
  requestOverlayPermission,
  startPersistentBackgroundService,
  stopBackgroundService,
  subscribePersistentNotify,
  switchAppIcon,
  triggerHaptic,
  linkBiometricCredentials,
  unlinkBiometricCredentials,
} from '../services/machBridge';

interface ProfileViewProps {
  active: boolean;
  currentUser: GojiraUser;
  notifyStatus: NotifyStatusSnapshot;
  onNotifyStatusChange: (snap: NotifyStatusSnapshot) => void;
  onClose: () => void;
  onTriggerTestIsland: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onShowToast: (msg: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  active,
  currentUser,
  notifyStatus,
  onNotifyStatusChange,
  onClose,
  onTriggerTestIsland,
  onSignOut,
  onShowToast,
}) => {
  const [perms, setPerms] = useState<AppPermissionSnapshot | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const refreshStates = async () => {
    const snap = await readPermissionSnapshot();
    setPerms(snap);
  };

  useEffect(() => {
    if (!active) return;
    refreshStates();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshStates();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [active]);

  const copyId = (val: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    onShowToast('Subscription ID copied');
  };

  return (
    <section
      id="view-profile"
      className={`view-layer view-profile ${active ? 'active' : ''}`}
      aria-hidden={!active}
    >
      <header className="px-3 pt-draw-under pb-2.5 flex items-center justify-between bg-[#fbf1ef]">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            aria-label="Back to inbox"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#201a19] hover:bg-[#f1e4e2] active:scale-90 transition-all"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <h2 className="text-[20px] font-medium text-[#201a19] font-outfit">
            GoJiRa Account & Device
          </h2>
        </div>

        <span className="px-3 py-1 rounded-full bg-[#f6ebe9] text-[11.5px] font-semibold text-[#8f4a43]">
          {perms?.isNative ? 'Android APK' : 'Web App'}
        </span>
      </header>

      <main className="flex-1 bg-[#fffaf9] rounded-t-[30px] px-4 pt-5 pb-12 overflow-y-auto no-scrollbar space-y-4">
        {/* User Profile Card */}
        <div className="p-4 rounded-[24px] bg-[#f6ebe9] flex items-center gap-3.5">
          <AvatarCircle color={currentUser.avatarColor} size={52} badgeOnGojira />
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-semibold text-[#201a19] truncate font-outfit">
              {currentUser.name}
            </div>
            <div className="text-[13px] text-[#534341] truncate">
              {currentUser.phoneE164 || currentUser.email}
            </div>
            <div className="text-[11.5px] text-[#786664] truncate">{currentUser.email}</div>
          </div>
        </div>

        {/* Mach Notify Persistent Subscription Card */}
        <div className="p-4 rounded-[24px] bg-[#f6ebe9] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[15.5px] font-semibold text-[#201a19]">
                Push Notifications (Mach Notify)
              </div>
              <div className="text-[12px] text-[#534341]">
                {notifyStatus.persistent
                  ? 'Persistent across swipe & reboot'
                  : 'Web Push & live polling channel'}
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold ${
                notifyStatus.subscribed
                  ? 'bg-[#edf4ee] text-[#2c7a47]'
                  : 'bg-[#fadad6] text-[#8f4a43]'
              }`}
            >
              {notifyStatus.subscribed ? 'Subscribed' : 'Not Active'}
            </span>
          </div>

          <div
            onClick={() => copyId(notifyStatus.subscriptionId)}
            className="p-3 rounded-2xl bg-[#fffaf9] flex items-center justify-between gap-2 cursor-pointer active:scale-98 transition-transform"
          >
            <div className="min-w-0">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#786664]">
                Subscription ID (tap to copy)
              </div>
              <div className="text-[12.5px] font-mono text-[#201a19] truncate mt-0.5">
                {notifyStatus.subscriptionId}
              </div>
            </div>
            <span className="text-[12px] font-semibold text-[#8f4a43] shrink-0">Copy</span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={busyKey === 'sub'}
              onClick={async () => {
                setBusyKey('sub');
                await requestNotificationPermission();
                const snap = await subscribePersistentNotify(currentUser, true);
                onNotifyStatusChange(snap);
                await refreshStates();
                setBusyKey(null);
                onShowToast(
                  snap.subscribed
                    ? 'Persistent push subscription active'
                    : 'Allow notification permission first'
                );
              }}
              className="flex-1 py-2.5 rounded-full bg-[#8f4a43] text-white text-[13px] font-medium flex items-center justify-center gap-1.5"
            >
              {busyKey === 'sub' && <span className="btn-spinner" />}
              <span>{notifyStatus.subscribed ? 'Re-sync Subscription' : 'Subscribe Now'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const msgs = await pollNotifyMessagesNow();
                onShowToast(`Synced (${msgs.length} new alerts)`);
              }}
              className="px-4 py-2.5 rounded-full bg-[#fadad6] text-[#2c1513] text-[13px] font-medium"
            >
              Poll
            </button>
          </div>
        </div>

        {/* Dynamic Island Reply & Permissions Center */}
        <div className="p-4 rounded-[24px] bg-[#f6ebe9] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[15.5px] font-semibold text-[#201a19]">
                Reply Dynamic Island & Overlay
              </div>
              <div className="text-[12px] text-[#534341]">
                {perms?.isNative
                  ? 'Floating JS Reply Island over other apps'
                  : 'Interactive Spring-Goo Dynamic Island preview'}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                perms?.overlay || !perms?.isNative
                  ? 'bg-[#edf4ee] text-[#2c7a47]'
                  : 'bg-[#fadad6] text-[#8f4a43]'
              }`}
            >
              {perms?.isNative ? (perms.overlay ? 'Overlay On' : 'Perm Needed') : 'Web Mode'}
            </span>
          </div>

          <div className="flex gap-2">
            {perms?.isNative && !perms.overlay && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await requestOverlayPermission();
                  await refreshStates();
                  onShowToast(ok ? 'Draw-over permission granted' : 'Enable Display over apps in Settings');
                }}
                className="flex-1 py-2.5 rounded-full bg-[#8f4a43] text-white text-[13px] font-medium"
              >
                Grant Draw Over Apps
              </button>
            )}
            <button
              type="button"
              onClick={onTriggerTestIsland}
              className="flex-1 py-2.5 rounded-full bg-[#fadad6] text-[#2c1513] text-[13px] font-semibold"
            >
              Launch Reply Dynamic Island
            </button>
          </div>
        </div>

        {/* Background & Battery Exemption */}
        <div className="p-4 rounded-[24px] bg-[#f6ebe9] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[15.5px] font-semibold text-[#201a19]">
                Background & Battery Optimization
              </div>
              <div className="text-[12px] text-[#534341]">
                {perms?.isNative
                  ? `Service: ${perms.backgroundServiceRunning ? 'Running' : 'Idle'} • Battery: ${
                      perms.ignoringBatteryOptimizations ? 'Unrestricted' : 'Optimized'
                    }`
                  : 'Android foreground service & exemption active in APK'}
              </div>
            </div>
          </div>

          {perms?.isNative && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await requestBatteryOptimizationExemption();
                  await refreshStates();
                  onShowToast(
                    ok ? 'Battery exemption active' : 'Select Unrestricted in Android Settings'
                  );
                }}
                className="flex-1 py-2.5 rounded-full bg-[#fffaf9] text-[#201a19] text-[12.5px] font-semibold"
              >
                {perms.ignoringBatteryOptimizations ? 'Battery Exempt ✓' : 'Exempt Battery'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (perms.backgroundServiceRunning) {
                    await stopBackgroundService();
                    onShowToast('Background relay paused');
                  } else {
                    await startPersistentBackgroundService();
                    onShowToast('Background relay running');
                  }
                  await refreshStates();
                }}
                className="flex-1 py-2.5 rounded-full bg-[#fadad6] text-[#2c1513] text-[12.5px] font-semibold"
              >
                {perms.backgroundServiceRunning ? 'Stop Service' : 'Start Background'}
              </button>
            </div>
          )}
        </div>

        {/* Biometrics Vault */}
        <div className="p-4 rounded-[24px] bg-[#f6ebe9] flex items-center justify-between gap-3">
          <div>
            <div className="text-[15.5px] font-semibold text-[#201a19]">
              Biometric Session Lock
            </div>
            <div className="text-[12px] text-[#534341]">
              {perms?.biometricsLinked
                ? 'Bound to device fingerprint / face'
                : 'Not bound yet'}
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (perms?.biometricsLinked) {
                await unlinkBiometricCredentials();
                onShowToast('Biometrics unlinked');
              } else {
                const res = await linkBiometricCredentials({
                  email: currentUser.email,
                  token: 'session_rebind',
                  user: currentUser,
                });
                onShowToast(res.ok ? 'Biometrics bound' : res.error || 'Canceled');
              }
              await refreshStates();
            }}
            className="px-4 py-2 rounded-full bg-[#fadad6] text-[#2c1513] text-[13px] font-semibold shrink-0"
          >
            {perms?.biometricsLinked ? 'Unlink' : 'Bind'}
          </button>
        </div>

        {/* Alternate App Icons (Keeping "GoJiRa" Name) */}
        <div className="p-4 rounded-[24px] bg-[#f6ebe9] space-y-3">
          <div>
            <div className="text-[15.5px] font-semibold text-[#201a19]">
              App Icon Style
            </div>
            <div className="text-[12px] text-[#534341]">
              Switches launcher artwork while keeping the app name GoJiRa
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2.5">
            {APP_ICON_PRESETS.map((preset) => {
              const selected = (perms?.activeAppIcon || 'default') === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={async () => {
                    const res = await switchAppIcon(preset.id);
                    await refreshStates();
                    onShowToast(res.reason || `Switched icon to ${preset.label}`);
                  }}
                  className={`p-2 rounded-2xl flex flex-col items-center gap-1.5 transition-all active:scale-95 ${
                    selected
                      ? 'bg-[#fadad6] ring-2 ring-[#8f4a43]'
                      : 'bg-[#fffaf9] hover:bg-[#f2e5e3]'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    className="w-11 h-11 rounded-[12px] object-cover shadow-2xs"
                    style={{ backgroundColor: preset.backgroundColor }}
                  />
                  <span className="text-[10.5px] font-semibold text-[#201a19] truncate w-full text-center">
                    GoJiRa
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sign Out */}
        <button
          type="button"
          onClick={onSignOut}
          className="w-full py-3.5 rounded-full bg-[#f3e6e4] text-[#8f4a43] font-semibold text-[14.5px] active:scale-98"
        >
          Sign out & Unlink Device
        </button>
      </main>
    </section>
  );
};
