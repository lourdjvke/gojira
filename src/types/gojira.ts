export type ViewMode = 'inbox' | 'chat' | 'compose' | 'profile';

export interface GojiraUser {
  userId: string;
  name: string;
  phoneE164: string;
  phoneDisplay: string;
  countryIso: string;
  dialCode: string;
  email: string;
  avatarColor: string;
  bio?: string;
  biometricBound?: boolean;
  notifyDeviceId?: string;
  notifySubscribed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: string;
  createdAtMs: number;
  sim?: string;
  starred?: boolean;
  delivery?: 'sending' | 'sent' | 'delivered';
  showCalendarAction?: boolean;
}

export interface ChatThread {
  id: string;
  peerUserId: string;
  sender: string;
  peerPhone?: string;
  avatarColor: string;
  isUnsaved: boolean;
  isOnGojira: boolean;
  carrier: string;
  time: string;
  unreadCount: number;
  preview: string;
  dateHeader: string;
  bannerDismissed?: boolean;
  muted?: boolean;
  updatedAtMs: number;
  messages: ChatMessage[];
}

export interface DeviceContact {
  id: string;
  name: string;
  phones: string[];
  normalizedPhones: string[];
  email?: string;
  matchedUser?: GojiraUser | null;
}

export interface AppPermissionSnapshot {
  runtime: 'mach-apk' | 'web';
  isNative: boolean;
  notifications: boolean;
  overlay: boolean;
  contacts: boolean;
  biometricsLinked: boolean;
  ignoringBatteryOptimizations: boolean;
  backgroundServiceRunning: boolean;
  backgroundIntervalMs?: number;
  statusBarHeightDp: number;
  activeAppIcon: string;
  availableAppIcons: Array<{
    id: string;
    label: string;
    url?: string;
    backgroundColor?: string;
  }>;
}

export interface NotifyStatusSnapshot {
  accountId: string;
  projectSlug: string;
  subscribed: boolean;
  persistent: boolean;
  subscriptionId: string;
  deviceId: string;
  userId: string;
  lastSyncAt?: string;
  platform: 'android' | 'web';
}

export interface DynamicIslandPayload {
  id: string;
  threadId: string;
  peerId: string;
  peerName: string;
  peerPhone?: string;
  avatarColor: string;
  text: string;
  timestamp: string;
}
