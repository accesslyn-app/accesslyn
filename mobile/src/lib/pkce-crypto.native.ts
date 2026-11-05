import { fromByteArray } from 'base64-js';
import * as ExpoCrypto from 'expo-crypto';
import 'fast-text-encoding';

// Supabase PKCE needs random values and SHA-256. Supply those native primitives
// before client initialization so it never falls back to a plain challenge.
const current = globalThis.crypto;
const cryptoObject = current ?? {};
if (typeof current?.getRandomValues !== 'function') {
  Object.defineProperty(cryptoObject, 'getRandomValues', { value: ExpoCrypto.getRandomValues, configurable: true });
}
if (!current?.subtle) {
  Object.defineProperty(cryptoObject, 'subtle', {
    configurable: true,
    value: {
      async digest(algorithm: string | { name: string }, data: ArrayBuffer | ArrayBufferView) {
        const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
        if (name.toUpperCase() !== 'SHA-256') throw new Error('Only SHA-256 is supported by the authentication adapter.');
        const input = ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : new Uint8Array(data);
        return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(input));
      },
    },
  });
}
if (!current) Object.defineProperty(globalThis, 'crypto', { value: cryptoObject, configurable: true });

if (typeof globalThis.btoa !== 'function') {
  Object.defineProperty(globalThis, 'btoa', {
    configurable: true,
    value: (value: string) => fromByteArray(Uint8Array.from(value, (char) => {
      const byte = char.charCodeAt(0);
      if (byte > 255) throw new TypeError('Base64 input must contain only bytes.');
      return byte;
    })),
  });
}
