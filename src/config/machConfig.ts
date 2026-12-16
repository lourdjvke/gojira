export const GOJIRA_CONFIG = {
  appName: 'GoJiRa',
  accountId: import.meta.env.VITE_NOTIFY_ACCOUNT_ID || '75a80e655f62ceb9c9b94eba9dc3ae89',
  projectSlug: import.meta.env.VITE_NOTIFY_PROJECT_SLUG || 'gojira',
  notifyServerUrl: 'https://notify.getmach.cloud',
  notifyBrowserKey:
    import.meta.env.VITE_NOTIFY_BROWSER_KEY ||
    '033866411080ea728d7cf8063c84c9710bd6186dd2df0ff3b9449ca3733a7500',
  levityBaseUrl: import.meta.env.VITE_LEVITY_BASE_URL || 'https://api.levity.click',
  levityDbName: import.meta.env.VITE_LEVITY_DB_NAME || 'levity-system-db',
  levityProjectId: import.meta.env.VITE_LEVITY_PROJECT_ID || 'gojira_chat_app',
  levityNamespace: 'gojira_v1',
  levityClientKey:
    import.meta.env.VITE_LEVITY_CLIENT_KEY || 'levity_sys_sec_99a8b7c6d5e4f3a2b1',
};

export interface AppIconPreset {
  id: string;
  label: string;
  appName: string;
  url: string;
  backgroundColor: string;
  description: string;
}

export const APP_ICON_PRESETS: AppIconPreset[] = [
  {
    id: 'default',
    label: 'Warm Coral (Default)',
    appName: 'GoJiRa',
    url: 'https://apps.getmach.cloud/api/icons/image?id=b4106d71-c94a-4fe8-9587-dff57597c2d7',
    backgroundColor: '#fbf1ef',
    description: 'Signature GoJiRa chat bubble',
  },
  {
    id: 'gojira_crimson',
    label: 'Crimson Flame',
    appName: 'GoJiRa',
    url: 'https://apps.getmach.cloud/api/icons/image?id=2dfba1d5-552a-4f48-ac97-44691ffb96a4',
    backgroundColor: '#7D0213',
    description: 'Deep ruby launcher emblem',
  },
  {
    id: 'gojira_blush',
    label: 'Warm Blush',
    appName: 'GoJiRa',
    url: 'https://apps.getmach.cloud/api/icons/image?id=c4d5883e-d10d-489b-aad8-e29e858dd39a',
    backgroundColor: '#FDAAAD',
    description: 'Soft rose pastel card',
  },
  {
    id: 'gojira_twilight',
    label: 'Twilight Violet',
    appName: 'GoJiRa',
    url: 'https://apps.getmach.cloud/api/icons/image?id=e76ac86f-186c-4673-900a-483be0488314',
    backgroundColor: '#8F65F8',
    description: 'Night owl gradient icon',
  },
];

export const AVATAR_PALETTE = [
  '#58b368',
  '#8f4a43',
  '#e26152',
  '#48b9d8',
  '#ec5698',
  '#f18836',
  '#7c6cf5',
];
