import { expect, test } from 'vitest';
import { BLOB_PREFIX, checksum, decodeBlob, encodeBlob } from '../src/save/codec';

test('an encoded blob is SS1: + base64 + . + checksum and round-trips', () => {
  const value = { a: 1, list: [1, 2, 3], nested: { ok: true } };
  const blob = encodeBlob(value);
  expect(BLOB_PREFIX).toBe('SS1:');
  expect(blob).toMatch(/^SS1:[A-Za-z0-9+/=]+\.[0-9a-f]{8}$/);
  expect(decodeBlob(blob)).toEqual({ ok: true, value });
});

test('unicode and emoji survive (utf-8, not raw btoa)', () => {
  const value = { name: 'Zoë 子供 🐿️ naïve', arr: ['日本語', '🌱'] };
  expect(decodeBlob(encodeBlob(value))).toEqual({ ok: true, value });
});

test('a big blob survives', () => {
  expect(decodeBlob(encodeBlob({ text: 'x'.repeat(300_000) }))).toMatchObject({ ok: true });
});

test('a changed checksum or body is refused', () => {
  const blob = encodeBlob({ a: 1 });
  const dot = blob.lastIndexOf('.');
  expect(decodeBlob(`${blob.slice(0, dot)}.${checksum('other')}`)).toMatchObject({ ok: false, reason: 'checksum mismatch' });
  const other = encodeBlob({ a: 2 });
  const body = other.slice(BLOB_PREFIX.length, other.lastIndexOf('.'));
  expect(decodeBlob(`${BLOB_PREFIX}${body}${blob.slice(dot)}`)).toMatchObject({ ok: false });
});

test('a wrong prefix, bad base64, bad JSON, no checksum, plain text and non-strings are refused', () => {
  const blob = encodeBlob({ a: 1 });
  expect(decodeBlob(`LG1:${blob.slice(BLOB_PREFIX.length)}`)).toMatchObject({ ok: false, reason: 'not an encoded save' });
  expect(decodeBlob(`${BLOB_PREFIX}!!!.00000000`)).toMatchObject({ ok: false });
  expect(decodeBlob(`${BLOB_PREFIX}${btoa('{nope')}.${checksum('{nope')}`)).toMatchObject({ ok: false });
  expect(decodeBlob('SS1:nodot')).toMatchObject({ ok: false });
  expect(decodeBlob('plain text')).toMatchObject({ ok: false });
  expect(decodeBlob(5)).toMatchObject({ ok: false });
  expect(decodeBlob({ a: 1 })).toMatchObject({ ok: false });
});

test('missing is fine', () => {
  expect(decodeBlob(undefined)).toEqual({ ok: true, value: undefined });
  expect(decodeBlob(null)).toEqual({ ok: true, value: undefined });
});
