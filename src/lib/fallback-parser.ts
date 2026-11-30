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

function extractRawSplitExpenses(transcript: string): Array<{ person: string; item: string; amount: number }> {
  const normalized = normalizeSpokenNumbers(transcript);
  const clauses = normalized
    .split(/,|;|\band\b|\baur\b|\bऔर\b|\bএবং\b|\.|।/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const results: Array<{ person: string; item: string; amount: number }> = [];

  for (const rawClause of clauses) {
    // Ignore conversational hesitation at the start of a clause without changing
    // the original transcript shown to the user.
    const clause = rawClause.replace(/^(?:(?:um+|uh+|erm+|hmm+|ah+|well)\b[\s,]*)+/i, "").trim();
    if (!clause) continue;
    const amountMatch = clause.match(/(?:₹|rs\.?|rupees?|inr)?\s*(\d+(?:\.\d{1,2})?)/i);
    if (!amountMatch?.[1]) continue;
    const amount = Number(amountMatch[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    // Pattern A: "Rahul ne cab ke 800 diye" / "Rahul paid 800 for the cab" / "Priya got the snacks for 400"
    const words = clause.split(/\s+/);
    const firstWord = words[0]?.replace(/[^a-zA-Z\u0900-\u097F\u0980-\u09FF]/g, "") ?? "";
    if (!firstWord || /^\d+$/.test(firstWord) || /^(?:um+|uh+|erm+|hmm+|ah+)$/i.test(firstWord)) continue;
    const person = normalizePersonName(firstWord);

    let item = "Expense";
    const forMatch = clause.match(/\bfor\s+(?:the\s+)?([a-zA-Z\u0900-\u097F\u0980-\u09FF\s]+?)(?:\s+\d|$)/i);
    const gotMatch = clause.match(/\b(?:got|bought)\s+(?:the\s+)?([a-zA-Z\u0900-\u097F\u0980-\u09FF\s]+?)\s+for\b/i);
    const hinglishMatch = clause.match(/\bne\s+([a-zA-Z\u0900-\u097F\u0980-\u09FF\s]+?)\s+(?:ke|ka|ki|ke liye|के|का|की)\b/i);

    if (gotMatch?.[1]) {
      item = gotMatch[1].trim();
    } else if (forMatch?.[1] && !/^\d+$/.test(forMatch[1].trim())) {
      item = forMatch[1].trim();
    } else if (hinglishMatch?.[1]) {
      item = hinglishMatch[1].trim();
    } else {
      const stripped = clause
        .replace(new RegExp(`^${firstWord}\\b`, "i"), "")
        .replace(/(?:paid|spent|got|bought|gave|ne|diye|diya|ka|ke|ki|for|the|rupees?|rs\.?|₹|\d+(?:\.\d+)?)/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (stripped) item = stripped;
    }

    item = item.charAt(0).toUpperCase() + item.slice(1);
    results.push({ person, item, amount });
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

export function fallbackParseDoctor(transcript: string): DoctorNoteData {
  const normalized = normalizeSpokenNumbers(transcript);
  const sentences = normalized
    .split(/\.|।|\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const symptoms: string[] = [];
  const advice: string[] = [];
  const medicines: DoctorMedicine[] = [];
  let followUp = "";

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    if (!s) continue;
    const lower = s.toLowerCase();

    if (/(?:come back|follow[- ]?up|review|revisit|visit again|waapas|wapas)/i.test(lower)) {
      followUp = followUp ? `${followUp}. ${s}` : s;
      continue;
    }

    // Check if sentence mentions a medicine (from sample list or partial prefix like "metro" + dose)
    const matchedSample = SAMPLE_MEDICINES.find((m) => lower.includes(m.toLowerCase()));
    const dosePattern = /\b(?!for\b|since\b|from\b|last\b|past\b|about\b|around\b|after\b|before\b)([a-zA-Z]{3,})\s+(\d+\s*(?:mg|ml|mcg|g)?)\b/i;
    const doseMatch = s.match(dosePattern);
    const looksLikeMed =
      Boolean(matchedSample) ||
      /(?:twice|thrice|once|\d+\s*times|bd|od|tds|every day|every morning|daily|morning|evening|after food|before food|\d+\s*(?:mg|ml|mcg))/i.test(lower);

    if (looksLikeMed && (matchedSample || doseMatch)) {
      const spokenName = matchedSample ?? doseMatch?.[1] ?? s.split(/\s+/)[0] ?? "";
      const match = matchMedicineName(spokenName);
      const doseVal = doseMatch?.[2] ?? s.match(/\b(\d+\s*(?:mg|ml|mcg|g))\b/i)?.[1] ?? "";
      const freqMatch = s.match(/\b(every day|every morning|once daily|twice daily|three times daily|once a day|twice a day|three times a day|thrice a day|daily|od|bd|tds|sos)\b/i);
      const timingMatch = s.match(/\b(after food|before food|after meals|before meals|at night|bedtime|morning|empty stomach)\b/i);
      const durMatch = s.match(/\bfor\s+(\d+\s*(?:days?|weeks?|months?))\b/i);

      medicines.push({
        id: makeId("med", i),
        spokenName,
        matchedName: match.matchedName,
        dose: doseVal,
        frequency: freqMatch?.[1] ?? "",
        timing: timingMatch?.[1] ?? "",
        duration: durMatch?.[1] ?? "",
        needsConfirmation: match.needsConfirmation,
        candidates: match.candidates,
        confirmed: !match.needsConfirmation,
      });
      continue;
    }

    if (/(?:drink|rest|avoid|water|steam|gargle|diet|hydrate|sleep|exercise)/i.test(lower)) {
      advice.push(s);
      continue;
    }

    symptoms.push(s);
  }

  return { symptoms, advice, medicines, followUp };
}

export function fallbackParseNotes(transcript: string): NotesData {
  const clean = transcript.trim();
  const todos: NoteTodoItem[] = [];
  const bodyLines: string[] = [];

  const sentences = clean
    .split(/\.|।|\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  let todoIdx = 0;

  // A single spoken sentence can contain several scheduled activities.
  // Split only on explicit sequencing phrases, then attach each segment's
  // own date/time to its activity rather than treating the whole utterance as one task.
  const parseScheduledActivity = (segment: string): string | null => {
    const dateMatch = segment.match(/\\b(today|tomorrow|tonight|this\\s+(?:morning|afternoon|evening))\\b/i);
    const timeMatch = segment.match(/\\b(?:at\\s*)?(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?|o'?clock)\\b/i);
    if (!dateMatch && !timeMatch) return null;

    let activity = segment
      .replace(dateMatch?.[0] ?? /$^/, " ")
      .replace(timeMatch?.[0] ?? /$^/, " ")
      .replace(/\\bmaybe\\b/gi, " ")
      .replace(/\\b(?:go|going)\\s+to\\b/gi, " ")
      .replace(/\\bfor\\b/gi, " ")
      .replace(/[,.!?]/g, " ")
      .replace(/\\s+/g, " ")
      .trim();
    if (!activity) return null;

    const time = timeMatch
      ? `${timeMatch[1]}:${timeMatch[2] ?? "00"}${/^p/i.test(timeMatch[3] ?? "") ? " PM" : /^a/i.test(timeMatch[3] ?? "") ? " AM" : ""}`
      : "";
    const date = dateMatch?.[1] ?? "";
    const tentative = /\\bmaybe\\b/i.test(segment);
    const details = [date ? date.charAt(0).toUpperCase() + date.slice(1) : "", time, tentative ? "tentative" : ""]
      .filter(Boolean)
      .join(", ");
    const label = activity.charAt(0).toUpperCase() + activity.slice(1);
    return details ? `${label} — ${details}` : label;
  };

  for (const rawSentence of sentences) {
    const sequenceParts = rawSentence.split(/\\b(?:and\\s+then|then|after\\s+that|also)\\b/i).map((part) => part.trim()).filter(Boolean);
    if (sequenceParts.length > 1) {
      const scheduledTasks = sequenceParts.map(parseScheduledActivity);
      if (scheduledTasks.every((task): task is string => Boolean(task))) {
        for (const task of scheduledTasks) {
          todos.push({ id: makeId("todo", todoIdx++), text: task, done: false });
        }
        continue;
      }
    }
    // Clean hesitation only in the final parsed result; the saved transcript remains verbatim.
    const s = rawSentence.replace(/^(?:(?:um+|uh+|erm+|hmm+|ah+|well)\b[\s,]*)+/i, "").trim();
    if (!s) continue;

    // Intent-led tasks such as "I have to go to the park tomorrow" and
    // "Remind me to call Priya this evening".
    const intentMatch = s.match(/^(?:i\s+(?:have\s+to|need\s+to|should|must|want\s+to)|we\s+(?:have\s+to|need\s+to|should)|remind\s+me\s+to|dont\s+forget\s+to|don't\s+forget\s+to)\s+(.+)$/i);
    if (intentMatch?.[1]) {
      let task = intentMatch[1].trim().replace(/[.!?]+$/, "");
      const timingMatch = task.match(/\s+(tomorrow|today|tonight|this\s+(?:morning|afternoon|evening)|in\s+the\s+(?:morning|afternoon|evening)|in\s+(?:morning|afternoon|evening))$/i);
      const timing = timingMatch?.[1];
      if (timingMatch) task = task.slice(0, timingMatch.index).trim();
      task = task.replace(/^(?:to\s+)?/i, "").replace(/\s+/g, " ");
      if (task) {
        const normalizedTask = task.charAt(0).toUpperCase() + task.slice(1);
        todos.push({
          id: makeId("todo", todoIdx++),
          text: timing ? `${normalizedTask} — ${timing.charAt(0).toUpperCase() + timing.slice(1)}` : normalizedTask,
          done: false,
        });
        continue;
      }
    }

    // List pattern: "I need milk, eggs, bread" or "Buy milk, eggs, and bread" or "lena hai"
    const listMatch = s.match(/^(?:i\s+need|buy|get|bring|pick up|need|grab|to buy|kal ke liye)\s+(.+?)(?:\s+lena hai)?$/i);
    if (listMatch?.[1] && listMatch[1].includes(",")) {
      const items = listMatch[1]
        .split(/,|\band\b|\baur\b/i)
        .map((x) => x.trim())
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

    // Person + task pattern: "Rahul's bringing chips and Priya will book the karaoke room"
    const subClauses = s.split(/\band\b|\baur\b|,/i).map((c) => c.trim()).filter(Boolean);
    let matchedPersonTask = false;
    for (const clause of subClauses) {
      const personMatch = clause.match(
        /^([A-Z\u0900-\u097F][a-zA-Z\u0900-\u097F]+)(?:'s|\s+is|\s+will|\s+to|\s+has to|\s+layega|\s+layegi|\s+karega|\s+karegi)?\s+(.+)$/,
      );
      if (personMatch?.[1] && personMatch[2] && !/^(I|We|They|It|This|That|Need|Buy|Get)$/i.test(personMatch[1])) {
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
    if (!matchedPersonTask) {
      bodyLines.push(s);
    }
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