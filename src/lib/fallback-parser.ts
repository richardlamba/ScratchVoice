import { matchMedicineName } from "./medicine-matcher";
import { addPersonToSpecificItems, getAllPeople, matchExistingPerson, normalizePersonName } from "./split-math";
import {
  SAMPLE_MEDICINES,
  type DoctorMedicine,
  type DoctorNoteData,
  type NotesData,
  type NoteTodoItem,
  type SplitData,
  type SplitExpense,
} from "./scratchvoice-types";

const WORD_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  sau: 100, hazaar: 1000, hajar: 1000,
  "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10,
  "सौ": 100, "हजार": 1000, "हज़ार": 1000,
};

function makeId(prefix: string, idx: number): string {
  return `${prefix}-${Date.now()}-${idx}`;
}

/** Converts spoken number phrases like "eight hundred" or "do sau" into numeric values inside a string. */
export function normalizeSpokenNumbers(text: string): string {
  const tokens = text.split(/(\s+|,|।)/);
  const out: string[] = [];
  let acc = 0;
  let inNum = false;

  const flush = () => {
    if (inNum) {
      out.push(String(acc));
      acc = 0;
      inNum = false;
    }
  };

  for (const tok of tokens) {
    const clean = tok.toLowerCase().replace(/[.,!?]/g, "");
    const val = clean ? WORD_NUMBERS[clean] : undefined;
    if (val !== undefined) {
      if (val === 100 || val === 1000) {
        acc = (acc === 0 ? 1 : acc) * val;
      } else {
        acc += val;
      }
      inNum = true;
    } else if (/^\s+$/.test(tok) && inNum) {
      // hold whitespace while inside a multi-word number
    } else {
      if (inNum) {
        flush();
        out.push(" ");
      }
      out.push(tok);
    }
  }
  flush();
  return out.join("").replace(/\s+/g, " ").trim();
}

function cleanSplitClause(value: string): string {
  return value
    .replace(/^(?:(?:even\s+though|although|though|while|because|since)\b[\s,:-]*)+/i, "")
    .replace(/^(?:(?:well|so|okay|ok|um+|uh+|erm+|hmm+|ah+|actually|basically|i\s+think|i\s+guess)\b[\s,:-]*)+/i, "")
    .replace(/^(?:only|just|also)\s+/i, "")
    .trim();
}

