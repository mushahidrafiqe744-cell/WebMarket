import { UserProfile } from '../types';

const PENDING_AVATAR_PREFIX = 'wm_pending_avatar:';
const USER_PREVIEW_PREFIX = 'wm_user_preview:';

export interface RememberedUserPreview {
  email?: string;
  full_name: string;
  avatar_url: string;
  role?: string;
}

export async function compressAvatarFile(file: File): Promise<{ dataUrl: string; blob: Blob }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas is unavailable in this browser.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to process image.'));
              return;
            }
            resolve({ dataUrl, blob });
          },
          'image/jpeg',
          0.86
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function dataUrlToFile(dataUrl: string, fileName = 'avatar.jpg'): File | null {
  try {
    const [meta, base64] = dataUrl.split(',');
    if (!meta || !base64) return null;
    const mimeMatch = meta.match(/data:([^;]+);base64/);
    const mime = mimeMatch?.[1] || 'image/jpeg';
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], fileName, { type: mime });
  } catch {
    return null;
  }
}

export function savePendingSignupAvatar(email: string, dataUrl: string) {
  if (typeof window === 'undefined' || !email.trim() || !dataUrl) return;
  try {
    window.localStorage.setItem(
      `${PENDING_AVATAR_PREFIX}${email.trim().toLowerCase()}`,
      dataUrl
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getPendingSignupAvatar(email: string): string {
  if (typeof window === 'undefined' || !email.trim()) return '';
  try {
    return window.localStorage.getItem(`${PENDING_AVATAR_PREFIX}${email.trim().toLowerCase()}`) || '';
  } catch {
    return '';
  }
}

export function clearPendingSignupAvatar(email: string) {
  if (typeof window === 'undefined' || !email.trim()) return;
  try {
    window.localStorage.removeItem(`${PENDING_AVATAR_PREFIX}${email.trim().toLowerCase()}`);
  } catch {
    // Ignore storage errors
  }
}

export function rememberUserPreview(
  profile: Pick<UserProfile, 'email' | 'full_name' | 'avatar_url'> & { role?: string }
) {
  if (typeof window === 'undefined' || !profile.email?.trim()) return;
  try {
    const cleanEmail = profile.email.trim().toLowerCase();
    const payload: RememberedUserPreview = {
      email: cleanEmail,
      full_name: profile.full_name || cleanEmail.split('@')[0] || 'User',
      avatar_url: profile.avatar_url || '',
      role: profile.role || '',
    };
    window.localStorage.setItem(`${USER_PREVIEW_PREFIX}${cleanEmail}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRememberedUserPreview(email: string): RememberedUserPreview | null {
  if (typeof window === 'undefined' || !email.trim()) return null;
  try {
    const cleanEmail = email.trim().toLowerCase();
    const raw = window.localStorage.getItem(`${USER_PREVIEW_PREFIX}${cleanEmail}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      email: cleanEmail,
      full_name: String(parsed.full_name || ''),
      avatar_url: String(parsed.avatar_url || ''),
      role: String(parsed.role || ''),
    };
  } catch {
    return null;
  }
}

export function listRememberedUserPreviews(limit = 6): Array<RememberedUserPreview & { email: string }> {
  if (typeof window === 'undefined') return [];
  try {
    const items: Array<RememberedUserPreview & { email: string }> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(USER_PREVIEW_PREFIX)) continue;
      const email = key.slice(USER_PREVIEW_PREFIX.length);
      const raw = window.localStorage.getItem(key);
      if (!email || !raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') continue;
      items.push({
        email,
        full_name: String(parsed.full_name || email.split('@')[0] || 'User'),
        avatar_url: String(parsed.avatar_url || ''),
        role: String(parsed.role || ''),
      });
    }
    return items.slice(0, limit);
  } catch {
    return [];
  }
}
