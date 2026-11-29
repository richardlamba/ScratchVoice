export function mergeAudio(chunks: Float32Array[], sampleRate: number): Float32Array {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const joined = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.length; }
  if (sampleRate === 16000) return joined;
  const output = new Float32Array(Math.floor(length * 16000 / sampleRate));
  for (let i = 0; i < output.length; i++) {
    const position = i * sampleRate / 16000;
    const index = Math.floor(position);
    const fraction = position - index;
    output[i] = (joined[index] ?? 0) * (1 - fraction) + (joined[index + 1] ?? 0) * fraction;
  }
  return output;
}

export function whisperLanguage(lang: string): string {
  if (lang === 'auto') return 'auto';
  if (lang.startsWith('hi')) return 'hindi';
  if (lang.startsWith('bn')) return 'bengali';
  return 'english';
}
