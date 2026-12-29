import { Text, type TextProps } from 'react-native';

import { formatQuestionMath } from '../utils/question-math';

interface QuestionTextProps extends TextProps {
  value: string;
}

export function QuestionText({ value, ...textProps }: QuestionTextProps) {
  return <Text {...textProps}>{formatQuestionMath(value)}</Text>;
}
