import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSpeechRecognition } from "@/hooks/use-speech";

const localEngine = vi.hoisted(() => ({
  prepare: vi.fn(async () => {}),
  transcribe: vi.fn(async () => 'buy milk'),
  dispose: vi.fn(),
}));
vi.mock('@/lib/offline-speech', () => ({ OfflineSpeech: class {
  prepare = localEngine.prepare;
  transcribe = localEngine.transcribe;
  dispose = localEngine.dispose;
} }));

class LocalAudioContext {
  static instances: LocalAudioContext[] = [];
  sampleRate = 16000;
  destination = {};
  processor = { connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null as ((event: { inputBuffer: { getChannelData: () => Float32Array } }) => void) | null };
  source = { connect: vi.fn(), disconnect: vi.fn() };
  createMediaStreamSource = () => this.source;
  createScriptProcessor = () => this.processor;
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
  constructor() { LocalAudioContext.instances.push(this); }
}

function audioInput(online: boolean) {
  const stopTrack = vi.fn();
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] }));
  vi.stubGlobal('navigator', { onLine: online, mediaDevices: { getUserMedia } });
  vi.stubGlobal('AudioContext', LocalAudioContext);
  return { getUserMedia, stopTrack };
}

class Recognition {
  static instances: Recognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onresult: ((event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  constructor() { Recognition.instances.push(this); }
}

function latest() {
  const rec = Recognition.instances.at(-1);
  if (!rec) throw new Error("Expected recognition session");
  return rec;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  LocalAudioContext.instances = [];
  localEngine.prepare.mockClear();
  localEngine.transcribe.mockReset().mockResolvedValue('buy milk');
  Recognition.instances = [];
  vi.stubGlobal("SpeechRecognition", Recognition);
  vi.stubGlobal("isSecureContext", true);
});

describe('offline microphone lifecycle', () => {
  it('records without Web Speech when offline and awaits local transcription on Stop', async () => {
    const { stopTrack } = audioInput(false);
    const { result } = renderHook(() => useSpeechRecognition('hi-IN'));
    await act(async () => { result.current.start('remember'); });
    expect(Recognition.instances).toHaveLength(0);
    expect(result.current.isListening).toBe(true);
    const context = LocalAudioContext.instances.at(-1);
    if (!context) throw new Error('Expected local capture');
    act(() => { context.processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(3200).fill(0.2) } }); });
    let text = '';
    await act(async () => { text = await result.current.stop(); });
    expect(localEngine.transcribe).toHaveBeenCalledWith(expect.any(Float32Array), 'hi-IN');
    expect(text).toBe('remember buy milk');
    expect(result.current.transcript).toBe('remember buy milk');
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(result.current.isTranscribing).toBe(false);
  });

  it('switches to local capture on browser network failure', async () => {
    audioInput(true);
    const { result } = renderHook(() => useSpeechRecognition('en-IN'));
    await act(async () => { result.current.start(); });
    const rec = latest();
    await act(async () => { rec.onerror?.({ error: 'network' }); });
    expect(localEngine.prepare).toHaveBeenCalledOnce();
    expect(rec.stop).toHaveBeenCalledOnce();
    expect(result.current.offlineEnabled).toBe(true);
    expect(result.current.isListening).toBe(true);
  });

  it('recovers from a missing onstart after four seconds', async () => {
    audioInput(true);
    const { result } = renderHook(() => useSpeechRecognition('en-IN'));
    await act(async () => { result.current.start(); });
    await act(async () => { vi.advanceTimersByTime(3999); });
    expect(localEngine.prepare).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(localEngine.prepare).toHaveBeenCalledOnce();
    expect(result.current.isStarting).toBe(false);
    expect(result.current.isListening).toBe(true);
  });

  it('does not apply a cancelled local transcription to a replacement session', async () => {
    audioInput(false);
    let complete: (value: string) => void = () => {};
    localEngine.transcribe.mockImplementationOnce(() => new Promise<string>((resolve) => { complete = resolve; }));
    const { result } = renderHook(() => useSpeechRecognition('en-IN'));
    await act(async () => { result.current.start(); });
    const context = LocalAudioContext.instances.at(-1);
    if (!context) throw new Error('Expected local capture');
    act(() => { context.processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(3200) } }); });
    let stopping = Promise.resolve('');
    act(() => { stopping = result.current.stop(); });
    await act(async () => { result.current.cancel(); result.current.start('new note'); });
    await act(async () => { complete('old speech'); await stopping; });
    expect(result.current.transcript).toBe('new note');
    expect(result.current.isListening).toBe(true);
  });

  it('releases late microphone permission after cancellation', async () => {
    const { getUserMedia, stopTrack } = audioInput(false);
    let grant: (stream: { getTracks: () => { stop: typeof stopTrack }[] }) => void = () => {};
    getUserMedia.mockImplementationOnce(() => new Promise((resolve) => { grant = resolve; }));
    const { result } = renderHook(() => useSpeechRecognition('en-IN'));
    await act(async () => { result.current.start(); });
    act(() => { result.current.cancel(); });
    await act(async () => { grant({ getTracks: () => [{ stop: stopTrack }] }); });
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(result.current.isListening).toBe(false);
    expect(LocalAudioContext.instances).toHaveLength(0);
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("microphone lifecycle", () => {
  it('retains the last visible interim words when stopping browser recording', async () => {
    const { result } = renderHook(() => useSpeechRecognition('en-IN'));
    act(() => { result.current.start('remember'); latest().onstart?.(); });
    act(() => { latest().onresult?.({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: 'buy milk' } }] }); });
    let text = '';
    await act(async () => { text = await result.current.stop(); });
    expect(text).toBe('remember buy milk');
    expect(result.current.interim).toBe('');
  });
  it("only reports listening after the browser starts and captures spoken text", () => {
    const { result } = renderHook(() => useSpeechRecognition("hi-IN"));
    act(() => { result.current.start(); });
    expect(result.current.isStarting).toBe(true);
    expect(result.current.isListening).toBe(false);
    expect(latest().lang).toBe("hi-IN");
    act(() => { latest().onstart?.(); latest().onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "buy milk" } }] }); });
    expect(result.current.isListening).toBe(true);
    expect(result.current.transcript).toBe("buy milk");
  });
  it("retries silent timeout but does not restart after Stop", () => {
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));
    act(() => { result.current.start(); });
    const rec = latest();
    act(() => { rec.onerror?.({ error: "no-speech" }); rec.onend?.(); vi.advanceTimersByTime(300); });
    expect(rec.start).toHaveBeenCalledTimes(2);
    act(() => { result.current.stop(); rec.onend?.(); vi.advanceTimersByTime(1000); });
    expect(rec.start).toHaveBeenCalledTimes(2);
    expect(result.current.isStarting).toBe(false);
  });
  it("does not silently loop on blocked permissions", () => {
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));
    act(() => { result.current.start(); });
    const rec = latest();
    act(() => { rec.onerror?.({ error: "not-allowed" }); rec.onend?.(); vi.advanceTimersByTime(1000); });
    expect(result.current.error).toContain("Microphone access was blocked");
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(result.current.isStarting).toBe(false);
  });
  it("ignores an old session ending after a new mic tap", () => {
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));
    act(() => { result.current.start(); });
    const old = latest();
    act(() => { result.current.start(); latest().onstart?.(); old.onend?.(); });
    expect(result.current.isListening).toBe(true);
  });
  it("stops retrying after repeated empty sessions", () => {
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));
    act(() => { result.current.start(); });
    const rec = latest();
    for (let i = 0; i < 4; i++) act(() => { rec.onend?.(); vi.advanceTimersByTime(300); });
    expect(rec.start).toHaveBeenCalledTimes(4);
    expect(result.current.error).toContain("No speech was detected");
  });
});