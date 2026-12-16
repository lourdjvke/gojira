import React, { useRef, useState } from 'react';
import type { ChatThread, GojiraUser, NotifyStatusSnapshot } from '../types/gojira';
import { AvatarCircle } from './AvatarCircle';
import { triggerHaptic } from '../services/machBridge';

interface InboxViewProps {
  currentUser: GojiraUser;
  threads: ChatThread[];
  pushedBack: boolean;
  notifyStatus: NotifyStatusSnapshot;
  isSyncing: boolean;
  onOpenThread: (threadId: string) => void;
  onOpenCompose: () => void;
  onOpenProfile: () => void;
  onDeleteThreads: (threadIds: string[]) => Promise<void>;
  onMarkReadThreads: (threadIds: string[]) => void;
  onOpenSmartSheet: () => void;
  onShowToast: (msg: string) => void;
}

export const InboxView: React.FC<InboxViewProps> = ({
  threads,
  pushedBack,
  notifyStatus,
  isSyncing,
  onOpenThread,
  onOpenCompose,
  onOpenProfile,
  onDeleteThreads,
  onMarkReadThreads,
  onOpenSmartSheet,
  onShowToast,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [fabCollapsed, setFabCollapsed] = useState(false);

  const lastScrollTopRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isSelecting = selectedIds.length > 0;
  const q = searchQuery.trim().toLowerCase();
  const visibleThreads = q
    ? threads.filter(
        (t) =>
          t.sender.toLowerCase().includes(q) ||
          (t.peerPhone || '').toLowerCase().includes(q) ||
          t.preview.toLowerCase().includes(q)
      )
    : threads;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleScroll = (e: React.UIEvent<HTMLElement>) => {
    const st = e.currentTarget.scrollTop;
    if (st > 35 && st > lastScrollTopRef.current) {
      setFabCollapsed(true);
    } else if (st < lastScrollTopRef.current - 6 || st <= 15) {
      setFabCollapsed(false);
    }
    lastScrollTopRef.current = st;
  };

  const handleRowPointerDown = (threadId: string) => {
    longPressTriggeredRef.current = false;
    holdTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      triggerHaptic('medium');
      toggleSelect(threadId);
    }, 380);
  };

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  return (
    <section
      id="view-inbox"
      className={`view-layer view-inbox ${pushedBack ? 'pushed-back' : ''}`}
    >
      {/* Top App Bar (Default Mode) */}
      {!searchOpen && !isSelecting && (
        <header className="px-4 pt-draw-under pb-3 flex items-center justify-between transition-all duration-300">
          <div className="flex items-center gap-1.5 select-none pl-1">
            <span className="text-[21px] font-medium tracking-tight font-outfit">
              <span style={{ color: '#4285F4' }}>G</span>
              <span style={{ color: '#EA4335' }}>o</span>
              <span style={{ color: '#FBBC05' }}>J</span>
              <span style={{ color: '#4285F4' }}>i</span>
              <span style={{ color: '#34A853' }}>R</span>
              <span style={{ color: '#EA4335' }}>a</span>
            </span>
            <span className="text-[21px] font-normal text-[#473c3b] font-outfit">
              Messages
            </span>
            {isSyncing && (
              <span className="btn-spinner text-[#8f4a43] ml-1.5" style={{ width: 13, height: 13 }} />
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              id="btn-open-search"
              type="button"
              aria-label="Search messages"
              onClick={() => {
                setSearchOpen(true);
                setTimeout(() => searchInputRef.current?.focus(), 60);
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#201a19] hover:bg-[#f2e5e3] active:scale-90 transition-all"
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7.5" />
                <line x1="20.5" y1="20.5" x2="16.35" y2="16.35" />
              </svg>
            </button>

            <button
              id="btn-profile"
              type="button"
              aria-label="Account profile & permissions"
              onClick={() => {
                triggerHaptic('light');
                onOpenProfile();
              }}
              className="relative w-9 h-9 rounded-full border border-[#d7c6c4] bg-[#f7ecea] flex items-center justify-center overflow-visible active:scale-90 transition-transform shadow-2xs"
            >
              <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
                <circle cx="16" cy="16" r="14" fill="#edf4ee" />
                <path
                  d="M16 6C13 10 10 13 10 17.5C10 21 12.7 24 16 24C19.3 24 22 21 22 17.5C22 13 19 10 16 6Z"
                  fill="#1e7e34"
                />
                <path
                  d="M16 10L13.5 16H16L15 21L19 15H16.5L16 10Z"
                  fill="#a8e6cf"
                />
              </svg>
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#fbf1ef] ${
                  notifyStatus.subscribed ? 'bg-[#2c7a47]' : 'bg-[#d97706]'
                }`}
              />
            </button>
          </div>
        </header>
      )}

      {/* Search Mode Top App Bar */}
      {searchOpen && !isSelecting && (
        <header className="px-3 pt-draw-under pb-2.5 flex items-center gap-2">
          <div className="flex-1 h-12 bg-[#f3e6e4] rounded-full px-3 flex items-center gap-2 shadow-inner">
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#201a19] active:scale-90 transition-transform"
            >
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </button>
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations & numbers..."
              className="flex-1 bg-transparent border-none outline-none text-[15px] text-[#201a19] placeholder-[#786664]"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#534341] active:scale-90"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            )}
          </div>
        </header>
      )}

      {/* Multi-Select Action Bar */}
      {isSelecting && (
        <header className="px-3 pt-draw-under pb-2.5 flex items-center justify-between bg-[#f8dfdc] rounded-b-2xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#201a19] active:scale-90"
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            <span className="text-[19px] font-medium text-[#201a19]">
              {selectedIds.length}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Mark as read"
              onClick={() => {
                onMarkReadThreads(selectedIds);
                setSelectedIds([]);
                onShowToast('Marked as read');
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#201a19] hover:bg-[#edd0cd] active:scale-90 transition-all"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                <path d="m16 19 2 2 4-4" />
              </svg>
            </button>

            <button
              type="button"
              title="Delete"
              onClick={async () => {
                const count = selectedIds.length;
                const ids = [...selectedIds];
                setSelectedIds([]);
                await onDeleteThreads(ids);
                onShowToast(`${count} conversation${count > 1 ? 's' : ''} deleted`);
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#8f4a43] hover:bg-[#edd0cd] active:scale-90 transition-all"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
            </button>
          </div>
        </header>
      )}

      {/* Rounded Top Sheet Thread List */}
      <main id="inbox-list-container" className="inbox-sheet" onScroll={handleScroll}>
        {visibleThreads.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {visibleThreads.map((t, index) => {
              const isSelected = selectedIds.includes(t.id);
              const isUnread = t.unreadCount > 0;
              return (
                <div
                  key={t.id}
                  style={{ animationDelay: `${Math.min(index * 28, 220)}ms` }}
                  className={`thread-row animate-row-in ${isSelected ? 'selected-row' : ''}`}
                  onPointerDown={() => handleRowPointerDown(t.id)}
                  onPointerUp={clearHold}
                  onPointerLeave={clearHold}
                  onPointerCancel={clearHold}
                  onClick={() => {
                    if (longPressTriggeredRef.current) return;
                    if (isSelecting) {
                      toggleSelect(t.id);
                    } else {
                      triggerHaptic('light');
                      onOpenThread(t.id);
                    }
                  }}
                >
                  {isSelected ? (
                    <div className="w-[46px] h-[46px] rounded-full bg-[#8f4a43] text-white flex items-center justify-center shrink-0 shadow-xs">
                      <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                  ) : (
                    <AvatarCircle
                      color={t.avatarColor}
                      size={46}
                      badgeOnGojira={t.isOnGojira}
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[16px] ${
                          isUnread ? 'font-semibold text-[#1f1918]' : 'font-medium text-[#2c2423]'
                        } truncate`}
                      >
                        {t.sender}
                      </span>
                      <span
                        className={`text-[12px] ${
                          isUnread ? 'font-semibold text-[#8f4a43]' : 'font-normal text-[#786664]'
                        } shrink-0`}
                      >
                        {t.time}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-[13.5px] ${
                          isUnread ? 'font-medium text-[#201a19]' : 'font-normal text-[#6d5c5a]'
                        } truncate`}
                      >
                        {t.preview}
                      </p>
                      {isUnread && (
                        <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#8f4a43] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center px-8 pt-20 pb-10">
            <div className="w-24 h-24 rounded-full bg-[#f5e7e5] flex items-center justify-center mb-5 shadow-2xs">
              <svg
                width="42"
                height="42"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#8f4a43"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                <line x1="9" y1="10" x2="15" y2="10" />
              </svg>
            </div>
            <h3 className="text-[19px] font-semibold text-[#201a19] mb-1.5 font-outfit">
              {q ? 'No matching chats' : 'No conversations yet'}
            </h3>
            <p className="text-[14px] text-[#6d5c5a] leading-relaxed mb-6">
              {q
                ? `Nothing matched "${searchQuery}". Try another name or number.`
                : 'Tap Start chat below to message anyone from your Contacts or the GoJiRa directory.'}
            </p>
            {!q && (
              <button
                type="button"
                onClick={onOpenCompose}
                className="px-5 py-2.5 rounded-full bg-[#fadad6] text-[#2c1513] font-medium text-[14px] active:scale-95 transition-transform"
              >
                Start a conversation
              </button>
            )}
          </div>
        )}
      </main>

      {/* Dual Floating Action Buttons */}
      <div className={`fab-stack ${fabCollapsed ? 'collapsed' : ''}`}>
        <button
          id="btn-fab-gemini"
          type="button"
          aria-label="Quick Relay & Dynamic Island"
          onClick={() => {
            triggerHaptic('light');
            onOpenSmartSheet();
          }}
          className="fab-gemini"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2C12.3 7.4 16.6 11.7 22 12C16.6 12.3 12.3 16.6 12 22C11.7 16.6 7.4 12.3 2 12C7.4 11.7 11.7 7.4 12 2Z"
              fill="#5282c1"
            />
          </svg>
        </button>

        <button
          id="btn-fab-start-chat"
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onOpenCompose();
          }}
          className="fab-start-chat"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
          <span className="fab-chat-label">Start chat</span>
        </button>
      </div>
    </section>
  );
};
