import type { QuestionRecord } from '../types/exam.types';
import { isNumericalQuestionType, isValidNumericalAnswer } from './numerical-answer';
import type { NumericalAnswerMode } from './numerical-answer';
import { assignOptionImages } from './option-images';

function isRecord(value: unknown): value is QuestionRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function displayText(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value.trim()) {
    return value
      .replace(/\r\n?/g, '\n')
      .replace(/<\s*(br|\/p|\/div|\/li)\s*\/?>/gi, '\n')
      .replace(/<\s*li\b[^>]*>/gi, '\n• ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/\n(?=[₀-₉⁰-⁹₊₋⁺⁻])/g, '')
      .replace(/\s*\n+\s*/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }
  if (Array.isArray(value)) {
    const parts = value.map(displayText).filter((part): part is string => !!part);
    return parts.length ? parts.join(', ') : undefined;
  }
  return undefined;
}

export function getImageUrls(...values: unknown[]): string[] {
  const urls = new Set<string>();
  function visit(value: unknown) {
    if (typeof value === 'string' && /^https:\/\//i.test(value)) {
      urls.add(value);
    } else if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (isRecord(value)) {
      Object.values(value).forEach(visit);
    }
  }
  values.forEach(visit);
  return [...urls];
}

export function getQuestionContent(question: QuestionRecord) {
  const solution = isRecord(question.marksSolution) ? question.marksSolution : {};
  const rawOptions = Array.isArray(question.options) ? question.options : [];
  const optionGroups = Array.isArray(question.option_image_groups)
    ? question.option_image_groups
    : [];
  const flatOptionImages = Array.isArray(question.options_images)
    ? question.options_images.flatMap((image) => getImageUrls(image))
    : getImageUrls(question.options_images);
  const correctIds = new Set(
    (Array.isArray(question.correctAnswerOptions)
      ? question.correctAnswerOptions
      : Array.isArray(question.correct_options)
        ? question.correct_options
        : [])
      .filter((value): value is string => typeof value === 'string')
  );
  const imageData = isRecord(question.images) ? question.images : {};
  const questionImages = getImageUrls(
      question.question_images,
      question.questionImage,
      question.questionImages,
      imageData.question,
  );
  const solutionImages = getImageUrls(
      solution.image,
      solution.images,
      question.explanation_images,
      question.answer_images,
      question.answerImage,
      question.answerImages,
      imageData.explanation,
  );
  const answer = displayText(question.correct_answer) ??
    displayText(question.correctAnswer) ??
    displayText(question.answer);
  const letterAnswer = displayText(question.correct_answer);
  const hasCorrectOptions = correctIds.size > 0 || rawOptions.some(
    (option) => isRecord(option) && option.isCorrect === true,
  );
  const correctLabels = new Set(
    !hasCorrectOptions && letterAnswer && /^[A-Z](?:[,\s]+[A-Z])*$/i.test(letterAnswer.trim())
      ? letterAnswer.trim().toUpperCase().split(/[,\s]+/)
      : [],
  );
  const imagesByOption = assignOptionImages(
    rawOptions.map((option, index) => {
      const record = isRecord(option) ? option : {};
      return getImageUrls(record.image, record.images, record.image_url, optionGroups[index]);
    }),
    flatOptionImages,
  );
  const options = rawOptions.map((option, index) => {
    const record = isRecord(option) ? option : {};
    const label = String.fromCharCode(65 + index);
    const images = imagesByOption[index];
    const text = displayText(isRecord(option) ? record.text : option);
    return {
      label,
      text: text?.toLowerCase() === 'image option' && images.length > 0 ? undefined : text,
      images,
      isCorrect: record.isCorrect === true || correctIds.has(String(record.id ?? '')) || correctLabels.has(label),
    };
  });
  const groupedImages = new Set(options.flatMap((option) => option.images));
  const rawType = question.questionType ?? question.question_type ?? question.type;
  const typeRecord = isRecord(rawType) ? rawType : undefined;
  const type = displayText(typeRecord?.label) ?? displayText(typeRecord?.key) ?? displayText(rawType);
  const answerMode: NumericalAnswerMode = isNumericalQuestionType(type) ||
    (typeRecord && (isNumericalQuestionType(displayText(typeRecord.key)) ||
      isNumericalQuestionType(displayText(typeRecord.label)))) ||
    (!options.length && answer !== undefined && isValidNumericalAnswer(answer))
    ? 'numeric'
    : 'text';

  return {
    prompt: displayText(question.question) ?? displayText(question.text),
    exam: displayText(question.paper) ?? displayText(question.exam) ?? displayText(question.year),
    topic: displayText(question.topic_title) ?? displayText(question._comedkTopic),
    type,
    answerMode,
    options,
    answer: answer ?? (options.some((option) => option.isCorrect)
      ? options.filter((option) => option.isCorrect).map((option) => option.label).join(', ')
      : undefined),
    questionImages,
    optionImages: getImageUrls(question.options_images).filter((url) => !groupedImages.has(url)),
    solution: displayText(solution.text) ?? displayText(question.explanation),
    solutionImages,
  };
}