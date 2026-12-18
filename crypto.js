'use strict';
(() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const magic = encoder.encode('SRG1');
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const check = ok => { if (!ok) fail('CORRUPT_PAYLOAD'); };
  const asBytes = value => value instanceof ArrayBuffer ? new Uint8Array(value) : value;

  function bytesToBase64Url(u8) {
    const chunks = [];
    for (let i = 0; i < u8.length; i += 0x4000) {
      chunks.push(String.fromCharCode(...u8.subarray(i, i + 0x4000)));
    }
    return btoa(chunks.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(str) {
    if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str) || str.length % 4 === 1) fail('INVALID_KEY');
    const binary = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < out.length; ++i) out[i] = binary.charCodeAt(i);
    // 拒绝末尾填充位被修改但仍解码为相同字节的字符串。
    if (bytesToBase64Url(out) !== str) fail('INVALID_KEY');
    return out;
  }

  function validate(meta) {
    check(meta?.v === 1 && meta.style === 1 && Array.isArray(meta.photos) && meta.photos.length <= 6);
    for (const k of ['to', 'from', 'title', 'letter']) check(typeof meta[k] === 'string');
    for (const p of meta.photos) {
      check(typeof p?.caption === 'string' && ['image/jpeg', 'image/webp', 'image/png'].includes(p.mime));
      check(Number.isSafeInteger(p.byteLength) && p.byteLength > 0);
    }
  }

  function packGiftBinary({ to = '', from = '', title = '', letter = '', photos = [] }) {
    check(Array.isArray(photos));
    const parts = photos.map(p => asBytes(p?.bytes ?? p?.data));
    const meta = { v: 1, style: 1, to, from, title, letter, photos: photos.map((p, i) => {
      check(parts[i] instanceof Uint8Array);
      return { caption: p.caption ?? '', mime: p.mime, byteLength: parts[i].byteLength };
    }) };
    validate(meta);
    const header = encoder.encode(JSON.stringify(meta));
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 8 + header.length));
    out.set(magic);
    new DataView(out.buffer).setUint32(4, header.length, false);
    out.set(header, 8);
    let offset = 8 + header.length;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
    }
    return out;
  }

  function unpackGiftBinary(input) {
    const u8 = asBytes(input);
    check(u8 instanceof Uint8Array && u8.length >= 8 && magic.every((b, i) => u8[i] === b));
    const end = 8 + new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint32(4, false);
    check(end <= u8.length);
    let meta;
    try { meta = JSON.parse(decoder.decode(u8.subarray(8, end))); }
    catch { fail('CORRUPT_PAYLOAD'); }
    validate(meta);
    let offset = end;
    const photos = meta.photos.map(({ caption, mime, byteLength }) => {
      const start = offset;
      offset += byteLength;
      check(offset <= u8.length);
      return { caption, mime, bytes: u8.subarray(start, offset) };
    });
    check(offset === u8.length);
    const { to, from, title, letter } = meta;
    return { v: 1, style: 1, to, from, title, letter, photos };
  }

  async function encryptGift(giftObj) {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packGiftBinary(giftObj));
    const cipherBytes = new Uint8Array(13 + ciphertext.byteLength);
    cipherBytes[0] = 1;
    cipherBytes.set(iv, 1);
    cipherBytes.set(new Uint8Array(ciphertext), 13);
    return { cipherBytes, keyB64Url: bytesToBase64Url(raw), byteLength: cipherBytes.length };
  }

  async function decryptGift(input, keyB64Url) {
    if (!keyB64Url) fail('MISSING_KEY');
    if (keyB64Url.length !== 43) fail('INVALID_KEY');
    const raw = base64UrlToBytes(keyB64Url);
    if (raw.length !== 32) fail('INVALID_KEY');
    const cipher = asBytes(input);
    check(cipher instanceof Uint8Array && cipher.length >= 29 && cipher[0] === 1);
    let plain;
    try {
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: cipher.subarray(1, 13) }, key, cipher.subarray(13));
    } catch { fail('DECRYPT_FAILED'); }
    return unpackGiftBinary(new Uint8Array(plain));
  }

  window.StarRingCrypto = { bytesToBase64Url, base64UrlToBytes, packGiftBinary, unpackGiftBinary, encryptGift, decryptGift };
})();
