export type AppMode = "notes" | "split" | "doctor";

export type LanguageKey = "english" | "hinglish" | "hindi" | "bengali";

export interface LanguageOption {
  key: LanguageKey;
  label: string;
  nativeLabel: string;
  speechLang: string;
  ttsLang: string;
}

export const LANGUAGES: LanguageOption[] = [
  { key: "hinglish", label: "Hinglish", nativeLabel: "Hinglish", speechLang: "en-IN", ttsLang: "en-IN" },
  { key: "hindi", label: "Hindi", nativeLabel: "हिन्दी", speechLang: "hi-IN", ttsLang: "hi-IN" },
  { key: "bengali", label: "Bengali", nativeLabel: "বাংলা", speechLang: "bn-IN", ttsLang: "bn-IN" },
  { key: "english", label: "English", nativeLabel: "English", speechLang: "en-IN", ttsLang: "en-IN" },
];

export interface SplitExpense {
  id: string;
  person: string;
  item: string;
  amount: number;
  /** Optional subset of people who share this item. When omitted/empty, split equally among all core participants. */
  sharedBy?: string[];
}

export interface AmbiguousPersonPrompt {
  spokenName: string;
  candidates: string[];
  pendingExpenses: Array<{ item: string; amount: number; sharedBy?: string[] }>;
}

export interface SplitData {
  title: string;
  expenses: SplitExpense[];
  /** People who joined only specific items (so they are not auto-added to older shared items). */
  itemOnlyPeople?: string[];
  ambiguousPrompt?: AmbiguousPersonPrompt;
}

export interface DoctorMedicine {
  id: string;
  spokenName: string;
  matchedName: string;
  dose: string;
  frequency: string;
  timing: string;
  duration: string;
  needsConfirmation: boolean;
  candidates: string[];
  confirmed: boolean;
}

export interface DoctorNoteData {
  symptoms: string[];
  advice: string[];
  medicines: DoctorMedicine[];
  followUp: string;
}

export interface NoteTodoItem {
  id: string;
  text: string;
  assignee?: string;
  done: boolean;
}

export interface NotesData {
  title: string;
  body: string;
  todos: NoteTodoItem[];
}

export type ModePayload =
  | { mode: "split"; data: SplitData }
  | { mode: "doctor"; data: DoctorNoteData }
  | { mode: "notes"; data: NotesData };

export interface SavedEntry {
  id: string;
  mode: AppMode;
  language: LanguageKey;
  transcript: string;
  createdAt: string;
  splitData?: SplitData;
  doctorData?: DoctorNoteData;
  notesData?: NotesData;
}

export type ClinicPriceList = Record<string, number>;

export const SAMPLE_MEDICINES: string[] = [
  "Paracetamol",
  "Azithromycin",
  "Amoxicillin",
  "Metformin",
  "Metronidazole",
  "Cetirizine",
  "Pantoprazole",
  "Omeprazole",
  "Ibuprofen",
  "Montelukast",
  "Salbutamol",
  "Atenolol",
  "Amlodipine",
  "Dextromethorphan",
  "ORS",
  "Vitamin D3",
  "Losartan",
  "Atorvastatin",
  "Ciprofloxacin",
  "Diclofenac",
];

export const EXAMPLE_TRANSCRIPTS: Record<AppMode, Array<{ label: string; lang: LanguageKey; text: string }>> = {
  split: [
    {
      label: "Cab, snacks & tickets",
      lang: "english",
      text: "Rahul paid eight hundred for the cab, Priya got the snacks for four hundred, Rohit paid three hundred for tickets.",
    },
    {
      label: "Hinglish hangout",
      lang: "hinglish",
      text: "Rahul ne cab ke 800 diye, Priya ne snacks ke 400 diye, Rohit ne tickets ke 300 diye.",
    },
  ],
  doctor: [
    {
      label: "Fever & Paracetamol",
      lang: "english",
      text: "Fever for three days, mild cough. Paracetamol 500, twice a day after food, for five days. Come back if fever continues.",
    },
    {
      label: "Ambiguous medicine check",
      lang: "english",
      text: "Stomach upset since morning. Metro 400, three times a day after food, for five days. Drink plenty of water. Follow up in three days.",
    },
  ],
  notes: [
    {
      label: "Groceries & party tasks",
      lang: "english",
      text: "I need milk, eggs, bread. Rahul's bringing chips and Priya will book the karaoke room.",
    },
    {
      label: "Hinglish checklist",
      lang: "hinglish",
      text: "Kal ke liye chai patti, doodh, biscuit lena hai. Rohit speakers layega.",
    },
  ],
};