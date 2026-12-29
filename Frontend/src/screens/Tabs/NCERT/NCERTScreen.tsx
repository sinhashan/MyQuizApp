import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, BackHandler, FlatList, Pressable, StyleSheet, Text,
  useWindowDimensions, View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { CustomButton } from '../../../components/Button';
import { FilterChip } from '../../../components/FilterChip';
import { CustomInput } from '../../../components/Input';
import { ScreenHeader } from '../../../components/ScreenHeader';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { StatePanel } from '../../../components/StatePanel';
import { StudyReader } from '../../../components/StudyReader';
import {
  contentApi, getContentErrorMessage, useGetNcertIndexQuery, useGetNcertQuestionQuery,
} from '../../../redux/api/contentApi';
import { useAppDispatch } from '../../../redux/hooks';
import { appConstants } from '../../../constants/appConstants';
import type { NcertBook, NcertChapter, QuestionPage } from '../../../types/exam.types';
import { colors, getSubjectTheme, spacing, theme, typography } from '../../../theme';
import { createReaderDocument, getNcertQuestion, type ReaderEvent } from '../../../utils/ncert-reader';

const classFilters = ['All', 'XI', 'XII'] as const;
type ClassFilter = (typeof classFilters)[number];

export function NCERTScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { width, fontScale } = useWindowDimensions();
  const catalogQuery = useGetNcertIndexQuery();
  const [book, setBook] = useState<NcertBook | null>(null);
  const [chapter, setChapter] = useState<NcertChapter | null>(null);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<ClassFilter>('All');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [answerVisible, setAnswerVisible] = useState(false);
  const [fontSize, setFontSize] = useState(() => Math.max(16, Math.min(22, Math.round(fontScale * 16))));
  const [readerNotice, setReaderNotice] = useState<string | null>(null);
  const pageQuery = useGetNcertQuestionQuery(
    { bookId: book?.id ?? '', path: chapter?.file ?? '', page },
    { skip: !book || !chapter },
  );
  const sourceKey = `${book?.id ?? ''}:${chapter?.file ?? ''}`;
  const [retainedPage, setRetainedPage] = useState<{
    sourceKey: string;
    data: QuestionPage;
  } | null>(null);
  useEffect(() => {
    if (pageQuery.currentData) setRetainedPage({ sourceKey, data: pageQuery.currentData });
  }, [pageQuery.currentData, sourceKey]);
  const pageData = pageQuery.currentData ??
    (retainedPage?.sourceKey === sourceKey ? retainedPage.data : undefined);
  const books = catalogQuery.currentData ?? [];
  const currentPage = pageData?.page ?? page;
  const total = pageData?.total ?? chapter?.questionCount ?? 0;
  const currentQuestion = pageData?.questions[0];
  const question = useMemo(() => {
    if (!currentQuestion) return null;
    const content = getNcertQuestion(currentQuestion);
    return { ...content, number: content.number || String(currentPage) };
  }, [currentPage, currentQuestion]);
  const html = useMemo(() => question
    ? createReaderDocument(question, appConstants.apiUrl, colors) : '', [question]);
  const readerState = useMemo(() => ({
    selected, submitted, answerVisible, fontSize,
  }), [selected, submitted, answerVisible, fontSize]);
  const readerKey = `${book?.id}:${chapter?.file}:${currentPage}`;

  useEffect(() => {
    setSelected([]);
    setSubmitted(false);
    setAnswerVisible(false);
    setReaderNotice(null);
  }, [readerKey]);

  useEffect(() => {
    if (book && chapter && pageQuery.currentData && pageQuery.currentData.page < pageQuery.currentData.total) {
      dispatch(contentApi.util.prefetch('getNcertQuestion', {
        bookId: book.id, path: chapter.file, page: pageQuery.currentData.page + 1,
      }, { ifOlderThan: 120 }));
    }
  }, [dispatch, book, chapter, pageQuery.currentData]);

  const goBack = useCallback(() => {
    setSearch('');
    if (chapter) { setChapter(null); setPage(1); }
    else if (book) setBook(null);
    else router.back();
  }, [chapter, book, router]);

  useFocusEffect(useCallback(() => {
    if (!book) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { goBack(); return true; });
    return () => listener.remove();
  }, [book, goBack]));

  function handleReaderEvent(event: ReaderEvent) {
    if (event.type === 'error') setReaderNotice(event.message);
    else if (event.type === 'answer') setAnswerVisible(event.visible);
    else if (event.type === 'option' && !submitted && question?.options.some((option) => option.id === event.id)) {
      setSelected((previous) => previous.includes(event.id)
        ? previous.filter((id) => id !== event.id)
        : question.multiple ? [...previous, event.id] : [event.id]);
    }
  }

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredBooks = books.filter((item) =>
    (classFilter === 'All' || item.classLevel === classFilter) &&
    `${item.title} ${item.subject} ${item.classLevel}`.toLocaleLowerCase().includes(normalizedSearch));
  const filteredChapters = book?.chapters.filter((item) =>
    item.title.toLocaleLowerCase().includes(normalizedSearch)) ?? [];
  const columns = fontScale > 1.3 || width < 380 ? 1 : width >= 1000 ? 4 : 2;
  const pageError = pageQuery.error
    ? getContentErrorMessage(pageQuery.error, 'This NCERT chapter could not be loaded.') : null;
  const catalogError = catalogQuery.error
    ? getContentErrorMessage(catalogQuery.error, 'NCERT books could not be loaded.') : null;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader
          eyebrow="NCERT EXEMPLAR"
          title={chapter?.title ?? book?.title ?? 'Your study library'}
          onBack={goBack}
        />

        {chapter ? (
          <View style={styles.readerWrap}>
            <View style={styles.readerMeta}>
              <Text style={styles.readerBook}>{book?.title}</Text>
              <Text style={styles.readerCount}>{total ? `${currentPage} / ${total}` : 'Loading'}</Text>
            </View>
            {total > 0 ? (
              <View
                accessibilityRole="progressbar"
                accessibilityLabel="Chapter progress"
                accessibilityValue={{ min: 0, max: total, now: Math.min(currentPage, total) }}
                style={styles.progressTrack}
              >
                <View style={[styles.progressFill, { width: `${Math.min(100, currentPage / total * 100)}%` }]} />
              </View>
            ) : null}
            {!pageQuery.currentData && pageQuery.isFetching ? (
              <View accessibilityLiveRegion="polite" style={styles.loadingNotice}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.toolHint}>Loading next question…</Text>
              </View>
            ) : null}
            <View style={styles.readerTools}>
              <Text style={styles.toolHint}>{question?.multiple ? 'Select all correct answers' : 'Read, practise, understand'}</Text>
              <View style={styles.fontControls}>
                <Pressable
                  accessibilityRole="button" accessibilityLabel="Decrease reading text size"
                  accessibilityState={{ disabled: fontSize <= 14 }} disabled={fontSize <= 14}
                  onPress={() => setFontSize((size) => Math.max(14, size - 2))}
                  style={[styles.fontButton, fontSize <= 14 && styles.disabled]}
                ><Text style={styles.fontLabel}>A-</Text></Pressable>
                <Pressable
                  accessibilityRole="button" accessibilityLabel="Increase reading text size"
                  accessibilityState={{ disabled: fontSize >= 22 }} disabled={fontSize >= 22}
                  onPress={() => setFontSize((size) => Math.min(22, size + 2))}
                  style={[styles.fontButton, fontSize >= 22 && styles.disabled]}
                ><Text style={styles.fontLabel}>A+</Text></Pressable>
              </View>
            </View>
            {readerNotice || (pageError && currentQuestion) ? (
              <Text accessibilityRole="alert" style={styles.notice}>{readerNotice ?? pageError}</Text>
            ) : null}
            {!currentQuestion && (pageQuery.isLoading || pageQuery.isFetching) ? (
              <StatePanel state="loading" message="Opening your question..." />
            ) : !currentQuestion && pageError ? (
              <StatePanel state="error" message={pageError} onRetry={() => void pageQuery.refetch()} />
            ) : !question ? (
              <StatePanel state="empty" message="No questions are available in this chapter yet." />
            ) : (
              <>
                <View style={styles.questionCard}>
                  <StudyReader key={readerKey} html={html} state={readerState} onEvent={handleReaderEvent} />
                </View>
                <View style={styles.readerFooter}>
                  {question.options.length ? (
                    <CustomButton
                      title={submitted ? 'Answer checked' : 'Check answer'}
                      disabled={submitted || selected.length === 0}
                      onPress={() => { setSubmitted(true); setAnswerVisible(true); }}
                    />
                  ) : null}
                  <View style={styles.pageControls}>
                    <Pressable
                      accessibilityRole="button" accessibilityLabel="Previous question"
                      accessibilityState={{ disabled: currentPage <= 1 || pageQuery.isFetching }} disabled={currentPage <= 1 || pageQuery.isFetching}
                      onPress={() => setPage(Math.max(1, currentPage - 1))}
                      style={({ pressed }) => [styles.pageButton, (currentPage <= 1 || pageQuery.isFetching) && styles.disabled, pressed && styles.pressed]}
                    >
                      <Ionicons name="arrow-back" size={18} color={colors.text} />
                      <Text style={styles.pageButtonText}>Previous</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button" accessibilityLabel="Next question"
                      accessibilityState={{ disabled: currentPage >= total || pageQuery.isFetching }} disabled={currentPage >= total || pageQuery.isFetching}
                      onPress={() => setPage(Math.min(total, currentPage + 1))}
                      style={({ pressed }) => [styles.pageButton, (currentPage >= total || pageQuery.isFetching) && styles.disabled, pressed && styles.pressed]}
                    >
                      <Text style={styles.pageButtonText}>Next</Text>
                      <Ionicons name="arrow-forward" size={18} color={colors.text} />
                    </Pressable>
                  </View>
                </View>
              </>
            )}
          </View>
        ) : !books.length && (catalogQuery.isLoading || catalogQuery.isFetching) ? (
          <StatePanel state="loading" message="Loading your study library..." />
        ) : !books.length && catalogError ? (
          <StatePanel state="error" message={catalogError} onRetry={() => void catalogQuery.refetch()} />
        ) : (
          <>
            {catalogError ? <Text accessibilityRole="alert" style={styles.notice}>{catalogError}</Text> : null}
            <CustomInput
              accessibilityLabel={book ? 'Search chapters' : 'Search NCERT books'}
              placeholder={book ? 'Search a chapter...' : 'Search a subject or class...'}
              value={search} onChangeText={setSearch}
              autoCorrect={false} returnKeyType="search"
              containerStyle={styles.search}
            />
            {book ? (
              <FlatList
                data={filteredChapters} keyExtractor={(item) => item.file}
                keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.list}
                ListHeaderComponent={(
                  <View style={styles.listHeading}>
                    <Text style={styles.sectionTitle}>Choose a chapter</Text>
                    <Text style={styles.subtitle}>{book.chapterCount} chapters / {book.questionCount.toLocaleString()} questions</Text>
                  </View>
                )}
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}, ${item.questionCount} questions${item.questionCount ? '' : ', not collected'}`}
                    accessibilityState={{ disabled: item.questionCount === 0 }}
                    disabled={item.questionCount === 0}
                    onPress={() => { setPage(1); setChapter(item); setSearch(''); }}
                    style={({ pressed }) => [styles.chapterCard, pressed && styles.pressed]}
                  >
                    <View style={styles.chapterOrder}>
                      <Text style={styles.chapterOrderText}>{String(book.chapters.indexOf(item) + 1).padStart(2, '0')}</Text>
                    </View>
                    <View style={styles.chapterCopy}>
                      <Text style={styles.chapterTitle}>{item.title}</Text>
                      <Text style={styles.subtitle}>{item.questionCount
                        ? `${item.questionCount.toLocaleString()} questions` : 'Content not collected yet'}</Text>
                    </View>
                    <Ionicons name={item.questionCount ? 'chevron-forward' : 'lock-closed-outline'} size={18} color={colors.textSecondary} />
                  </Pressable>
                )}
                ListEmptyComponent={<StatePanel state="empty" message="No matching chapters. Try a different search." />}
              />
            ) : (
              <>
                <View style={styles.filters}>
                  {classFilters.map((filter) => (
                    <FilterChip
                      key={filter}
                      label={filter === 'All' ? 'All classes' : `Class ${filter}`}
                      selected={classFilter === filter}
                      onPress={() => setClassFilter(filter)}
                    />
                  ))}
                </View>
                <FlatList
                  key={columns} numColumns={columns}
                  data={filteredBooks} keyExtractor={(item) => item.id}
                  columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
                  keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                  refreshing={catalogQuery.isFetching && !catalogQuery.isLoading}
                  onRefresh={() => void catalogQuery.refetch()}
                  contentContainerStyle={styles.list}
                  ListHeaderComponent={(
                    <View style={styles.hero}>
                      <Text style={styles.heroEyebrow}>A LITTLE PRACTICE, EVERY DAY</Text>
                      <Text accessibilityRole="header" style={styles.heroTitle}>Build understanding.<Text style={styles.heroAccent}> One chapter at a time.</Text></Text>
                      <Text style={styles.heroSubtitle}>{books.length} books / {[...new Set(books.map((item) => item.subject))].length} subjects / Classes XI & XII</Text>
                    </View>
                  )}
                  renderItem={({ item }) => {
                    const subject = getSubjectTheme(item.subject.toUpperCase());
                    return (
                      <Pressable
                        accessibilityRole="button" accessibilityLabel={`${item.subject}, Class ${item.classLevel}, ${item.chapterCount} chapters`}
                        onPress={() => { setBook(item); setSearch(''); }}
                        style={({ pressed }) => [styles.bookCard, pressed && styles.pressed]}
                      >
                        <View style={[styles.subjectIcon, { backgroundColor: subject.tint }]}>
                          <Ionicons name={subject.icon} size={26} color={subject.color} />
                        </View>
                        <Text style={styles.bookSubject}>{item.subject}</Text>
                        <Text style={styles.bookClass}>Class {item.classLevel}</Text>
                        <View style={styles.bookFooter}>
                          <Text style={styles.subtitle}>{item.chapterCount} chapters</Text>
                          <Ionicons name="arrow-forward" size={18} color={subject.color} />
                        </View>
                      </Pressable>
                    );
                  }}
                  ListEmptyComponent={<StatePanel state="empty" message={books.length ? 'No matching books. Try another search or class.' : 'No NCERT books are available yet.'} />}
                />
              </>
            )}
          </>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.md },
  search: { marginBottom: 0 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  list: { gap: spacing.md, paddingBottom: spacing.lg },
  gridRow: { gap: spacing.md },
  hero: { gap: spacing.sm, padding: spacing.lg, borderRadius: theme.radius.lg, backgroundColor: colors.primaryTint, borderWidth: 1, borderColor: colors.border },
  heroEyebrow: { color: colors.primary, fontSize: 10, fontWeight: '700', letterSpacing: .7 },
  heroTitle: { ...typography.h2, color: colors.text, maxWidth: 620 },
  heroAccent: { color: colors.primary },
  heroSubtitle: { ...typography.caption, color: colors.textSecondary },
  bookCard: { flex: 1, minHeight: 192, gap: spacing.sm, padding: spacing.lg, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  subjectIcon: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center', borderRadius: theme.radius.md, marginBottom: spacing.xs },
  bookSubject: { ...typography.title, color: colors.text },
  bookClass: { ...typography.label, color: colors.textSecondary },
  bookFooter: { marginTop: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  listHeading: { gap: spacing.xs, marginBottom: spacing.sm },
  sectionTitle: { ...typography.title, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  chapterCard: { minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chapterOrder: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center', borderRadius: theme.radius.md, backgroundColor: colors.primaryTint },
  chapterOrderText: { ...typography.label, fontWeight: '700', color: colors.primary },
  chapterCopy: { flex: 1, gap: spacing.xs },
  chapterTitle: { ...typography.bodyBold, color: colors.text },
  readerWrap: { flex: 1, gap: spacing.sm },
  readerMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  readerBook: { ...typography.caption, color: colors.textSecondary },
  readerCount: { ...typography.caption, fontWeight: '700', color: colors.primary, fontVariant: ['tabular-nums'] },
  loadingNotice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  progressTrack: { height: 4, borderRadius: theme.radius.full, backgroundColor: colors.border, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: theme.radius.full },
  readerTools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  toolHint: { flex: 1, ...typography.caption, color: colors.textSecondary },
  fontControls: { flexDirection: 'row', gap: spacing.xs },
  fontButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: theme.radius.md, backgroundColor: colors.surface },
  fontLabel: { ...typography.label, color: colors.text, fontWeight: '600' },
  questionCard: { flex: 1, minHeight: 120, overflow: 'hidden', borderRadius: theme.radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  readerFooter: { gap: spacing.sm },
  pageControls: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  pageButton: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: theme.radius.md, backgroundColor: colors.surface },
  pageButtonText: { ...typography.label, color: colors.text, fontWeight: '600' },
  notice: { ...typography.caption, color: colors.error, paddingHorizontal: spacing.xs },
  stateText: { ...typography.body, color: colors.textSecondary, textAlign: 'center', maxWidth: 360 },
  disabled: { opacity: .45 },
  pressed: { opacity: .8 },
});
