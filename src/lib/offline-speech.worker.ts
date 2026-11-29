import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;
let model: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

function load() {
  model ??= (async () => {
    // Fetch public metadata only after the browser worker is started; public
    // files are not source modules and the binary must never enter SSR bundles.
    const runtime = new URL('/wasm/onnxruntime-1.22.0-dev-20250409/', self.location.origin);
    const response = await fetch(new URL('ort-runtime.asset.json', runtime));
    if (!response.ok) throw new Error('Speech runtime metadata could not load');
    const asset: unknown = await response.json();
    if (!asset || typeof asset !== 'object' || !('url' in asset) || typeof asset.url !== 'string') {
      throw new Error('Invalid speech runtime metadata');
    }
    if (env.backends.onnx.wasm) {
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.wasmPaths = {
        wasm: new URL(asset.url, self.location.origin).href,
        mjs: new URL('ort-wasm-simd-threaded.jsep.mjs', runtime).href,
      };
    }

    // Whisper Base is multilingual and generally more reliable than Tiny for
    // Indian English, Hindi, and code-switched Hinglish. Keep it quantized and
    // in the browser worker so Docker judges do not need a host-installed model.
    return pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (event) => {
        if (event.status === 'progress') {
          self.postMessage({ type: 'progress', progress: Math.round(event.progress), file: event.file });
        }
      },
    });
  })().catch((error: unknown) => {
    model = null;
    throw error;
  });
  return model;
}

async function handle(event: MessageEvent<{ id: number; type: string; audio?: Float32Array; language?: string }>) {
  const { id, type, audio, language } = event.data;
  try {
    const transcriber = await load();
    if (type === 'prepare') {
      // Warm up the runtime so its WASM files are fetched before going offline.
      await transcriber(new Float32Array(16000), {
        language: 'english',
        task: 'transcribe',
        max_new_tokens: 1,
      });
      self.postMessage({ id, type: 'ready' });
    } else if (audio) {
      const result = await transcriber(audio, {
        ...(language === 'auto' ? {} : { language: language ?? 'english' }),
        task: 'transcribe',
        chunk_length_s: 25,
        stride_length_s: 5,
      });
      const text = Array.isArray(result) ? result.map((r) => r.text).join(' ') : result.text;
      self.postMessage({ id, type: 'result', text: text.trim() });
    }
  } catch (error) {
    self.postMessage({ id, type: 'error', message: error instanceof Error ? error.message : 'Local transcription failed' });
  }
}

// Serialize requests because a replacement recording can arrive while old inference finishes.
let queue = Promise.resolve();
self.onmessage = (event) => {
  queue = queue.then(() => handle(event));
};
