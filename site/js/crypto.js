const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const subtle = globalThis.crypto.subtle;

export async function deriveKey(password, blob) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: b64(blob.salt), iterations: blob.iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}

export async function decryptBlob(blob, key) {
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: b64(blob.iv) }, key, b64(blob.ct));
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

export async function exportKey(key) {
  return btoa(String.fromCharCode(...new Uint8Array(await subtle.exportKey('raw', key))));
}

export function importKey(s) {
  return subtle.importKey('raw', b64(s), { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
