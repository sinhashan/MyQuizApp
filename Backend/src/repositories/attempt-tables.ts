export type AttemptType = 'test' | 'practice';

export function attemptTableForType(type: AttemptType): 'PY_exam_test' | 'practice_attempts' {
  return type === 'test' ? 'PY_exam_test' : 'practice_attempts';
}

export const allAttemptRowsSql = 'SELECT * FROM PY_exam_test UNION ALL SELECT * FROM practice_attempts';
