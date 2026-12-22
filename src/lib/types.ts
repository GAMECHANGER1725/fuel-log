// Shared types. Energy is always stored in kcal; kJ is display-only.

import type { RecipeEdits } from './recipes';

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type Source = 'db' | 'off' | 'scan' | 'ai-photo' | 'ai-label' | 'ai-text' | 'coach' | 'custom' | 'imported';

/** A food you can add: macros are for one serving. */
export interface Food extends Macros {
  id: string;
  name: string;
  /** e.g. "1 bowl (~250 g)". */
  serving: string;
  /** Tags: p = easy to pack for school, g = good gap-closer, w = whey. */
  tags?: string;
  /** Only for packaged foods: macros per 100 g/ml, so the amount can be set in grams. */
  per100?: Macros;
  servingGrams?: number;
  barcode?: string;
}

/** One logged item. `base` is one serving; totals are base × qty. `at` is when it was logged (kept for insights). */
export interface Entry {
  id: string;
  name: string;
  serving: string;
  base: Macros;
  qty: number;
  source: Source;
  /** Epoch ms when it was logged. */
  at: number;
  /** Epoch ms of the last edit, for syncing. */
  upd?: number;
  foodId?: string;
}

export interface DayLog {
  entries: Entry[];
  /** 250 ml glasses. */
  water: number;
  checks: Record<string, boolean>;
  /** A short free-text note about the day ("gym day", "felt full"). */
  note?: string;
  /** Extra kcal on this day's energy target (a training day). */
  boost?: number;
  /** Your mark on the school calendar for this day: false = not at school (sick, excursion), true = at school after all. */
  school?: boolean;
  /** Epoch ms of the last water/checks/note/school change, for syncing. */
  m?: number;
}

export interface WeighIn {
  date: string; // yyyy-MM-dd
  kg: number;
}

export type Activity = 'light' | 'moderate' | 'high';

export interface Profile {
  name: string;
  heightCm: number;
  weightKg: number;
  age: number;
  sex: 'male' | 'female';
  activity: Activity;
  goalKg: number | null;
}

export interface Settings {
  targets: Macros;
  waterL: number;
  gainLow: number;
  gainHigh: number;
  unit: 'kcal' | 'kJ';
  theme: 'auto' | 'dark' | 'light';
  /** Claude (Anthropic API) key and model, the main provider. */
  claudeKey: string;
  claudeModel: string;
  /** TokenHarbor key and model (DeepSeek). */
  aiKey: string;
  aiModel: string;
  /** Google Gemini key and model. */
  geminiKey: string;
  geminiModel: string;
  /** Which provider to try first; the others are the fallback. */
  aiFirst: 'claude' | 'deepseek' | 'gemini';
  wheyOk: boolean;
  /** Use the built-in school calendar (lib/school.ts) for school days, bell times and quiet reminders. */
  school: boolean;
  /** Food-quality checks on Today: [key, label]. Keys are a-z only (they're stored in DayLog.checks). */
  checks: [string, string][];
}

export interface TargetChange {
  date: string;
  from: number;
  to: number;
}

export interface GameSeen {
  level: number;
  badges: string[];
}

export interface AppData {
  v: 3;
  profile: Profile;
  settings: Settings;
  days: Record<string, DayLog>;
  weighIns: WeighIn[];
  favourites: Food[];
  /** Recipes you changed with the AI, keyed by lower-case name; synced with favourites. */
  recipeEdits: RecipeEdits;
  recents: Food[];
  targetChanges: TargetChange[];
  /** Week start (yyyy-MM-dd) of the last dismissed calorie nudge. */
  nudgeDismissed: string | null;
  lastExport: string | null;
  seen: GameSeen;
  /** Entry ids deleted on any device (id → epoch ms), so a sync doesn't bring them back. */
  tomb: Record<string, number>;
  /** Epoch ms of the last change to profile, targets, weigh-ins or favourites (newest wins on sync). */
  mod: number;
}
