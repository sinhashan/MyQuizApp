import { useLocalSearchParams } from 'expo-router';

import { QuestionBrowser } from '../../../components/QuestionBrowser';
import { isExamId, isExamIndexMode } from '../../../types/exam.types';

export function Home4Screen() {
  const params = useLocalSearchParams<{
    exam?: string;
    mode?: string;
    path?: string;
    title?: string;
  }>();
  const exam = Array.isArray(params.exam) ? params.exam[0] : params.exam;
  const modeValue = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const path = Array.isArray(params.path) ? params.path[0] : params.path;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const examId = isExamId(exam) ? exam : undefined;
  const mode = isExamIndexMode(modeValue) ? modeValue : undefined;

  return (
    <QuestionBrowser
      key={`${examId}:${mode}:${path}`}
      title={title ?? 'Questions'}
      source={examId && mode && path
        ? { kind: 'exam', examId, mode, path }
        : undefined}
    />
  );
}
