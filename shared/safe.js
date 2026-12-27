/**
 * Escapes a value for RFC-4180 CSV and guards against spreadsheet formula injection.
 * Pure JS (zero Node built-ins) so it runs identically on server and browser.
 */
export function csvEscape(value) {
  if (value === null || value === undefined) return '""';
  let str = Array.isArray(value) ? value.join(' | ') : String(value);
  str = str.replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Sanitizes an external URL to allow only safe http/https URLs.
 * Pure JS (zero Node built-ins) for server and browser reuse.
 */
export function sanitizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let candidate = rawUrl.trim();
  if (!candidate || candidate.length > 1024) return null;
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return null;

  if (/^(javascript|data|vbscript|file|ftp|blob):/i.test(candidate)) {
    return null;
  }

  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:].*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
