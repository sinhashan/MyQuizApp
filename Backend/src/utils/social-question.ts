function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const hiddenAnswerKey = /(?:answer|correct|solution|explanation|marking|score|point)/i;

export function sanitizeSocialQuestion(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeSocialQuestion);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !hiddenAnswerKey.test(key))
      .map(([key, child]) => [key, sanitizeSocialQuestion(child)]),
  );
}

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function normalizeAnswer(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function expectedAnswerGroups(value: unknown): string[][] {
  if (!isRecord(value)) return [];
  const keys = [
    'correct_answer', 'correctAnswer', 'correct_option', 'correctOption',
    'answer_key', 'answerKey', 'answer',
  ];
  for (const key of keys) {
    const candidate = value[key];
    if (Array.isArray(candidate)) {
      const answers = candidate.map(text).filter((entry): entry is string => entry !== null);
      if (answers.length) return answers.map((entry) => [entry]);
    }
    const answer = text(candidate);
    if (answer) {
      const values = /^[A-Z](?:[,\s]+[A-Z])*$/i.test(answer)
        ? answer.split(/[,\s]+/)
        : [answer];
      return values.map((entry) => [entry]);
    }
  }

  const options = Array.isArray(value.options) ? value.options : [];
  const correctIds = Array.isArray(value.correctAnswerOptions)
    ? value.correctAnswerOptions.map(text).filter((entry): entry is string => entry !== null)
    : [];
  const correctIndexes = options.flatMap((option, index) => {
    if (!isRecord(option)) return [];
    const id = text(option.id);
    return option.isCorrect === true || (id !== null && correctIds.includes(id)) ? [index] : [];
  });
  if (correctIds.length && correctIndexes.length === 0) {
    return correctIds.map((id) => [id]);
  }
  return correctIndexes.map((index) => {
    const option = options[index];
    const aliases = new Set([String.fromCharCode(65 + index)]);
    if (isRecord(option)) {
      for (const key of ['id', 'value', 'text', 'label']) {
        const alias = text(option[key]);
        if (alias) aliases.add(alias);
      }
    } else {
      const alias = text(option);
      if (alias) aliases.add(alias);
    }
    return [...aliases];
  });
}

function findExplanation(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const explanation = findExplanation(item);
      if (explanation) return explanation;
    }
    return null;
  }
  if (!isRecord(value)) return null;
  for (const [key, child] of Object.entries(value)) {
    if (/(?:explanation|solution|rationale)/i.test(key)) {
      const explanation = text(child);
      if (explanation) return explanation;
      const nested = findExplanation(child);
      if (nested) return nested;
    }
  }
  for (const child of Object.values(value)) {
    const explanation = findExplanation(child);
    if (explanation) return explanation;
  }
  return null;
}

export function getSocialQuestionReview(value: unknown) {
  const groups = expectedAnswerGroups(value);
  return {
    correctAnswer: groups.map((group) => group[0]).filter(Boolean).join(', ') || null,
    explanation: findExplanation(value),
  };
}

export function gradeSocialQuestion(value: unknown, answer: string, allowGrading: boolean) {
  const groups = allowGrading ? expectedAnswerGroups(value) : [];
  const submitted = answer.split(/[,\n|]+/).map(normalizeAnswer).filter(Boolean).sort();
  const expected = groups.map((group) => group.map(normalizeAnswer));
  const matches = groups.length > 0 && submitted.length === groups.length &&
    submitted.every((entry) => expected.some((group) => group.includes(entry))) &&
    expected.every((group) => group.some((entry) => submitted.includes(entry)));
  return {
    gradable: groups.length > 0,
    isCorrect: groups.length === 0 ? null : matches,
  };
}
