import { createServerFn } from "@tanstack/react-start";
import { generateResponse } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { matchMedicineName } from "./medicine-matcher";
import { addPersonToSpecificItems, getAllPeople, matchExistingPerson, normalizePersonName } from "./split-math";
import {
  SAMPLE_MEDICINES,
  type AppMode,
  type DoctorMedicine,
  type DoctorNoteData,
  type LanguageKey,
  type NotesData,
  type SplitData,
  type SplitExpense,
} from "./scratchvoice-types";

const requestSchema = z.object({
  mode: z.enum(["notes", "split", "doctor"]),
  language: z.enum(["english", "hinglish", "hindi", "bengali"]),
  transcript: z.string().min(1).max(4000),
  existingSplit: z
    .object({
      title: z.string(),
      expenses: z.array(
        z.object({
          id: z.string(),
          person: z.string(),
          item: z.string(),
          amount: z.number(),
          sharedBy: z.array(z.string()).optional(),
        }),
      ),
      itemOnlyPeople: z.array(z.string()).optional(),
    })
    .optional(),
});

type ParseVoiceResult =
  | { ok: true; source: "ai"; mode: "split"; data: SplitData; isWhoOwesQuery?: boolean }
  | { ok: true; source: "ai"; mode: "doctor"; data: DoctorNoteData }
  | { ok: true; source: "ai"; mode: "notes"; data: NotesData }
  | { ok: false; error: string };

function extractResponseText(response: unknown): string {
  if (!response || typeof response !== "object") return "";
  const rec = response as Record<string, unknown>;
  if (typeof rec["output_text"] === "string") return rec["output_text"];
  const output = rec["output"];
  if (!Array.isArray(output)) return "";
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as Record<string, unknown>)["content"];
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const p = part as Record<string, unknown>;
      if (p["type"] === "output_text" && typeof p["text"] === "string") {
        return p["text"];
      }
    }
  }
  return "";
}

const SPLIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "isWhoOwesQuery", "expenses", "itemJoins"],
  properties: {
    title: { type: "string" },
    isWhoOwesQuery: { type: "boolean" },
    expenses: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["person", "item", "amount"],
        properties: {
          person: { type: "string" },
          item: { type: "string" },
          amount: { type: "number" },
        },
      },
    },
    itemJoins: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["person", "items"],
        properties: {
          person: { type: "string" },
          items: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

const DOCTOR_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["symptoms", "advice", "medicines", "followUp"],
  properties: {
    symptoms: { type: "array", items: { type: "string" } },
    advice: { type: "array", items: { type: "string" } },
    medicines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["spokenName", "dose", "frequency", "timing", "duration"],
        properties: {
          spokenName: { type: "string" },
          dose: { type: "string" },
          frequency: { type: "string" },
          timing: { type: "string" },
          duration: { type: "string" },
        },
      },
    },
    followUp: { type: "string" },
  },
} as const;

const NOTES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "body", "todos"],
  properties: {
    title: { type: "string" },
    body: { type: "string" },
    todos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "assignee"],
        properties: {
          text: { type: "string" },
          assignee: { type: "string" },
        },
      },
    },
  },
} as const;

