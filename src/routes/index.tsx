import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  BookmarkCheck,
  Check,
  Keyboard,
  Loader2,
  Mic,
  Moon,
  Pencil,
  Radio,
  Receipt,
  Smartphone,
  Square,
  Stethoscope,
  StickyNote,
  Sun,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { OfflineVoiceControl } from "@/components/OfflineVoiceControl";
import { DoctorResult } from "@/components/DoctorResult";
import { NotesResult } from "@/components/NotesResult";
import { QuickRecordDialog } from "@/components/QuickRecordDialog";
import { SavedItemsView } from "@/components/SavedItemsView";
import { SplitResult } from "@/components/SplitResult";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatShortcut, useQuickCapture } from "@/hooks/use-quick-capture";
import { speakText, useSpeechRecognition } from "@/hooks/use-speech";
import { fallbackParseDoctor, fallbackParseNotes, fallbackParseSplit } from "@/lib/fallback-parser";
import { parseVoiceTranscript } from "@/lib/parse-voice.functions";
import { matchMedicineName } from "@/lib/medicine-matcher";
import {
  EXAMPLE_TRANSCRIPTS,
  LANGUAGES,
  SAMPLE_MEDICINES,
  type AppMode,
  type ClinicPriceList,
  type LanguageKey,
  type ModePayload,
  type SavedEntry,
} from "@/lib/scratchvoice-types";
import { buildWhoOwesWhatSpeech, calculateSplit } from "@/lib/split-math";
import {
  loadClinicPrices,
  loadSavedEntries,
  loadThemePreference,
  saveClinicPrices,
  saveEntries,
  saveThemePreference,
} from "@/lib/storage";

type ScreenView = "home" | "listening" | "result" | "saved";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ScratchVoice — Don't type it. Say it." },
      {
        name: "description",
        content:
          "Voice scratchpad that organizes speech in Hindi, Hinglish, Bengali, or English into Split expenses, Doctor notes, and checkable Notes.",
      },
      { property: "og:title", content: "ScratchVoice — Don't type it. Say it." },
      {
        property: "og:description",
        content:
          "Voice scratchpad that organizes speech in Hindi, Hinglish, Bengali, or English into Split expenses, Doctor notes, and checkable Notes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ScratchVoiceApp,
});

const MODES: Array<{ id: AppMode; label: string; icon: typeof StickyNote; hint: string }> = [
  { id: "notes", label: "Notes", icon: StickyNote, hint: "Clean notes & checkable to-dos" },
  { id: "split", label: "Split", icon: Receipt, hint: "Track expenses & who owes whom" },
  { id: "doctor", label: "Doctor", icon: Stethoscope, hint: "Structured clinical note" },
];

