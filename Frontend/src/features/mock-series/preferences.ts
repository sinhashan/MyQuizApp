import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SERIES_CADENCES, SERIES_EXAMS,
  type SeriesCadence, type SeriesExam, type SeriesPreferences, type SeriesTestType,
} from './model';

const PREFS_KEY = 'mock-series:prefs:v1';
const TEST_TYPES: SeriesTestType[] = ['MIXED', 'SUBJECT', 'CHAPTER'];

export const defaultSeriesPreferences: SeriesPreferences = {
  cadences: ['DAILY'],
  testType: 'MIXED',
};

export function validSeriesPreferences(value: unknown): value is SeriesPreferences {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prefs = value as Record<string, unknown>;
  if (!Array.isArray(prefs.cadences) || prefs.cadences.length === 0 ||
      !prefs.cadences.every((entry) => (SERIES_CADENCES as readonly string[]).includes(String(entry)))) return false;
  if (typeof prefs.testType !== 'string' || !TEST_TYPES.includes(prefs.testType as SeriesTestType)) return false;
  return true;
}

export async function loadSeriesPreferences(userId: string): Promise<SeriesPreferences | null> {
  const raw = await AsyncStorage.getItem(`${PREFS_KEY}:${encodeURIComponent(userId)}`);
  if (!raw) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  return validSeriesPreferences(parsed) ? parsed : null;
}

export function saveSeriesPreferences(userId: string, prefs: SeriesPreferences): Promise<void> {
  return AsyncStorage.setItem(`${PREFS_KEY}:${encodeURIComponent(userId)}`, JSON.stringify(prefs));
}

export function seriesExamAllowed(exam: SeriesExam, examFilter?: string): boolean {
  if (!examFilter) return true;
  const normalized = examFilter.toLowerCase();
  if (normalized === 'jee') return exam === 'JEE' || exam === 'BITSAT';
  if (normalized === 'neet') return exam === 'NEET' || exam === 'AIIMS';
  return exam.toLowerCase() === normalized;
}
