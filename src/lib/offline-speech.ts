import { whisperLanguage } from './offline-audio';

export class OfflineSpeech {
  private worker: Worker;
  private nextId = 0;
  private pending = new Map<number, { resolve: (text: string) => void; reject: (error: Error) => void }>();
  constructor(onProgress: (message: string) => void) {
    this.worker = new Worker(new URL('./offline-speech.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<{ id: number; type: string; progress?: number; text?: string; message?: string }>) => {
      const data = event.data;
      if (data.type === 'progress') { onProgress(`Downloading voice files… ${data.progress ?? 0}%`); return; }
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if (data.type === 'error') request.reject(new Error(data.message ?? 'Local transcription failed'));
      else request.resolve(data.text ?? '');
    };
    this.worker.onerror = () => {
      for (const request of this.pending.values()) request.reject(new Error('Offline voice could not start on this device. Try a standalone Chrome or Safari tab.'));
      this.pending.clear();
    };
  }
  private request(type: string, audio?: Float32Array, language?: string) {
    const id = ++this.nextId;
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, type, audio, language });
    });
  }
  async prepare() { await this.request('prepare'); }
  transcribe(audio: Float32Array, lang: string) { return this.request('transcribe', audio, whisperLanguage(lang)); }
  dispose() {
    this.worker.terminate();
    for (const request of this.pending.values()) request.reject(new Error('Recording cancelled'));
    this.pending.clear();
  }
}
