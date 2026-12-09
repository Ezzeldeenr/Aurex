const AVATAR_PREFIX = 'aurex_user_avatar_v1_';

export function getUserAvatar(userId: number | string): string {
  try {
    return localStorage.getItem(`${AVATAR_PREFIX}${userId}`) || '';
  } catch {
    return '';
  }
}

export function saveUserAvatar(userId: number | string, dataUrl: string): void {
  try {
    if (!dataUrl) {
      localStorage.removeItem(`${AVATAR_PREFIX}${userId}`);
    } else {
      localStorage.setItem(`${AVATAR_PREFIX}${userId}`, dataUrl);
    }
    window.dispatchEvent(new CustomEvent('aurex-avatar-changed', { detail: { userId, dataUrl } }));
  } catch {
    // ignore
  }
}

/** Auto-resizes & compresses any uploaded image file into a crisp 160x160 JPEG DataURL (< 18 KB). */
export function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير صالح'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
