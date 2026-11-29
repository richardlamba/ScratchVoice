import { SAMPLE_MEDICINES, type ClinicPriceList, type DoctorMedicine } from "./scratchvoice-types";

/** Commonly confused medicine pairs in clinics */
const CONFUSABLE_PAIRS: Array<[string, string]> = [
  ["Metformin", "Metronidazole"],
  ["Omeprazole", "Pantoprazole"],
  ["Atenolol", "Amlodipine"],
  ["Azithromycin", "Amoxicillin"],
  ["Losartan", "Atorvastatin"],
];

function levenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  const m = s.length;
  const n = t.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
    }
  }
  return dp[m]![n]!;
}

export interface MedicineMatchResult {
  matchedName: string;
  needsConfirmation: boolean;
  candidates: string[];
}

/**
 * Matches a spoken medicine name against SAMPLE_MEDICINES.
 * Flags unclear or similar/confusable names (e.g. Metformin vs Metronidazole, or partial "Metro")
 * so the doctor sees a yellow highlight and confirms before saving.
 */
export function matchMedicineName(spoken: string, medicineCatalog: string[] = SAMPLE_MEDICINES): MedicineMatchResult {
  const catalog = [...new Map(medicineCatalog.map((name) => name.trim()).filter(Boolean).map((name) => [name.toLowerCase(), name])).values()];
  const clean = spoken.trim();
  if (!clean) {
    return { matchedName: "", needsConfirmation: true, candidates: catalog.slice(0, 5) };
  }
  const lower = clean.toLowerCase();

  // Exact match
  const exact = catalog.find((m) => m.toLowerCase() === lower);
  if (exact) {
    // Check if it's in a confusable pair — if spoken exactly, no ambiguity unless partial
    return { matchedName: exact, needsConfirmation: false, candidates: [exact] };
  }

  // Prefix matches (e.g. "metro" -> Metronidazole / Metformin; "met" -> Metformin, Metronidazole)
  const prefixMatches = catalog.filter((m) => m.toLowerCase().startsWith(lower));
  if (prefixMatches.length > 1) {
    return {
      matchedName: prefixMatches[0] ?? clean,
      needsConfirmation: true,
      candidates: prefixMatches,
    };
  }
  if (prefixMatches.length === 1 && prefixMatches[0]) {
    const match = prefixMatches[0];
    const pair = CONFUSABLE_PAIRS.find((p) => p.includes(match));
    if (pair && lower.length < match.length - 2) {
      return { matchedName: match, needsConfirmation: true, candidates: pair };
    }
    if (lower.length < 5) {
      return { matchedName: match, needsConfirmation: true, candidates: [match] };
    }
    return { matchedName: match, needsConfirmation: true, candidates: [match] };
  }

  // Fuzzy edit-distance matching
  const scored = catalog.map((name) => {
    const dist = levenshtein(lower, name.toLowerCase());
    const maxLen = Math.max(lower.length, name.length);
    const similarity = maxLen > 0 ? 1 - dist / maxLen : 0;
    return { name, dist, similarity };
  }).sort((a, b) => b.similarity - a.similarity);

  const best = scored[0];
  const second = scored[1];

  const hasCloseConfusable = Boolean(best && CONFUSABLE_PAIRS.some((pair) =>
    pair.includes(best.name) && scored.some((candidate) =>
      candidate.name !== best.name && pair.includes(candidate.name) && candidate.similarity >= 0.45,
    ),
  ));

  // Correct clear spelling/transcription errors automatically, but keep lookalike medicines for review.
  if (best && best.similarity >= 0.72 && (!second || best.similarity - second.similarity >= 0.12) && !hasCloseConfusable) {
    return { matchedName: best.name, needsConfirmation: false, candidates: [best.name] };
  }

  const closeCandidates = scored.filter((s) => s.similarity >= 0.4).slice(0, 3).map((s) => s.name);
  // Include confusable partner if top candidate is in a confusable pair
  if (best) {
    const pair = CONFUSABLE_PAIRS.find((p) => p.includes(best.name));
    if (pair) {
      for (const item of pair) {
        if (!closeCandidates.includes(item)) closeCandidates.push(item);
      }
    }
  }

  return {
    matchedName: best && best.similarity >= 0.5 ? best.name : clean,
    needsConfirmation: true,
    candidates: closeCandidates.length > 0 ? closeCandidates : catalog.slice(0, 4),
  };
}

export function calculateMedicinesPrice(
  medicines: DoctorMedicine[],
  priceList: ClinicPriceList,
): { total: number; pricedCount: number; breakdown: Array<{ name: string; price: number }> } {
  const breakdown: Array<{ name: string; price: number }> = [];
  let total = 0;
  for (const med of medicines) {
    const key = Object.keys(priceList).find((k) => k.toLowerCase() === med.matchedName.toLowerCase());
    const price = key !== undefined ? priceList[key] : undefined;
    if (typeof price === "number" && price > 0) {
      breakdown.push({ name: med.matchedName, price });
      total += price;
    }
  }
  return {
    total: Math.round(total * 100) / 100,
    pricedCount: breakdown.length,
    breakdown,
  };
}