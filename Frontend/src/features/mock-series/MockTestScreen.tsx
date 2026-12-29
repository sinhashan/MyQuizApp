import { useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CustomButton } from '../../components/Button';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { colors, spacing, typography } from '../../theme';
import { useAppSelector } from '../../redux/hooks';
import { getContentErrorMessage } from '../../redux/api/contentApi';
import {
  useGetMockTestCalendarQuery, useLazyGetMockTestCompletionQuery,
} from '../../redux/api/mockTestsApi';
import {
  MOCK_TEST_CADENCE_COPY, MOCK_TEST_CADENCES, MOCK_TEST_EXAM_LABELS, MOCK_TEST_EXAMS,
  type MockTestCadence, type MockTestExam,
} from '../mock-tests/model';

function todayStamp() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('day')}-${part('month')}-${part('year')}`;
}

function dateParts(value: string) {
  const [day, month, year] = value.split('-').map(Number);
  return { day, month, year };
}

function prettyDate(value: string) {
  const { day, month, year } = dateParts(value);
  const monthName = new Intl.DateTimeFormat('en-GB', {
    month: 'long', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  return `${day} ${monthName} ${year}`;
}

function dayMonthStamp(value: string) {
  return value.slice(0, 5);
}

function dayMonthLabel(value: string) {
  const [day, month] = value.split('-').map(Number);
  const date = new Date(Date.UTC(2024, month - 1, day));
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })
    .format(date).toUpperCase();
}

function selectedDateStamp(dayMonth: string, year: string) {
  return `${dayMonth}-${year}`;
}

const wheelRowHeight = 42;

function WheelPicker({
  label,
  value,
  options,
  format,
  isAvailable,
  onChange,
  wide = false,
}: {
  label: string;
  value: string;
  options: string[];
  format: (option: string) => string;
  isAvailable: (option: string) => boolean;
  onChange: (option: string) => void;
  wide?: boolean;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const selectedIndex = options.indexOf(value);

  useEffect(() => {
    if (selectedIndex >= 0) {
      scroll.current?.scrollTo({ y: selectedIndex * wheelRowHeight, animated: false });
    }
  }, [options, selectedIndex]);

  function settle(offsetY: number) {
    const index = Math.max(0, Math.min(options.length - 1, Math.round(offsetY / wheelRowHeight)));
    const selected = options[index];
    if (selected && selected !== value) onChange(selected);
  }

  return (
    <View style={[styles.wheelColumn, wide && styles.wheelColumnWide]}>
      <Text style={styles.wheelLabel}>{label}</Text>
      <View
        style={styles.wheelViewport}
        onLayout={() => {
          if (selectedIndex >= 0) {
            scroll.current?.scrollTo({ y: selectedIndex * wheelRowHeight, animated: false });
          }
        }}
      >
        <View pointerEvents="none" style={styles.wheelSelectionPill} />
        <ScrollView
          ref={scroll}
          style={styles.wheelScroll}
          showsVerticalScrollIndicator={false}
          snapToInterval={wheelRowHeight}
          decelerationRate="fast"
          contentContainerStyle={styles.wheelItems}
          onMomentumScrollEnd={(event) => settle(event.nativeEvent.contentOffset.y)}
          onScrollEndDrag={(event) => settle(event.nativeEvent.contentOffset.y)}
        >
          {options.map((option) => {
            const selected = option === value;
            const available = isAvailable(option);
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  onChange(option);
                  const index = options.indexOf(option);
                  scroll.current?.scrollTo({ y: index * wheelRowHeight, animated: true });
                }}
                style={styles.wheelOption}
              >
                <Text style={[styles.wheelOptionText, selected && styles.wheelOptionTextSelected]}>
                  {format(option)}
                </Text>
                <View style={[styles.wheelAvailabilityDot, available && styles.wheelAvailabilityDotActive]} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

export default function MockTestScreen() {
  const params = useLocalSearchParams<{ exam?: string; cadence?: string; date?: string }>();
  const requestedExam = typeof params.exam === 'string' ? params.exam : undefined;
  const requestedCadence = typeof params.cadence === 'string' ? params.cadence : undefined;
  const requestedDate = typeof params.date === 'string' ? params.date : undefined;
  const validRequestedExam = MOCK_TEST_EXAMS.find((value) => value === requestedExam);
  const validRequestedCadence = MOCK_TEST_CADENCES.find((value) => value === requestedCadence);
  const validRequestedDate = requestedDate && /^\d{2}-\d{2}-\d{4}$/.test(requestedDate)
    ? (() => {
      const [day, month, year] = requestedDate.split('-').map(Number);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 &&
        parsed.getUTCDate() === day ? requestedDate : undefined;
    })()
    : undefined;
  const userId = useAppSelector((state) => state.auth.user?.id);
  const today = todayStamp();
  const { year: todayYear } = dateParts(today);
  const [exam, setExam] = useState<MockTestExam>(validRequestedExam ?? 'JEE_MAINS');
  const [examPickerOpen, setExamPickerOpen] = useState(false);
  const [cadence, setCadence] = useState<MockTestCadence | null>(validRequestedCadence ?? null);
  const [selectedDate, setSelectedDate] = useState(validRequestedDate ?? today);
  const [checkCompletion] = useLazyGetMockTestCompletionQuery();
  const [checkingCompletion, setCheckingCompletion] = useState(false);
  const completionCheckInProgress = useRef(false);
  useEffect(() => {
    if (validRequestedExam) setExam(validRequestedExam);
    if (validRequestedCadence) setCadence(validRequestedCadence);
    if (validRequestedDate) setSelectedDate(validRequestedDate);
  }, [validRequestedCadence, validRequestedDate, validRequestedExam]);
  const calendar = useGetMockTestCalendarQuery(
    { userId: userId ?? '', exam },
    { skip: !userId, refetchOnMountOrArgChange: true },
  );
  const availableDates = calendar.currentData?.cadences[cadence ?? 'DAILY'].dates ?? [];
  const selectedParts = dateParts(selectedDate);
  const selectedDayMonth = dayMonthStamp(selectedDate);
  const dateSet = new Set(availableDates);
  const hasTest = dateSet.has(selectedDate);
  const isToday = selectedDate === today;
  const dayMonthOptions = useMemo(() => {
    const options = new Set([dayMonthStamp(today), ...availableDates.map(dayMonthStamp)]);
    return [...options].sort((left, right) => {
      const [leftDay, leftMonth] = left.split('-').map(Number);
      const [rightDay, rightMonth] = right.split('-').map(Number);
      return leftMonth - rightMonth || leftDay - rightDay;
    });
  }, [availableDates, today]);
  const yearOptions = useMemo(() => [...new Set([
    String(todayYear),
    ...availableDates.map((date) => String(dateParts(date).year)),
  ])].sort((left, right) => Number(left) - Number(right)), [availableDates, todayYear]);

  function openCadence(value: MockTestCadence) {
    setCadence(value);
  }

  function chooseExam(value: MockTestExam) {
    setExam(value);
    setCadence(null);
    setExamPickerOpen(false);
  }

  function chooseDayMonth(value: string) {
    setSelectedDate(selectedDateStamp(value, String(selectedParts.year)));
  }

  function chooseYear(value: string) {
    setSelectedDate(selectedDateStamp(selectedDayMonth, value));
  }

  const canStart = hasTest;

  async function startSelectedTest() {
    if (!userId || !canStart || !cadence || completionCheckInProgress.current) return;
    completionCheckInProgress.current = true;
    setCheckingCompletion(true);
    try {
      const completion = await checkCompletion({
        userId,
        exam,
        cadence,
        date: selectedDate,
      }).unwrap();
      if (completion) {
        Alert.alert(
          'Mock test already completed',
          `You have already taken the ${MOCK_TEST_CADENCE_COPY[cadence].title.toLowerCase()} for ${prettyDate(selectedDate)}. You can review your answers and solutions from the dashboard.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Go to Dashboard to review',
              onPress: () => router.push({
                pathname: '/(tabs)/home/6',
                params: { openMockTestAttemptId: completion.attemptId },
              }),
            },
          ],
        );
        return;
      }
      router.push({
        pathname: '/(tabs)/home/mock-test-quiz',
        params: { exam, cadence, date: selectedDate },
      });
    } catch (error) {
      Alert.alert(
        'Could not check test status',
        getContentErrorMessage(error, 'Please check your connection and try again.'),
      );
    } finally {
      completionCheckInProgress.current = false;
      setCheckingCompletion(false);
    }
  }

  if (!userId) {
    return (
      <ScreenWrapper>
        <View style={styles.emptyState}>
          <Ionicons name="lock-closed-outline" size={30} color={colors.primary} />
          <Text style={styles.cardTitle}>Sign in to take a mock test</Text>
          <Text style={styles.muted}>Completion counts sync to your account; answers and solutions stay on this device.</Text>
          <CustomButton title="Back to Home" variant="ghost" onPress={() => router.navigate('/(tabs)/home')} />
        </View>
      </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={calendar.isFetching} onRefresh={() => { void calendar.refetch(); }} tintColor={colors.primary} />}
      >
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={cadence ? 'Back to mock test types' : 'Go back'}
            onPress={() => {
              if (cadence) {
                setCadence(null);
              } else if (router.canGoBack()) router.back();
              else router.navigate('/(tabs)/home');
            }}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.heading}>{cadence ? 'Choose a test date' : 'Mock tests'}</Text>
            <Text style={styles.muted}>
              {cadence ? 'Pick a date to check test availability' : 'Pick your exam, then take your next test'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open mock test history"
            onPress={() => router.push('/(tabs)/home/mock-test-history')}
            style={styles.historyButton}
          >
            <Ionicons name="time-outline" size={20} color={colors.primary} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Select exam. Current exam: ${MOCK_TEST_EXAM_LABELS[exam]}`}
          onPress={() => setExamPickerOpen(true)}
          style={({ pressed }) => [styles.examSelector, pressed && styles.pressed]}
        >
          <View style={styles.examSelectorIcon}>
            <Ionicons name="school-outline" size={20} color={colors.primary} />
          </View>
          <View style={styles.examCopy}>
            <Text style={styles.eyebrow}>YOUR EXAM</Text>
            <Text style={styles.examName}>{MOCK_TEST_EXAM_LABELS[exam]}</Text>
          </View>
          <Ionicons name="chevron-down" size={20} color={colors.textSecondary} />
        </Pressable>

        {!cadence ? (
          <View style={styles.cardList}>
            <View style={styles.sectionIntro}>
              <Text style={styles.sectionTitle}>Choose your pace</Text>
              <Text style={styles.muted}>Build confidence with a test that fits your study plan.</Text>
            </View>
            {MOCK_TEST_CADENCES.map((item) => {
              const info = MOCK_TEST_CADENCE_COPY[item];
              const count = calendar.currentData?.cadences[item].dates.length;
              const icon = item === 'DAILY' ? 'sunny-outline' : item === 'WEEKLY' ? 'calendar-outline' : 'calendar-number-outline';
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  onPress={() => openCadence(item)}
                  style={({ pressed }) => [styles.cadenceCard, pressed && styles.pressed]}
                >
                  <View style={[styles.cadenceIcon, item === 'WEEKLY' && styles.weeklyIcon, item === 'MONTHLY' && styles.monthlyIcon]}>
                    <Ionicons name={icon} size={22} color={colors.primary} />
                  </View>
                  <View style={styles.cardCopy}>
                    <Text style={styles.cardTitle}>{info.title}</Text>
                    <Text style={styles.cardDescription}>{info.description}</Text>
                    <Text style={styles.availability}>
                      {calendar.isFetching && !calendar.currentData
                        ? 'Checking available dates…'
                        : count
                          ? `${count} test date${count === 1 ? '' : 's'} available`
                          : 'Explore dates'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={21} color={colors.textSecondary} />
                </Pressable>
              );
            })}
            {calendar.error ? (
              <View style={styles.errorCard}>
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {getContentErrorMessage(calendar.error, 'Could not load available test dates.')}
                </Text>
                <CustomButton title="Retry" variant="secondary" onPress={() => { void calendar.refetch(); }} />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.calendarSection}>
            <View style={styles.sectionIntro}>
              <Text style={styles.sectionTitle}>{MOCK_TEST_CADENCE_COPY[cadence].title}</Text>
              <Text style={styles.muted}>{MOCK_TEST_CADENCE_COPY[cadence].description}</Text>
            </View>
            {calendar.isFetching && !calendar.currentData ? (
              <View style={styles.loadingCard}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.muted}>Checking the latest mock tests…</Text>
              </View>
            ) : null}
            <View style={styles.wheelCard}>
              <View style={styles.wheelRow}>
                <WheelPicker
                  label="DATE"
                  value={selectedDayMonth}
                  options={dayMonthOptions}
                  format={dayMonthLabel}
                  isAvailable={(value) => dateSet.has(selectedDateStamp(value, String(selectedParts.year)))}
                  onChange={chooseDayMonth}
                  wide
                />
                <View style={styles.wheelDivider} />
                <WheelPicker
                  label="YEAR"
                  value={String(selectedParts.year)}
                  options={yearOptions}
                  format={(value) => value}
                  isAvailable={(value) => dateSet.has(selectedDateStamp(selectedDayMonth, value))}
                  onChange={chooseYear}
                />
              </View>
              {availableDates.length ? (
                <View style={styles.wheelLegend}>
                  <View style={styles.wheelAvailabilityDotActive} />
                  <Text style={styles.small}>Dates with a dot have a mock test</Text>
                </View>
              ) : null}
            </View>
            {calendar.error ? (
              <View style={styles.errorCard}>
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {getContentErrorMessage(calendar.error, 'Could not load available test dates.')}
                </Text>
                <CustomButton title="Retry" variant="secondary" onPress={() => { void calendar.refetch(); }} />
              </View>
            ) : null}
            <View style={[styles.selectedTestCard, !hasTest && styles.selectedTestCardUnavailable]}>
              <View style={styles.selectedTestIcon}>
                <Ionicons
                  name={hasTest ? (isToday ? 'today-outline' : 'checkmark-circle-outline') : 'hourglass-outline'}
                  size={22}
                  color={hasTest ? colors.primary : colors.textSecondary}
                />
              </View>
              <View style={styles.cardCopy}>
                <Text style={styles.selectedTestTitle}>
                  {isToday ? "Today's Mock Test" : 'Mock Test'}
                </Text>
                <Text style={styles.selectedTestDate}>{prettyDate(selectedDate)}</Text>
              </View>
              <View style={[styles.availabilityBadge, hasTest && styles.availabilityBadgeActive]}>
                <Text style={[styles.availabilityBadgeText, hasTest && styles.availabilityBadgeTextActive]}>
                  {hasTest ? 'AVAILABLE' : 'NO TEST'}
                </Text>
              </View>
            </View>
            {!hasTest ? (
              <View style={styles.noTestCard}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="sparkles-outline" size={24} color={colors.primary} />
                </View>
                <View style={styles.cardCopy}>
                  <Text style={styles.cardTitle}>No mock test for this date</Text>
                  <Text style={styles.noTestDescription}>
                    Choose a date marked with a dot, or use today to practise questions and revise a subject.
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.navigate('/(tabs)/home')}
                  style={styles.practiceLink}
                >
                  <Text style={styles.practiceLinkText}>Explore practice</Text>
                  <Ionicons name="arrow-forward" size={16} color={colors.primary} />
                </Pressable>
              </View>
            ) : null}
            <CustomButton
              title="Start Test"
              onPress={() => { void startSelectedTest(); }}
              disabled={!canStart}
              loading={checkingCompletion}
            />
          </View>
        )}
      </ScrollView>

      <Modal
        visible={examPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setExamPickerOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setExamPickerOpen(false)}>
          <Pressable style={styles.modalCard} onPress={(event) => event.stopPropagation()}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeadingCopy}>
                <Text style={styles.modalTitle}>Select your exam</Text>
                <Text style={styles.muted}>Choose the exam you are preparing for.</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close exam selection" onPress={() => setExamPickerOpen(false)}>
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </Pressable>
            </View>
            {MOCK_TEST_EXAMS.map((option) => {
              const selected = option === exam;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => chooseExam(option)}
                  style={[styles.examOption, selected && styles.examOptionSelected]}
                >
                  <Text style={[styles.examOptionText, selected && styles.examOptionTextSelected]}>
                    {MOCK_TEST_EXAM_LABELS[option]}
                  </Text>
                  {selected ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg, paddingBottom: spacing.xl, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerCopy: { flex: 1, gap: 2 },
  heading: { ...typography.h2, color: colors.text },
  muted: { ...typography.caption, color: colors.textSecondary, lineHeight: 18 },
  small: { ...typography.caption, color: colors.textSecondary, fontSize: 11 },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  historyButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  examSelector: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 76, padding: spacing.md, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  examSelectorIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.background },
  examCopy: { flex: 1, gap: 3 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1, color: colors.textSecondary },
  examName: { fontSize: 17, lineHeight: 22, fontWeight: '800', color: colors.text },
  sectionIntro: { gap: 4, marginBottom: spacing.xs },
  sectionTitle: { fontSize: 20, lineHeight: 25, fontWeight: '800', color: colors.text },
  cardList: { gap: spacing.md },
  cadenceCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 112, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  cadenceIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: '#FFF7E8' },
  weeklyIcon: { backgroundColor: '#EEF4FF' },
  monthlyIcon: { backgroundColor: '#F3EEFF' },
  cardCopy: { flex: 1, gap: 5 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  cardDescription: { ...typography.caption, color: colors.textSecondary, lineHeight: 17 },
  availability: { fontSize: 11, fontWeight: '700', color: colors.primary, marginTop: 2 },
  pressed: { opacity: 0.75 },
  calendarSection: { gap: spacing.xl },
  wheelCard: { gap: spacing.sm, padding: spacing.sm, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  wheelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  wheelColumn: { flex: 1, alignItems: 'center', gap: 6 },
  wheelColumnWide: { flex: 1.3 },
  wheelLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1.2, color: colors.textSecondary },
  wheelViewport: { position: 'relative', width: '100%', height: wheelRowHeight * 3, overflow: 'hidden', borderRadius: 22, backgroundColor: '#F8FAFC' },
  wheelSelectionPill: {
    position: 'absolute',
    zIndex: 0,
    top: wheelRowHeight,
    left: 8,
    right: 8,
    height: wheelRowHeight,
    borderWidth: 1,
    borderColor: colors.primaryTint,
    borderRadius: 22,
    backgroundColor: colors.primaryTint,
  },
  wheelScroll: { position: 'relative', zIndex: 1 },
  wheelItems: { paddingVertical: wheelRowHeight },
  wheelOption: { height: wheelRowHeight, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  wheelOptionText: { minWidth: 54, textAlign: 'center', fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  wheelOptionTextSelected: { fontSize: 17, fontWeight: '900', color: colors.primary },
  wheelAvailabilityDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  wheelAvailabilityDotActive: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.success },
  wheelDivider: { width: 1, height: 100, backgroundColor: colors.border },
  wheelLegend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectedTestCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 16, borderWidth: 1, borderColor: colors.primaryTint, backgroundColor: colors.background },
  selectedTestCardUnavailable: { borderColor: colors.border, backgroundColor: colors.white },
  selectedTestIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.white },
  selectedTestTitle: { fontSize: 14, lineHeight: 18, fontWeight: '800', color: colors.text },
  selectedTestDate: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textSecondary },
  availabilityBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 99, backgroundColor: colors.background },
  availabilityBadgeActive: { backgroundColor: colors.primaryTint },
  availabilityBadgeText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.6, color: colors.textSecondary },
  availabilityBadgeTextActive: { color: colors.primary },
  noTestCard: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, padding: spacing.md, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  noTestDescription: { ...typography.caption, color: colors.textSecondary, lineHeight: 19 },
  practiceLink: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, borderRadius: 12, backgroundColor: colors.primaryTint },
  practiceLinkText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  loadingCard: { minHeight: 76, justifyContent: 'center', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: 18, backgroundColor: colors.white },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  emptyIcon: { width: 54, height: 54, justifyContent: 'center', alignItems: 'center', borderRadius: 18, backgroundColor: colors.background },
  errorCard: { alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: 14, backgroundColor: colors.white },
  errorText: { ...typography.caption, color: colors.error, textAlign: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.overlay },
  modalCard: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: spacing.lg, borderRadius: 22, backgroundColor: colors.white, gap: spacing.sm },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginBottom: spacing.sm },
  modalHeadingCopy: { flex: 1, gap: 4 },
  modalTitle: { ...typography.h2, fontSize: 20, color: colors.text },
  examOption: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, borderRadius: 13, borderWidth: 1, borderColor: colors.border },
  examOptionSelected: { backgroundColor: colors.background, borderColor: colors.primary },
  examOptionText: { ...typography.body, color: colors.text },
  examOptionTextSelected: { color: colors.primary, fontWeight: '800' },
});
