import { AVATAR_PALETTE, GOJIRA_CONFIG } from '../config/machConfig';
import { normalizePhoneE164, phoneMatchKeys } from '../data/countries';
import type { ChatMessage, ChatThread, GojiraUser } from '../types/gojira';
import { ensureLevityConfigured, sendNotifyPush } from './machBridge';

const SESSION_KEY = 'gojira_session_v1';

export interface StoredSession {
  token: string;
  user: GojiraUser;
}

export interface DirectoryIndex {
  usersById: Record<string, GojiraUser>;
  phonesToUserId: Record<string, string>;
  emailsToUserId: Record<string, string>;
  updatedAt: string;
}

interface RemoteThreadDoc {
  id: string;
  participants: string[];
  updatedAtMs: number;
  messages: ChatMessage[];
}

interface RemoteInboxDoc {
  threads: Record<
    string,
    {
      id: string;
      peerUserId: string;
      sender: string;
      peerPhone?: string;
      avatarColor: string;
      isUnsaved: boolean;
      isOnGojira: boolean;
      carrier: string;
      preview: string;
      time: string;
      dateHeader: string;
      unreadCount: number;
      updatedAtMs: number;
      bannerDismissed?: boolean;
    }
  >;
}

function levityHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-System-Key': GOJIRA_CONFIG.levityClientKey,
    ...extra,
  };
}

function dbUrl(path: string): string {
  const cleanPath = path.replace(/^\/+/, '');
  return `${GOJIRA_CONFIG.levityBaseUrl}/system/${GOJIRA_CONFIG.levityDbName}/${GOJIRA_CONFIG.levityNamespace}/${cleanPath}`;
}

async function dbGet<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(dbUrl(path), {
      method: 'GET',
      headers: levityHeaders(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data ?? json) as T;
  } catch {
    return null;
  }
}

