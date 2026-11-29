import { useCallback, useEffect, useRef, useState } from "react";
import { mergeAudio } from '@/lib/offline-audio';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w["SpeechRecognition"] ?? w["webkitSpeechRecognition"];
  return typeof ctor === "function" ? (ctor as SpeechRecognitionCtor) : null;
}

export function useSpeechRecognition(speechLang: string, offlineLang = speechLang) {
  const [supported, setSupported] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [offlineEnabled, setOfflineEnabled] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [status, setStatus] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wantedRef = useRef(false);
  const generation = useRef(0);
  const textRef = useRef("");
  const interimRef = useRef("");
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const local = useRef<import("@/lib/offline-speech").OfflineSpeech | null>(null);
  const preparation = useRef<Promise<void> | null>(null);
  const capture = useRef<{ stream: MediaStream; context: AudioContext; source: MediaStreamAudioSourceNode; processor: ScriptProcessorNode; chunks: Float32Array[] } | null>(null);

  const cancelTimers = () => {
    if (retryRef.current !== null) clearTimeout(retryRef.current);
    if (watchdog.current !== null) clearTimeout(watchdog.current);
    retryRef.current = null;
    watchdog.current = null;
  };
  const releaseCapture = () => {
    const recording = capture.current;
    capture.current = null;
    if (!recording) return null;
    recording.processor.onaudioprocess = null;
    recording.processor.disconnect();
    recording.source.disconnect();
    recording.stream.getTracks().forEach((track) => track.stop());
    void recording.context.close();
    return recording;
  };
  const prepareOffline = useCallback(async () => {
    if (preparation.current) return preparation.current;
    setIsPreparing(true);
    setError(null);
    setStatus("Preparing offline voice… first download may take several minutes");
    const promise = (async () => {
      const { OfflineSpeech } = await import("@/lib/offline-speech");
      local.current ??= new OfflineSpeech(setStatus);
      await local.current.prepare();
      setOfflineReady(true);
      setStatus("Offline voice ready");
      localStorage.setItem("scratchvoice-offline-voice", "1");
      // Persistent storage is a request, not a guarantee against cache eviction.
      void navigator.storage?.persist?.().catch(() => false);
    })();
    preparation.current = promise;
    try { await promise; }
    catch (cause) {
      setOfflineReady(false);
      setError(navigator.onLine ? "Offline voice download failed. Retry while connected, or open the app in a new tab." : "Download offline voice once while connected before recording offline.");
      throw cause;
    } finally { preparation.current = null; setIsPreparing(false); }
  }, []);

  useEffect(() => {
    setSupported(!!navigator.mediaDevices?.getUserMedia);
    setOfflineEnabled(false);
    return () => {
      generation.current += 1;
      wantedRef.current = false;
      cancelTimers();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try { rec?.stop(); } catch { /* Already stopped. */ }
      releaseCapture();
      local.current?.dispose();
    };
  }, []);

  const start = useCallback((initialText = "") => {
    generation.current += 1;
    const session = generation.current;
    wantedRef.current = false;
    cancelTimers();
    const previous = recognitionRef.current;
    recognitionRef.current = null;
    try { previous?.stop(); } catch { /* Already stopped. */ }
    releaseCapture();
    textRef.current = initialText;
    interimRef.current = "";
    setTranscript(initialText);
    setInterim("");
    setError(null);
    setIsListening(false);
    setIsTranscribing(false);
    if (!window.isSecureContext) {
      setError("Microphone access requires HTTPS. Open ScratchVoice in a secure standalone tab.");
      return false;
    }
    wantedRef.current = true;
    setIsStarting(true);
    const active = () => generation.current === session && wantedRef.current;
    const fail = (message: string) => {
      if (!active()) return;
      wantedRef.current = false;
      cancelTimers();
      releaseCapture();
      setIsStarting(false);
      setIsListening(false);
      setError(message);
    };
    const startLocal = async () => {
      if (!active()) return;
      cancelTimers();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try { rec?.stop(); } catch { /* Already stopped. */ }
      setOfflineEnabled(true);
      setIsListening(false);
      setIsStarting(true);
      let acquiredStream: MediaStream | null = null;
      let createdContext: AudioContext | null = null;
      try {
        await prepareOffline();
        if (!active()) return;
        if (!navigator.mediaDevices?.getUserMedia) { fail("This browser cannot record audio. Open ScratchVoice in Chrome or Safari."); return; }
        setStatus("Allow microphone access when prompted");
        watchdog.current = setTimeout(() => fail("Microphone permission is still pending. Allow it in site settings, then tap the mic again."), 15000);
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        acquiredStream = stream;
        if (!active()) { stream.getTracks().forEach((track) => track.stop()); return; }
        cancelTimers();
        const context = new AudioContext({ sampleRate: 16000 });
        createdContext = context;
        const source = context.createMediaStreamSource(stream);
        const processor = context.createScriptProcessor(4096, 1, 1);
        const chunks: Float32Array[] = [];
        capture.current = { stream, context, source, processor, chunks };
        processor.onaudioprocess = (event) => { if (active()) chunks.push(new Float32Array(event.inputBuffer.getChannelData(0))); };
        source.connect(processor);
        processor.connect(context.destination);
        await context.resume();
        if (!active()) { releaseCapture(); return; }
        setIsStarting(false);
        setIsListening(true);
        setStatus("Recording offline — tap Done to transcribe");
      } catch (cause) {
        if (!capture.current) {
          acquiredStream?.getTracks().forEach((track) => track.stop());
          void createdContext?.close();
        }
        const name = cause instanceof DOMException ? cause.name : "";
        fail(name === "NotAllowedError" ? "Microphone access was blocked. Allow it in site settings or open the app in a new tab." : name === "NotFoundError" ? "No microphone was found on this device." : "Offline voice could not start. Download voice files while connected and try again.");
      }
    };
    // Offline transcription is an explicit user choice. Do not infer that the
    // browser's online recognition service is unavailable from navigator.onLine.
    if (offlineEnabled) {
      void startLocal();
      return true;
    }
    if (!getSpeechRecognitionCtor()) {
      fail("Online speech recognition is not supported by this browser. Use Chrome or Edge, or switch to offline mode.");
      return true;
    }
    const launchBrowser = async () => {
      // Ask permission explicitly, but release the stream before Web Speech opens it.
      if (navigator.mediaDevices?.getUserMedia) {
        watchdog.current = setTimeout(() => fail("Microphone permission is still pending. Allow access, or open the app in a new tab."), 15000);
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((track) => track.stop());
        } catch { fail("Microphone access was blocked. Allow the microphone in site settings, then tap again."); return; }
      }
      if (!active()) return;
      cancelTimers();
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        fail("Online speech recognition is not supported by this browser. Switch to offline mode if you want to use Whisper.");
        return;
      }
      const rec = new Ctor();
      recognitionRef.current = rec;
      rec.lang = speechLang;
      rec.continuous = true;
      rec.interimResults = true;
      let emptyEnds = 0;
      const current = () => recognitionRef.current === rec && active();
      const launch = () => {
        setIsStarting(true);
        setStatus("Connecting to your browser's online speech service…");
        watchdog.current = setTimeout(() => {
          if (current()) fail("Online speech recognition did not start. Check browser microphone permissions and the recognition service, then retry or choose offline mode.");
        }, 12000);
        try {
          rec.start();
        } catch {
          fail("The browser could not start online speech recognition. Retry, or choose offline mode.");
        }
      };
      rec.onstart = () => {
        if (!current()) return;
        cancelTimers();
        setIsStarting(false);
        setIsListening(true);
        setStatus("Listening with online speech recognition");
      };
      rec.onresult = (event) => {
        if (!current()) return;
        emptyEnds = 0;
        let finalChunk = "";
        let interimChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res?.isFinal) finalChunk += `${res[0]?.transcript ?? ""} `;
          else interimChunk += res?.[0]?.transcript ?? "";
        }
        if (finalChunk) {
          textRef.current = `${textRef.current} ${finalChunk.trim()}`.trim();
          setTranscript(textRef.current);
        }
        setInterim(interimChunk);
        interimRef.current = interimChunk;
      };
      rec.onerror = (event) => {
        if (!current() || event.error === "no-speech") return;
        if (event.error === "network") {
          fail("The browser's online speech service reported a network error. Your internet may still work; retry, or switch to offline mode.");
          return;
        }
        if (event.error === "service-not-allowed") {
          fail("The browser's online speech service is unavailable or blocked. Try Chrome/Edge or switch to offline mode.");
          return;
        }
        fail(event.error === "not-allowed" ? "Microphone access was blocked. Allow the microphone in your browser’s site settings, then tap the mic again." : `Online recording stopped (${event.error}). Tap the mic to retry, or choose offline mode.`);
      };
      rec.onend = () => {
        if (!current()) return;
        cancelTimers();
        setIsListening(false);
        setInterim("");
        interimRef.current = "";
        emptyEnds += 1;
        if (emptyEnds > 3) { fail("No speech was detected. Check your microphone, then tap it again."); return; }
        setIsStarting(true);
        retryRef.current = setTimeout(() => { if (current()) launch(); }, 300);
      };
      launch();
    };
    void launchBrowser();
    return true;
  }, [speechLang, offlineEnabled, prepareOffline]);

  const stop = useCallback(async () => {
    wantedRef.current = false;
    cancelTimers();
    try { recognitionRef.current?.stop(); } catch { /* Already stopped. */ }
    setIsListening(false);
    setIsStarting(false);
    const recording = releaseCapture();
    if (!recording) {
      textRef.current = `${textRef.current} ${interimRef.current}`.trim();
      interimRef.current = "";
      setTranscript(textRef.current);
      setInterim("");
      return textRef.current;
    }
    const session = generation.current;
    setIsTranscribing(true);
    setStatus("Transcribing on this device…");
    try {
      const audio = mergeAudio(recording.chunks, recording.context.sampleRate);
      if (audio.length < 1600) throw new Error("Record a little longer, then tap Done.");
      const text = await local.current?.transcribe(audio, offlineLang);
      if (session !== generation.current) return "";
      if (!text) throw new Error("No speech was detected. Try speaking closer to your microphone.");
      textRef.current = `${textRef.current} ${text}`.trim();
      setTranscript(textRef.current);
      setStatus("Offline transcript ready");
      return textRef.current;
    } catch (cause) {
      if (session === generation.current) setError(cause instanceof Error ? cause.message : "Transcription failed. Try again.");
      return "";
    } finally { if (session === generation.current) setIsTranscribing(false); }
  }, [offlineLang]);
  const cancel = useCallback(() => {
    generation.current += 1;
    wantedRef.current = false;
    cancelTimers();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    try { rec?.stop(); } catch { /* Already stopped. */ }
    releaseCapture();
    setIsListening(false);
    setIsStarting(false);
    setIsTranscribing(false);
  }, []);

  return { supported, isListening, isStarting, isTranscribing, transcript, interim, error,
    setTranscript: (text: string) => { textRef.current = text; setTranscript(text); },
    start, stop, cancel, offlineEnabled, setOfflineEnabled, offlineReady, isPreparing, prepareOffline, status };
}

export function speakText(text: string, lang = "en-IN"): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = 1;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}