import type { CorsOptions } from 'cors';
import { describe, expect, it } from 'vitest';
import { createCorsOptions } from './corsOptions';

const isAllowed = (origin: string | undefined): Promise<boolean> =>
  new Promise((resolve, reject) => {
    const check = createCorsOptions().origin as Exclude<CorsOptions['origin'], boolean | string | RegExp | unknown[]>;
    check!(origin, (err, allow) => (err ? reject(err) : resolve(Boolean(allow))));
  });

describe('createCorsOptions', () => {
  it.each([
    'https://myvoice-fit.netlify.app',
    'https://deploy-preview-3--myvoice-fit.netlify.app',
    'https://localhost',
    'capacitor://localhost',
    'http://localhost:5173',
    'http://127.0.0.1:4173',
  ])('permite %s', async (origin) => {
    expect(await isAllowed(origin)).toBe(true);
  });

  it.each(['https://evil.com', 'https://myvoice-fit.netlify.app.evil.com', 'https://fake-myvoice-fit.netlify.app'])(
    'rechaza %s',
    async (origin) => {
      expect(await isAllowed(origin)).toBe(false);
    }
  );

  it('permite peticiones sin Origin (apps nativas, curl)', async () => {
    expect(await isAllowed(undefined)).toBe(true);
  });
});
