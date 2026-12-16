export interface CountryOption {
  iso: string;
  name: string;
  dialCode: string;
  flag: string;
  sample: string;
}

export const COUNTRIES: CountryOption[] = [
  { iso: 'NG', name: 'Nigeria', dialCode: '+234', flag: '🇳🇬', sample: '803 123 4567' },
  { iso: 'US', name: 'United States', dialCode: '+1', flag: '🇺🇸', sample: '415 555 0142' },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44', flag: '🇬🇧', sample: '7700 900123' },
  { iso: 'GH', name: 'Ghana', dialCode: '+233', flag: '🇬🇭', sample: '24 123 4567' },
  { iso: 'KE', name: 'Kenya', dialCode: '+254', flag: '🇰🇪', sample: '712 345678' },
  { iso: 'ZA', name: 'South Africa', dialCode: '+27', flag: '🇿🇦', sample: '82 123 4567' },
  { iso: 'IN', name: 'India', dialCode: '+91', flag: '🇮🇳', sample: '98765 43210' },
  { iso: 'CA', name: 'Canada', dialCode: '+1', flag: '🇨🇦', sample: '604 555 0198' },
  { iso: 'DE', name: 'Germany', dialCode: '+49', flag: '🇩🇪', sample: '151 23456789' },
  { iso: 'FR', name: 'France', dialCode: '+33', flag: '🇫🇷', sample: '6 12 34 56 78' },
  { iso: 'BR', name: 'Brazil', dialCode: '+55', flag: '🇧🇷', sample: '11 91234 5678' },
  { iso: 'AE', name: 'United Arab Emirates', dialCode: '+971', flag: '🇦🇪', sample: '50 123 4567' },
  { iso: 'SA', name: 'Saudi Arabia', dialCode: '+966', flag: '🇸🇦', sample: '50 123 4567' },
  { iso: 'EG', name: 'Egypt', dialCode: '+20', flag: '🇪🇬', sample: '10 12345678' },
  { iso: 'AU', name: 'Australia', dialCode: '+61', flag: '🇦🇺', sample: '412 345 678' },
  { iso: 'JP', name: 'Japan', dialCode: '+81', flag: '🇯🇵', sample: '90 1234 5678' },
  { iso: 'KR', name: 'South Korea', dialCode: '+82', flag: '🇰🇷', sample: '10 1234 5678' },
  { iso: 'SG', name: 'Singapore', dialCode: '+65', flag: '🇸🇬', sample: '8123 4567' },
  { iso: 'NL', name: 'Netherlands', dialCode: '+31', flag: '🇳🇱', sample: '6 12345678' },
  { iso: 'ES', name: 'Spain', dialCode: '+34', flag: '🇪🇸', sample: '612 34 56 78' },
  { iso: 'IT', name: 'Italy', dialCode: '+39', flag: '🇮🇹', sample: '312 345 6789' },
  { iso: 'SE', name: 'Sweden', dialCode: '+46', flag: '🇸🇪', sample: '70 123 45 67' },
  { iso: 'CH', name: 'Switzerland', dialCode: '+41', flag: '🇨🇭', sample: '79 123 45 67' },
  { iso: 'IE', name: 'Ireland', dialCode: '+353', flag: '🇮🇪', sample: '85 123 4567' },
  { iso: 'MX', name: 'Mexico', dialCode: '+52', flag: '🇲🇽', sample: '55 1234 5678' },
  { iso: 'AR', name: 'Argentina', dialCode: '+54', flag: '🇦🇷', sample: '11 1234 5678' },
  { iso: 'CO', name: 'Colombia', dialCode: '+57', flag: '🇨🇴', sample: '300 1234567' },
  { iso: 'RW', name: 'Rwanda', dialCode: '+250', flag: '🇷🇼', sample: '78 123 4567' },
  { iso: 'ET', name: 'Ethiopia', dialCode: '+251', flag: '🇪🇹', sample: '91 123 4567' },
  { iso: 'TZ', name: 'Tanzania', dialCode: '+255', flag: '🇹🇿', sample: '712 345 678' },
  { iso: 'UG', name: 'Uganda', dialCode: '+256', flag: '🇺🇬', sample: '772 123456' },
  { iso: 'PK', name: 'Pakistan', dialCode: '+92', flag: '🇵🇰', sample: '300 1234567' },
  { iso: 'PH', name: 'Philippines', dialCode: '+63', flag: '🇵🇭', sample: '917 123 4567' },
  { iso: 'ID', name: 'Indonesia', dialCode: '+62', flag: '🇮🇩', sample: '812 3456 789' },
  { iso: 'TR', name: 'Turkey', dialCode: '+90', flag: '🇹🇷', sample: '532 123 4567' },
  { iso: 'PL', name: 'Poland', dialCode: '+48', flag: '🇵🇱', sample: '501 234 567' },
];

export function normalizePhoneE164(rawInput: string, defaultDialCode = '+234'): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  const dialDigits = defaultDialCode.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    return `+${digits.slice(2)}`;
  }
  if (digits.startsWith('0') && digits.length >= 8) {
    return `+${dialDigits}${digits.slice(1)}`;
  }
  if (digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 7) {
    return `+${digits}`;
  }
  return `+${dialDigits}${digits}`;
}

export function phoneMatchKeys(rawPhone: string, fallbackDialCode = '+234'): string[] {
  const keys = new Set<string>();
  const normalized = normalizePhoneE164(rawPhone, fallbackDialCode);
  if (normalized) keys.add(normalized);
  const rawDigits = String(rawPhone || '').replace(/\D/g, '');
  if (rawDigits.length >= 9) {
    keys.add(rawDigits.slice(-10));
    keys.add(rawDigits.slice(-9));
  }
  return Array.from(keys);
}

export function formatPhoneDisplay(rawInput: string, dialCode = '+234'): string {
  const digits = rawInput.replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return dialCode;
  const groups = digits.match(/.{1,3}/g)?.join(' ') || digits;
  return `${dialCode} ${groups}`;
}
