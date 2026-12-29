const symbols: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  theta: 'θ',
  lambda: 'λ',
  mu: 'μ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  phi: 'φ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Omega: 'Ω',
  times: '×',
  cdot: '·',
  div: '÷',
  pm: '±',
  mp: '∓',
  neq: '≠',
  ne: '≠',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  approx: '≈',
  infty: '∞',
  rightarrow: '→',
  leftarrow: '←',
  leftrightarrow: '↔',
  Rightarrow: '⇒',
  implies: '⇒',
  int: '∫',
  sum: '∑',
  prod: '∏',
  partial: '∂',
  nabla: '∇',
  degree: '°',
  circ: '°',
  ell: 'ℓ',
};

const superscript: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ',
  g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ',
  m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ',
  t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ',
};

const subscript: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ',
  l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ',
  s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
};

type ParsedText = { value: string; next: number };

function parseSequence(source: string, start: number, stopAtBrace = false): ParsedText {
  let value = '';
  let index = start;

  while (index < source.length) {
    const character = source[index];
    if (character === '}' && stopAtBrace) return { value, next: index + 1 };
    if (character === '{') {
      const group = parseSequence(source, index + 1, true);
      value += group.value;
      index = group.next;
      continue;
    }
    if (character === '^' || character === '_') {
      const argument = readArgument(source, index + 1);
      const table = character === '^' ? superscript : subscript;
      const converted = [...argument.value].map((part) => table[part]).join('');
      value += converted || `${character}(${argument.value})`;
      index = argument.next;
      continue;
    }
    if (character === '\\') {
      const commandStart = index + 1;
      if (commandStart >= source.length) {
        value += character;
        index++;
        continue;
      }
      if (!/[A-Za-z]/.test(source[commandStart])) {
        const escaped = source[commandStart];
        const spaces: Record<string, string> = { ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ' };
        value += spaces[escaped] ?? escaped;
        index = commandStart + 1;
        continue;
      }

      let commandEnd = commandStart + 1;
      while (commandEnd < source.length && /[A-Za-z]/.test(source[commandEnd])) commandEnd++;
      const command = source.slice(commandStart, commandEnd);
      if (command === 'frac' || command === 'dfrac' || command === 'tfrac') {
        const numerator = readArgument(source, commandEnd);
        const denominator = readArgument(source, numerator.next);
        value += `${numerator.value}⁄${denominator.value}`;
        index = denominator.next;
        continue;
      }
      if (command === 'sqrt') {
        const root = readArgument(source, commandEnd);
        value += `√${root.value}`;
        index = root.next;
        continue;
      }
      if (['mathrm', 'mathbf', 'mathit', 'text', 'textrm', 'operatorname', 'ce', 'boldsymbol'].includes(command)) {
        const argument = readArgument(source, commandEnd);
        value += argument.value;
        index = argument.next;
        continue;
      }
      if (command === 'left' || command === 'right' || command === 'displaystyle' ||
          command === 'textstyle' || command === 'limits' || command === 'quad' ||
          command === 'qquad') {
        value += command === 'quad' ? ' ' : command === 'qquad' ? '  ' : '';
        index = commandEnd;
        continue;
      }
      if (command === 'sin' || command === 'cos' || command === 'tan' ||
          command === 'cot' || command === 'log' || command === 'ln' ||
          command === 'lim' || command === 'max' || command === 'min') {
        value += command;
        index = commandEnd;
        continue;
      }
      value += symbols[command] ?? command;
      index = commandEnd;
      continue;
    }
    if (character !== '$') value += character;
    index++;
  }

  return { value, next: index };
}

function readArgument(source: string, start: number): ParsedText {
  let index = start;
  while (index < source.length && /\s/.test(source[index])) index++;
  if (source[index] === '{') return parseSequence(source, index + 1, true);
  if (index >= source.length) return { value: '', next: index };
  if (source[index] === '\\') return parseSequence(source, index, false);
  return { value: source[index], next: index + 1 };
}

export function formatQuestionMath(text: string): string {
  if (!text.includes('$') && !/\\[A-Za-z]/.test(text)) return text;
  const normalized = text.replace(/\\\\(?=[A-Za-z])/g, '\\');
  return parseSequence(normalized, 0).value
    .replace(/([₀-₉₊₋₌₍₎⁰-⁹⁺⁻⁼⁽⁾])\s+(?=[A-Za-z[(])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}