function cleanSplitPayer(value: string): string {
  return cleanSplitClause(value)
    .replace(/\b(?:only|just|also|actually|maybe|probably)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanSplitItem(value: string): string {
  return value
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(/^(?:for|on|towards?|के लिए|के|का|की)\s+/i, "")
    .replace(/\b(?:only|just)\s*$/i, "")
    .replace(/\s+(?:please|you know|i think)$/i, "")
    .replace(/[.,!?;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function toSplitAmount(value: string): number {
  const amount = Number(value.replace(/,/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** Recognizes payer, payment action, amount, and expense item without guessing from the first word. */
function parseSplitExpenseClause(
  rawClause: string,
): { person: string; item: string; amount: number } | null {
  const clause = cleanSplitClause(rawClause);
  if (!clause) return null;

  const number = "((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)";
  const currency = "(?:₹\\s*|rs\\.?\\s*|inr\\s*|rupees?\\s*)?";
  const paymentVerb = "(?:paid|pay|pays|paying|spent|spend|contributed|covered|gave|give|gives|given|bought|buy|buys|transferred|sent|put\\s+in|chipped\\s+in)";

  // Amount-first speech: "300 Rohit paid for cab" (including a pause/comma after "for").
  // Keep this pattern narrow so ordinary payer-first sentences retain their existing parsing.
  const amountFirstMatch = clause.match(new RegExp(
    "^" + currency + number + "\\s+(.+?)\\s+" + paymentVerb + "\\s+(?:for|on)\\s*,?\\s*(.+)$",
    "i"
  ));
  if (amountFirstMatch?.[1] && amountFirstMatch[2] && amountFirstMatch[3]) {
    const amount = toSplitAmount(amountFirstMatch[1]);
    const person = cleanSplitPayer(amountFirstMatch[2]);
    const item = cleanSplitItem(amountFirstMatch[3]);
    if (person && item && amount) return { person: normalizePersonName(person), item, amount };
  }

  // English: "Amira only paid 700 for the cab" / "Rahul spent ₹500 on snacks".
  const paidForMatch = clause.match(new RegExp(
    "^(.+?)\\s+(?:(?:only|just|also)\\s+)?"+paymentVerb+"\\s+(?:(?:only|just)\\s+)?(?:for\\s+)?"+currency+number+"\\s+(?:for|on|towards?|toward)\\s+(.+)$",
    "i"
  ));
  if (paidForMatch?.[1] && paidForMatch[2] && paidForMatch[3]) {
    const person = cleanSplitPayer(paidForMatch[1]);
    const item = cleanSplitItem(paidForMatch[3]);
    const amount = toSplitAmount(paidForMatch[2]);
    if (person && item && amount) return { person: normalizePersonName(person), item, amount };
  }

  // English: "Priya got/bought snacks for 400".
  const gotForMatch = clause.match(new RegExp(
    "^(.+?)\\s+(?:got|bought|ordered|booked|picked\\s+up)\\s+(.+?)\\s+for\\s+"+currency+number+"$",
    "i"
  ));
  if (gotForMatch?.[1] && gotForMatch[2] && gotForMatch[3]) {
    const person = cleanSplitPayer(gotForMatch[1]);
    const item = cleanSplitItem(gotForMatch[2]);
    const amount = toSplitAmount(gotForMatch[3]);
    if (person && item && amount) return { person: normalizePersonName(person), item, amount };
  }

  // English: "Rahul paid for the cab 700" / "Rahul spent on tickets ₹300".
  const itemBeforeAmount = clause.match(new RegExp(
    "^(.+?)\\s+(?:(?:only|just)\\s+)?"+paymentVerb+"\\s+(?:for|on)\\s+(.+?)\\s+"+currency+number+"$",
    "i"
  ));
  if (itemBeforeAmount?.[1] && itemBeforeAmount[2] && itemBeforeAmount[3]) {
    const person = cleanSplitPayer(itemBeforeAmount[1]);
    const item = cleanSplitItem(itemBeforeAmount[2]);
    const amount = toSplitAmount(itemBeforeAmount[3]);
    if (person && item && amount) return { person: normalizePersonName(person), item, amount };
  }

  // Hinglish: "Rahul ne cab ke 800 diye" / "Amira ne snacks ke liye 700 diye".
  const hinglishItemFirst = clause.match(new RegExp(
    "^(.+?)\\s+ne\\s+(.+?)\\s+(?:ke\\s+liye|ke|ka|ki|par)\\s+"+currency+number+"(?:\\s+(?:diye|diya|di))?$",
    "i"
  ));
  if (hinglishItemFirst?.[1] && hinglishItemFirst[2] && hinglishItemFirst[3]) {
    const person = cleanSplitPayer(hinglishItemFirst[1]);
    const item = cleanSplitItem(hinglishItemFirst[2]);
    const amount = toSplitAmount(hinglishItemFirst[3]);
    if (person && item && amount) return { person: normalizePersonName(person), item, amount };
  }

  // Hinglish: "Rahul ne 800 cab ke liye diye".
  const hinglishAmountFirst = clause.match(new RegExp(
    "^(.+?)\\s+ne\\s+"+currency+number+"\\s+(.+?)\\s+(?:ke\\s+liye|ke|ka|ki|par)(?:\\s+(?:diye|diya|di))?$",
    "i"
  ));
  if (hinglishAmountFirst?.[1] && hinglishAmountFirst[2] && hinglishAmountFirst[3]) {
    const person = cleanSplitPayer(hinglishAmountFirst[1]);
    const item = cleanSplitItem(hinglishAmountFirst[3]);
    const amount = toSplitAmount(hinglishAmountFirst[2]);
    if (person && item && amount) return { person: normalizePersonName(person), item, amount };
  }

  // Reverse phrasing: "Paid 700 for the cab by Amira".
  const reversePayerMatch = clause.match(new RegExp(
    "^(?:only\\s+)?"+paymentVerb+"\\s+"+currency+number+"\\s+(?:for|on|towards?)\\s+(.+?)\\s+(?:by|from)\\s+(.+)$",
    "i"
  ));
  if (reversePayerMatch?.[1] && reversePayerMatch[2] && reversePayerMatch[3]) {
    const item = cleanSplitItem(reversePayerMatch[2]);
    const person = cleanSplitPayer(reversePayerMatch[3]);
    const amount = toSplitAmount(reversePayerMatch[1]);
    if (person && item && amount) return { person: normalizePersonName(person), item, amount };
  }

  // A payer and amount can still be recorded when the item was not spoken.
  const amountOnlyMatch = clause.match(new RegExp(
    "^(.+?)\\s+(?:(?:only|just|also)\\s+)?"+paymentVerb+"\\s+(?:(?:only|just)\\s+)?(?:for\\s+)?"+currency+number+"$",
    "i"
  ));
  if (amountOnlyMatch?.[1] && amountOnlyMatch[2]) {
    const person = cleanSplitPayer(amountOnlyMatch[1]);
    const amount = toSplitAmount(amountOnlyMatch[2]);
    if (person && amount) return { person: normalizePersonName(person), item: "Expense", amount };
  }

  return null;
}

function extractRawSplitExpenses(transcript: string): Array<{ person: string; item: string; amount: number }> {
  const normalized = normalizeSpokenNumbers(transcript)
    // Treat a comma immediately after "for/on" as a speech pause, not a new transaction.
    .replace(/\\b(for|on),(?=\\s*[a-z])/gi, "$1")
    // ASR sometimes inserts full stops inside one thought ("AD. Paid for. 7000").
    // Join only word-separated periods; keep decimal amounts and final punctuation intact.
    .replace(/(?<=\w)\.(?=\s+\w)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Split at punctuation, explicit "even though" transitions, or a conjunction
  // followed by another payer/payment verb. Do not split "and" inside an item
  // or the comma in a formatted amount such as 7,000.
  const nextPayer = "(?:(?:even\\s+though|although|though|while|because|since|whereas)\\s+)?[a-z\\u0900-\\u097f\\u0980-\\u09ff][a-z\\u0900-\\u097f\\u0980-\\u09ff'-]*(?:\\s+[a-z\\u0900-\\u097f\\u0980-\\u09ff][a-z\\u0900-\\u097f\\u0980-\\u09ff'-]*){0,2}\\s+(?:(?:only|just|also)\\s+)?(?:paid|pay|pays|paying|spent|spend|contributed|covered|gave|give|gives|given|bought|buy|buys|got|ordered|booked|ne)\\b";
  const separator = new RegExp(
    "(?:,(?!\\s*\\d{3}\\b)|;|।)+|\\.(?=\\s|$)|\\s+\\b(?:even\\s+though|although|though|whereas)\\b(?=\\s*"+nextPayer+")|\\s+\\b(?:and\\s+then|then|after\\s+that|afterwards|later)\\b(?=\\s*"+nextPayer+")|\\s+\\b(?:and|aur|और|এবং)\\b(?=\\s*"+nextPayer+")",
    "gi"
  );
  const clauses = normalized
    .split(separator)
    .map((clause) => clause.trim())
    .filter(Boolean);

  const results: Array<{ person: string; item: string; amount: number }> = [];
  for (const clause of clauses) {
    const parsed = parseSplitExpenseClause(clause);
    if (parsed) results.push(parsed);
  }
  return results;
}
export function fallbackParseSplit(transcript: string, existing?: SplitData): SplitData {
  const base: SplitData = existing
    ? {
        title: existing.title,
        expenses: [...existing.expenses],
        ...(existing.itemOnlyPeople ? { itemOnlyPeople: [...existing.itemOnlyPeople] } : {}),
      }
    : { title: "Group Split", expenses: [] };

  // Check for "Add Meera, she joins for the cab only" style follow-up
  const joinMatch = transcript.match(
    /\badd\s+([a-zA-Z\u0900-\u097F\u0980-\u09FF]+)(?:.*?)\b(?:for|only|in)\s+(?:the\s+)?([a-zA-Z\u0900-\u097F\u0980-\u09FF\s]+?)(?:\s+only)?\.?$/i,
  );
  if (existing && joinMatch?.[1] && joinMatch[2]) {
    const personName = normalizePersonName(joinMatch[1]);
    const itemKeyword = joinMatch[2].replace(/\bonly\b/gi, "").trim();
    const { updated } = addPersonToSpecificItems(base, personName, [itemKeyword]);
    return updated;
  }

  const extracted = extractRawSplitExpenses(transcript);
  const existingPeople = getAllPeople(base);

  for (let i = 0; i < extracted.length; i++) {
    const row = extracted[i];
    if (!row) continue;
    const match = matchExistingPerson(row.person, existingPeople);
    if (match.ambiguous && match.ambiguous.length > 1) {
      return {
        ...base,
        ambiguousPrompt: {
          spokenName: row.person,
          candidates: match.ambiguous,
          pendingExpenses: [{ item: row.item, amount: row.amount }],
        },
      };
    }
    const resolvedPerson = match.exact ?? row.person;
    if (!existingPeople.some((p) => p.toLowerCase() === resolvedPerson.toLowerCase())) {
      existingPeople.push(resolvedPerson);
    }
    const expense: SplitExpense = {
      id: makeId("exp", base.expenses.length + i),
      person: resolvedPerson,
      item: row.item,
      amount: row.amount,
    };
    base.expenses.push(expense);
  }

  if (base.expenses.length > 0 && base.title === "Group Split") {
    const items = Array.from(new Set(base.expenses.map((e) => e.item))).slice(0, 3);
    base.title = items.join(", ");
  }

  return base;
}

function escapeDoctorMedicineName(value: string): string {
  return value.replace(/[.*+?^{}()$|[\]\\]/g, "\\$&");
}

interface DoctorMedicineMention {
  name: string;
  start: number;
  end: number;
}

function findDoctorMedicineMentions(text: string): DoctorMedicineMention[] {
  const mentions: DoctorMedicineMention[] = [];
  for (const name of [...SAMPLE_MEDICINES].sort((a, b) => b.length - a.length)) {
    const pattern = new RegExp("\\b" + escapeDoctorMedicineName(name) + "\\b", "gi");
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      if (start === undefined) continue;
      mentions.push({ name, start, end: start + match[0].length });
    }
  }

  mentions.sort((a, b) => a.start - b.start || b.end - a.end);
  const unique: DoctorMedicineMention[] = [];
  for (const mention of mentions) {
    const previous = unique[unique.length - 1];
    if (previous && mention.start < previous.end) continue;
    unique.push(mention);
  }
  return unique;
}

interface DoctorMedicineDetails {
  dose?: string;
  frequency?: string;
  timing?: string;
  duration?: string;
}

function extractDoctorMedicineDetails(
  text: string,
  medicineName?: string,
): DoctorMedicineDetails {
  const details: DoctorMedicineDetails = {};

  const unitDose = text.match(/\b(\d+(?:\.\d+)?\s*(?:mg|ml|mcg|g|tablets?|tabs?|capsules?|caps?))\b/i);
  if (unitDose?.[1]) {
    details.dose = unitDose[1].replace(/\s+/g, " ").trim();
  } else if (medicineName) {
    const medicineIndex = text.toLowerCase().indexOf(medicineName.toLowerCase());
    const afterName = medicineIndex >= 0 ? text.slice(medicineIndex + medicineName.length) : "";
    const immediateDose = afterName.match(/^\s*(?:[,;:=-]\s*)?(\d+(?:\.\d+)?)\b/);
    if (immediateDose?.[1]) details.dose = immediateDose[1];
  } else if (/^\s*\d+(?:\.\d+)?\s*$/.test(text)) {
    details.dose = text.trim();
  }

  const schedulePattern =
    /at\s+night|(?:in the\s+)?(?:morning|evening|afternoon|night)(?:\s+after\s+(?:breakfast|lunch|dinner|meal|meals|food))?(?:\s*,?\s*(?:around|at)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|(?:after|before)\s+(?:breakfast|lunch|dinner|meal|meals|food)(?:\s*,?\s*(?:around|at)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|(?:around|at)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)/gi;
  const schedules = [...text.matchAll(schedulePattern)]
    .map((match) => {
      const value = match[0].replace(/\s+/g, " ").trim();
      return /^at\s+night$/i.test(value) ? value : value.replace(/^at\s+/i, "");
    })
    .filter((value, index, values) => values.findIndex((item) => item.toLowerCase() === value.toLowerCase()) === index);
  if (schedules.length > 0) {
    details.timing = schedules.join("; ");
  } else {
    const timing = text.match(
      /\b(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)|after food|before food|after meals|before meals|with food|with meals|after breakfast|before breakfast|after lunch|before lunch|after dinner|before dinner|empty stomach|at night|bedtime|in the morning|in the evening|every morning|every evening|morning|evening)\b/i,
    );
    if (timing?.[0]) details.timing = timing[0].replace(/\s+/g, " ").trim();
  }

  const frequency = text.match(
    /\b(?:once|twice|thrice)\s+(?:a|per)\s+day\b|\b(?:once|twice|thrice|daily|(?:\d+)\s+times?)\s+daily\b|\b(?:once|twice|three|\d+)\s+times?\s+(?:a|per)\s+day\b|\b(?:every\s+\d+\s+hours?|every\s+day|every\s+morning|every\s+night|daily|od|bd|tds|sos)\b/i,
  );
  if (schedules.length >= 2) {
    details.frequency = "Twice a day";
  } else if (frequency?.[0]) {
    details.frequency = frequency[0].replace(/\s+/g, " ").trim();
  }

  const duration = text.match(/\bfor\s+(\d+\s*(?:days?|weeks?|months?))\b/i);
  if (duration?.[1]) details.duration = duration[1].replace(/\s+/g, " ").trim();

  return details;
}

function isDoctorMedicationDosePreface(text: string): boolean {
  const clean = text
    .replace(/^(?:take|start|continue|prescribed|medicine|medication)\s+/i, "")
    .trim();
  return /^\d+(?:\.\d+)?\s*(?:mg|ml|mcg|g|tablets?|tabs?|capsules?|caps?)?\s*(?:of)?$/i.test(clean);
}

function applyDoctorMedicineDetails(
  medicine: DoctorMedicine,
  details: DoctorMedicineDetails,
): void {
  if (!medicine.dose && details.dose) medicine.dose = details.dose;
  if (!medicine.frequency && details.frequency) medicine.frequency = details.frequency;
  if (!medicine.timing && details.timing) medicine.timing = details.timing;
  if (!medicine.duration && details.duration) medicine.duration = details.duration;
}

function isDoctorMedicineDetailContinuation(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  return /^(?:(?:and|then)\s+)?(?:take\s+(?=(?:\d|one\b|two\b|three\b|four\b|five\b|a\s+\d))|dose\b|dosage\b|once\b|twice\b|thrice\b|\d+\s+times?\b|every\b|daily\b|od\b|bd\b|tds\b|sos\b|after\s+(?:food|meal|meals|breakfast|lunch|dinner)\b|before\s+(?:food|meal|meals|breakfast|lunch|dinner)\b|with\s+(?:food|meals)\b|empty\s+stomach\b|at\s+night\b|bedtime\b|in\s+the\s+(?:morning|evening)\b|every\s+(?:morning|evening|night)\b|\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|for\s+\d+\s+(?:days?|weeks?|months?)\b|^\d+(?:\.\d+)?$)/i.test(clean);
}

function createDoctorMedicine(spokenName: string, detailText: string, index: number): DoctorMedicine {
  const match = matchMedicineName(spokenName);
  const details = extractDoctorMedicineDetails(detailText, spokenName);
  return {
    id: makeId("med", index),
    spokenName,
    matchedName: match.matchedName,
    dose: details.dose ?? "",
    frequency: details.frequency ?? "",
    timing: details.timing ?? "",
    duration: details.duration ?? "",
    needsConfirmation: match.needsConfirmation,
    candidates: match.candidates,
    confirmed: !match.needsConfirmation,
  };
}

function findUnlistedDoctorMedicine(text: string): { spokenName: string; start: number } | null {
  const dosePattern = /\b(?!for\b|since\b|from\b|last\b|past\b|about\b|around\b|after\b|before\b)([a-zA-Z]{3,})\s+(\d+\s*(?:mg|ml|mcg|g)?)\b/i;
  const doseMatch = text.match(dosePattern);
  const excludedWords =
    /^(?:fever|cough|cold|pain|headache|tired|water|drink|rest|sleep|exercise|food|steam|gargle|hydrate|syrup|tablet|tab|capsule|cap|cream|ointment|drops|symptom)$/i;
  if (!doseMatch?.[1] || excludedWords.test(doseMatch[1])) return null;

  const medicationContext =
    /(?:take\b|tablet\b|tab\b|capsule\b|medicine\b|prescribed\b|once|twice|thrice|\d+\s*times|daily|every day|after food|before food|mg\b|ml\b|mcg\b)/i.test(
      text,
    );
  if (!medicationContext) return null;
  const start = doseMatch.index ?? 0;
  return { spokenName: doseMatch[1], start };
}

export function fallbackParseDoctor(transcript: string): DoctorNoteData {
  const normalized = normalizeSpokenNumbers(transcript.trim());
  const clauses = normalized
    .split(/[.!?।;\n]+/)
    .map((clause) => clause.trim())
    .filter(Boolean);

  const symptoms: string[] = [];
  const advice: string[] = [];
  const medicines: DoctorMedicine[] = [];
  let followUp = "";
  let activeMedicine: DoctorMedicine | undefined;
  // Hold standalone details until the next explicitly named medicine.
  let pendingMedicineDetails: DoctorMedicineDetails = {};

  for (const clause of clauses) {
    const lower = clause.toLowerCase();

    if (/(?:come back|follow[- ]?up|follow up|review|revisit|visit again|waapas|wapas|return if)/i.test(lower)) {
      followUp = followUp ? followUp + ". " + clause : clause;
      activeMedicine = undefined;
      continue;
    }

    // A medicine mentioned as an allergy, warning, or instruction to avoid is
    // not automatically a current medicine entry.
    if (/\b(?:allerg(?:y|ic)|sensitive to|reaction to|avoid|do not take|don't take|not taking|stopped taking|discontinued)\b/i.test(lower)) {
      if (/\b(?:avoid|do not take|don't take|not taking|stopped taking|discontinued)\b/i.test(lower)) {
        advice.push(clause);
      } else {
        symptoms.push(clause);
      }
      activeMedicine = undefined;
      continue;
    }

    const mentions = findDoctorMedicineMentions(clause);
    if (mentions.length > 0) {
      const firstMention = mentions[0];
      if (firstMention && firstMention.start > 0) {
        const rawPrefix = clause.slice(0, firstMention.start).trim();
        const prefix = rawPrefix
          .replace(/^(?:(?:okay|ok|so|then|and then|also)\s*,?\s*)?(?:you\s+have|you've got|you got|has|with)\s+/i, "")
          .replace(/^(?:a|an|the)\s+/i, "")
          .replace(/^(?:(?:so|then|and then|also)\s+)?(?:you\s+)?(?:should\s+)?(?:take|start|use|try)\b.*$/i, "")
          .replace(/\s*,?\s+(?:and\s+)?(?:you\s+)?should\s+(?:take|start|use|try)\b.*$/i, "")
          .replace(/\s+(?:so|then|and then)\s+(?:you\s+)?(?:should\s+)?(?:take|start|use|try)\b.*$/i, "")
          .replace(/^(?:(?:then|and then|also)\s+)?for\s+(?:the\s+)?hydration\s+(?:please\s+)?(?:take|use|drink)\b.*$/i, "")
          .replace(/^(?:take|start|continue|prescribed|medicine|medication)\s+/i, "")
          .replace(/[\s,;:]+$/g, "")
          .trim();
        if (
          prefix &&
          !/^(?:take|start|continue|prescribed|medicine|medication)$/i.test(prefix) &&
          !isDoctorMedicationDosePreface(prefix)
        ) {
          symptoms.push(prefix);
        }
      }

      for (let index = 0; index < mentions.length; index++) {
        const mention = mentions[index];
        if (!mention) continue;
        const nextMention = mentions[index + 1];
        const detailText = clause.slice(index === 0 ? 0 : mention.start, nextMention?.start ?? clause.length);
        const medicine = createDoctorMedicine(mention.name, detailText, medicines.length);
        applyDoctorMedicineDetails(medicine, pendingMedicineDetails);
        pendingMedicineDetails = {};
        medicines.push(medicine);
        activeMedicine = medicine;
      }
      continue;
    }

    const unlisted = findUnlistedDoctorMedicine(clause);
    if (unlisted) {
      const medicine = createDoctorMedicine(unlisted.spokenName, clause.slice(unlisted.start), medicines.length);
      applyDoctorMedicineDetails(medicine, pendingMedicineDetails);
      pendingMedicineDetails = {};
      medicines.push(medicine);
      activeMedicine = medicine;
      continue;
    }

    if (isDoctorMedicineDetailContinuation(clause)) {
      const details = extractDoctorMedicineDetails(clause);
      if (activeMedicine) {
        applyDoctorMedicineDetails(activeMedicine, details);
      } else {
        pendingMedicineDetails = { ...pendingMedicineDetails, ...details };
      }
      continue;
    }

    // Advice is identified by an instruction/action, not merely by a topic word.
    // Keep the spoken wording, but remove conversational lead-ins.
    const adviceClause = clause
      .replace(/^(?:(?:and|then|also|so|for that|for hydration)\b[\s,:-]*)+/i, "")
      .trim();
    const isAdvice = /^(?:please\s+)?(?:drink|stay|keep|rest|avoid|do not|don't|try|use|apply|take|continue|stop|increase|reduce|maintain|monitor|wash|gargle|steam|sleep|eat)\b/i.test(adviceClause) ||
      /\b(?:drink plenty|plenty of fluids|adequate fluids|keep hydrated|stay hydrated|hydration|rest well|avoid oily|avoid spicy)\b/i.test(adviceClause);
    if (isAdvice) {
      if (adviceClause) advice.push(adviceClause);
      activeMedicine = undefined;
      continue;
    }

    // Remove instruction fragments that trail a symptom phrase, e.g.
    // "Cold so take ..." while retaining only what was actually reported.
    const symptomText = clause
      .replace(/\s+(?:so|then|and then)\s+(?:you\s+)?(?:should\s+)?(?:take|start|use|try)\b.*$/i, "")
      .replace(/^(?:then|and then|also|so)\s+/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (symptomText) symptoms.push(symptomText);
    activeMedicine = undefined;
  }

  return { symptoms, advice, medicines, followUp };
}
interface ParsedNotesActivity {
  activity: string;
  date?: string;
  time?: string;
  tentative: boolean;
  assignee?: string;
}

const NOTE_DATE_PATTERN =
  /\b(?:(?:on\s+)?(?:(?:this|next)\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b|\b(?:today|tomorrow|tonight|this\s+(?:morning|afternoon|evening))\b/i;

function extractNoteDate(segment: string): { raw: string; value: string } | null {
  const match = segment.match(NOTE_DATE_PATTERN);
  if (!match?.[0]) return null;
  const value = match[0].replace(/^on\s+/i, "").replace(/\s+/g, " ").trim();
  return { raw: match[0], value: value.charAt(0).toUpperCase() + value.slice(1) };
}

function extractNoteTime(segment: string): { raw: string; value: string } | null {
  const colonTime = segment.match(
    /\b(?:at\s*)?(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?|o'?clock)?\b/i,
  );
  if (colonTime?.[1] && colonTime[2]) {
    const suffix = (colonTime[3] ?? "").toLowerCase().replace(/\./g, "");
    const meridiem = suffix === "am" ? " AM" : suffix === "pm" ? " PM" : "";
    return {
      raw: colonTime[0],
      value: String(Number(colonTime[1])) + ":" + colonTime[2] + meridiem,
    };
  }

  const atTime = segment.match(/\bat\s+(\d{1,2})\s*(a\.?m\.?|p\.?m\.?|o'?clock)?\b/i);
  if (atTime?.[1]) {
    const suffix = (atTime[2] ?? "").toLowerCase().replace(/\./g, "");
    const meridiem = suffix === "am" ? " AM" : suffix === "pm" ? " PM" : "";
    return { raw: atTime[0], value: String(Number(atTime[1])) + ":00" + meridiem };
  }

  const explicitClock = segment.match(/\b(\d{1,2})\s*o'?clock\b/i);
  if (explicitClock?.[1]) {
    return { raw: explicitClock[0], value: String(Number(explicitClock[1])) + ":00" };
  }

  const meridiemTime = segment.match(/\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)\b/i);
  if (meridiemTime?.[1]) {
    const suffix = (meridiemTime[2] ?? "").toLowerCase().replace(/\./g, "");
    return {
      raw: meridiemTime[0],
      value: String(Number(meridiemTime[1])) + ":00" + (suffix === "am" ? " AM" : " PM"),
    };
  }

  return null;
}

function cleanNoteActivity(segment: string, dateRaw?: string, timeRaw?: string): string {
  let activity = segment;
  if (dateRaw) activity = activity.replace(dateRaw, " ");
  if (timeRaw) activity = activity.replace(timeRaw, " ");
  activity = activity.trimStart();

  activity = activity
    .replace(/^(?:(?:um+|uh+|erm+|hmm+|ah+|well)\b[\s,]*)+/i, "")
    .replace(/\b(?:maybe|perhaps|possibly|probably|might|tentatively)\b/gi, " ")
    .replace(/^(?:and\s+then|then|after\s+that|afterwards|also)\s+/i, "")
    .replace(/^(?:i|we)\s+(?:have\s+to|have|need\s+to|need|want\s+to|would like to|should|must|plan to|will|am going to|are going to)\s+/i, "")
    .replace(/^(?:i'm|we're)\s+going\s+to\s+/i, "")
    .replace(/^(?:remind\s+me\s+to|don't\s+forget\s+to|dont\s+forget\s+to|make\s+sure\s+to)\s+/i, "")
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(/^(?:for)\s+/i, "")
    .replace(/^go\s+to\s+for\s+(.+)$/i, "$1")
    .replace(/^[,;:\s]+|[,;:\s]+$/g, "")
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return activity;
}

function parseNoteActivity(segment: string, forceTask: boolean): ParsedNotesActivity | null {
  const date = extractNoteDate(segment);
  const time = extractNoteTime(segment);
  const tentative = /\b(?:maybe|perhaps|possibly|probably|might|not sure)\b/i.test(segment);
  const explicitIntent =
    /^(?:(?:i|we)\s+(?:have\s+to|have|need\s+to|need|want\s+to|should|must|plan\s+to)|remind\s+me\s+to|don't\s+forget\s+to|dont\s+forget\s+to|make\s+sure\s+to)\b/i.test(segment);
  const activity = cleanNoteActivity(segment, date?.raw, time?.raw);
  const actionPhrase =
    /^(?:go\b|visit\b|call\b|buy\b|get\b|bring\b|pick\s+up\b|meet\b|watch\b|attend\b|join\b|finish\b|complete\b|submit\b|send\b|study\b|work\b|practice\b|exercise\b|swim\b|travel\b|leave\b|come\b|prepare\b|clean\b|cook\b|read\b|write\b|pay\b|book\b|take\b|drop\b|return\b)/i.test(
      activity,
    );

  const recognizableActivity =
    /^(?:swimming|dinner|lunch|breakfast|movie|film|session|class|meeting|appointment|gym|shopping|homework|party|doctor|practice|training|lesson|school|workout|flight|train|trip)\b/i.test(
      activity,
    );

  if (!activity || (!date && !time && !explicitIntent && !actionPhrase && !(forceTask && recognizableActivity))) {
    return null;
  }

  return {
    activity: activity.charAt(0).toUpperCase() + activity.slice(1),
    ...(date ? { date: date.value } : {}),
    ...(time ? { time: time.value } : {}),
    tentative,
  };
}

function splitNoteActivities(sentence: string): string[] {
  return sentence
    .split(
      /\s+(?=(?:actually|no|correction|instead|rather|make\s+(?:that|it)|change\s+(?:it\s+)?to)\b)|\s+(?:and\s+then|then|after\s+that|afterwards|also)\s+|\s+and\s+(?=(?:at\b|on\b|today\b|tomorrow\b|tonight\b|this\s+(?:morning|afternoon|evening)\b|(?:i|we)\s+(?:have|need|want|should|must|will)\b|(?:go|visit|call|buy|get|bring|pick\s+up|meet|watch|attend|join|finish|complete|submit|send|study|work|practice|exercise|swim|dinner|lunch|breakfast|movie|film|session|class|meeting|appointment|gym|shopping|homework|party|doctor)\b))|,\s*(?=(?:at\s+\d|\d{1,2}:\d{2}|today\b|tomorrow\b|tonight\b|this\s+(?:morning|afternoon|evening)\b|(?:dinner|lunch|breakfast|movie|film|session|class|meeting|appointment|gym|shopping|homework|party|doctor)\b))/i,
    )
    .map((part) => part.replace(/\b(?:and|then)\s*$/i, "").trim())
    .filter(Boolean);
}

function applyNoteCorrection(segment: string, previous: ParsedNotesActivity | undefined): boolean {
  if (!previous) return false;
  const cue = /^(?:actually|no|correction|instead|rather)\b/i.test(segment) ||
    /^(?:make\s+(?:that|it)|change\s+(?:it\s+)?to)\b/i.test(segment);
  if (!cue) return false;

  const payload = segment
    .replace(/^(?:actually|no|correction|instead|rather)\b[\s,:-]*/i, "")
    .replace(/^(?:make\s+(?:that|it)|change\s+(?:it\s+)?to)\s*/i, "")
    .trim();
  const date = extractNoteDate(payload);
  const time = extractNoteTime(payload);

  if (date) previous.date = date.value;
  if (time) previous.time = time.value;

  if (!time) {
    const bareNumber = payload.match(/\b(\d{1,2})(?::(\d{2}))?\b/);
    if (bareNumber?.[1]) {
      previous.time =
        String(Number(bareNumber[1])) + ":" + (bareNumber[2] ?? "00");
    }
  }

  return Boolean(date || time || /\b\d{1,2}\b/.test(payload));
}

export function fallbackParseNotes(transcript: string): NotesData {
  const clean = normalizeSpokenNumbers(transcript.trim()).replace(/\b(a|p)\.m\./gi, "$1m");
  const todos: NoteTodoItem[] = [];
  const bodyLines: string[] = [];
  const parsedActivities: ParsedNotesActivity[] = [];
  const sentences = clean
    .split(/[!?।;\n]+|\.(?=\s|$)/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  let todoIdx = 0;

  for (const rawSentence of sentences) {
    const sentence = rawSentence.replace(/^(?:(?:um+|uh+|erm+|hmm+|ah+|well)\b[\s,]*)+/i, "").trim();
    if (!sentence) continue;

    // Keep common shopping/list phrases as separate checklist items.
    const listMatch = sentence.match(
      /^(?:i\s+need|buy|get|bring|pick up|need|grab|to buy|kal ke liye)\s+(.+?)(?:\s+lena hai)?$/i,
    );
    if (listMatch?.[1] && listMatch[1].includes(",")) {
      const items = listMatch[1]
        .split(/,|\band\b|\baur\b/i)
        .map((item) => item.trim())
        .filter(Boolean);
      for (const item of items) {
        todos.push({
          id: makeId("todo", todoIdx++),
          text: item.charAt(0).toUpperCase() + item.slice(1),
          done: false,
        });
      }
      continue;
    }

    const segments = splitNoteActivities(sentence);
    let inheritedDate: string | undefined;
    let parsedAnySegment = false;
    const unparsedSegments: string[] = [];

    for (const segment of segments) {
      const previous = parsedActivities[parsedActivities.length - 1];
      if (applyNoteCorrection(segment, previous)) {
        parsedAnySegment = true;
        continue;
      }

      const parsed = parseNoteActivity(segment, segments.length > 1);
      if (!parsed) {
        const residue = cleanNoteActivity(segment);
        if (residue && !/^(?:maybe|perhaps|possibly|probably|might|not sure)$/i.test(residue)) {
          unparsedSegments.push(segment);
        }
        continue;
      }

      if (!parsed.date && inheritedDate) parsed.date = inheritedDate;
      if (parsed.date) inheritedDate = parsed.date;
      parsedActivities.push(parsed);
      parsedAnySegment = true;
    }

    if (parsedAnySegment) {
      if (unparsedSegments.length > 0) bodyLines.push(unparsedSegments.join(" "));
      continue;
    }

    // Person + task phrases, for example "Rahul's bringing chips and Priya will book the room".
    const subClauses = sentence.split(/\band\b|\baur\b|,/i).map((clause) => clause.trim()).filter(Boolean);
    let matchedPersonTask = false;
    for (const clause of subClauses) {
      const personMatch = clause.match(
        /^([A-Z\u0900-\u097F][a-zA-Z\u0900-\u097F]+)(?:'s|\s+is|\s+will|\s+to|\s+has to|\s+layega|\s+layegi|\s+karega|\s+karegi)?\s+(.+)$/,
      );
      if (
        personMatch?.[1] &&
        personMatch[2] &&
        !/^(I|We|They|It|This|That|Need|Buy|Get)$/i.test(personMatch[1])
      ) {
        const assignee = normalizePersonName(personMatch[1]);
        const taskText = personMatch[2].trim();
        todos.push({
          id: makeId("todo", todoIdx++),
          text: taskText.charAt(0).toUpperCase() + taskText.slice(1),
          assignee,
          done: false,
        });
        matchedPersonTask = true;
      }
    }

    if (!matchedPersonTask) bodyLines.push(sentence);
  }

  for (const parsed of parsedActivities) {
    const details = [parsed.date ?? "", parsed.time ?? "", parsed.tentative ? "tentative" : ""]
      .filter(Boolean)
      .join(", ");
    todos.push({
      id: makeId("todo", todoIdx++),
      text: details ? parsed.activity + " — " + details : parsed.activity,
      ...(parsed.assignee ? { assignee: parsed.assignee } : {}),
      done: false,
    });
  }

  const title =
    todos.length > 0 && bodyLines.length === 0
      ? "Voice Checklist"
      : bodyLines[0]?.slice(0, 48) ?? "Voice Note";

  return {
    title,
    body: bodyLines.join(". "),
    todos,
  };
}
