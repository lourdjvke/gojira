import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  ChatThread,
  DynamicIslandPayload,
  NotifyStatusSnapshot,
  ViewMode,
} from './types/gojira';
import {
  clearLocalSession,
  deterministicThreadId,
  fetchSingleThreadMessages,
  fetchUserInboxThreads,
  getSavedSession,
  removeThreadsFromInbox,
  saveThreadMutations,
  sendRealtimeMessage,
  type StoredSession,
} from './services/gojiraApi';
import {
  getSavedNotifyStatus,
  isMachApkRuntime,
  pollNotifyMessagesNow,
  subscribePersistentNotify,
  syncApkDrawUnderPadding,
  unlinkBiometricCredentials,
} from './services/machBridge';
import { showNativeReplyDynamicIsland } from './services/dynamicIsland';
import { OnboardingFlow } from './components/OnboardingFlow';
import { InboxView } from './components/InboxView';
import { ChatView } from './components/ChatView';
import { ComposeView } from './components/ComposeView';
import { ProfileView } from './components/ProfileView';
import { WebDynamicIsland } from './components/WebDynamicIsland';

export function App() {
  const [session, setSession] = useState<StoredSession | null>(() => getSavedSession());
  const [hasBioVault, setHasBioVault] = useState(false);

  const [activeView, setActiveView] = useState<ViewMode>('inbox');
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [notifyStatus, setNotifyStatus] = useState<NotifyStatusSnapshot>(() =>
    getSavedNotifyStatus()
  );

  // Dynamic Island & Gemini quick sheet state
  const [islandPayload, setIslandPayload] = useState<DynamicIslandPayload | null>(null);
  const [smartSheetOpen, setSmartSheetOpen] = useState(false);

  // Toast snackbar
  const [toast, setToast] = useState<{
    text: string;
    undoLabel?: string;
    onUndo?: () => void;
    visible: boolean;
  }>({ text: '', visible: false });
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (text: string, undoLabel?: string, onUndo?: () => void) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ text, undoLabel, onUndo, visible: true });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => ({ ...prev, visible: false }));
      }, 3600);
    },
    []
  );

  // Boot APK draw-under padding + check linked biometrics if logged out
  useEffect(() => {
    syncApkDrawUnderPadding();
    if (!session && isMachApkRuntime() && window.Mach?.biometrics?.isLinked) {
      window.Mach.biometrics
        .isLinked({ provider: 'levity' })
        .then((res: any) => {
          if (res?.linked) setHasBioVault(true);
        })
        .catch(() => {});
    }
  }, [session]);

  // Stabilized navigation helper synced to URL params
  const navigateTo = useCallback(
    (view: ViewMode, threadId: string | null = null, replace = false) => {
      setActiveView(view);
      setActiveThreadId(threadId);
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('thread');
        url.searchParams.delete('compose');
        url.searchParams.delete('profile');
        if (view === 'chat' && threadId) url.searchParams.set('thread', threadId);
        if (view === 'compose') url.searchParams.set('compose', '1');
        if (view === 'profile') url.searchParams.set('profile', '1');
        if (replace) {
          window.history.replaceState({ view, threadId }, '', url.toString());
        } else {
          window.history.pushState({ view, threadId }, '', url.toString());
        }
      } catch {
        // Ignore restricted iframe history API cases
      }
    },
    []
  );

  useEffect(() => {
    const onPopState = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const t = params.get('thread');
        if (t) {
          setActiveView('chat');
          setActiveThreadId(t);
        } else if (params.get('compose') === '1') {
          setActiveView('compose');
          setActiveThreadId(null);
        } else if (params.get('profile') === '1') {
          setActiveView('profile');
          setActiveThreadId(null);
        } else {
          setActiveView('inbox');
          setActiveThreadId(null);
        }
      } catch {
        setActiveView('inbox');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load inbox threads & auto-subscribe persistent notifications when authenticated
  const refreshInbox = useCallback(async () => {
    if (!session?.user?.userId) return;
    setIsSyncing(true);
    try {
      const list = await fetchUserInboxThreads(session.user.userId);
      setThreads(list);
    } finally {
      setIsSyncing(false);
    }
  }, [session?.user?.userId]);

  useEffect(() => {
    if (!session?.user) return;
    refreshInbox();

    subscribePersistentNotify(session.user, false).then((snap) => {
      setNotifyStatus(snap);
    });

    // Listen for deep links from notifications / Dynamic Island openApp
    if (window.Mach?.system?.onDeepLink) {
      window.Mach.system.onDeepLink((route: string) => {
        const match = String(route || '').match(/thread=([^&]+)/);
        if (match?.[1]) {
          navigateTo('chat', decodeURIComponent(match[1]));
        }
      });
    }
  }, [session?.user?.userId]);

  // Handle incoming push notifications & Dynamic Island triggers (APK + Web)
  const handleIncomingPushMessage = useCallback(
    async (rawMsg: any) => {
      if (!session?.user) return;
      const d = rawMsg?.data || rawMsg;
      const peerId = String(d?.senderId || d?.from || '');
      const peerName = String(d?.senderName || rawMsg?.title || 'GoJiRa');
      const text = String(d?.text || rawMsg?.body || '');
      if (!text || peerId === session.user.userId) return;

      const threadId = String(
        d?.threadId || (peerId ? deterministicThreadId(session.user.userId, peerId) : '')
      );
      if (!threadId) return;

      const msgObj: ChatMessage = {
        id: String(d?.msgId || `m-push-${Date.now()}`),
        senderId: peerId || threadId,
        senderName: peerName,
        text,
        timestamp: String(
          d?.timestamp ||
            `Today, ${new Date().toTimeString().slice(0, 5)}`
        ),
        createdAtMs: Date.now(),
        sim: 'GoJiRa E2E',
      };

      setThreads((prev) => {
        const existing = prev.find((t) => t.id === threadId);
        if (existing) {
          if (existing.messages.some((m) => m.id === msgObj.id)) return prev;
          const updated: ChatThread = {
            ...existing,
            preview: text,
            time: new Date().toTimeString().slice(0, 5),
            unreadCount: activeThreadId === threadId ? 0 : existing.unreadCount + 1,
            messages: [...existing.messages, msgObj],
          };
          return [updated, ...prev.filter((t) => t.id !== threadId)];
        }
        const created: ChatThread = {
          id: threadId,
          peerUserId: peerId,
          sender: peerName,
          peerPhone: d?.senderPhone,
          avatarColor: d?.avatarColor || '#58b368',
          isUnsaved: false,
          isOnGojira: true,
          carrier: 'GoJiRa E2E',
          time: new Date().toTimeString().slice(0, 5),
          unreadCount: activeThreadId === threadId ? 0 : 1,
          preview: text,
          dateHeader: 'Today',
          updatedAtMs: Date.now(),
          messages: [msgObj],
        };
        return [created, ...prev];
      });

      const diPayload: DynamicIslandPayload = {
        id: msgObj.id,
        threadId,
        peerId,
        peerName,
        peerPhone: d?.senderPhone,
        avatarColor: d?.avatarColor || '#8f4a43',
        text,
        timestamp: msgObj.timestamp,
      };

      // Trigger Native JS Dynamic Island if APK + Overlay granted, else animated Web Dynamic Island
      const nativeRes = await showNativeReplyDynamicIsland(diPayload, session.user, false);
      if (!nativeRes.shown) {
        setIslandPayload(diPayload);
      }
    },
    [session?.user, activeThreadId]
  );

  // Send message handler (used by ChatView AND Dynamic Island inline replies!)
  const handleSendToThread = useCallback(
    async (thread: ChatThread, text: string) => {
      if (!session?.user) return;
      const msg = await sendRealtimeMessage({
        currentUser: session.user,
        thread,
        text,
      });

      setThreads((prev) => {
        const exists = prev.find((t) => t.id === thread.id);
        const base = exists || thread;
        const updated: ChatThread = {
          ...base,
          preview: `You: ${text}`,
          time: msg.timestamp.split(', ')[1] || 'Now',
          updatedAtMs: msg.createdAtMs,
          unreadCount: 0,
          messages: base.messages.some((m) => m.id === msg.id)
            ? base.messages
            : [...base.messages, msg],
        };
        return [updated, ...prev.filter((t) => t.id !== thread.id)];
      });
    },
    [session?.user]
  );

  const handleReplyByIds = useCallback(
    async (threadId: string, peerId: string, text: string) => {
      if (!session?.user) return;
      const existing =
        threads.find((t) => t.id === threadId) ||
        ({
          id: threadId,
          peerUserId: peerId,
          sender: peerId,
          avatarColor: '#58b368',
          isUnsaved: false,
          isOnGojira: true,
          carrier: 'GoJiRa E2E',
          time: 'Now',
          unreadCount: 0,
          preview: text,
          dateHeader: 'Today',
          updatedAtMs: Date.now(),
          messages: [],
        } as ChatThread);
      await handleSendToThread(existing, text);
    },
    [threads, session?.user, handleSendToThread]
  );

  // Wire Mach.notify.onMessage, Web MachNotify.onMessage, Mach.overlay.onMessage & Mach.background.onTick
  useEffect(() => {
    if (!session?.user) return;

    if (window.Mach?.notify?.onMessage) {
      window.Mach.notify.onMessage(handleIncomingPushMessage);
    }
    if (window.MachNotify?.onMessage) {
      window.MachNotify.onMessage(handleIncomingPushMessage);
    }
    if (window.Mach?.overlay?.onMessage) {
      window.Mach.overlay.onMessage(async (payload: any) => {
        if (payload?.type === 'gojira_island_reply' && payload?.text) {
          await handleReplyByIds(payload.threadId, payload.peerId, payload.text);
          showToast(`Replied to ${payload.peerName || 'contact'}`);
        }
      });
    }
    if (window.Mach?.background?.onTick) {
      window.Mach.background.onTick(() => {
        pollNotifyMessagesNow().catch(() => {});
      });
    }

    // Active thread realtime sync interval
    const syncTimer = window.setInterval(async () => {
      if (activeView === 'chat' && activeThreadId) {
        const msgs = await fetchSingleThreadMessages(activeThreadId);
        if (msgs.length > 0) {
          setThreads((prev) =>
            prev.map((t) =>
              t.id === activeThreadId && msgs.length !== t.messages.length
                ? {
                    ...t,
                    messages: msgs,
                    preview: msgs[msgs.length - 1].text,
                  }
                : t
            )
          );
        }
      } else if (activeView === 'inbox') {
        const list = await fetchUserInboxThreads(session.user.userId);
        if (list.length > 0) setThreads(list);
      }
    }, 6500);

    return () => clearInterval(syncTimer);
  }, [session?.user, activeView, activeThreadId, handleIncomingPushMessage, handleReplyByIds, showToast]);

  const handleOpenThreadId = async (threadId: string) => {
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
    );
    navigateTo('chat', threadId);
    const msgs = await fetchSingleThreadMessages(threadId);
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId && msgs.length >= t.messages.length
          ? { ...t, messages: msgs, unreadCount: 0 }
          : t
      )
    );
  };

  const handleOpenComposedThread = (thread: ChatThread) => {
    setThreads((prev) => {
      const exists = prev.some((t) => t.id === thread.id);
      return exists ? prev : [thread, ...prev];
    });
    navigateTo('chat', thread.id, true);
  };

  const handleLaunchReplyIsland = async () => {
    if (!session?.user) return;
    const sampleThread = threads[0];
    const di: DynamicIslandPayload = {
      id: `di-test-${Date.now()}`,
      threadId: sampleThread?.id || deterministicThreadId(session.user.userId, session.user.userId),
      peerId: sampleThread?.peerUserId || session.user.userId,
      peerName: sampleThread?.sender || session.user.name,
      peerPhone: sampleThread?.peerPhone || session.user.phoneE164,
      avatarColor: sampleThread?.avatarColor || '#8f4a43',
      text: sampleThread?.preview || 'Tap Reply to send an instant message from Dynamic Island',
      timestamp: 'Now',
    };

    if (isMachApkRuntime()) {
      const res = await showNativeReplyDynamicIsland(di, session.user, true);
      if (res.shown) {
        showToast('Reply Dynamic Island active over apps');
        return;
      }
    }
    setIslandPayload(di);
  };

  if (!session) {
    return (
      <>
        <OnboardingFlow
          hasBiometricVault={hasBioVault}
          onAuthenticated={(sess) => {
            setSession(sess);
            navigateTo('inbox', null, true);
          }}
          onShowToast={(msg) => showToast(msg)}
        />
        <div className={`snackbar-pill ${toast.visible ? 'show' : ''}`}>
          <span>{toast.text}</span>
        </div>
      </>
    );
  }

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;

  return (
    <div id="app-shell">
      <InboxView
        currentUser={session.user}
        threads={threads}
        pushedBack={activeView === 'chat'}
        notifyStatus={notifyStatus}
        isSyncing={isSyncing}
        onOpenThread={handleOpenThreadId}
        onOpenCompose={() => navigateTo('compose')}
        onOpenProfile={() => navigateTo('profile')}
        onDeleteThreads={async (ids) => {
          setThreads((prev) => prev.filter((t) => !ids.includes(t.id)));
          await removeThreadsFromInbox(session.user.userId, ids);
        }}
        onMarkReadThreads={(ids) => {
          setThreads((prev) =>
            prev.map((t) => (ids.includes(t.id) ? { ...t, unreadCount: 0 } : t))
          );
        }}
        onOpenSmartSheet={() => setSmartSheetOpen(true)}
        onShowToast={(msg) => showToast(msg)}
      />

      <ChatView
        active={activeView === 'chat'}
        thread={activeThread}
        allThreads={threads}
        currentUser={session.user}
        onBack={() => navigateTo('inbox', null, true)}
        onSendMessage={handleSendToThread}
        onUpdateThread={async (updated) => {
          setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          await saveThreadMutations(session.user.userId, updated);
        }}
        onDeleteThread={async (id) => {
          setThreads((prev) => prev.filter((t) => t.id !== id));
          navigateTo('inbox', null, true);
          await removeThreadsFromInbox(session.user.userId, [id]);
        }}
        onForwardMessage={handleSendToThread}
        onShowToast={showToast}
      />

      <ComposeView
        active={activeView === 'compose'}
        currentUser={session.user}
        threads={threads}
        onClose={() => navigateTo('inbox', null, true)}
        onOpenThread={handleOpenComposedThread}
        onShowToast={(msg) => showToast(msg)}
      />

      <ProfileView
        active={activeView === 'profile'}
        currentUser={session.user}
        notifyStatus={notifyStatus}
        onNotifyStatusChange={setNotifyStatus}
        onClose={() => navigateTo('inbox', null, true)}
        onTriggerTestIsland={handleLaunchReplyIsland}
        onSignOut={async () => {
          await unlinkBiometricCredentials();
          clearLocalSession();
          setSession(null);
          setThreads([]);
          setHasBioVault(false);
        }}
        onShowToast={(msg) => showToast(msg)}
      />

      {/* Web/Hybrid Interactive Spring-Goo Reply Dynamic Island */}
      <WebDynamicIsland
        payload={islandPayload}
        onDismiss={() => setIslandPayload(null)}
        onSendReply={handleReplyByIds}
        onOpenThread={(tid) => handleOpenThreadId(tid)}
      />

      {/* Quick Sparkle Action Sheet */}
      <div
        className={`bottom-sheet-backdrop ${smartSheetOpen ? 'active' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSmartSheetOpen(false);
        }}
      >
        <div className="bottom-sheet-panel">
          <div className="w-10 h-1 bg-[#d4c2c0] rounded-full mx-auto mb-4" />
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center gap-2.5">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2C12.3 7.4 16.6 11.7 22 12C16.6 12.3 12.3 16.6 12 22C11.7 16.6 7.4 12.3 2 12C7.4 11.7 11.7 7.4 12 2Z"
                  fill="#5282c1"
                />
              </svg>
              <span className="text-[18px] font-semibold text-[#201a19] font-outfit">
                GoJiRa Live Tools
              </span>
            </div>
            <p className="text-[13.5px] text-[#534341] leading-relaxed">
              Launch the interactive Reply Dynamic Island or sync pending push messages from Mach Notify right now.
            </p>
            <button
              type="button"
              onClick={async () => {
                setSmartSheetOpen(false);
                await handleLaunchReplyIsland();
              }}
              className="w-full py-3.5 rounded-full bg-[#fadad6] text-[#2c1513] font-medium active:scale-98"
            >
              Launch Reply Dynamic Island
            </button>
            <button
              type="button"
              onClick={async () => {
                setSmartSheetOpen(false);
                await refreshInbox();
                await pollNotifyMessagesNow();
                showToast('Inbox & Notify synced');
              }}
              className="w-full py-3.5 rounded-full bg-[#f3e6e4] text-[#201a19] font-medium active:scale-98"
            >
              Sync Conversations Now
            </button>
          </div>
        </div>
      </div>

      {/* Material Snackbar */}
      <div className={`snackbar-pill ${toast.visible ? 'show' : ''}`}>
        <span>{toast.text}</span>
        {toast.undoLabel && toast.onUndo && (
          <button
            type="button"
            onClick={() => {
              toast.onUndo?.();
              setToast((prev) => ({ ...prev, visible: false }));
            }}
            className="text-[#ffb4ab] font-semibold uppercase tracking-wide text-[12.5px]"
          >
            {toast.undoLabel}
          </button>
        )}
      </div>
    </div>
  );
}

export default App;
