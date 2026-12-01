import { assert, test } from 'vitest';
import { problemWith } from '../src/lib/precheck.ts';

const res = (status: number, headers: Record<string, string> = {}, type = 'basic') => ({ status, type, headers: new Headers(headers) });
const buf = (n: number) => new ArrayBuffer(n);
const js = 'https://x.test/app/assets/index-abc.js';

test('a complete file of the right type is fine', () => {
  assert.equal(problemWith(js, res(200, { 'content-type': 'text/javascript', 'content-length': '10' }), buf(10)), '');
  assert.equal(problemWith('https://x.test/app/index.html', res(200, { 'content-type': 'text/html; charset=utf-8' }), buf(5)), '');
  assert.equal(problemWith('https://x.test/app/icon.png', res(200, { 'content-type': 'image/png' }), buf(5)), '');
  // Compressed: the announced length is the compressed size, so it isn't compared.
  assert.equal(problemWith(js, res(200, { 'content-type': 'application/javascript', 'content-length': '4', 'content-encoding': 'br' }), buf(10)), '');
});

test('anything but a whole 200 gives the update up', () => {
  assert.equal(problemWith(js, res(404), buf(5)), 'status 404');
  assert.equal(problemWith(js, res(206, { 'content-type': 'text/javascript' }), buf(5)), 'status 206');
  assert.equal(problemWith(js, res(200, { 'content-type': 'text/html' }), buf(5)), 'got a web page (text/html)');
  assert.equal(problemWith('https://x.test/app/style.css', res(200, { 'content-type': 'text/plain' }), buf(5)), 'wrong type text/plain');
  assert.equal(problemWith(js, res(200, { 'content-type': 'text/javascript' }), buf(0)), 'empty');
  assert.equal(problemWith(js, res(200, { 'content-type': 'text/javascript', 'content-length': '10' }), buf(6)), 'incomplete: 6 of 10 bytes');
});
