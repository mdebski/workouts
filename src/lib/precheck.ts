// Checks on each file the service worker downloads for the offline copy. Any file that
// fails makes the whole update give up: the new service worker isn't installed, and the
// copy already on the device keeps working untouched. Retried on the next visit.

/** The content types a file's extension must come with; files not listed aren't checked. */
const EXPECTED: Record<string, RegExp> = {
  js: /javascript|ecmascript/,
  mjs: /javascript|ecmascript/,
  css: /^text\/css/,
  html: /^text\/html/,
};

/** Why a downloaded file shouldn't go in the offline copy, or '' if it's fine. */
export function problemWith(url: string, res: { status: number; type: string; headers: Headers }, body: ArrayBuffer | null): string {
  // Only a plain, complete 200: not partial content, an empty reply, an error or a response we can't read.
  if (res.status !== 200) return `status ${res.status}`;
  if (res.type === 'opaque' || res.type === 'error') return `${res.type} response`;
  const ext = new URL(url).pathname.split('.').pop()?.toLowerCase() ?? '';
  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  // A server that answers a missing file with the app's page (a single-page-app fallback,
  // or half-way through a deploy) would otherwise have that page saved as the script.
  if (ext !== 'html' && type.startsWith('text/html')) return `got a web page (${type})`;
  if (EXPECTED[ext] && type && !EXPECTED[ext].test(type)) return `wrong type ${type}`;
  if (!body) return '';
  if (body.byteLength === 0) return 'empty';
  // A download cut short: fewer bytes than announced. Compressed replies announce the
  // compressed size, so they can only be checked by the browser itself.
  const length = Number(res.headers.get('content-length'));
  if (!res.headers.get('content-encoding') && Number.isFinite(length) && length > 0 && body.byteLength !== length) {
    return `incomplete: ${body.byteLength} of ${length} bytes`;
  }
  return '';
}
