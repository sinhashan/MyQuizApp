const numericalAnswerPattern = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;
const expectedAnswerPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const numericalInputPattern = /^-?\d*\.?\d*$/;

export type NumericalAnswerMode = 'numeric' | 'text';

export function isAllowedNumericalInput(value: string): boolean {
  return numericalInputPattern.test(value);
}

export function isValidNumericalAnswer(value: string): boolean {
  const normalized = value.trim();
  return normalized.length > 0 &&
    numericalAnswerPattern.test(normalized) &&
    Number.isFinite(Number(normalized));
}

export function isNumericalQuestionType(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.normalize('NFKC').toLowerCase().replace(/[_-]+/g, ' ');
  return /\b(?:nat|numeric|numerical|integer)\b/.test(normalized);
}

export function areNumericalAnswersEqual(input: string, expected: string | undefined): boolean {
  const normalizedExpected = expected?.trim();
  return expected !== undefined &&
    isValidNumericalAnswer(input) &&
    normalizedExpected !== undefined &&
    expectedAnswerPattern.test(normalizedExpected) &&
    Number.isFinite(Number(normalizedExpected)) &&
    Number(input.trim()) === Number(normalizedExpected);
}
