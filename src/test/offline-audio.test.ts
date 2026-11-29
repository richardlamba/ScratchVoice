import { describe, expect, it } from 'vitest';
import { mergeAudio, whisperLanguage } from '@/lib/offline-audio';

describe('on-device speech input', () => {
  it('merges captured chunks in chronological order', () => {
    expect(Array.from(mergeAudio([new Float32Array([1, 2]), new Float32Array([3])], 16000))).toEqual([1, 2, 3]);
  });
  it('resamples 48 kHz audio to the 16 kHz model input', () => {
    const input = new Float32Array(48000).fill(0.5);
    const result = mergeAudio([input], 48000);
    expect(result.length).toBe(16000);
    expect(result[8000]).toBe(0.5);
  });
  it('uses Hindi, Bengali, English and automatic mixed-language detection', () => {
    expect(whisperLanguage('hi-IN')).toBe('hindi');
    expect(whisperLanguage('bn-IN')).toBe('bengali');
    expect(whisperLanguage('en-IN')).toBe('english');
    expect(whisperLanguage('auto')).toBe('auto');
  });
});