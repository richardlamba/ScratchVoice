import type { SplitData, SplitExpense } from "./scratchvoice-types";

export interface PersonItemShare {
  item: string;
  paidBy: string;
  itemTotal: number;
  yourShare: number;
  sharedCount: number;
}

export interface PersonSummary {
  name: string;
  totalPaid: number;
  totalShare: number;
  /** Positive means this person should receive money; negative means they owe money. */
  netBalance: number;
  paidItems: Array<{ item: string; amount: number }>;
  sharedItems: PersonItemShare[];
}

export interface Settlement {
  from: string;
  to: string;
  amount: number;
}

export interface SplitCalculation {
  people: string[];
  groupTotal: number;
  equalShare: number;
  hasCustomItemShares: boolean;
  summaries: PersonSummary[];
  settlements: Settlement[];
}

export function normalizePersonName(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  if (!cleaned) return "Unknown";
  return cleaned
    .split(" ")
    .map((part) => (part[0] ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

/**
 * Finds matching existing people for a spoken name.
 * Exact (case-insensitive) match returns that person.
 * If spokenName is a first name matching multiple existing people (e.g. "Rahul S", "Rahul K"),
 * returns all candidates so the UI can ask "Which Rahul?".
 */
export function matchExistingPerson(
  spokenName: string,
  existingPeople: string[],
): { exact?: string; ambiguous?: string[] } {
  const target = normalizePersonName(spokenName).toLowerCase();
  const exact = existingPeople.find((p) => p.toLowerCase() === target);
  if (exact) return { exact };

  const firstWordMatches = existingPeople.filter((p) => {
    const first = p.toLowerCase().split(" ")[0];
    return first === target;
  });

  if (firstWordMatches.length === 1 && firstWordMatches[0]) {
    return { exact: firstWordMatches[0] };
  }
  if (firstWordMatches.length > 1) {
    return { ambiguous: firstWordMatches };
  }
  return {};
}

export function getAllPeople(data: SplitData): string[] {
  const seen = new Map<string, string>();
  const add = (raw: string) => {
    const norm = normalizePersonName(raw);
    const key = norm.toLowerCase();
    if (!seen.has(key)) seen.set(key, norm);
  };
  for (const exp of data.expenses) {
    add(exp.person);
    if (exp.sharedBy) {
      for (const p of exp.sharedBy) add(p);
    }
  }
  if (data.itemOnlyPeople) {
    for (const p of data.itemOnlyPeople) add(p);
  }
  return Array.from(seen.values());
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Performs ALL split arithmetic deterministically in code:
 * totals, per-person paid, item-level or equal shares, net balances,
 * and minimum number of settle-up transfers.
 */
export function calculateSplit(data: SplitData): SplitCalculation {
  const people = getAllPeople(data);
  const itemOnlySet = new Set((data.itemOnlyPeople ?? []).map((p) => normalizePersonName(p).toLowerCase()));
  const corePeople = people.filter((p) => !itemOnlySet.has(p.toLowerCase()));
  const defaultSharers = corePeople.length > 0 ? corePeople : people;

  const summaryMap = new Map<string, PersonSummary>();
  for (const person of people) {
    summaryMap.set(person.toLowerCase(), {
      name: person,
      totalPaid: 0,
      totalShare: 0,
      netBalance: 0,
      paidItems: [],
      sharedItems: [],
    });
  }

  let groupTotal = 0;
  let hasCustomItemShares = false;

  for (const exp of data.expenses) {
    const amount = Number.isFinite(exp.amount) && exp.amount > 0 ? round2(exp.amount) : 0;
    if (amount <= 0) continue;
    groupTotal = round2(groupTotal + amount);

    const payerKey = normalizePersonName(exp.person).toLowerCase();
    const payerSummary = summaryMap.get(payerKey);
    if (payerSummary) {
      payerSummary.totalPaid = round2(payerSummary.totalPaid + amount);
      payerSummary.paidItems.push({ item: exp.item, amount });
    }

    const sharers =
      exp.sharedBy && exp.sharedBy.length > 0
        ? Array.from(new Set(exp.sharedBy.map((s) => normalizePersonName(s))))
        : defaultSharers;

    if (exp.sharedBy && exp.sharedBy.length > 0 && sharers.length !== people.length) {
      hasCustomItemShares = true;
    }

    const sharePerSharer = sharers.length > 0 ? amount / sharers.length : 0;
    for (const sharer of sharers) {
      const entry = summaryMap.get(sharer.toLowerCase());
      if (entry) {
        entry.totalShare = round2(entry.totalShare + sharePerSharer);
        entry.sharedItems.push({
          item: exp.item,
          paidBy: normalizePersonName(exp.person),
          itemTotal: amount,
          yourShare: round2(sharePerSharer),
          sharedCount: sharers.length,
        });
      }
    }
  }

  const summaries = Array.from(summaryMap.values()).map((s) => ({
    ...s,
    totalPaid: round2(s.totalPaid),
    totalShare: round2(s.totalShare),
    netBalance: round2(s.totalPaid - s.totalShare),
  }));

  // Minimum-payment greedy settlement (match largest debtor to largest creditor)
  const debtors = summaries
    .filter((s) => s.netBalance < -0.01)
    .map((s) => ({ name: s.name, amount: round2(-s.netBalance) }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = summaries
    .filter((s) => s.netBalance > 0.01)
    .map((s) => ({ name: s.name, amount: round2(s.netBalance) }))
    .sort((a, b) => b.amount - a.amount);

  const settlements: Settlement[] = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di];
    const creditor = creditors[ci];
    if (!debtor || !creditor) break;
    const pay = round2(Math.min(debtor.amount, creditor.amount));
    if (pay > 0.01) {
      settlements.push({ from: debtor.name, to: creditor.name, amount: pay });
    }
    debtor.amount = round2(debtor.amount - pay);
    creditor.amount = round2(creditor.amount - pay);
    if (debtor.amount <= 0.01) di++;
    if (creditor.amount <= 0.01) ci++;
  }

  const equalShare = people.length > 0 ? round2(groupTotal / people.length) : 0;

  return {
    people,
    groupTotal,
    equalShare,
    hasCustomItemShares,
    summaries,
    settlements,
  };
}

export function formatRupees(amount: number): string {
  const rounded = round2(amount);
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005;
  return `₹${isWhole ? Math.round(rounded).toLocaleString("en-IN") : rounded.toFixed(2)}`;
}

export function buildWhoOwesWhatSpeech(calc: SplitCalculation): string {
  if (calc.settlements.length === 0) {
    return "Everyone is settled up. Nobody owes anything.";
  }
  const lines = calc.settlements.map((s) => `${s.from} owes ${s.to} ${Math.round(s.amount)} rupees`);
  return `Group total is ${Math.round(calc.groupTotal)} rupees. ${lines.join(". ")}.`;
}

/**
 * Adds a person to share only matching items (e.g. "Add Meera, she joins for the cab only").
 */
export function addPersonToSpecificItems(
  data: SplitData,
  personName: string,
  itemKeywords: string[],
): { updated: SplitData; matchedCount: number } {
  const normPerson = normalizePersonName(personName);
  const existingPeople = getAllPeople(data);
  const itemOnlySet = new Set((data.itemOnlyPeople ?? []).map((p) => normalizePersonName(p).toLowerCase()));
  const corePeople = existingPeople.filter((p) => !itemOnlySet.has(p.toLowerCase()));
  const lowerKeywords = itemKeywords.map((k) => k.toLowerCase().trim()).filter(Boolean);

  let matchedCount = 0;
  const updatedExpenses: SplitExpense[] = data.expenses.map((exp) => {
    const itemLower = exp.item.toLowerCase();
    const matches = lowerKeywords.some((kw) => itemLower.includes(kw) || kw.includes(itemLower));
    if (!matches) return exp;
    matchedCount++;
    const baseSharers = exp.sharedBy && exp.sharedBy.length > 0 ? [...exp.sharedBy] : [...corePeople];
    if (!baseSharers.some((p) => p.toLowerCase() === normPerson.toLowerCase())) {
      baseSharers.push(normPerson);
    }
    return { ...exp, sharedBy: baseSharers };
  });

  const nextItemOnly = Array.from(
    new Set([...(data.itemOnlyPeople ?? []), normPerson]),
  );

  return {
    updated: {
      ...data,
      expenses: updatedExpenses,
      itemOnlyPeople: nextItemOnly,
    },
    matchedCount,
  };
}