function buildSystemPrompt(mode: AppMode, language: LanguageKey, existingPeople: string[]): string {
  const langNote = `The user may speak in ${language} (Hindi, Hinglish, Bengali, or English). Understand all of these naturally and output clean English labels while preserving proper names.`;
  if (mode === "split") {
    return [
      "You extract structured expense data from spoken text for a bill-splitting app. Do NOT do any arithmetic or calculate totals/shares.",
      langNote,
      existingPeople.length > 0 ? `Existing people in this split: ${existingPeople.join(", ")}.` : "",
      "Set isWhoOwesQuery to true ONLY if the user is asking who owes whom/what.",
      "For each expense spoken, return person, item, and numeric amount (convert spoken words like 'eight hundred' or 'aath sau' to 800).",
      "If the user says someone joins only specific items (e.g. 'Add Meera, she joins for the cab only'), put them in itemJoins with person and matching item names.",
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (mode === "doctor") {
    return [
      "You organize a doctor's spoken clinical note into JSON. CRITICAL SAFETY RULE: ONLY record what the doctor explicitly spoke.",
      "NEVER suggest, invent, change, or recommend any medicine, dose, frequency, timing, or duration that was not spoken. Leave unmentioned fields as empty strings.",
      langNote,
      `Known sample medicines (keep spokenName close to what was said so the app can flag uncertain matches): ${SAMPLE_MEDICINES.join(", ")}.`,
      "Extract every explicitly mentioned medicine, including short names such as ORS. Treat each medicine instruction as its own medicines array item, even when the speaker omits some details.",
      "For each item, separate the medicine name, strength/dose (e.g. 'Paracetamol 500'), frequency (e.g. 'every day', 'twice a day'), timing (e.g. 'morning', 'after food'), and duration (e.g. 'for 3 days').",
      "Do not require a frequency or duration to be present before extracting a medicine. If a detail is not explicitly spoken, return an empty string for that field. Do not infer a frequency from 'morning' or infer timing from 'every day'.",
      "Examples: 'Paracetamol 500 for 3 days after food' => one medicine with spokenName 'Paracetamol', dose '500', duration '3 days', timing 'after food', and frequency ''. 'ORS every day morning' => one medicine with spokenName 'ORS', frequency 'every day', timing 'morning', and dose/duration ''.",
    ].join(" ");
  }
  return [
    "You organize a spoken scratchpad note into JSON.",
    langNote,
    "If the user lists items to buy/do, put each item in todos. If a person is mentioned with a task (e.g. 'Rahul is bringing chips'), put the person's name in assignee and the task in text; otherwise set assignee to empty string.",
    "Put any general non-checklist thoughts in body.",
  ].join(" ");
}

export const parseVoiceTranscript = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => requestSchema.parse(input))
  .handler(async ({ data }): Promise<ParseVoiceResult> => {
    try {
      const existingSplitData: SplitData | undefined = data.existingSplit
        ? {
            title: data.existingSplit.title,
            expenses: data.existingSplit.expenses.map((e) => ({
              id: e.id,
              person: e.person,
              item: e.item,
              amount: e.amount,
              ...(e.sharedBy ? { sharedBy: e.sharedBy } : {}),
            })),
            ...(data.existingSplit.itemOnlyPeople
              ? { itemOnlyPeople: data.existingSplit.itemOnlyPeople }
              : {}),
          }
        : undefined;

      const existingPeople = existingSplitData ? getAllPeople(existingSplitData) : [];
      const schema =
        data.mode === "split" ? SPLIT_SCHEMA : data.mode === "doctor" ? DOCTOR_SCHEMA : NOTES_SCHEMA;

      const response = await generateResponse({
        model: "openai/gpt-6.1-sol",
        instructions: buildSystemPrompt(data.mode, data.language, existingPeople),
        input: data.transcript,
        text: {
          format: {
            type: "json_schema",
            name: `scratchvoice_${data.mode}`,
            schema,
            strict: true,
          },
        },
      });

      const rawText = extractResponseText(response);
      if (!rawText) {
        return { ok: false, error: "Empty response from AI" };
      }
      const parsed: unknown = JSON.parse(rawText);

      if (data.mode === "split") {
        const s = z
          .object({
            title: z.string(),
            isWhoOwesQuery: z.boolean(),
            expenses: z.array(z.object({ person: z.string(), item: z.string(), amount: z.number() })),
            itemJoins: z.array(z.object({ person: z.string(), items: z.array(z.string()) })),
          })
          .parse(parsed);

        let result: SplitData = existingSplitData
          ? {
              title: existingSplitData.title,
              expenses: [...existingSplitData.expenses],
              ...(existingSplitData.itemOnlyPeople
                ? { itemOnlyPeople: [...existingSplitData.itemOnlyPeople] }
                : {}),
            }
          : { title: s.title || "Group Split", expenses: [] };

        if (s.isWhoOwesQuery && s.expenses.length === 0 && s.itemJoins.length === 0) {
          return { ok: true, source: "ai", mode: "split", data: result, isWhoOwesQuery: true };
        }

        const knownPeople = getAllPeople(result);
        for (let i = 0; i < s.expenses.length; i++) {
          const exp = s.expenses[i];
          if (!exp || exp.amount <= 0) continue;
          const normName = normalizePersonName(exp.person);
          const match = matchExistingPerson(normName, knownPeople);
          if (match.ambiguous && match.ambiguous.length > 1) {
            result = {
              ...result,
              ambiguousPrompt: {
                spokenName: normName,
                candidates: match.ambiguous,
                pendingExpenses: [{ item: exp.item, amount: exp.amount }],
              },
            };
            return { ok: true, source: "ai", mode: "split", data: result };
          }
          const resolved = match.exact ?? normName;
          if (!knownPeople.some((p) => p.toLowerCase() === resolved.toLowerCase())) {
            knownPeople.push(resolved);
          }
          const newExpense: SplitExpense = {
            id: `exp-${Date.now()}-${i}`,
            person: resolved,
            item: exp.item.trim() || "Expense",
            amount: exp.amount,
          };
          result.expenses.push(newExpense);
        }

        for (const join of s.itemJoins) {
          if (join.person && join.items.length > 0) {
            result = addPersonToSpecificItems(result, join.person, join.items).updated;
          }
        }

        return { ok: true, source: "ai", mode: "split", data: result };
      }

      if (data.mode === "doctor") {
        const d = z
          .object({
            symptoms: z.array(z.string()),
            advice: z.array(z.string()),
            medicines: z.array(
              z.object({
                spokenName: z.string(),
                dose: z.string(),
                frequency: z.string(),
                timing: z.string(),
                duration: z.string(),
              }),
            ),
            followUp: z.string(),
          })
          .parse(parsed);

        const medicines: DoctorMedicine[] = d.medicines.map((m, idx) => {
          const match = matchMedicineName(m.spokenName);
          return {
            id: `med-${Date.now()}-${idx}`,
            spokenName: m.spokenName,
            matchedName: match.matchedName,
            dose: m.dose,
            frequency: m.frequency,
            timing: m.timing,
            duration: m.duration,
            needsConfirmation: match.needsConfirmation,
            candidates: match.candidates,
            confirmed: !match.needsConfirmation,
          };
        });

        return {
          ok: true,
          source: "ai",
          mode: "doctor",
          data: {
            symptoms: d.symptoms,
            advice: d.advice,
            medicines,
            followUp: d.followUp,
          },
        };
      }

      const n = z
        .object({
          title: z.string(),
          body: z.string(),
          todos: z.array(z.object({ text: z.string(), assignee: z.string() })),
        })
        .parse(parsed);

      const notesData: NotesData = {
        title: n.title || "Voice Note",
        body: n.body,
        todos: n.todos.map((t, idx) => ({
          id: `todo-${Date.now()}-${idx}`,
          text: t.text,
          ...(t.assignee.trim() ? { assignee: normalizePersonName(t.assignee) } : {}),
          done: false,
        })),
      };

      return { ok: true, source: "ai", mode: "notes", data: notesData };
    } catch (err) {
      console.error("[ScratchVoice] AI parse failed, client will use demo fallback:", err);
      return { ok: false, error: "AI parsing unavailable" };
    }
  });