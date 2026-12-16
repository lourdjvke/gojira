import React, { useEffect, useState } from 'react';
import type { ChatThread, DeviceContact, GojiraUser } from '../types/gojira';
import { AvatarCircle } from './AvatarCircle';
import {
  fetchDirectoryIndex,
  resolveDirectoryPhoneMap,
  startOrOpenDirectThread,
} from '../services/gojiraApi';
import { fetchDeviceContactsPage, isMachApkRuntime, triggerHaptic } from '../services/machBridge';

interface ComposeViewProps {
  active: boolean;
  currentUser: GojiraUser;
  threads: ChatThread[];
  onClose: () => void;
  onOpenThread: (thread: ChatThread) => void;
  onShowToast: (msg: string) => void;
}

const CONTACTS_PAGE_SIZE = 35;

export const ComposeView: React.FC<ComposeViewProps> = ({
  active,
  currentUser,
  threads,
  onClose,
  onOpenThread,
  onShowToast,
}) => {
  const isApk = isMachApkRuntime();
  const [recipientQuery, setRecipientQuery] = useState('');
  const [creatingDirect, setCreatingDirect] = useState(false);

  // Real GoJiRa registered users from Levity directory
  const [directoryUsers, setDirectoryUsers] = useState<GojiraUser[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  // Device Android Contacts (paginated via Mach.contacts.getAll)
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [contactsTotal, setContactsTotal] = useState(0);
  const [contactsOffset, setContactsOffset] = useState(0);
  const [contactsGranted, setContactsGranted] = useState<boolean | null>(null);
  const [loadingContacts, setLoadingContacts] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setLoadingDirectory(true);
    fetchDirectoryIndex()
      .then((dir) => {
        if (cancelled) return;
        const list = Object.values(dir.usersById || {}).sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        setDirectoryUsers(list);
      })
      .finally(() => {
        if (!cancelled) setLoadingDirectory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const loadContactsPage = async (offset: number, reset = false) => {
    setLoadingContacts(true);
    const phoneMap = await resolveDirectoryPhoneMap();
    const res = await fetchDeviceContactsPage({
      limit: CONTACTS_PAGE_SIZE,
      offset,
      query: recipientQuery.trim(),
      directoryPhones: phoneMap,
      fallbackDialCode: currentUser.dialCode,
    });
    setLoadingContacts(false);
    setContactsGranted(res.permissionGranted);
    if (res.ok) {
      setContactsTotal(res.total);
      setContactsOffset(offset + res.contacts.length);
      setContacts((prev) => (reset ? res.contacts : [...prev, ...res.contacts]));
    }
  };

  useEffect(() => {
    if (active && isApk && contactsGranted === null) {
      loadContactsPage(0, true);
    }
  }, [active]);

  const handleStartDirect = async () => {
    const val = recipientQuery.trim();
    if (!val) return;
    setCreatingDirect(true);
    triggerHaptic('light');
    try {
      const thread = await startOrOpenDirectThread({
        currentUser,
        fallbackNameOrPhone: val,
      });
      setRecipientQuery('');
      onOpenThread(thread);
    } catch {
      onShowToast('Could not open conversation');
    } finally {
      setCreatingDirect(false);
    }
  };

  const handleOpenUser = async (peer: GojiraUser) => {
    triggerHaptic('light');
    const thread = await startOrOpenDirectThread({
      currentUser,
      targetUser: peer,
    });
    onOpenThread(thread);
  };

  const handleOpenContact = async (c: DeviceContact) => {
    triggerHaptic('light');
    const thread = await startOrOpenDirectThread({
      currentUser,
      targetUser: c.matchedUser || undefined,
      fallbackNameOrPhone: c.matchedUser ? undefined : c.phones[0] || c.name,
    });
    if (!c.matchedUser) {
      thread.sender = c.name;
    }
    onOpenThread(thread);
  };

  const q = recipientQuery.trim().toLowerCase();
  const filteredDirectory = directoryUsers.filter(
    (u) =>
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.phoneE164.includes(q) ||
      u.email.toLowerCase().includes(q)
  );
  const filteredThreads = threads.filter(
    (t) => !q || t.sender.toLowerCase().includes(q) || (t.peerPhone || '').includes(q)
  );

  return (
    <section
      id="view-compose"
      className={`view-layer view-compose ${active ? 'active' : ''}`}
      aria-hidden={!active}
    >
      <header className="px-3 pt-draw-under pb-2 flex items-center gap-3">
        <button
          id="btn-compose-back"
          type="button"
          onClick={onClose}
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
        <h2 className="text-[20px] font-medium text-[#201a19] font-outfit">New conversation</h2>
      </header>

      <div className="px-4 py-2 flex items-center gap-3 border-b border-[#ebdcd9]">
        <span className="text-[15px] font-medium text-[#534341]">To</span>
        <input
          id="compose-recipient-input"
          type="text"
          value={recipientQuery}
          onChange={(e) => setRecipientQuery(e.target.value)}
          placeholder="Type a name, phone number, or email"
          className="flex-1 bg-transparent border-none outline-none text-[16px] text-[#201a19] placeholder-[#8b7775] py-1.5"
        />
      </div>

      <div className="flex-1 bg-[#fffaf9] rounded-t-[28px] mt-2 px-4 pt-4 pb-10 overflow-y-auto no-scrollbar">
        {recipientQuery.trim().length > 0 && (
          <button
            type="button"
            onClick={handleStartDirect}
            disabled={creatingDirect}
            className="w-full mb-4 p-3.5 rounded-2xl bg-[#fadad6] text-[#2c1513] flex items-center justify-between active:scale-98 transition-transform"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#8f4a43] text-white flex items-center justify-center shrink-0">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </div>
              <div className="text-left min-w-0">
                <div className="text-[14.5px] font-semibold truncate">
                  Message {recipientQuery.trim()}
                </div>
                <div className="text-[12px] text-[#6d514e]">
                  Resolves GoJiRa account or starts thread
                </div>
              </div>
            </div>
            {creatingDirect && <span className="btn-spinner" />}
          </button>
        )}

        {/* Native Android Contacts Access Section */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-2.5 px-1">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#786664]">
              Device Contacts {contactsTotal > 0 ? `(${contacts.length}/${contactsTotal})` : ''}
            </div>
            {isApk ? (
              <button
                type="button"
                onClick={() => loadContactsPage(0, true)}
                className="text-[12px] font-semibold text-[#8f4a43]"
              >
                {contactsGranted ? 'Refresh' : 'Grant Contacts'}
              </button>
            ) : (
              <span className="text-[11px] font-medium text-[#786664]">Android APK Bridge</span>
            )}
          </div>

          {!isApk ? (
            <div className="p-3.5 rounded-2xl bg-[#f6ebe9] text-[13px] text-[#534341] leading-snug">
              Address book matching runs in the compiled GoJiRa Android APK. On Web, pick anyone below from the live GoJiRa user directory.
            </div>
          ) : contactsGranted === false ? (
            <div className="p-4 rounded-2xl bg-[#f6ebe9] flex items-center justify-between gap-3">
              <div className="text-[13px] text-[#534341]">
                Allow Contacts access to see which friends are already on GoJiRa.
              </div>
              <button
                type="button"
                onClick={() => loadContactsPage(0, true)}
                className="px-3.5 py-2 rounded-full bg-[#8f4a43] text-white text-[12.5px] font-medium shrink-0"
              >
                Allow
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              {contacts
                .filter(
                  (c) =>
                    !q ||
                    c.name.toLowerCase().includes(q) ||
                    c.phones.some((p) => p.toLowerCase().includes(q))
                )
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleOpenContact(c)}
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-2xl hover:bg-[#f4e8e6] active:scale-98 transition-all text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarCircle
                        color={c.matchedUser?.avatarColor || '#58b368'}
                        size={42}
                        badgeOnGojira={Boolean(c.matchedUser)}
                      />
                      <div className="min-w-0">
                        <div className="text-[15.5px] font-medium text-[#201a19] truncate">
                          {c.name}
                        </div>
                        <div className="text-[12.5px] text-[#786664] truncate">
                          {c.phones[0] || 'No phone number'}
                        </div>
                      </div>
                    </div>
                    {c.matchedUser ? (
                      <span className="px-2.5 py-1 rounded-full bg-[#edf4ee] text-[#2c7a47] text-[11px] font-semibold shrink-0">
                        On GoJiRa
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-[#f3e6e4] text-[#786664] text-[11px] font-medium shrink-0">
                        Message
                      </span>
                    )}
                  </button>
                ))}

              {loadingContacts && (
                <div className="py-3 flex justify-center">
                  <span className="btn-spinner text-[#8f4a43]" />
                </div>
              )}

              {contactsGranted && contacts.length < contactsTotal && !loadingContacts && (
                <button
                  type="button"
                  onClick={() => loadContactsPage(contactsOffset, false)}
                  className="w-full mt-2 py-2.5 rounded-full bg-[#f6ebe9] text-[#8f4a43] text-[13px] font-semibold active:scale-98"
                >
                  Load more contacts ({contactsTotal - contacts.length} remaining)
                </button>
              )}
            </div>
          )}
        </div>

        {/* Live Registered GoJiRa Users */}
        <div className="mb-5">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#786664] mb-2.5 px-1">
            People on GoJiRa ({filteredDirectory.length})
          </div>
          {loadingDirectory ? (
            <div className="py-4 flex items-center gap-2 text-[13px] text-[#786664] px-2">
              <span className="btn-spinner text-[#8f4a43]" />
              <span>Syncing GoJiRa directory...</span>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {filteredDirectory.map((u) => (
                <button
                  key={u.userId}
                  type="button"
                  onClick={() => handleOpenUser(u)}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-2xl hover:bg-[#f4e8e6] active:scale-98 transition-all text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarCircle color={u.avatarColor} size={42} badgeOnGojira />
                    <div className="min-w-0">
                      <div className="text-[15.5px] font-medium text-[#201a19] truncate">
                        {u.userId === currentUser.userId ? `${u.name} (You)` : u.name}
                      </div>
                      <div className="text-[12.5px] text-[#786664] truncate">
                        {u.phoneE164 || u.email}
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#fadad6] text-[#2c1513] text-[11px] font-semibold shrink-0">
                    E2E Chat
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Recent Threads */}
        {filteredThreads.length > 0 && (
          <div>
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#786664] mb-2.5 px-1">
              Recent Conversations
            </div>
            <div className="flex flex-col gap-1">
              {filteredThreads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenThread(t)}
                  className="flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#f4e8e6] active:scale-98 transition-all text-left"
                >
                  <AvatarCircle color={t.avatarColor} size={42} badgeOnGojira={t.isOnGojira} />
                  <div className="min-w-0">
                    <div className="text-[15.5px] font-medium text-[#201a19] truncate">
                      {t.sender}
                    </div>
                    <div className="text-[12.5px] text-[#786664] truncate">{t.carrier}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
