import { describe, expect, it } from 'vitest';
import { canRegisterOfflineWorker } from '@/lib/pwa-policy';
import { offlinePwaOptions } from '@/lib/pwa-config';
import runtimeAsset from '../../public/wasm/onnxruntime-1.22.0-dev-20250409/ort-runtime.asset.json';

function allowed(url: string, production = true, framed = false, delegatedHostname?: string) {
  return canRegisterOfflineWorker({ url, production, framed, ...(delegatedHostname ? { delegatedHostname } : {}) });
}
function rule(index: number) {
  const rules = offlinePwaOptions.workbox?.runtimeCaching;
  if (!Array.isArray(rules) || !rules[index]) throw new Error('Missing offline caching rule');
  return rules[index];
}
function matches(index: number, path: string, mode = 'navigate', sameOrigin = true) {
  const pattern = rule(index).urlPattern;
  if (typeof pattern !== 'function') throw new Error('Expected route predicate');
  return pattern({ url: new URL(path, 'https://scratchvoice-multilingual-notes.lovable.app'), request: { mode } as Request, sameOrigin, event: {} as never });
}

describe('guarded published offline support', () => {
  it('registers on the published app and custom domains', () => {
    expect(allowed('https://scratchvoice-multilingual-notes.lovable.app')).toBe(true);
    expect(allowed('https://notes.example.com')).toBe(true);
    expect(allowed('https://preview-v2--shop.example.com')).toBe(true);
  });
  it('never registers in development or framed previews', () => {
    expect(allowed('http://localhost:8080', false)).toBe(false);
    expect(allowed('https://notes.example.com', true, true)).toBe(false);
  });
  it.each([
    'id-preview--d683a4a4-0891-4696-91e3-19154a7e5b09.lovable.app',
    'preview-v2--draft.lovable.app', 'preview--draft.gpt-eng.com',
    'id-preview--commit.gptengineer.run', 'project--d683a4a4-dev.lovable.app',
    'lovableproject.com', 'draft.lovableproject-dev.com', 'beta.lovable.dev',
  ])('does not register on preview host %s', (host) => {
    expect(allowed(`https://${host}`)).toBe(false);
  });
  it('honors the delegated preview hostname and sw=off kill switch', () => {
    expect(allowed('https://review.example.com', true, false, 'review.example.com')).toBe(false);
    expect(allowed('https://notes.example.com/?sw=off')).toBe(false);
  });
  it('uses NetworkFirst for navigations and matches quick launch without query-dependent caches', () => {
    expect(rule(0).handler).toBe('NetworkFirst');
    expect(rule(0).options?.matchOptions?.ignoreSearch).toBe(true);
    expect(matches(0, '/?quickRecord=1')).toBe(true);
  });
  it.each(['/~oauth', '/~oauth/callback', '/api/public/callback', '/__serverFn/private'])('does not cache private or OAuth navigation %s', (path) => {
    expect(matches(0, path)).toBe(false);
  });
  it('excludes non-navigation and cross-origin requests', () => {
    expect(matches(0, '/', 'cors')).toBe(false);
    expect(matches(0, '/', 'navigate', false)).toBe(false);
  });
  it.each([runtimeAsset.url, '/wasm/onnxruntime-1.22.0-dev-20250409/ort-wasm-simd-threaded.jsep.mjs', '/wasm/onnxruntime-1.22.0-dev-20250409/ort-runtime.asset.json'])('caches the public speech runtime %s', (path) => {
    expect(rule(2).handler).toBe('CacheFirst');
    expect(matches(2, path, 'cors')).toBe(true);
    expect(matches(2, path, 'cors', false)).toBe(false);
  });
  it('generates the worker into TanStack client output without automatic preview registration', () => {
    expect(offlinePwaOptions.outDir).toBe('dist/client');
    expect(offlinePwaOptions.injectRegister).toBeNull();
    expect(offlinePwaOptions.devOptions?.enabled).toBe(false);
    expect(offlinePwaOptions.workbox?.navigateFallback).toBeNull();
  });
});
