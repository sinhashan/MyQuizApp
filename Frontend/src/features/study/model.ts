import type { StudyQuestionProgress } from '../backup/backupModel';

export interface StudyQuestion {
  id: string;
  number: string;
  section: string;
  path: string[];
  data: Record<string, unknown>;
}

export interface StudySection {
  id: string;
  title: string;
  depth: number;
  path: string[];
  context?: string;
  details: [string, string][];
  questions: StudyQuestion[];
  children: StudySection[];
}

const difficultyNames = new Set(['basic', 'intermediate', 'advanced']);
const renamedBookIds: Record<string, string> = {
  Physics_DC_Pandey: 'DC_Pandey_Book',
};

export function legacyStudyBookId(bookId: string): string | null {
  return renamedBookIds[bookId] ?? null;
}

export function buildStudySections(sections: Record<string, unknown>): StudySection[] {
  function makeSection(
    title: string,
    node: Record<string, unknown> | unknown[],
    path: string[],
  ): StudySection {
    const sectionPath = [...path, title];
    const questions: StudyQuestion[] = [];
    const children: StudySection[] = [];
    const details: [string, string][] = [];
    for (const [name, value] of Object.entries(node)) {
      if (name === 'context') continue;
      if (typeof value === 'string' || typeof value === 'number') {
        details.push([name, String(value)]);
        continue;
      }
      if (!value || typeof value !== 'object') continue;
      if (!Array.isArray(value) && 'question' in value && typeof value.question === 'string') {
        const data = value as Record<string, unknown>;
        const difficulty = sectionPath.find((part) =>
          difficultyNames.has(part.toLowerCase()) ||
          /^(basic|intermediate|advanced)\b/i.test(part));
        questions.push({
          id: [...sectionPath, name].join(' / '),
          number: name,
          section: difficulty ?? sectionPath[sectionPath.length - 1] ?? 'Questions',
          path: [...sectionPath, name],
          data,
        });
        continue;
      }
      children.push(makeSection(name, value as Record<string, unknown> | unknown[], sectionPath));
    }
    const context = !Array.isArray(node) && typeof node.context === 'string'
      ? node.context
      : undefined;
    return {
      id: sectionPath.join(' / '),
      title,
      depth: path.length,
      path: sectionPath,
      ...(context ? { context } : {}),
      details,
      questions,
      children,
    };
  }

  return Object.entries(sections)
    .filter((entry): entry is [string, Record<string, unknown> | unknown[]] =>
      typeof entry[1] === 'object' && entry[1] !== null)
    .map(([title, node]) => makeSection(title, node, []));
}

export function collectStudyQuestions(sections: Record<string, unknown>): StudyQuestion[] {
  const questions: StudyQuestion[] = [];
  function visit(node: StudySection) {
    questions.push(...node.questions);
    node.children.forEach(visit);
  }
  buildStudySections(sections).forEach(visit);
  return questions;
}

function readBraced(source: string, start: number) {
  if (source[start] !== '{') return null;
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return { value: source.slice(start + 1, index), end: index + 1 };
    }
  }
  return null;
}

function readParenthesized(source: string, start: number) {
  if (source[start] !== '(') return null;
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '(') depth += 1;
    if (source[index] === ')') {
      depth -= 1;
      if (depth === 0) return { value: source.slice(start + 1, index), end: index + 1 };
    }
  }
  return null;
}

const superscript: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵',
  '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻',
  '=': '⁼', '(': '⁽', ')': '⁾',
};
const subscript: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅',
  '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋',
  '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ',
  j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ',
  r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
};

function scriptText(value: string, mapping: Record<string, string>, fallback: string) {
  const chars = [...value];
  return chars.every((char) => mapping[char])
    ? chars.map((char) => mapping[char]).join('')
    : fallback;
}

