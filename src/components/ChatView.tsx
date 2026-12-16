import React, { useEffect, useRef, useState } from 'react';
import type { ChatMessage, ChatThread, GojiraUser } from '../types/gojira';
import { AvatarCircle } from './AvatarCircle';
import { RichMessageText } from './RichMessageText';
import { triggerHaptic } from '../services/machBridge';

interface ChatViewProps {
  active: boolean;
  thread: ChatThread | null;
  allThreads: ChatThread[];
  currentUser: GojiraUser;
  onBack: () => void;
  onSendMessage: (thread: ChatThread, text: string) => Promise<void>;
  onUpdateThread: (updated: ChatThread) => Promise<void>;
  onDeleteThread: (threadId: string) => Promise<void>;
  onForwardMessage: (targetThread: ChatThread, text: string) => Promise<void>;
  onShowToast: (msg: string, undoLabel?: string, onUndo?: () => void) => void;
}

const QUICK_EMOJIS = ['😊', '❤️', '😂', '🙌', '👍', '🔥', '✨', '🚀'];

export const ChatView: React.FC<ChatViewProps> = ({
  active,
  thread,
  allThreads,
  currentUser,
  onBack,
  onSendMessage,
  onUpdateThread,
  onDeleteThread,
  onForwardMessage,
  onShowToast,
}) => {
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  // Multi-select message mode
  const [multiSelectIds, setMultiSelectIds] = useState<string[]>([]);
  const isMultiSelect = multiSelectIds.length > 0;

  // Long-press blur spotlight overlay
  const [spotlightMsg, setSpotlightMsg] = useState<ChatMessage | null>(null);
  const [spotlightTop, setSpotlightTop] = useState(110);
  const [pressingMsgId, setPressingMsgId] = useState<string | null>(null);

  // Bottom sheets inside chat
  const [sheetMode, setSheetMode] = useState<
    | null
    | { type: 'add_contact' }
    | { type: 'info'; msg: ChatMessage }
    | { type: 'forward'; msg: ChatMessage }
    | { type: 'more' }
    | { type: 'link'; linkType: 'phone' | 'ussd' | 'calendar'; val: string }
  >(null);
  const [newContactName, setNewContactName] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdFiredRef = useRef(false);

  useEffect(() => {
    setMultiSelectIds([]);
    setSpotlightMsg(null);
    setSheetMode(null);
    setEmojiOpen(false);
  }, [thread?.id, active]);

  useEffect(() => {
    if (active && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [active, thread?.messages.length]);

  const copyText = (txt: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(txt).catch(() => {});
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      // ignore
    }
    document.body.removeChild(ta);
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!thread || sending) return;
    const clean = inputText.trim();
    if (!clean) {
      onShowToast('Type a message to send');
      return;
    }
    setSending(true);
    setInputText('');
    triggerHaptic('light');
    try {
      await onSendMessage(thread, clean);
    } finally {
      setSending(false);
    }
  };

  const toggleMultiId = (msgId: string) => {
    setMultiSelectIds((prev) =>
      prev.includes(msgId) ? prev.filter((x) => x !== msgId) : [...prev, msgId]
    );
  };

  const handleBubblePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    msg: ChatMessage
  ) => {
    if ((e.target as HTMLElement).classList.contains('sms-link')) return;
    const el = e.currentTarget;
    holdFiredRef.current = false;
    setPressingMsgId(msg.id);

    holdTimerRef.current = window.setTimeout(() => {
      holdFiredRef.current = true;
      setPressingMsgId(null);
      triggerHaptic('medium');
      if (isMultiSelect) {
        toggleMultiId(msg.id);
      } else {
        const rect = el.getBoundingClientRect();
        const shell = document.getElementById('app-shell')?.getBoundingClientRect();
        const rawTop = rect.top - (shell?.top || 0);
        const maxTop = (shell?.height || 700) - 390;
        setSpotlightTop(Math.max(76, Math.min(rawTop, maxTop)));
        setSpotlightMsg(msg);
      }
    }, 360);
  };

  const clearBubbleHold = () => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setPressingMsgId(null);
  };

  const handleSmartLinkTap = (type: 'phone' | 'ussd' | 'calendar', val: string) => {
    if (type === 'calendar') {
      onShowToast(`Reminder saved for "${val}"`);
      return;
    }
    setSheetMode({ type: 'link', linkType: type, val });
  };

  if (!thread) {
    return <section className="view-layer view-chat" aria-hidden="true" />;
  }

  const hasText = inputText.trim().length > 0;

  return (
    <section
      id="view-chat"
      className={`view-layer view-chat ${active ? 'active' : ''}`}
      aria-hidden={!active}
    >
      {/* Top App Bar */}
      {!isMultiSelect ? (
        <header className="px-2.5 pt-draw-under pb-2.5 flex items-center justify-between bg-[#fbf1ef] z-10">
          <div className="flex items-center gap-2 min-w-0">
            <button
              id="btn-chat-back"
              type="button"
              aria-label="Back to inbox"
              onClick={() => {
                triggerHaptic('light');
                onBack();
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#201a19] hover:bg-[#f1e4e2] active:scale-90 transition-all shrink-0"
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

            <AvatarCircle
              color={thread.avatarColor}
              size={40}
              badgeOnGojira={thread.isOnGojira}
            />

            <div className="flex flex-col min-w-0 pl-1">
              <h2 className="text-[17px] font-medium text-[#201a19] truncate leading-tight">
                {thread.sender}
              </h2>
              <span className="text-[11.5px] text-[#786664] truncate">
                {thread.isOnGojira ? 'GoJiRa E2E • Encrypted' : thread.carrier}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label="Call contact"
              onClick={() => {
                if (thread.peerPhone) {
                  setSheetMode({ type: 'link', linkType: 'phone', val: thread.peerPhone });
                } else {
                  onShowToast(`Calling ${thread.sender}...`);
                }
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#463b3a] hover:bg-[#f1e4e2] active:scale-90 transition-all"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6.62 10.79a15.053 15.053 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.25 1.01l-2.2 2.2z" />
              </svg>
            </button>

            <button
              type="button"
              aria-label="More options"
              onClick={() => setSheetMode({ type: 'more' })}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#463b3a] hover:bg-[#f1e4e2] active:scale-90 transition-all"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="5" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="12" cy="19" r="1.8" />
              </svg>
            </button>
          </div>
        </header>
      ) : (
        <header className="px-3 pt-draw-under pb-2.5 flex items-center justify-between bg-[#f8dfdc] z-10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMultiSelectIds([])}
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
              {multiSelectIds.length} selected
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const textBlock = thread.messages
                  .filter((m) => multiSelectIds.includes(m.id))
                  .map((m) => m.text)
                  .join('\n\n');
                copyText(textBlock);
                setMultiSelectIds([]);
                onShowToast('Selected messages copied');
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#201a19] hover:bg-[#edd0cd] active:scale-90"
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
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            </button>

            <button
              type="button"
              onClick={async () => {
                const count = multiSelectIds.length;
                const remaining = thread.messages.filter(
                  (m) => !multiSelectIds.includes(m.id)
                );
                const updated: ChatThread = {
                  ...thread,
                  messages: remaining,
                  preview: remaining.length
                    ? remaining[remaining.length - 1].text
                    : 'No messages',
                };
                setMultiSelectIds([]);
                await onUpdateThread(updated);
                onShowToast(`Deleted ${count} message${count > 1 ? 's' : ''}`);
              }}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#8f4a43] hover:bg-[#edd0cd] active:scale-90"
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

      {/* Rounded Inner Sheet for Messages */}
      <div
        ref={scrollRef}
        className="chat-scroll flex-1 bg-[#fffaf9] rounded-t-[28px] overflow-y-auto px-3.5 pt-3 pb-6 flex flex-col"
      >
        {thread.isUnsaved && !thread.bannerDismissed && (
          <div className="bg-[#f7ecea] rounded-[24px] p-4 mb-5 relative transition-all duration-300">
            <button
              type="button"
              aria-label="Close banner"
              onClick={() => onUpdateThread({ ...thread, bannerDismissed: true })}
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center text-[#201a19] hover:bg-[#eadad8] active:scale-90"
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>

            <div className="flex items-start gap-3.5 pr-7">
              <div className="w-11 h-11 rounded-full bg-[#8f4a43] text-white flex items-center justify-center shrink-0 mt-0.5">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                </svg>
              </div>
              <div>
                <h3 className="text-[16px] font-medium text-[#201a19] leading-snug">
                  Save {thread.sender}?
                </h3>
                <p className="text-[13.5px] text-[#534341] mt-1 leading-snug">
                  Saving this number lets you label this conversation
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-5 mt-4 pr-1">
              <button
                type="button"
                onClick={async () => {
                  const name = thread.sender;
                  await onDeleteThread(thread.id);
                  onShowToast(`Reported ${name} & removed thread`);
                }}
                className="px-3 py-1.5 rounded-full text-[13.5px] font-medium text-[#8f4a43] hover:bg-[#eddcd9] active:scale-95"
              >
                Report spam
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewContactName('');
                  setSheetMode({ type: 'add_contact' });
                }}
                className="px-3 py-1.5 rounded-full text-[13.5px] font-medium text-[#8f4a43] hover:bg-[#eddcd9] active:scale-95"
              >
                Add contact
              </button>
            </div>
          </div>
        )}

        {/* Messages Feed */}
        {thread.messages.length > 0 ? (
          <div className="flex-1 flex flex-col justify-end gap-3">
            <div className="text-center text-[11.5px] font-medium text-[#786664] my-2">
              {thread.dateHeader}
            </div>
            {thread.messages.map((msg) => {
              const isIncoming = msg.senderId !== currentUser.userId || thread.peerUserId === currentUser.userId && msg.id.startsWith('m-welcome');
              const incomingStyle = msg.senderId !== currentUser.userId;
              const isSelected = multiSelectIds.includes(msg.id);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    incomingStyle ? 'items-start' : 'items-end'
                  } w-full`}
                >
                  <div
                    className={`flex items-center gap-2.5 w-full ${
                      incomingStyle ? 'justify-start' : 'justify-end'
                    }`}
                  >
                    {isMultiSelect && incomingStyle && (
                      <div
                        className={`w-6 h-6 rounded-full border-2 ${
                          isSelected
                            ? 'bg-[#8f4a43] border-[#8f4a43] text-white'
                            : 'border-[#8d7977]'
                        } flex items-center justify-center shrink-0`}
                      >
                        {isSelected && (
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </div>
                    )}

                    <div
                      onPointerDown={(e) => handleBubblePointerDown(e, msg)}
                      onPointerUp={clearBubbleHold}
                      onPointerLeave={clearBubbleHold}
                      onPointerCancel={clearBubbleHold}
                      onClick={() => {
                        if (holdFiredRef.current) return;
                        if (isMultiSelect) toggleMultiId(msg.id);
                      }}
                      className={`msg-bubble ${
                        incomingStyle ? 'incoming' : 'outgoing'
                      } ${pressingMsgId === msg.id ? 'pressing' : ''} animate-bubble-in`}
                    >
                      <div>
                        <RichMessageText
                          text={msg.text}
                          onSmartLinkTap={handleSmartLinkTap}
                        />
                      </div>
                      {msg.starred && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[#8f4a43] font-medium">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="#8f4a43">
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                          </svg>
                          <span>Starred</span>
                        </div>
                      )}
                    </div>

                    {isMultiSelect && !incomingStyle && (
                      <div
                        className={`w-6 h-6 rounded-full border-2 ${
                          isSelected
                            ? 'bg-[#8f4a43] border-[#8f4a43] text-white'
                            : 'border-[#8d7977]'
                        } flex items-center justify-center shrink-0`}
                      >
                        {isSelected && (
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </div>
                    )}
                  </div>

                  {incomingStyle ? (
                    <div className="flex items-center gap-1.5 mt-1.5 pl-1 text-[11.5px] font-medium text-[#2c7a47]">
                      <span>•</span>
                      <span>{msg.sim || (isIncoming ? 'GoJiRa E2E' : 'GoJiRa')}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 mt-1 pr-1 text-[11px] text-[#786664]">
                      <span>{msg.timestamp.split(', ')[1] || msg.timestamp} • GoJiRa</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-6">
            <div className="w-16 h-16 rounded-full bg-[#f6ebe9] flex items-center justify-center mb-3 text-[#8f4a43]">
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <p className="text-[15px] font-medium text-[#201a19]">
              Start chatting with {thread.sender}
            </p>
            <p className="text-[13px] text-[#786664] mt-1">
              Messages sync live across devices via Levity & Mach Notify.
            </p>
          </div>
        )}
      </div>

      {/* Quick Emoji Row when toggled */}
      {emojiOpen && (
        <div className="bg-[#fffaf9] px-4 py-2 flex items-center justify-between border-t border-[#f2e5e3]">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setInputText((prev) => prev + em)}
              className="text-[22px] w-9 h-9 rounded-full hover:bg-[#f6ebe9] active:scale-90 transition-transform"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Bottom Input Bar */}
      <form
        onSubmit={handleSend}
        className="bg-[#fffaf9] px-3 pt-2 pb-draw-under flex items-end gap-2"
      >
        <div className="flex-1 min-h-[48px] bg-[#f6ebe9] rounded-[26px] px-2.5 py-1 flex items-center gap-1.5 transition-all focus-within:ring-1 focus-within:ring-[#d7c0bd]">
          <button
            type="button"
            aria-label="Quick attachments"
            onClick={() => setEmojiOpen((prev) => !prev)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#473c3b] hover:bg-[#eadad8] active:scale-90 transition-all shrink-0"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            >
              <circle cx="12" cy="12" r="9.5" />
              <line x1="12" y1="8.5" x2="12" y2="15.5" />
              <line x1="8.5" y1="12" x2="15.5" y2="12" />
            </svg>
          </button>

          <input
            id="chat-message-input"
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={thread.isOnGojira ? 'GoJiRa E2E • Message' : `${thread.carrier} • Text`}
            autoComplete="off"
            className="flex-1 bg-transparent border-none outline-none text-[15.5px] text-[#201a19] placeholder-[#6f5e5c] py-1.5 min-w-0"
          />

          <button
            type="button"
            aria-label="Emoji"
            onClick={() => setEmojiOpen((prev) => !prev)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#473c3b] hover:bg-[#eadad8] active:scale-90 transition-all shrink-0"
          >
            <svg
              width="21"
              height="21"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9.5" />
              <path d="M8.5 14.2c.9 1.4 2.1 2.1 3.5 2.1s2.6-.7 3.5-2.1" />
              <circle cx="9" cy="9.8" r="1" fill="currentColor" />
              <circle cx="15" cy="9.8" r="1" fill="currentColor" />
            </svg>
          </button>
        </div>

        <button
          id="btn-mic-or-send"
          type={hasText ? 'submit' : 'button'}
          onClick={() => {
            if (!hasText && !sending) {
              onShowToast('Type a message to send via GoJiRa E2E');
            }
          }}
          aria-label="Send message"
          className="w-12 h-12 rounded-full text-[#261e07] flex items-center justify-center shrink-0 shadow-2xs active:scale-90 transition-all duration-300"
          style={{ backgroundColor: hasText ? '#fadad6' : '#f8e5b2' }}
        >
          {sending ? (
            <span className="btn-spinner" />
          ) : hasText ? (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
              <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
            </svg>
          ) : (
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
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          )}
        </button>
      </form>

      {/* Long-Press Blur Spotlight & 6-Action Context Menu */}
      <div
        className={`longpress-overlay ${spotlightMsg ? 'active' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSpotlightMsg(null);
        }}
      >
        {spotlightMsg && (
          <div
            style={{ top: `${spotlightTop}px` }}
            className="absolute left-3.5 right-3.5 z-[65] flex flex-col pointer-events-none"
          >
            <div
              className={`flex flex-col ${
                spotlightMsg.senderId !== currentUser.userId ? 'items-start' : 'items-end'
              } w-full`}
            >
              <div
                className={`msg-bubble ${
                  spotlightMsg.senderId !== currentUser.userId ? 'incoming' : 'outgoing'
                } spotlight-bubble`}
              >
                <RichMessageText
                  text={spotlightMsg.text}
                  onSmartLinkTap={handleSmartLinkTap}
                />
              </div>
            </div>

            <div
              className={`context-menu-card ${
                spotlightMsg.senderId === currentUser.userId ? 'align-right' : ''
              }`}
            >
              <div
                className="context-item"
                onClick={() => {
                  const target = spotlightMsg;
                  setSpotlightMsg(null);
                  setSheetMode({ type: 'forward', msg: target });
                }}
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
                  <polyline points="13 17 18 12 13 7" />
                  <polyline points="6 17 11 12 6 7" />
                </svg>
                <span>Forward</span>
              </div>

              <div
                className="context-item"
                onClick={() => {
                  copyText(spotlightMsg.text);
                  setSpotlightMsg(null);
                  onShowToast('Message copied');
                }}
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
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>Copy</span>
              </div>

              <div
                className="context-item"
                onClick={async () => {
                  const target = spotlightMsg;
                  setSpotlightMsg(null);
                  const nextStar = !target.starred;
                  const updated: ChatThread = {
                    ...thread,
                    messages: thread.messages.map((m) =>
                      m.id === target.id ? { ...m, starred: nextStar } : m
                    ),
                  };
                  await onUpdateThread(updated);
                  onShowToast(nextStar ? 'Message starred' : 'Star removed');
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill={spotlightMsg.starred ? '#8f4a43' : 'none'}
                  stroke={spotlightMsg.starred ? '#8f4a43' : 'currentColor'}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
                <span>{spotlightMsg.starred ? 'Unstar' : 'Star'}</span>
              </div>

              <div
                className="context-item"
                onClick={async () => {
                  const target = spotlightMsg;
                  setSpotlightMsg(null);
                  const prevMessages = [...thread.messages];
                  const remaining = prevMessages.filter((m) => m.id !== target.id);
                  const updated: ChatThread = {
                    ...thread,
                    messages: remaining,
                    preview: remaining.length
                      ? remaining[remaining.length - 1].text
                      : 'No messages',
                  };
                  await onUpdateThread(updated);
                  onShowToast('Message deleted', 'Undo', async () => {
                    await onUpdateThread({
                      ...thread,
                      messages: prevMessages,
                      preview: prevMessages[prevMessages.length - 1]?.text || 'No messages',
                    });
                  });
                }}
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
                  <line x1="10" y1="11" x2="10" y2="17" />
                  <line x1="14" y1="11" x2="14" y2="17" />
                </svg>
                <span>Delete</span>
              </div>

              <div
                className="context-item"
                onClick={() => {
                  const id = spotlightMsg.id;
                  setSpotlightMsg(null);
                  setMultiSelectIds([id]);
                }}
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
                  <polyline points="3 7 5 9 9 5" />
                  <line x1="13" y1="7" x2="21" y2="7" />
                  <polyline points="3 17 5 19 9 15" />
                  <line x1="13" y1="17" x2="21" y2="17" />
                </svg>
                <span>Select more</span>
              </div>

              <div
                className="context-item"
                onClick={() => {
                  const target = spotlightMsg;
                  setSpotlightMsg(null);
                  setSheetMode({ type: 'info', msg: target });
                }}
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
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <span>Info</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chat Context Bottom Sheet */}
      <div
        className={`bottom-sheet-backdrop ${sheetMode ? 'active' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSheetMode(null);
        }}
      >
        <div className="bottom-sheet-panel">
          <div className="w-10 h-1 bg-[#d4c2c0] rounded-full mx-auto mb-4" />

          {sheetMode?.type === 'add_contact' && (
            <div className="flex flex-col gap-3.5">
              <div className="text-[18px] font-semibold text-[#201a19] font-outfit">
                Save conversation name
              </div>
              <div className="text-[13px] text-[#6d5c5a]">
                Contact: <span className="font-semibold text-[#201a19]">{thread.sender}</span>
              </div>
              <input
                type="text"
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                placeholder="Enter contact name"
                className="w-full px-4 py-3 rounded-2xl bg-[#f3e6e4] text-[#201a19] outline-none text-[15px]"
              />
              <button
                type="button"
                disabled={busyAction}
                onClick={async () => {
                  if (!newContactName.trim()) {
                    onShowToast('Please enter a contact name');
                    return;
                  }
                  setBusyAction(true);
                  await onUpdateThread({
                    ...thread,
                    sender: newContactName.trim(),
                    isUnsaved: false,
                  });
                  setBusyAction(false);
                  setSheetMode(null);
                  onShowToast(`Saved ${newContactName.trim()}`);
                }}
                className="w-full py-3.5 rounded-full bg-[#8f4a43] text-white font-medium flex items-center justify-center gap-2"
              >
                {busyAction && <span className="btn-spinner" />}
                <span>Save contact</span>
              </button>
            </div>
          )}

          {sheetMode?.type === 'info' && (
            <div className="flex flex-col gap-3.5">
              <div className="text-[18px] font-semibold text-[#201a19] font-outfit">
                Message details
              </div>
              <div className="bg-[#f4e8e6] rounded-2xl p-4 flex flex-col gap-2.5 text-[14px]">
                <div className="flex justify-between">
                  <span className="text-[#786664]">Transport</span>
                  <span className="font-medium text-[#201a19]">GoJiRa Cloud + Push</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#786664]">From</span>
                  <span className="font-medium text-[#201a19]">
                    {sheetMode.msg.senderId === currentUser.userId
                      ? 'You'
                      : sheetMode.msg.senderName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#786664]">Channel</span>
                  <span className="font-medium text-[#2c7a47]">
                    {sheetMode.msg.sim || 'GoJiRa E2E'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#786664]">Timestamp</span>
                  <span className="font-medium text-[#201a19]">{sheetMode.msg.timestamp}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSheetMode(null)}
                className="w-full py-3 rounded-full bg-[#fadad6] text-[#2c1513] font-medium"
              >
                Done
              </button>
            </div>
          )}

          {sheetMode?.type === 'forward' && (
            <div className="flex flex-col gap-3">
              <div className="text-[18px] font-semibold text-[#201a19] font-outfit">
                Forward message to
              </div>
              <div className="p-3 rounded-2xl bg-[#f3e6e4] text-[13px] text-[#534341] line-clamp-2">
                {sheetMode.msg.text}
              </div>
              <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto mt-1">
                {allThreads.slice(0, 8).map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    disabled={busyAction}
                    onClick={async () => {
                      setBusyAction(true);
                      await onForwardMessage(target, sheetMode.msg.text);
                      setBusyAction(false);
                      setSheetMode(null);
                      onShowToast(`Forwarded to ${target.sender}`);
                    }}
                    className="flex items-center justify-between p-2.5 rounded-2xl hover:bg-[#f2e5e3] active:scale-98"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarCircle color={target.avatarColor} size={38} />
                      <span className="font-medium text-[15px] text-[#201a19] truncate">
                        {target.sender}
                      </span>
                    </div>
                    <span className="text-[13px] font-semibold text-[#8f4a43]">Send</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {sheetMode?.type === 'more' && (
            <div className="flex flex-col gap-2">
              <div className="text-[17px] font-semibold text-[#201a19] mb-1 font-outfit">
                {thread.sender}
              </div>
              <button
                type="button"
                onClick={async () => {
                  const muted = !thread.muted;
                  await onUpdateThread({ ...thread, muted });
                  setSheetMode(null);
                  onShowToast(
                    muted
                      ? `Muted ${thread.sender}`
                      : `Unmuted ${thread.sender}`
                  );
                }}
                className="w-full py-3 px-4 rounded-2xl bg-[#f4e8e6] text-left font-medium text-[#201a19] active:scale-98"
              >
                {thread.muted ? 'Unmute notifications' : 'Mute notifications'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setBusyAction(true);
                  await onDeleteThread(thread.id);
                  setBusyAction(false);
                  setSheetMode(null);
                  onShowToast('Conversation deleted');
                }}
                className="w-full py-3 px-4 rounded-2xl bg-[#f4e8e6] text-left font-medium text-[#8f4a43] flex items-center justify-between active:scale-98"
              >
                <span>Delete conversation</span>
                {busyAction && <span className="btn-spinner" />}
              </button>
            </div>
          )}

          {sheetMode?.type === 'link' && (
            <div className="flex flex-col gap-3">
              <div className="text-[18px] font-semibold text-[#201a19] font-outfit">
                {sheetMode.linkType === 'ussd'
                  ? `USSD Code ${sheetMode.val}`
                  : sheetMode.val}
              </div>
              <p className="text-[13.5px] text-[#6d5c5a]">
                {sheetMode.linkType === 'ussd'
                  ? 'Carrier service code action'
                  : 'Choose an action for this phone number'}
              </p>
              <button
                type="button"
                onClick={() => {
                  copyText(sheetMode.val);
                  setSheetMode(null);
                  onShowToast('Number copied to clipboard');
                }}
                className="w-full py-3.5 px-4 rounded-2xl bg-[#f3e6e4] text-[#201a19] font-medium text-left"
              >
                Copy {sheetMode.val}
              </button>
              <a
                href={`tel:${sheetMode.val}`}
                onClick={() => setSheetMode(null)}
                className="w-full py-3.5 px-4 rounded-2xl bg-[#fadad6] text-[#2c1513] font-medium text-center no-underline block"
              >
                Open in Phone Dialer
              </a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