async function dbPut<T>(path: string, data: T): Promise<boolean> {
  try {
    const res = await fetch(dbUrl(path), {
      method: 'PUT',
      headers: levityHeaders(),
      body: JSON.stringify(data),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function deterministicThreadId(uidA: string, uidB: string): string {
  if (uidA === uidB) return `self_${uidA}`;
  const sorted = [uidA, uidB].sort();
  return `dm_${sorted[0]}__${sorted[1]}`;
}

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function getSavedSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (parsed?.token && parsed?.user?.userId) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession | null) {
  if (!session) {
    localStorage.removeItem(SESSION_KEY);
    return;
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearLocalSession() {
  localStorage.removeItem(SESSION_KEY);
}

function buildUserRecord(input: {
  userId: string;
  name: string;
  phoneInput: string;
  countryIso: string;
  dialCode: string;
  email: string;
  biometricBound?: boolean;
}): GojiraUser {
  const phoneE164 = normalizePhoneE164(input.phoneInput, input.dialCode);
  const now = new Date().toISOString();
  return {
    userId: input.userId,
    name: input.name.trim(),
    phoneE164,
    phoneDisplay: phoneE164 || input.phoneInput.trim(),
    countryIso: input.countryIso,
    dialCode: input.dialCode,
    email: input.email.trim().toLowerCase(),
    avatarColor: pickAvatarColor(input.userId || input.email),
    biometricBound: Boolean(input.biometricBound),
    createdAt: now,
    updatedAt: now,
  };
}

export async function registerWithPassword(params: {
  name: string;
  phoneInput: string;
  countryIso: string;
  dialCode: string;
  email: string;
  password: string;
}): Promise<StoredSession> {
  ensureLevityConfigured();
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();

  const res = await fetch(`${GOJIRA_CONFIG.levityBaseUrl}/auth/register`, {
    method: 'POST',
    headers: levityHeaders(),
    body: JSON.stringify({
      email: cleanEmail,
      password: params.password,
      username: cleanName,
      displayName: cleanName,
      projectId: GOJIRA_CONFIG.levityProjectId,
    }),
  });
  const data = await res.json();

  if (!res.ok) {
    // If email already exists, try signing in seamlessly if password matches
    if (
      String(data?.error || '').toUpperCase().includes('EXISTS') ||
      res.status === 409
    ) {
      return loginWithPassword({
        email: cleanEmail,
        password: params.password,
        fallbackProfile: {
          name: cleanName,
          phoneInput: params.phoneInput,
          countryIso: params.countryIso,
          dialCode: params.dialCode,
        },
      });
    }
    throw new Error(data?.message || data?.error || 'Could not create GoJiRa account');
  }

  const token = String(data?.token || data?.sessionToken || '');
  const uid = String(data?.user?.id || data?.user?.userId || data?.userId || `usr_${Date.now()}`);
  const user = buildUserRecord({
    userId: uid,
    name: cleanName,
    phoneInput: params.phoneInput,
    countryIso: params.countryIso,
    dialCode: params.dialCode,
    email: cleanEmail,
  });

  await upsertUserInDirectory(user);
  await ensureSelfWelcomeThread(user);
  const session = { token: token || `lev_${uid}`, user };
  saveSession(session);
  return session;
}

export async function loginWithPassword(params: {
  email: string;
  password: string;
  fallbackProfile?: {
    name: string;
    phoneInput: string;
    countryIso: string;
    dialCode: string;
  };
}): Promise<StoredSession> {
  ensureLevityConfigured();
  const cleanEmail = params.email.trim().toLowerCase();
  const res = await fetch(`${GOJIRA_CONFIG.levityBaseUrl}/auth/login`, {
    method: 'POST',
    headers: levityHeaders(),
    body: JSON.stringify({
      email: cleanEmail,
      password: params.password,
      projectId: GOJIRA_CONFIG.levityProjectId,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data?.token) {
    throw new Error(data?.message || data?.error || 'Invalid email or password');
  }

  const uid = String(data?.user?.id || data?.user?.userId || `usr_${Date.now()}`);
  const existingProfile = await dbGet<GojiraUser>(`users/${uid}`);
  const user: GojiraUser =
    existingProfile && existingProfile.userId
      ? {
          ...existingProfile,
          name: params.fallbackProfile?.name || existingProfile.name,
          phoneE164:
            params.fallbackProfile?.phoneInput
              ? normalizePhoneE164(
                  params.fallbackProfile.phoneInput,
                  params.fallbackProfile.dialCode
                )
              : existingProfile.phoneE164,
          updatedAt: new Date().toISOString(),
        }
      : buildUserRecord({
          userId: uid,
          name: params.fallbackProfile?.name || data?.user?.username || cleanEmail.split('@')[0],
          phoneInput: params.fallbackProfile?.phoneInput || '',
          countryIso: params.fallbackProfile?.countryIso || 'NG',
          dialCode: params.fallbackProfile?.dialCode || '+234',
          email: cleanEmail,
        });

  await upsertUserInDirectory(user);
  await ensureSelfWelcomeThread(user);
  const session = { token: String(data.token), user };
  saveSession(session);
  return session;
}

export async function sendMagicCode(email: string): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const res = await fetch(`${GOJIRA_CONFIG.levityBaseUrl}/auth/magic-code/send`, {
    method: 'POST',
    headers: levityHeaders(),
    body: JSON.stringify({
      email: cleanEmail,
      projectId: GOJIRA_CONFIG.levityProjectId,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || data?.error || 'Failed to send Levity magic code');
  }
  return {
    ok: true,
    message: data?.message || `6-digit magic code sent to ${cleanEmail}`,
  };
}

export async function verifyMagicCode(params: {
  email: string;
  code: string;
  name: string;
  phoneInput: string;
  countryIso: string;
  dialCode: string;
}): Promise<StoredSession> {
  const cleanEmail = params.email.trim().toLowerCase();
  const res = await fetch(`${GOJIRA_CONFIG.levityBaseUrl}/auth/magic-code/verify`, {
    method: 'POST',
    headers: levityHeaders(),
    body: JSON.stringify({
      email: cleanEmail,
      code: params.code.trim(),
      projectId: GOJIRA_CONFIG.levityProjectId,
    }),
  });
  const data = await res.json();
  if (!res.ok || (!data?.token && !data?.success && !data?.ok)) {
    throw new Error(data?.message || data?.error || 'Invalid or expired magic code');
  }

  const uid = String(
    data?.user?.id ||
      data?.user?.userId ||
      `usr_${cleanEmail.replace(/[^a-z0-9]/g, '_').slice(0, 20)}`
  );
  const existingProfile = await dbGet<GojiraUser>(`users/${uid}`);
  const user: GojiraUser = existingProfile?.userId
    ? {
        ...existingProfile,
        name: params.name.trim() || existingProfile.name,
        phoneE164:
          normalizePhoneE164(params.phoneInput, params.dialCode) || existingProfile.phoneE164,
        countryIso: params.countryIso || existingProfile.countryIso,
        dialCode: params.dialCode || existingProfile.dialCode,
        updatedAt: new Date().toISOString(),
      }
    : buildUserRecord({
        userId: uid,
        name: params.name || cleanEmail.split('@')[0],
        phoneInput: params.phoneInput,
        countryIso: params.countryIso,
        dialCode: params.dialCode,
        email: cleanEmail,
      });

  await upsertUserInDirectory(user);
  await ensureSelfWelcomeThread(user);
  const session = { token: String(data?.token || `magic_${uid}`), user };
  saveSession(session);
  return session;
}

export async function fetchDirectoryIndex(): Promise<DirectoryIndex> {
  const dir = await dbGet<DirectoryIndex>('directory_index');
  if (dir && dir.usersById) return dir;
  return {
    usersById: {},
    phonesToUserId: {},
    emailsToUserId: {},
    updatedAt: new Date().toISOString(),
  };
}

export async function upsertUserInDirectory(user: GojiraUser): Promise<void> {
  await dbPut(`users/${user.userId}`, user);
  const dir = await fetchDirectoryIndex();
  dir.usersById[user.userId] = user;
  if (user.email) {
    dir.emailsToUserId[user.email.toLowerCase()] = user.userId;
  }
  if (user.phoneE164) {
    for (const k of phoneMatchKeys(user.phoneE164, user.dialCode)) {
      dir.phonesToUserId[k] = user.userId;
    }
  }
  dir.updatedAt = new Date().toISOString();
  await dbPut('directory_index', dir);
}

export async function resolveDirectoryPhoneMap(): Promise<Record<string, GojiraUser>> {
  const dir = await fetchDirectoryIndex();
  const map: Record<string, GojiraUser> = {};
  for (const [k, uid] of Object.entries(dir.phonesToUserId || {})) {
    const u = dir.usersById?.[uid];
    if (u) map[k] = u;
  }
  return map;
}

async function ensureSelfWelcomeThread(user: GojiraUser): Promise<void> {
  const inbox = await dbGet<RemoteInboxDoc>(`user_inboxes/${user.userId}`);
  if (inbox && inbox.threads && Object.keys(inbox.threads).length > 0) return;

  const selfId = deterministicThreadId(user.userId, user.userId);
  const nowMs = Date.now();
  const timeStr = new Date(nowMs).toTimeString().slice(0, 5);
  const welcomeMsg: ChatMessage = {
    id: `m-welcome-${nowMs}`,
    senderId: user.userId,
    senderName: user.name,
    text: `Welcome to GoJiRa, ${user.name}! Your number ${user.phoneE164 || user.email} is active for end-to-end messaging & Dynamic Island replies.`,
    timestamp: `Today, ${timeStr}`,
    createdAtMs: nowMs,
    sim: 'GoJiRa E2E',
    starred: false,
    delivery: 'delivered',
  };

  await dbPut<RemoteThreadDoc>(`threads/${selfId}`, {
    id: selfId,
    participants: [user.userId],
    updatedAtMs: nowMs,
    messages: [welcomeMsg],
  });

  await dbPut<RemoteInboxDoc>(`user_inboxes/${user.userId}`, {
    threads: {
      [selfId]: {
        id: selfId,
        peerUserId: user.userId,
        sender: `${user.name} (Saved Notes)`,
        peerPhone: user.phoneE164,
        avatarColor: user.avatarColor || '#58b368',
        isUnsaved: false,
        isOnGojira: true,
        carrier: 'GoJiRa E2E',
        preview: welcomeMsg.text,
        time: timeStr,
        dateHeader: `Today • ${timeStr}`,
        unreadCount: 0,
        updatedAtMs: nowMs,
      },
    },
  });
}

export async function fetchUserInboxThreads(userId: string): Promise<ChatThread[]> {
  const inbox = await dbGet<RemoteInboxDoc>(`user_inboxes/${userId}`);
  if (!inbox || !inbox.threads) return [];

  const summaryList = Object.values(inbox.threads).sort(
    (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
  );

  // Hydrate messages for top active threads in parallel
  const hydrated = await Promise.all(
    summaryList.map(async (item) => {
      const threadDoc = await dbGet<RemoteThreadDoc>(`threads/${item.id}`);
      const msgs = Array.isArray(threadDoc?.messages) ? threadDoc.messages : [];
      return {
        id: item.id,
        peerUserId: item.peerUserId,
        sender: item.sender,
        peerPhone: item.peerPhone,
        avatarColor: item.avatarColor || '#58b368',
        isUnsaved: Boolean(item.isUnsaved),
        isOnGojira: Boolean(item.isOnGojira),
        carrier: item.carrier || 'GoJiRa E2E',
        time: item.time,
        unreadCount: item.unreadCount || 0,
        preview: item.preview,
        dateHeader: item.dateHeader || 'Today',
        bannerDismissed: item.bannerDismissed,
        updatedAtMs: item.updatedAtMs || Date.now(),
        messages: msgs,
      } satisfies ChatThread;
    })
  );

  return hydrated;
}

export async function fetchSingleThreadMessages(threadId: string): Promise<ChatMessage[]> {
  const doc = await dbGet<RemoteThreadDoc>(`threads/${threadId}`);
  return Array.isArray(doc?.messages) ? doc.messages : [];
}

export async function startOrOpenDirectThread(params: {
  currentUser: GojiraUser;
  targetUser?: GojiraUser | null;
  fallbackNameOrPhone?: string;
}): Promise<ChatThread> {
  const { currentUser, targetUser, fallbackNameOrPhone } = params;
  const dir = await fetchDirectoryIndex();

  let resolvedPeer = targetUser || null;
  if (!resolvedPeer && fallbackNameOrPhone) {
    const clean = fallbackNameOrPhone.trim();
    const asEmailUid = dir.emailsToUserId?.[clean.toLowerCase()];
    if (asEmailUid && dir.usersById[asEmailUid]) {
      resolvedPeer = dir.usersById[asEmailUid];
    } else {
      for (const k of phoneMatchKeys(clean, currentUser.dialCode)) {
        const pUid = dir.phonesToUserId?.[k];
        if (pUid && dir.usersById[pUid]) {
          resolvedPeer = dir.usersById[pUid];
          break;
        }
      }
    }
  }

  const peerUserId = resolvedPeer
    ? resolvedPeer.userId
    : `ext_${normalizePhoneE164(fallbackNameOrPhone || '', currentUser.dialCode).replace(/\D/g, '') || Date.now()}`;
  const threadId = deterministicThreadId(currentUser.userId, peerUserId);
  const nowMs = Date.now();
  const timeStr = new Date(nowMs).toTimeString().slice(0, 5);

  const existingThread = await dbGet<RemoteThreadDoc>(`threads/${threadId}`);
  if (!existingThread) {
    await dbPut<RemoteThreadDoc>(`threads/${threadId}`, {
      id: threadId,
      participants:
        peerUserId === currentUser.userId ? [currentUser.userId] : [currentUser.userId, peerUserId],
      updatedAtMs: nowMs,
      messages: [],
    });
  }

  const senderLabel = resolvedPeer
    ? resolvedPeer.userId === currentUser.userId
      ? `${resolvedPeer.name} (Saved Notes)`
      : resolvedPeer.name
    : fallbackNameOrPhone || 'New Contact';

  const myInbox = (await dbGet<RemoteInboxDoc>(`user_inboxes/${currentUser.userId}`)) || {
    threads: {},
  };
  if (!myInbox.threads[threadId]) {
    myInbox.threads[threadId] = {
      id: threadId,
      peerUserId,
      sender: senderLabel,
      peerPhone: resolvedPeer?.phoneE164 || fallbackNameOrPhone,
      avatarColor: resolvedPeer?.avatarColor || pickAvatarColor(peerUserId),
      isUnsaved: !resolvedPeer,
      isOnGojira: Boolean(resolvedPeer),
      carrier: resolvedPeer ? 'GoJiRa E2E' : 'SMS / Invite',
      preview: 'New conversation',
      time: timeStr,
      dateHeader: `Today • ${timeStr}`,
      unreadCount: 0,
      updatedAtMs: nowMs,
    };
    await dbPut(`user_inboxes/${currentUser.userId}`, myInbox);
  }

  return {
    id: threadId,
    peerUserId,
    sender: myInbox.threads[threadId].sender,
    peerPhone: myInbox.threads[threadId].peerPhone,
    avatarColor: myInbox.threads[threadId].avatarColor,
    isUnsaved: myInbox.threads[threadId].isUnsaved,
    isOnGojira: myInbox.threads[threadId].isOnGojira,
    carrier: myInbox.threads[threadId].carrier,
    time: myInbox.threads[threadId].time,
    unreadCount: 0,
    preview: myInbox.threads[threadId].preview,
    dateHeader: myInbox.threads[threadId].dateHeader,
    updatedAtMs: nowMs,
    messages: existingThread?.messages || [],
  };
}

export async function sendRealtimeMessage(params: {
  currentUser: GojiraUser;
  thread: ChatThread;
  text: string;
  msgId?: string;
}): Promise<ChatMessage> {
  const { currentUser, thread, text } = params;
  const nowMs = Date.now();
  const timeStr = new Date(nowMs).toTimeString().slice(0, 5);
  const newMsg: ChatMessage = {
    id: params.msgId || `m-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    senderId: currentUser.userId,
    senderName: currentUser.name,
    text,
    timestamp: `Today, ${timeStr}`,
    createdAtMs: nowMs,
    sim: thread.carrier || 'GoJiRa E2E',
    starred: false,
    delivery: 'sent',
  };

  // Read-merge-write so concurrent peer messages are preserved
  const existingDoc = (await dbGet<RemoteThreadDoc>(`threads/${thread.id}`)) || {
    id: thread.id,
    participants:
      thread.peerUserId === currentUser.userId
        ? [currentUser.userId]
        : [currentUser.userId, thread.peerUserId],
    updatedAtMs: nowMs,
    messages: [],
  };
  const deduped = existingDoc.messages.some((m) => m.id === newMsg.id)
    ? existingDoc.messages
    : [...existingDoc.messages, newMsg];

  await dbPut<RemoteThreadDoc>(`threads/${thread.id}`, {
    ...existingDoc,
    updatedAtMs: nowMs,
    messages: deduped,
  });

  // Update sender's inbox
  const myInbox = (await dbGet<RemoteInboxDoc>(`user_inboxes/${currentUser.userId}`)) || {
    threads: {},
  };
  myInbox.threads[thread.id] = {
    id: thread.id,
    peerUserId: thread.peerUserId,
    sender: thread.sender,
    peerPhone: thread.peerPhone,
    avatarColor: thread.avatarColor,
    isUnsaved: thread.isUnsaved,
    isOnGojira: thread.isOnGojira,
    carrier: thread.carrier,
    preview: `You: ${text}`,
    time: timeStr,
    dateHeader: thread.dateHeader || `Today • ${timeStr}`,
    unreadCount: 0,
    updatedAtMs: nowMs,
    bannerDismissed: thread.bannerDismissed,
  };
  await dbPut(`user_inboxes/${currentUser.userId}`, myInbox);

  // If peer is a real GoJiRa user (not external phone SMS placeholder), update their inbox & push Mach Notify!
  if (!thread.peerUserId.startsWith('ext_')) {
    if (thread.peerUserId !== currentUser.userId) {
      const peerInbox = (await dbGet<RemoteInboxDoc>(`user_inboxes/${thread.peerUserId}`)) || {
        threads: {},
      };
      const prevUnread = peerInbox.threads[thread.id]?.unreadCount || 0;
      peerInbox.threads[thread.id] = {
        id: thread.id,
        peerUserId: currentUser.userId,
        sender: currentUser.name,
        peerPhone: currentUser.phoneE164,
        avatarColor: currentUser.avatarColor,
        isUnsaved: false,
        isOnGojira: true,
        carrier: 'GoJiRa E2E',
        preview: text,
        time: timeStr,
        dateHeader: `Today • ${timeStr}`,
        unreadCount: prevUnread + 1,
        updatedAtMs: nowMs,
      };
      await dbPut(`user_inboxes/${thread.peerUserId}`, peerInbox);
    }

    // Dispatch persistent end-to-end Mach Notify push + Dynamic Island overlay payload
    await sendNotifyPush({
      targetUserId: thread.peerUserId,
      title: currentUser.name,
      body: text,
      route: `?thread=${encodeURIComponent(thread.id)}`,
      data: {
        type: 'gojira_msg',
        threadId: thread.id,
        msgId: newMsg.id,
        senderId: currentUser.userId,
        senderName: currentUser.name,
        senderPhone: currentUser.phoneE164,
        avatarColor: currentUser.avatarColor,
        text,
        timestamp: newMsg.timestamp,
      },
      overlay: {
        mode: 'pill',
        title: currentUser.name,
        subtitle: text,
        accentColor: '#8f4a43',
        backgroundColor: '#1a1413',
        autoDismissMs: 14000,
        route: `?thread=${encodeURIComponent(thread.id)}`,
      },
    });
  }

  return newMsg;
}

export async function saveThreadMutations(
  userId: string,
  thread: ChatThread
): Promise<void> {
  await dbPut<RemoteThreadDoc>(`threads/${thread.id}`, {
    id: thread.id,
    participants:
      thread.peerUserId === userId ? [userId] : [userId, thread.peerUserId],
    updatedAtMs: thread.updatedAtMs,
    messages: thread.messages,
  });

  const inbox = (await dbGet<RemoteInboxDoc>(`user_inboxes/${userId}`)) || { threads: {} };
  inbox.threads[thread.id] = {
    id: thread.id,
    peerUserId: thread.peerUserId,
    sender: thread.sender,
    peerPhone: thread.peerPhone,
    avatarColor: thread.avatarColor,
    isUnsaved: thread.isUnsaved,
    isOnGojira: thread.isOnGojira,
    carrier: thread.carrier,
    preview: thread.preview,
    time: thread.time,
    dateHeader: thread.dateHeader,
    unreadCount: thread.unreadCount,
    updatedAtMs: thread.updatedAtMs,
    bannerDismissed: thread.bannerDismissed,
  };
  await dbPut(`user_inboxes/${userId}`, inbox);
}

export async function removeThreadsFromInbox(
  userId: string,
  threadIds: string[]
): Promise<void> {
  const inbox = (await dbGet<RemoteInboxDoc>(`user_inboxes/${userId}`)) || { threads: {} };
  for (const id of threadIds) {
    delete inbox.threads[id];
  }
  await dbPut(`user_inboxes/${userId}`, inbox);
}