function formatMath(source: string): string {
  let output = '';
  for (let index = 0; index < source.length;) {
    const rest = source.slice(index);
    const command = rest.startsWith('vec{') || rest.startsWith('hat{')
      ? rest.startsWith('vec{') ? 'vec' : 'hat'
      : null;
    if (command) {
      const group = readBraced(source, index + command.length);
      if (group) {
        output += `${formatMath(group.value)}${command === 'vec' ? '⃗' : '̂'}`;
        index = group.end;
        continue;
      }
    }
    if (rest.startsWith('int{')) {
      const lower = readBraced(source, index + 3);
      const upper = lower ? readBraced(source, lower.end) : null;
      const integrand = upper ? readBraced(source, upper.end) : null;
      if (lower && upper && integrand) {
        output += `∫${scriptText(lower.value, subscript, `₍${formatMath(lower.value)}₎`)}${scriptText(upper.value, superscript, `⁽${formatMath(upper.value)}⁾`)} ${formatMath(integrand.value)}`;
        index = integrand.end;
        continue;
      }
      if (lower) {
        output += `∫${formatMath(lower.value)}`;
        index = lower.end;
        continue;
      }
    }
    const negativeFraction = rest.startsWith('-frac{');
    if (negativeFraction || rest.startsWith('frac{')) {
      const commandStart = index + (negativeFraction ? 5 : 4);
      const numerator = readBraced(source, commandStart);
      const denominator = numerator ? readBraced(source, numerator.end) : null;
      if (numerator && denominator) {
        output += `${negativeFraction ? '−' : ''}(${formatMath(numerator.value)})⁄(${formatMath(denominator.value)})`;
        index = denominator.end;
        continue;
      }
    }
    if (rest.startsWith('sqrt{')) {
      const group = readBraced(source, index + 4);
      if (group) {
        output += `√(${formatMath(group.value)})`;
        index = group.end;
        continue;
      }
    }
    if (rest.startsWith('^(') || rest.startsWith('_(')) {
      const group = readParenthesized(source, index + 1);
      if (group) {
        const mapped = scriptText(
          group.value,
          rest[0] === '^' ? superscript : subscript,
          `${rest[0]}(${formatMath(group.value)})`,
        );
        output += mapped;
        index = group.end;
        continue;
      }
    }
    if (rest.startsWith('\\times') || rest.startsWith('times')) {
      output += '×';
      index += rest.startsWith('\\times') ? 6 : 5;
      continue;
    }
    if (rest.startsWith('\\pi')) {
      output += 'π';
      index += 3;
      continue;
    }
    if (rest.startsWith('pi') &&
        !/[A-Za-z0-9]/.test(source.slice(Math.max(index - 1, 0), index)) &&
        !/[A-Za-z0-9]/.test(source.slice(index + 2, index + 3))) {
      output += 'π';
      index += 2;
      continue;
    }
    output += source[index] === '*' ? '×' : source[index];
    index += 1;
  }
  return output;
}

export function formatStudyText(value: string) {
  return formatMath(value);
}

export function questionProgress(
  questions: StudyQuestion[],
  states: Record<string, StudyQuestionProgress>,
) {
  const solved = questions.reduce((count, question) =>
    count + (states[question.id]?.solved ? 1 : 0), 0);
  const correct = questions.reduce((count, question) =>
    count + (states[question.id]?.isCorrect === true ? 1 : 0), 0);
  const wrong = questions.reduce((count, question) =>
    count + (states[question.id]?.isCorrect === false ? 1 : 0), 0);
  return {
    solved,
    total: questions.length,
    correct,
    wrong,
    percent: questions.length ? Math.round((solved / questions.length) * 100) : 0,
    complete: questions.length > 0 && solved === questions.length,
  };
}

export function questionAnswerText(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Answer not available.';
  const answer = value as Record<string, unknown>;
  if (Array.isArray(answer.correct_options)) {
    return `Correct options: ${answer.correct_options.map(String).join(', ')}`;
  }
  if (typeof answer.correct_option === 'string') {
    return `Correct option: ${answer.correct_option}${answer.value === undefined ? '' : ` — ${String(answer.value)}`}`;
  }
  if (typeof answer.text === 'string') return answer.text;
  return Object.entries(answer).map(([key, item]) => `${key}. ${String(item)}`).join('\n');
}

export function getCorrectOptions(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const answer = value as Record<string, unknown>;
  if (Array.isArray(answer.correct_options)) return answer.correct_options.filter((item): item is string => typeof item === 'string');
  return typeof answer.correct_option === 'string' ? [answer.correct_option] : [];
}

