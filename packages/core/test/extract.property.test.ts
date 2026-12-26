import { sha256 } from '@noble/hashes/sha2.js';
import { bech32, bech32m, createBase58check, hex } from '@scure/base';
import { describe, expect, it } from 'vitest';
import { extractAddresses, toChecksumAddress } from '../src/index.js';

/**
 * Property tests: hundreds of random valid addresses in random prose. A fixed seed keeps them repeatable. What is promised:
 * every address is found, exactly as written, at its place, and nothing else is; one wrong character and it is not an address.
 */
const b58 = createBase58check(sha256);
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return { int, pick: <T,>(xs: readonly T[]) => xs[int(xs.length)]!, bytes: (n: number) => Uint8Array.from({ length: n }, () => int(256)) };
}
type Rng = ReturnType<typeof random>;

const KINDS: { name: string; chain: 'BTC' | 'ETH' | 'TRON'; make: (r: Rng) => string }[] = [
  { name: 'BTC P2PKH', chain: 'BTC', make: (r) => b58.encode(Uint8Array.from([0x00, ...r.bytes(20)])) },
  { name: 'BTC P2SH', chain: 'BTC', make: (r) => b58.encode(Uint8Array.from([0x05, ...r.bytes(20)])) },
  { name: 'BTC SegWit', chain: 'BTC', make: (r) => bech32.encode('bc', [0, ...bech32.toWords(r.bytes(r.pick([20, 32])))]) },
  { name: 'BTC Taproot', chain: 'BTC', make: (r) => bech32m.encode('bc', [1, ...bech32m.toWords(r.bytes(32))]) },
  { name: 'ETH with checksum', chain: 'ETH', make: (r) => toChecksumAddress(hex.encode(r.bytes(20))) },
  { name: 'TRON', chain: 'TRON', make: (r) => b58.encode(Uint8Array.from([0x41, ...r.bytes(20)])) },
];
const WORDS = ['sprzedam', 'USDT', 'gotówka', 'Łódź', 'wpłaty', 'na', 'adres', 'donate', 'here', 'tel.', '600', '1042', '2026-11-05', 'Tomek', '0xZZ', 'bc', '1000', 'T-shirt', 'https://example.org/p?id=3', 'jan@example.org'];
const GLUE = [' ', '\n', ': ', ', ', ' (', ') ', '; ', '" ', ' "', '\t', ' -> ', '\u200b '];

function prose(r: Rng, words: number) {
  let s = '';
  for (let i = 0; i < words; i++) s += r.pick(WORDS) + r.pick(GLUE);
  return s;
}

describe('extraction, property tests with random addresses', () => {
  it.each(KINDS)('$name: 200 texts with 1 to 4 addresses, all found where they stand, nothing else found', ({ chain, make }) => {
    const r = random(20261122);
    for (let n = 0; n < 200; n++) {
      const wanted = Array.from({ length: 1 + r.int(4) }, () => make(r));
      const input = wanted.map((a) => `${prose(r, 1 + r.int(8))}${r.pick([' ', '\n', ': ', '('])}${a}${r.pick([' ', '\n', ')', ', ', '. '])}`).join('') + prose(r, 3);
      const { addresses, text } = extractAddresses(input);
      expect(addresses.map((a) => [a.chain, a.address]), input).toEqual(wanted.map((a) => [chain, a]));
      for (const a of addresses) expect(text.slice(a.position, a.position + a.address.length)).toBe(a.address);
    }
  });

  it.each(KINDS)('$name: one changed character is never accepted as an address', ({ make }) => {
    const r = random(7);
    const digits = '23456789acdefghjklmnpqrstuvwxyz';
    let tried = 0;
    while (tried < 200) {
      const good = make(r);
      const at = 3 + r.int(good.length - 3);
      const other = r.pick([...digits]);
      if (good[at]!.toLowerCase() === other) continue; // the same letter in another case is a different test
      tried++;
      const bad = good.slice(0, at) + other + good.slice(at + 1);
      const found = extractAddresses(`Wpłaty na ${bad} dziękuję`).addresses.filter((a) => a.address === bad);
      expect(found, bad).toEqual([]);
    }
  });

  it('an ETH address in one case has no checksum to break and is accepted, mixed case is checked', () => {
    const r = random(3);
    for (let n = 0; n < 100; n++) {
      const good = toChecksumAddress(hex.encode(r.bytes(20)));
      const lower = `0x${good.slice(2).toLowerCase()}`;
      expect(extractAddresses(`na ${lower} proszę`).addresses[0]?.address).toBe(good);
      const letter = [...good].findIndex((c, i) => i > 1 && /[a-f]/i.test(c));
      if (letter < 0) continue;
      const c = good[letter]!;
      const flipped = good.slice(0, letter) + (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()) + good.slice(letter + 1);
      if (flipped === lower || flipped.slice(2) === flipped.slice(2).toUpperCase()) continue; // became an address in one case
      expect(extractAddresses(`na ${flipped} proszę`).addresses, flipped).toEqual([]);
    }
  });
});
