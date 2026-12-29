import { useLocalSearchParams } from 'expo-router';

import { QuestionBrowser } from '../../../components/QuestionBrowser';

export function Notification3Screen() {
  const params = useLocalSearchParams<{ folder?: string; title?: string }>();
  const folder = Array.isArray(params.folder)
    ? params.folder[0]
    : params.folder;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const chapterName = folder?.split('/').at(-1);

  return (
    <QuestionBrowser
      key={folder}
      title={title ?? 'CBSE Questions'}
      source={folder && chapterName
        ? { kind: 'cbse', path: `${folder}/${chapterName}.json` }
        : undefined}
    />
  );
}
