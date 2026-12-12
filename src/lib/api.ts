export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallbackMsg =
      res.status === 404
        ? `API endpoint unavailable (${path}). Please ensure the server is running and database setup is complete.`
        : `Request failed with status ${res.status}`;
    throw new ApiError(data?.error || fallbackMsg, res.status);
  }
  return data as T;
}

export async function uploadImageFile(file: File, token: string): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Only PNG, JPG, or WEBP images are allowed.');
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('Image must be 4MB or smaller.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

  const result = await apiRequest<{ url: string }>('/api/upload', {
    method: 'POST',
    body: { dataUrl },
    token,
  });
  return result.url;
}