function ScratchVoiceApp() {
  const [screen, setScreen] = useState<ScreenView>("home");
  const [mode, setMode] = useState<AppMode>("split");
  const [language, setLanguage] = useState<LanguageKey>("english");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [demoModeOnly, setDemoModeOnly] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [isEditingResult, setIsEditingResult] = useState(false);
  const [result, setResult] = useState<ModePayload | null>(null);
  const [activeTranscript, setActiveTranscript] = useState("");
  const [resultSource, setResultSource] = useState<"ai" | "demo">("ai");
  const [editingSavedId, setEditingSavedId] = useState<string | null>(null);

  const [savedEntries, setSavedEntries] = useState<SavedEntry[]>([]);
  const [clinicPrices, setClinicPrices] = useState<ClinicPriceList>({});
  const [isBackgroundRecording, setIsBackgroundRecording] = useState(false);
  const [quickDialogOpen, setQuickDialogOpen] = useState(false);
  const [capturingShortcut, setCapturingShortcut] = useState(false);

  // Reuse medicine names already stored in this app.
  const medicineCatalog = [...new Set([
    ...SAMPLE_MEDICINES,
    ...Object.keys(clinicPrices),
    ...savedEntries.flatMap((entry) =>
      entry.doctorData?.medicines
        .filter((medicine) => medicine.confirmed && !medicine.needsConfirmation)
        .map((medicine) => medicine.matchedName) ?? [],
    ),
  ])].filter((name, index, all) => Boolean(name) && all.findIndex((candidate) => candidate.toLowerCase() === name.toLowerCase()) === index).sort((a, b) => a.localeCompare(b));

  const normalizeDoctorMedicineNames = (doctorData: import("@/lib/scratchvoice-types").DoctorNoteData) => ({
    ...doctorData,
    medicines: doctorData.medicines.map((medicine) => {
      const match = matchMedicineName(medicine.spokenName, medicineCatalog);
      if (match.needsConfirmation) {
        return { ...medicine, matchedName: medicine.spokenName, needsConfirmation: true, candidates: match.candidates, confirmed: false };
      }
      return { ...medicine, matchedName: match.matchedName, needsConfirmation: false, candidates: match.candidates, confirmed: true };
    }),
  });

  const langOption = LANGUAGES.find((l) => l.key === language) ?? { speechLang: "en-IN", ttsLang: "en-IN", label: "Hinglish" };
  const speech = useSpeechRecognition(langOption.speechLang, language === 'hinglish' ? 'auto' : langOption.speechLang);
  const runParseFn = useServerFn(parseVoiceTranscript);

  useEffect(() => {
    setSavedEntries(loadSavedEntries());
    setClinicPrices(loadClinicPrices());
    const savedTheme = loadThemePreference();
    setTheme(savedTheme);
    document.documentElement.classList.toggle("dark", savedTheme === "dark");

    // Support launching straight into background recording from the home-screen shortcut
    const params = new URLSearchParams(window.location.search);
    if (params.get("quickRecord") === "1") {
      setIsBackgroundRecording(true);
      speech.start("");
      toast.info("Tap the microphone if your browser requires permission before recording.");
      params.delete("quickRecord");
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState({}, "", cleanUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleBackgroundRecording = async () => {
    if (speech.isTranscribing || (speech.isPreparing && !isBackgroundRecording)) return;
    if (isBackgroundRecording) {
      const captured = await speech.stop();
      setIsBackgroundRecording(false);
      if (captured) {
        void handleProcessTranscript(captured);
      } else {
        setScreen("listening");
        toast.info("Background recording stopped — type or edit your note");
      }
      return;
    }
    setEditingSavedId(null);
    setIsBackgroundRecording(true);
    const started = speech.start("");
    if (started) {
      toast.info("Connecting to microphone… allow access when prompted.");
    } else {
      toast.info("Mic unavailable in this browser — background bar ready for quick notes");
    }
  };

  const handleCancelBackgroundRecording = () => {
    speech.cancel();
    speech.setTranscript("");
    setIsBackgroundRecording(false);
    toast.info("Background recording cancelled");
  };

  const quickCapture = useQuickCapture(() => { void handleToggleBackgroundRecording(); }, capturingShortcut);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    saveThemePreference(next);
    document.documentElement.classList.toggle("dark", next === "dark");
  };

  const handleStartListening = () => {
    setEditingSavedId(null);
    setScreen("listening");
    speech.start("");
  };

  const handleUseExample = (text: string, exampleLang: LanguageKey) => {
    setEditingSavedId(null);
    setLanguage(exampleLang);
    speech.cancel();
    speech.setTranscript(text);
    setScreen("listening");
  };

  const handleProcessTranscript = async (overrideText?: string) => {
    const text = (overrideText ?? `${speech.transcript} ${speech.interim}`).trim();
    if (!text) {
      toast.error("Say or type something first.");
      return;
    }
    speech.cancel();
    setIsBackgroundRecording(false);
    setActiveTranscript(text);
    setIsProcessing(true);
    setIsEditingResult(false);

    try {
      if (!demoModeOnly && navigator.onLine) {
        try {
        const res = await runParseFn({
          data: { mode, language, transcript: text },
        });
        if (res.ok) {
          setResultSource("ai");
          if (res.mode === "split") setResult({ mode: "split", data: res.data });
          else if (res.mode === "doctor") setResult({ mode: "doctor", data: normalizeDoctorMedicineNames(res.data) });
          else setResult({ mode: "notes", data: res.data });
          setScreen("result");
          return;
        }
        } catch { /* Use local parsing if the network or AI service fails. */ }
      }
      // Fallback to built-in demo parser
      setResultSource("demo");
      if (mode === "split") {
        setResult({ mode: "split", data: fallbackParseSplit(text) });
      } else if (mode === "doctor") {
        setResult({ mode: "doctor", data: normalizeDoctorMedicineNames(fallbackParseDoctor(text)) });
      } else {
        setResult({ mode: "notes", data: fallbackParseNotes(text) });
      }
      setScreen("result");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSplitFollowUp = async (command: string) => {
    if (!result || result.mode !== "split") return;
    setFollowUpBusy(true);
    try {
      if (!demoModeOnly && navigator.onLine) {
        try {
        const res = await runParseFn({
          data: {
            mode: "split",
            language,
            transcript: command,
            existingSplit: {
              title: result.data.title,
              expenses: result.data.expenses,
              ...(result.data.itemOnlyPeople ? { itemOnlyPeople: result.data.itemOnlyPeople } : {}),
            },
          },
        });
        if (res.ok && res.mode === "split") {
          if (res.isWhoOwesQuery) {
            const calc = calculateSplit(res.data);
            speakText(buildWhoOwesWhatSpeech(calc), langOption.ttsLang);
            toast.info(buildWhoOwesWhatSpeech(calc));
          } else {
            setResult({ mode: "split", data: res.data });
            toast.success("Split updated");
          }
          return;
        }
        } catch { /* Follow-up stays available offline. */ }
      }
      const updated = fallbackParseSplit(command, result.data);
      setResult({ mode: "split", data: updated });
      toast.success("Split updated");
    } finally {
      setFollowUpBusy(false);
    }
  };

  const handleConfirmAndSave = () => {
    if (!result) return;
    if (result.mode === "doctor") {
      const unconfirmed = result.data.medicines.some((m) => m.needsConfirmation && !m.confirmed);
      if (unconfirmed) {
        toast.error("Please confirm highlighted medicine names before saving.");
        return;
      }
    }
    const now = new Date().toISOString();
    const entry: SavedEntry = {
      id: editingSavedId ?? `sv-${Date.now()}`,
      mode: result.mode,
      language,
      transcript: activeTranscript,
      createdAt: now,
      ...(result.mode === "split" ? { splitData: result.data } : {}),
      ...(result.mode === "doctor" ? { doctorData: result.data } : {}),
      ...(result.mode === "notes" ? { notesData: result.data } : {}),
    };

    const next = editingSavedId
      ? savedEntries.map((e) => (e.id === editingSavedId ? entry : e))
      : [entry, ...savedEntries];

    setSavedEntries(next);
    saveEntries(next);
    setEditingSavedId(null);
    setIsEditingResult(false);
    toast.success("Confirmed and saved");
    setScreen("saved");
  };

  const handleOpenSaved = (entry: SavedEntry) => {
    setMode(entry.mode);
    setLanguage(entry.language);
    setActiveTranscript(entry.transcript);
    setEditingSavedId(entry.id);
    setIsEditingResult(false);
    if (entry.mode === "split" && entry.splitData) {
      setResult({ mode: "split", data: entry.splitData });
      setScreen("result");
    } else if (entry.mode === "doctor" && entry.doctorData) {
      setResult({ mode: "doctor", data: entry.doctorData });
      setScreen("result");
    } else if (entry.mode === "notes" && entry.notesData) {
      setResult({ mode: "notes", data: entry.notesData });
      setScreen("result");
    }
  };

  const handleDeleteSaved = (id: string) => {
    const next = savedEntries.filter((e) => e.id !== id);
    setSavedEntries(next);
    saveEntries(next);
    toast.success("Deleted");
  };

  const handleSaveClinicPrices = (prices: ClinicPriceList) => {
    setClinicPrices(prices);
    saveClinicPrices(prices);
    toast.success("Clinic prices saved");
  };

  const examples = EXAMPLE_TRANSCRIPTS[mode];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <button
            type="button"
            onClick={() => {
              if (!isBackgroundRecording) speech.stop();
              setScreen("home");
            }}
            className="flex items-center gap-2 font-bold tracking-tight text-foreground"
          >
            <span className="flex size-8 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Mic className="size-4" />
            </span>
            <span className="text-lg">ScratchVoice</span>
          </button>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant={screen === "saved" ? "default" : "ghost"}
              size="sm"
              onClick={() => {
                if (!isBackgroundRecording) speech.stop();
                setScreen(screen === "saved" ? "home" : "saved");
              }}
              className="gap-1.5"
            >
              <BookmarkCheck className="size-4" />
              Saved
              {savedEntries.length > 0 && (
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-xs">
                  {savedEntries.length}
                </Badge>
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
        {screen === "home" && (
          <div className="space-y-7">
            {/* Tagline */}
            <div className="text-center">
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                Don&apos;t type it. Say it.
              </h1>
              <p className="mt-1.5 text-lg font-medium text-primary">लिखो नहीं, बोलो।</p>
            </div>

            {/* Mode Tabs */}
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-muted p-1.5" role="tablist" aria-label="ScratchVoice mode">
              {MODES.map((m) => {
                const Icon = m.icon;
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMode(m.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl px-3 py-3 text-sm font-semibold transition-all ${
                      active
                        ? "bg-card text-primary shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Language Selector */}
            <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Spoken language">
              {LANGUAGES.map((lang) => {
                const active = language === lang.key;
                return (
                  <button
                    key={lang.key}
                    type="button"
                    onClick={() => setLanguage(lang.key)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {lang.label}
                    {lang.nativeLabel !== lang.label ? ` · ${lang.nativeLabel}` : ""}
                  </button>
                );
              })}
            </div>

            {/* Big Mic Button */}
            <div className="flex flex-col items-center py-4">
              <Button
                type="button"
                disabled={speech.isTranscribing || speech.isPreparing}
                onClick={handleStartListening}
                aria-label={`Start speaking in ${mode} mode`}
                className="group relative flex size-36 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95 hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40 [&_svg]:size-14"
              >
                <Mic className="size-14" />
              </Button>
              <p className="mt-4 text-sm font-medium text-muted-foreground">
                {MODES.find((m) => m.id === mode)?.hint}
              </p>

              {/* Background Voice & Shortcut/Shake Controls */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant={isBackgroundRecording ? "destructive" : "secondary"}
                  size="sm"
                  onClick={handleToggleBackgroundRecording}
                  className="gap-2 rounded-full px-4"
                >
                  <Radio className={`size-4 ${isBackgroundRecording ? "animate-pulse" : ""}`} />
                  {isBackgroundRecording ? "Stop Background Voice" : "Background Voice"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setQuickDialogOpen(true)}
                  className="gap-1.5 rounded-full px-3.5"
                >
                  <Keyboard className="size-3.5" />
                  <span>{formatShortcut(quickCapture.shortcut)}</span>
                  {quickCapture.shakeEnabled && <Smartphone className="size-3.5 text-primary" />}
                </Button>
              </div>
              {!speech.supported && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Voice input isn&apos;t supported in this browser — tap the mic to type instead.
                </p>
              )}
            </div>

            <OfflineVoiceControl
              enabled={speech.offlineEnabled} ready={speech.offlineReady} preparing={speech.isPreparing}
              busy={speech.isListening || speech.isStarting || speech.isTranscribing}
              status={speech.status} error={speech.error}
              onToggle={speech.setOfflineEnabled}
              onDownload={() => { speech.setOfflineEnabled(true); void speech.prepareOffline().catch(() => {}); }}
            />

            {/* Quick Examples (Demo transcripts) */}
            <Card>
              <CardContent className="space-y-2.5 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Try an example
                  </p>
                  <button
                    type="button"
                    onClick={() => setDemoModeOnly((v) => !v)}
                    className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    {demoModeOnly ? "Using Offline Demo Parser" : "AI Parser Active"}
                  </button>
                </div>
                <div className="space-y-2">
                  {examples.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      onClick={() => handleUseExample(ex.text, ex.lang)}
                      className="block w-full rounded-xl border bg-muted/40 p-3 text-left transition-colors hover:bg-accent/60"
                    >
                      <p className="text-xs font-semibold text-primary">{ex.label}</p>
                      <p className="mt-0.5 text-sm text-foreground">&ldquo;{ex.text}&rdquo;</p>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {screen === "listening" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (!isBackgroundRecording) speech.stop();
                  setScreen("home");
                }}
                className="gap-1.5"
              >
                <ArrowLeft className="size-4" />
                Back
              </Button>
              <Badge variant="secondary">
                {MODES.find((m) => m.id === mode)?.label} · {langOption.label}{speech.offlineEnabled ? ' · Offline' : ''}
              </Badge>
            </div>

            {/* Pulsing Mic Indicator */}
            <div className="flex flex-col items-center py-4">
              <div className="relative flex items-center justify-center">
                {speech.isListening && (
                  <>
                    <span className="mic-ripple-ring absolute size-28 rounded-full bg-primary/35" />
                    <span className="mic-ripple-ring-delayed absolute size-28 rounded-full bg-primary/25" />
                  </>
                )}
                <Button
                  type="button"
                  disabled={speech.isTranscribing}
                  onClick={() => (speech.isListening || speech.isStarting ? speech.stop() : speech.start(speech.transcript))}
                  aria-label={speech.isListening || speech.isStarting ? "Stop recording" : "Resume recording"}
                  className={`relative z-10 flex size-28 items-center justify-center rounded-full shadow-lg transition-colors [&_svg]:size-10 ${
                    speech.isListening
                      ? "mic-listening-core bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {speech.isStarting || speech.isTranscribing ? <Loader2 className="size-10 animate-spin" /> : speech.isListening ? <Square className="size-9 fill-current" /> : <Mic className="size-10" />}
                </Button>
              </div>
              <p role="status" className="mt-4 max-w-full break-words text-center text-sm font-semibold">
                {speech.isTranscribing ? "Transcribing on this device…" : speech.isStarting ? (speech.offlineEnabled ? speech.status : "Connecting… allow microphone access when prompted") : speech.isListening
                  ? (speech.offlineEnabled ? "Recording offline — tap Done to transcribe" : "Listening... tap Done when finished")
                  : speech.supported
                    ? "Paused — edit text below or tap mic to continue"
                    : "Voice recognition unavailable — type your scratch below"}
              </p>
              {speech.error && (
                <div role="alert" className="mt-2 max-w-md space-y-2 text-center">
                  <p className="text-sm text-destructive">{speech.error}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => window.open(window.location.href, "_blank", "noopener,noreferrer")}>
                    Open app in new tab
                  </Button>
                </div>
              )}
            </div>

            {/* Live / Editable Transcript */}
            <Card>
              <CardContent className="space-y-3 p-4">
                <label htmlFor="transcript-box" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Transcript (editable)
                </label>
                <Textarea
                  id="transcript-box"
                  rows={5}
                  value={speech.interim ? `${speech.transcript}${speech.transcript ? " " : ""}${speech.interim}` : speech.transcript}
                  onChange={(e) => {
                    if (speech.isListening || speech.isStarting || speech.isTranscribing) speech.cancel();
                    speech.setTranscript(e.target.value);
                  }}
                  placeholder="Speak or type what you want ScratchVoice to organize..."
                  className="text-base leading-relaxed"
                />
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  {(speech.isListening || speech.isStarting) && (
                    <Button type="button" variant="outline" onClick={speech.stop}>
                      Done
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={() => void handleProcessTranscript()}
                    disabled={isProcessing || speech.isTranscribing || speech.isStarting || (speech.offlineEnabled && speech.isListening) || !(speech.transcript || speech.interim).trim()}
                    className="gap-2"
                  >
                    {isProcessing && <Loader2 className="size-4 animate-spin" />}
                    {isProcessing ? "Organizing..." : "Organize"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {screen === "result" && result && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setScreen("home")} className="gap-1.5">
                <ArrowLeft className="size-4" />
                New
              </Button>
              <div className="flex items-center gap-2">
                <Badge variant="outline">
                  {resultSource === "demo" ? "Locally organized" : "AI organized"}
                </Badge>
                <Button
                  type="button"
                  variant={isEditingResult ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setIsEditingResult((v) => !v)}
                  className="gap-1.5"
                >
                  <Pencil className="size-3.5" />
                  {isEditingResult ? "Done editing" : "Edit"}
                </Button>
              </div>
            </div>

            {result.mode === "split" && (
              <SplitResult
                data={result.data}
                ttsLang={langOption.ttsLang}
                isEditing={isEditingResult}
                onChange={(next) => setResult({ mode: "split", data: next })}
                onFollowUp={handleSplitFollowUp}
                followUpBusy={followUpBusy}
              />
            )}

            {result.mode === "doctor" && (
              <DoctorResult
                data={result.data}
                clinicPrices={clinicPrices}
                medicineCatalog={medicineCatalog}
                isEditing={isEditingResult}
                onChange={(next) => setResult({ mode: "doctor", data: next })}
                onSaveClinicPrices={handleSaveClinicPrices}
              />
            )}

            {result.mode === "notes" && (
              <NotesResult
                data={result.data}
                isEditing={isEditingResult}
                onChange={(next) => setResult({ mode: "notes", data: next })}
              />
            )}

            {/* Confirm & Save Bar (Nothing saves until confirmed) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">
                Review above. Nothing is saved until you confirm.
              </p>
              <Button type="button" size="lg" onClick={handleConfirmAndSave} className="w-full gap-2 sm:w-auto">
                <Check className="size-4" />
                Confirm and Save
              </Button>
            </div>
          </div>
        )}

        {screen === "saved" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-bold">Saved Items</h1>
              <Button type="button" size="sm" onClick={() => setScreen("home")} className="gap-1.5">
                <Mic className="size-4" />
                New voice note
              </Button>
            </div>
            <SavedItemsView
              entries={savedEntries}
              onOpen={handleOpenSaved}
              onDelete={handleDeleteSaved}
            />
          </div>
        )}
      </main>

      {/* Floating Background Voice Bar */}
      {isBackgroundRecording && (
        <div
          role="region"
          aria-label="Background voice recording"
          className="fixed inset-x-0 bottom-4 z-30 mx-auto max-w-xl px-4"
        >
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-card px-4 py-3 shadow-xl">
            <div className="flex min-w-0 items-center gap-3">
              <span className="relative flex size-3 shrink-0">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75" />
                <span className="relative inline-flex size-3 rounded-full bg-primary" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-primary">
                  Background Voice · {MODES.find((m) => m.id === mode)?.label}
                </p>
                <p role={speech.error ? "alert" : "status"} className="text-xs text-muted-foreground break-words">
                  {speech.error || (speech.isTranscribing ? "Transcribing on this device…" : speech.isStarting ? (speech.offlineEnabled ? speech.status : "Connecting… allow microphone access") : `${speech.transcript} ${speech.interim}`.trim() ||
                    (speech.isListening ? `Listening... press ${formatShortcut(quickCapture.shortcut)} or tap Stop` : "Recording paused — tap Retry"))}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                disabled={speech.isTranscribing}
                onClick={() => speech.isListening || speech.isStarting ? void handleToggleBackgroundRecording() : speech.start(speech.transcript)}
                className="gap-1.5"
              >
                <Square className="size-3 fill-current" />
                {speech.isTranscribing ? "Transcribing…" : speech.isListening || speech.isStarting ? "Stop" : "Retry"}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={handleCancelBackgroundRecording}
                aria-label="Cancel background recording"
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      <QuickRecordDialog
        open={quickDialogOpen}
        onOpenChange={setQuickDialogOpen}
        shortcut={quickCapture.shortcut}
        onUpdateShortcut={quickCapture.updateShortcut}
        shakeEnabled={quickCapture.shakeEnabled}
        onToggleShake={quickCapture.setShakeEnabled}
        motionSupported={quickCapture.motionSupported}
        onCaptureKeyStateChange={setCapturingShortcut}
        onTestTrigger={() => { void handleToggleBackgroundRecording(); }}
      />
    </div>
  );
}
