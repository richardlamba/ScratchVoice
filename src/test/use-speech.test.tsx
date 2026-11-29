import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSpeechRecognition } from "@/hooks/use-speech";

const localEngine = vi.hoisted(() => ({
  prepare: vi.fn(async () => {}),
  transcribe: vi.fn(async () => "buy milk"),
  dispose: vi.fn(),
}));
vi.mock("@/lib/offline-speech", () => ({
  OfflineSpeech: class {
    prepare = localEngine.prepare;
    transcribe = localEngine.transcribe;
    dispose = localEngine.dispose;
  },
}));

class LocalAudioContext {
  static instances: LocalAudioContext[] = [];
  sampleRate = 16000;
  destination = {};
  processor = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    onaudioprocess: null as ((event: { inputBuffer: { getChannelData: () => Float32Array } }) => void) | null,
  };
  source = { connect: vi.fn(), disconnect: vi.fn() };
  createMediaStreamSource = () => this.source;
  createScriptProcessor = () => this.processor;
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
  constructor() { LocalAudioContext.instances.push(this); }
}

function audioInput(online = true) {
  const stopTrack = vi.fn();
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] }));
  vi.stubGlobal("navigator", {
    onLine: online,
    mediaDevices: { getUserMedia },
    storage: { persist: vi.fn(async () => true) },
  });
  vi.stubGlobal("AudioContext", LocalAudioContext);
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
  if (!rec) throw new Error("Expected browser recognition session");
  return rec;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  LocalAudioContext.instances = [];
  localEngine.prepare.mockClear();
  localEngine.transcribe.mockReset().mockResolvedValue("buy milk");
  localEngine.dispose.mockClear();
  Recognition.instances = [];
  vi.stubGlobal("SpeechRecognition", Recognition);
  vi.stubGlobal("isSecureContext", true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("online-first browser recognition", () => {
  it("starts browser speech recognition by default and does not prepare offline voice", async () => {
    const { getUserMedia, stopTrack } = audioInput(true);
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));

    await act(async () => { result.current.start(); await Promise.resolve(); });

    expect(Recognition.instances).toHaveLength(1);
    expect(latest().lang).toBe("en-IN");
    expect(latest().continuous).toBe(true);
    expect(latest().start).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(localEngine.prepare).not.toHaveBeenCalled();
    expect(result.current.offlineEnabled).toBe(false);

    act(() => { latest().onstart?.(); });
    expect(result.current.isListening).toBe(true);
    expect(result.current.status).toContain("online");

    act(() => {
      latest().onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: "hello ScratchVoice" } }],
      });
    });
    expect(result.current.transcript).toBe("hello ScratchVoice");

    await act(async () => { await result.current.stop(); });
    expect(latest().stop).toHaveBeenCalledOnce();
    expect(result.current.transcript).toBe("hello ScratchVoice");
    expect(result.current.isListening).toBe(false);
  });

  it("does not silently switch to offline when the device reports no internet", async () => {
    audioInput(false);
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));

    await act(async () => { result.current.start(); await Promise.resolve(); });

    expect(Recognition.instances).toHaveLength(1);
    expect(latest().start).toHaveBeenCalledOnce();
    expect(localEngine.prepare).not.toHaveBeenCalled();
    expect(result.current.offlineEnabled).toBe(false);
  });

  it("reports browser network errors without silently starting local transcription", async () => {
    audioInput(true);
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));

    await act(async () => { result.current.start(); await Promise.resolve(); });
    act(() => { latest().onerror?.({ error: "network" }); });

    expect(result.current.error).toContain("network error");
    expect(result.current.isListening).toBe(false);
    expect(localEngine.prepare).not.toHaveBeenCalled();
    expect(LocalAudioContext.instances).toHaveLength(0);
  });

  it("does not start when browser recognition is unavailable and reports the limitation", async () => {
    audioInput(true);
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));

    act(() => { result.current.start(); });

    expect(result.current.error).toContain("not supported");
    expect(localEngine.prepare).not.toHaveBeenCalled();
  });
});

describe("explicit offline recognition mode", () => {
  it("captures audio and awaits local transcription when the user selects offline mode", async () => {
    const { stopTrack } = audioInput(true);
    const { result } = renderHook(() => useSpeechRecognition("hi-IN"));

    act(() => { result.current.setOfflineEnabled(true); });
    await act(async () => { result.current.start("remember"); });

    expect(Recognition.instances).toHaveLength(0);
    expect(localEngine.prepare).toHaveBeenCalledOnce();
    expect(result.current.offlineEnabled).toBe(true);
    expect(result.current.isListening).toBe(true);

    const context = LocalAudioContext.instances.at(-1);
    if (!context) throw new Error("Expected local audio capture");
    act(() => {
      context.processor.onaudioprocess?.({
        inputBuffer: { getChannelData: () => new Float32Array(3200).fill(0.2) },
      });
    });

    let transcript = "";
    await act(async () => { transcript = await result.current.stop(); });

    expect(localEngine.transcribe).toHaveBeenCalledWith(expect.any(Float32Array), "hi-IN");
    expect(transcript).toBe("remember buy milk");
    expect(result.current.transcript).toBe("remember buy milk");
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(result.current.isTranscribing).toBe(false);
  });

  it("does not apply a cancelled local transcription to a replacement session", async () => {
    audioInput(false);
    let complete: (value: string) => void = () => {};
    localEngine.transcribe.mockImplementationOnce(() => new Promise<string>((resolve) => { complete = resolve; }));
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));

    act(() => { result.current.setOfflineEnabled(true); });
    await act(async () => { result.current.start(); });

    const context = LocalAudioContext.instances.at(-1);
    if (!context) throw new Error("Expected local audio capture");
    act(() => {
      context.processor.onaudioprocess?.({
        inputBuffer: { getChannelData: () => new Float32Array(3200) },
      });
    });

    let stopping = Promise.resolve("");
    act(() => { stopping = result.current.stop(); });
    await act(async () => {
      result.current.cancel();
      result.current.start("new note");
    });
    await act(async () => { complete("old speech"); await stopping; });

    expect(result.current.transcript).toBe("new note");
    expect(result.current.isListening).toBe(true);
  });

  it("releases microphone permission granted after cancellation", async () => {
    const { getUserMedia, stopTrack } = audioInput(false);
    let grant: (stream: { getTracks: () => { stop: typeof stopTrack }[] }) => void = () => {};
    getUserMedia.mockImplementationOnce(() => new Promise((resolve) => { grant = resolve; }));
    const { result } = renderHook(() => useSpeechRecognition("en-IN"));

    act(() => { result.current.setOfflineEnabled(true); });
    await act(async () => { result.current.start(); });
    act(() => { result.current.cancel(); });
    await act(async () => { grant({ getTracks: () => [{ stop: stopTrack }] }); });

    expect(stopTrack).toHaveBeenCalledOnce();
    expect(result.current.isListening).toBe(false);
    expect(LocalAudioContext.instances).toHaveLength(0);
  });
});
