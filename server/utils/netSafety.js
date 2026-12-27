import dns from 'node:dns/promises';
import net from 'node:net';

const PRIVATE_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.localdomain'];

/**
 * Checks whether an IPv4 or IPv6 address belongs to a non-public range
 * (loopback, RFC1918, link-local/metadata, CGNAT, multicast, unspecified, ULA).
 */
export function isPrivateIp(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return true;
  let ip = rawIp.trim().toLowerCase();

  // Strip zone ID (e.g. fe80::1%eth0)
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const rest = ip.slice(7);
    if (net.isIPv4(rest)) {
      return isPrivateIp(rest);
    }
    const parts = rest.split(':');
    if (parts.length === 2) {
      const hi = parseInt(parts[0], 16);
      const lo = parseInt(parts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const mapped = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateIp(mapped);
      }
    }
    return true;
  }

  const version = net.isIP(ip);
  if (version === 4) {
    const octets = ip.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // RFC1918
    if (a === 127) return true; // Loopback
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    const firstHextetStr = ip.split(':')[0] || '0';
    const first = parseInt(firstHextetStr, 16);
    if (Number.isNaN(first)) return true;
    if ((first & 0xfe00) === 0xfc00) return true; // Unique local fc00::/7
    if ((first & 0xffc0) === 0xfe80) return true; // Link-local fe80::/10
    if ((first & 0xff00) === 0xff00) return true; // Multicast ff00::/8
    if (first === 0x2001 && ip.startsWith('2001:db8:')) return true; // Documentation
    if (first === 0x0100 && ip.startsWith('100:')) return true; // Discard prefix
    return false;
  }

  return true;
}

/**
 * Sanitizes an external URL to allow only safe http/https URLs.
 */
export function sanitizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let candidate = rawUrl.trim();
  if (!candidate || candidate.length > 1024) return null;
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return null;

  // Reject dangerous schemes explicitly
  if (/^(javascript|data|vbscript|file|ftp|blob):/i.test(candidate)) {
    return null;
  }

  // Handle common OSM bare domains like "www.example.com" or "example.in/menu"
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

/**
 * Validates that a URL points strictly to a public Internet host (SSRF protection).
 */
export async function assertSafePublicUrl(urlString, lookupFn = dns.lookup) {
  const sanitized = sanitizeHttpUrl(urlString);
  if (!sanitized) {
    throw new Error('Invalid or unsupported URL scheme');
  }

  const parsed = new URL(sanitized);
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    hostname === 'localhost' ||
    PRIVATE_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new Error(`Blocked non-public hostname: ${hostname}`);
  }

  // Literal IP check
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error(`Blocked private IP literal: ${hostname}`);
    }
    return parsed.toString();
  }

  const records = await lookupFn(hostname, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error(`Could not resolve hostname: ${hostname}`);
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error(`Blocked private resolved IP for ${hostname}`);
    }
  }
  return parsed.toString();
}

/**
 * Reads a fetch Response body up to maxBytes to prevent memory exhaustion.
 */
async function readResponseWithLimit(response, maxBytes) {
  const contentLength = Number(response.headers.get('content-length') || '0');
  if (contentLength > maxBytes) {
    throw new Error(`Response too large (${contentLength} bytes)`);
  }

  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`Response exceeded limit of ${maxBytes} bytes`);
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Fetches text safely with SSRF checks, manual redirect validation, timeout, and size cap.
 */
export async function safeFetchText(
  urlString,
  {
    timeoutMs = 4500,
    maxBytes = 1_500_000,
    maxRedirects = 3,
    headers = {},
    acceptHtmlOnly = false,
  } = {}
) {
  let currentUrl = urlString;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    currentUrl = await assertSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'Accept-Language': 'en-US,en;q=0.9',
          ...headers,
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error(`Redirect (${response.status}) without Location header`);
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (acceptHtmlOnly && contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        return {
          ok: false,
          status: response.status,
          finalUrl: currentUrl,
          contentType,
          text: '',
          error: `Skipped non-HTML content (${contentType.split(';')[0]})`,
        };
      }

      const text = await readResponseWithLimit(response, maxBytes);
      return {
        ok: response.ok,
        status: response.status,
        finalUrl: currentUrl,
        contentType,
        text,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects');
}

/**
 * Escapes a value for RFC-4180 CSV and guards against spreadsheet formula injection.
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
