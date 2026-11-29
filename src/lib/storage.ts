import type { ClinicPriceList, SavedEntry } from "./scratchvoice-types";

const ENTRIES_KEY = "scratchvoice_entries_v1";
const PRICES_KEY = "scratchvoice_clinic_prices_v1";
const THEME_KEY = "scratchvoice_theme_v1";

export function loadSavedEntries(): SavedEntry[] {
  try {
    const raw = localStorage.getItem(ENTRIES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveEntries(entries: SavedEntry[]): void {
  try {
    localStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors in prototype
  }
}

export function loadClinicPrices(): ClinicPriceList {
  try {
    const raw = localStorage.getItem(PRICES_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as ClinicPriceList) : {};
  } catch {
    return {};
  }
}

export function saveClinicPrices(prices: ClinicPriceList): void {
  try {
    localStorage.setItem(PRICES_KEY, JSON.stringify(prices));
  } catch {
    // ignore
  }
}

export function loadThemePreference(): "light" | "dark" {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === "dark" || raw === "light") return raw;
  } catch {
    // ignore
  }
  return "light";
}

export function saveThemePreference(theme: "light" | "dark"): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}