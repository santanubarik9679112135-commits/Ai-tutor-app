const CODE_KEY = 'bestie.accessCode';
const KEY_KEY = 'bestie.geminiKey';

export function getAccessCode(): string {
  return sessionStorage.getItem(CODE_KEY) || '';
}

export function setAccessCode(code: string): void {
  sessionStorage.setItem(CODE_KEY, code.trim().toUpperCase());
}

export function getUserKey(): string {
  return sessionStorage.getItem(KEY_KEY) || '';
}

export function setUserKey(key: string): void {
  if (key.trim()) sessionStorage.setItem(KEY_KEY, key.trim());
  else sessionStorage.removeItem(KEY_KEY);
}

export function clearSession(): void {
  sessionStorage.removeItem(CODE_KEY);
  sessionStorage.removeItem(KEY_KEY);
}
