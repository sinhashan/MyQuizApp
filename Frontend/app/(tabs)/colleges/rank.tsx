import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { CustomButton } from '../../../src/components/Button';
import { ScreenWrapper } from '../../../src/components/ScreenWrapper';
import { usePredictCollegesMutation } from '../../../src/redux/api/contentApi';
import { colors, spacing, theme, typography } from '../../../src/theme';
import type {
  CollegePredictionCategory,
  CollegePredictionExam,
  CollegePredictionRequest,
  CollegePredictionSeatPool,
} from '../../../src/types/exam.types';

const categories: { id: CollegePredictionCategory; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'ews', label: 'EWS' },
  { id: 'obc', label: 'OBC-NCL' },
  { id: 'sc', label: 'SC' },
  { id: 'st', label: 'ST' },
  { id: 'general-pwd', label: 'General-PwD' },
  { id: 'ews-pwd', label: 'EWS-PwD' },
  { id: 'obc-pwd', label: 'OBC-NCL-PwD' },
  { id: 'sc-pwd', label: 'SC-PwD' },
  { id: 'st-pwd', label: 'ST-PwD' },
];

const states = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;

const examOptions: { id: CollegePredictionExam; title: string; caption: string }[] = [
  { id: 'jee-main', title: 'JEE Main', caption: 'NIT, IIIT, IIEST & GFTI' },
  { id: 'jee-advanced', title: 'JEE Advanced', caption: 'IITs' },
];

const seatPoolOptions: { id: CollegePredictionSeatPool; title: string }[] = [
  { id: 'Gender Neutral', title: 'Gender neutral' },
  { id: 'Female Only', title: 'Female only' },
  { id: 'all', title: 'Show both' },
];
const maxRankValue = 100_000_000;

function isReservedCategory(category: CollegePredictionCategory): boolean {
  return category !== 'general';
}

function isValidRank(value: number | null): value is number {
  return value !== null &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= maxRankValue;
}

function readErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error &&
      typeof error.message === 'string') {
    return error.message;
  }
  return 'Could not load predictions. Check your connection and try again.';
}

export default function PredictCollegeScreen() {
  const router = useRouter();
  const [category, setCategory] = useState<CollegePredictionCategory>('general');
  const [exam, setExam] = useState<CollegePredictionExam>('jee-main');
  const [airRank, setAirRank] = useState('');
  const [categoryRank, setCategoryRank] = useState('');
  const [seatPool, setSeatPool] = useState<CollegePredictionSeatPool>('Gender Neutral');
  const [stateOfEligibility, setStateOfEligibility] = useState<string | null>(null);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [isStatePickerOpen, setIsStatePickerOpen] = useState(false);
  const [expandedCollegeIds, setExpandedCollegeIds] = useState<Set<string>>(new Set());
  const [predictColleges, prediction] = usePredictCollegesMutation();
  const hasCategoryRank = isReservedCategory(category);

  useEffect(() => {
    setExpandedCollegeIds(new Set());
  }, [prediction.data]);

  useEffect(() => {
    prediction.reset();
    setExpandedCollegeIds(new Set());
  }, [category, exam, airRank, categoryRank, seatPool, stateOfEligibility]);

  const recommendations = prediction.data?.recommendations ?? [];

  const rankValues = useMemo(() => ({
    air: airRank && /^\d+$/.test(airRank) ? Number(airRank) : null,
    category: categoryRank && /^\d+$/.test(categoryRank) ? Number(categoryRank) : null,
  }), [airRank, categoryRank]);

  const validationMessage =
    !isValidRank(rankValues.air)
      ? 'Enter an AIR / CRL rank between 1 and 100,000,000.'
      : hasCategoryRank &&
          !isValidRank(rankValues.category)
        ? 'Enter a category rank between 1 and 100,000,000.'
        : null;

  const runPrediction = async () => {
    if (validationMessage || !isValidRank(rankValues.air)) return;

    const request: CollegePredictionRequest = {
      exam,
      category,
      airRank: rankValues.air,
      seatPool,
      ...(hasCategoryRank && rankValues.category !== null
        ? { categoryRank: rankValues.category }
        : {}),
      ...(exam === 'jee-main' && stateOfEligibility
        ? { stateOfEligibility }
        : {}),
    };

    prediction.reset();
    await predictColleges(request);
  };

  return (
    <ScreenWrapper style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back to college options"
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={21} color={colors.text} />
            </Pressable>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>YOUR COUNSELLING SHORTLIST</Text>
              <Text style={styles.title}>Predict College</Text>
              <Text style={styles.subtitle}>
                Compare your ranks with the latest available JoSAA cutoff data.
              </Text>
            </View>
          </View>

          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>1. Choose category</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isCategoryDropdownOpen }}
              accessibilityLabel={`Category: ${categories.find((option) => option.id === category)?.label}`}
              accessibilityHint="Shows category options below"
              onPress={() => setIsCategoryDropdownOpen((open) => !open)}
              style={[styles.selectButton, isCategoryDropdownOpen && styles.categorySelectOpen]}
            >
              <Text style={styles.selectButtonText}>
                {categories.find((option) => option.id === category)?.label ?? 'General'}
              </Text>
            </Pressable>
            {isCategoryDropdownOpen ? (
              <View style={styles.categoryDropdown}>
                {categories.map((option) => {
                  const selected = category === option.id;
                  return (
                    <Pressable
                      key={option.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setCategory(option.id);
                        setIsCategoryDropdownOpen(false);
                      }}
                      style={[
                        styles.categoryDropdownOption,
                        selected && styles.categoryDropdownOptionSelected,
                      ]}
                    >
                      <Text style={[
                        styles.categoryDropdownText,
                        selected && styles.categoryDropdownTextSelected,
                      ]}>
                        {option.label}
                      </Text>
                      {selected ? (
                        <Ionicons name="checkmark" size={18} color={colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>2. Select your exam</Text>
            <View style={styles.examOptions}>
              {examOptions.map((option) => {
                const selected = exam === option.id;
                return (
                  <Pressable
                    key={option.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setExam(option.id)}
                    style={[styles.examOption, selected && styles.optionSelected]}
                  >
                    <Text style={[styles.examTitle, selected && styles.optionTextSelected]}>
                      {option.title}
                    </Text>
                    <Text style={styles.examCaption}>{option.caption}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>3. Enter your rank</Text>
            <RankField
              label={exam === 'jee-main' ? 'JEE Main AIR / CRL rank' : 'JEE Advanced AIR / CRL rank'}
              value={airRank}
              onChangeText={setAirRank}
              placeholder="For example, 12500"
              accessibilityLabel="All India Rank or Common Rank List rank"
            />
            {hasCategoryRank ? (
              <>
                <RankField
                  label={category.endsWith('-pwd') ? 'PwD rank within your category' : 'Category rank'}
                  value={categoryRank}
                  onChangeText={setCategoryRank}
                  placeholder="Enter your rank in the selected category"
                  accessibilityLabel="Rank in your selected category"
                />
                <Text style={styles.helper}>
                  {category.endsWith('-pwd')
                    ? 'For PwD seats, JoSAA cutoffs use PwD ranks within the selected category.'
                    : 'Use the category-wise rank shown in your JEE / JoSAA record.'}
                </Text>
              </>
            ) : (
              <View style={styles.infoBox}>
                <Ionicons name="information-circle-outline" size={19} color={colors.primary} />
                <Text style={styles.infoText}>
                  For General, AIR / CRL is compared. Reserved categories use both: AIR / CRL for Open seats and category rank for reserved seats.
                </Text>
              </View>
            )}

            {exam === 'jee-main' ? (
              <>
                <Text style={styles.fieldLabel}>State of eligibility</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose state of eligibility"
                  accessibilityHint="Used to match Home State and Other State seats"
                  onPress={() => setIsStatePickerOpen(true)}
                  style={styles.selectButton}
                >
                  <Ionicons name="location-outline" size={19} color={colors.primary} />
                  <Text style={[
                    styles.selectButtonText,
                    !stateOfEligibility && styles.placeholderText,
                  ]}>
                    {stateOfEligibility ?? 'Optional — All India seats only'}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
                </Pressable>
                <Text style={styles.helper}>
                  Optional. Leave blank for All India seats. Open seats use AIR/CRL; reserved seats use your category rank. Selecting a state also checks eligible state quotas.
                </Text>
              </>
            ) : null}

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>4. Select seat pool</Text>
            <View style={styles.seatPoolOptions}>
              {seatPoolOptions.map((option) => {
                const selected = seatPool === option.id;
                return (
                  <Pressable
                    key={option.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setSeatPool(option.id)}
                    style={[styles.seatPoolOption, selected && styles.optionSelected]}
                  >
                    <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                      {option.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.helper}>
              Female-only seats apply only to eligible female candidates. “Show both” lists each pool separately.
            </Text>
            <Text style={styles.helper}>
              Only JoSAA rounds are used. CSAB special-round cutoffs are a separate process.
            </Text>

            {validationMessage ? (
              <Text accessibilityRole="alert" style={styles.validationMessage}>
                {validationMessage}
              </Text>
            ) : null}

            <CustomButton
              title="Find matching colleges"
              onPress={() => void runPrediction()}
              loading={prediction.isLoading}
              disabled={Boolean(validationMessage)}
              accessibilityHint="Compare the entered rank with JoSAA cutoff data"
              style={styles.submitButton}
            />
          </View>

          {prediction.isError ? (
            <View style={styles.errorCard}>
              <Ionicons name="cloud-offline-outline" size={23} color={colors.error} />
              <View style={styles.errorCopy}>
                <Text style={styles.errorTitle}>Couldn’t load college predictions</Text>
                <Text style={styles.errorText}>{readErrorMessage(prediction.error)}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Retry college prediction"
                onPress={() => void runPrediction()}
                style={styles.retryButton}
              >
                <Ionicons name="refresh" size={19} color={colors.primary} />
              </Pressable>
            </View>
          ) : null}

          {prediction.isLoading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingTitle}>Checking cutoff data</Text>
              <Text style={styles.helper}>Matching your category, rank, quota and seat pool.</Text>
            </View>
          ) : null}

          {prediction.data && !prediction.isLoading ? (
            <View style={styles.resultsSection}>
              <View style={styles.resultHeading}>
                <View style={styles.resultIcon}>
                  <Ionicons name="school-outline" size={21} color={colors.primary} />
                </View>
                <View style={styles.resultHeadingCopy}>
                  <Text style={styles.resultsTitle}>Colleges to explore</Text>
                  <Text style={styles.helper}>
                    {prediction.data.totalColleges} colleges · {prediction.data.totalPrograms} matching programs
                  </Text>
                </View>
              </View>

              <View style={styles.preferenceNotice}>
                <Ionicons name="swap-vertical-outline" size={19} color={colors.warningDark} />
                <Text style={styles.preferenceText}>
                  This is a draft college shortlist, not your final JoSAA choice order. JoSAA choices are college + program; review the branches and place every choice in your personal preference order.
                </Text>
              </View>

              {recommendations.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="search-outline" size={28} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>No matching programs found</Text>
                  <Text style={styles.helper}>
                    Try checking your ranks or selecting “Show both” seat pools. Without a state, only All India seats are included.
                  </Text>
                </View>
              ) : (
                recommendations.map((college, index) => {
                  const isExpanded = expandedCollegeIds.has(college.id);
                  return (
                    <View key={college.id} style={styles.recommendationCard}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: isExpanded }}
                        accessibilityLabel={`${isExpanded ? 'Hide' : 'Show'} results for ${college.name}`}
                        onPress={() => setExpandedCollegeIds((current) => {
                          const next = new Set(current);
                          if (next.has(college.id)) next.delete(college.id);
                          else next.add(college.id);
                          return next;
                        })}
                        style={styles.recommendationHeader}
                      >
                        <View style={styles.priorityBadge}>
                          <Text style={styles.priorityText}>{index + 1}</Text>
                        </View>
                        <View style={styles.collegeCopy}>
                          <View style={styles.collegeMeta}>
                            <Text style={styles.collegeType}>{college.type}</Text>
                            <Text style={styles.metaSeparator}>·</Text>
                            <Text style={styles.collegeState}>{college.state}</Text>
                          </View>
                          <Text style={styles.collegeName}>{college.name}</Text>
                          <Text style={styles.cutoffYear}>
                            Based on {college.cutoffYear} cutoff data
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: isExpanded }}
                        accessibilityLabel={`${isExpanded ? 'Hide' : 'Show'} ${college.programs.length} matching results at ${college.name}`}
                        onPress={() => setExpandedCollegeIds((current) => {
                          const next = new Set(current);
                          if (next.has(college.id)) next.delete(college.id);
                          else next.add(college.id);
                          return next;
                        })}
                        style={styles.programToggle}
                      >
                        <Text style={styles.programToggleText}>
                          {isExpanded ? 'Hide' : 'Show'} {college.programs.length} matching {college.programs.length === 1 ? 'result' : 'results'}
                        </Text>
                      </Pressable>

                      {isExpanded ? (
                        <View style={styles.programList}>
                          {college.programs.map((program, programIndex) => (
                            <View
                              key={`${program.branch}-${program.course}-${program.quota}-${program.seatPool}-${programIndex}`}
                              style={styles.programRow}
                            >
                              <View style={styles.programIcon}>
                                <Ionicons name="git-branch-outline" size={16} color={colors.primary} />
                              </View>
                              <View style={styles.programCopy}>
                                <Text style={styles.branchName}>{program.branch}</Text>
                                <View style={styles.programTags}>
                                  <Text style={styles.programTag}>{program.quota} quota</Text>
                                  <Text style={styles.programTag}>{program.seatPool}</Text>
                                </View>
                                {program.matchingCutoffs.map((match, matchIndex) => (
                                  <View
                                    key={`${match.seatCategory}-${match.cutoffYear}-${matchIndex}`}
                                    style={styles.cutoffCard}
                                  >
                                    <View style={styles.cutoffHeader}>
                                      <Text style={styles.cutoffCategory}>
                                        {match.seatCategory} · {match.rankType === 'CRL' ? 'CRL' : 'Category'} rank
                                      </Text>
                                      <Text style={styles.cutoffRound}>
                                        {match.round} · {match.cutoffYear}
                                      </Text>
                                    </View>
                                    <View style={styles.rankComparison}>
                                      <View style={styles.rankComparisonItem}>
                                        <Text style={styles.rankLabel}>Your rank</Text>
                                        <Text style={styles.rankNumber}>{match.comparedRank.toLocaleString()}</Text>
                                      </View>
                                      <View style={styles.rankComparisonDivider} />
                                      <View style={styles.rankComparisonItem}>
                                        <Text style={styles.rankLabel}>Closing rank</Text>
                                        <Text style={styles.rankNumber}>{match.closingRank.toLocaleString()}</Text>
                                      </View>
                                    </View>
                                  </View>
                                ))}
                              </View>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
              <Text style={styles.disclaimer}>
                Historical cutoffs are estimates, not admission guarantees. Seat availability and counselling rules can change each year. Verify details on the official JoSAA portal.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={isStatePickerOpen}
        animationType="slide"
        onRequestClose={() => setIsStatePickerOpen(false)}
      >
        <ScreenWrapper style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>State of eligibility</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close state selector"
              onPress={() => setIsStatePickerOpen(false)}
              style={styles.modalClose}
            >
              <Ionicons name="close" size={23} color={colors.text} />
            </Pressable>
          </View>
          <Text style={styles.helper}>
            Optional. Choose your JEE Main state of eligibility to include eligible state quotas.
          </Text>
          <ScrollView style={styles.stateList} showsVerticalScrollIndicator={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: stateOfEligibility === null }}
              onPress={() => {
                setStateOfEligibility(null);
                setIsStatePickerOpen(false);
              }}
              style={[styles.stateOption, stateOfEligibility === null && styles.stateOptionSelected]}
            >
              <Text style={[styles.stateOptionText, stateOfEligibility === null && styles.optionTextSelected]}>
                No state — All India seats only
              </Text>
              {stateOfEligibility === null ? (
                <Ionicons name="checkmark" size={19} color={colors.primary} />
              ) : null}
            </Pressable>
            {states.map((state) => {
              const selected = stateOfEligibility === state;
              return (
                <Pressable
                  key={state}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setStateOfEligibility(state);
                    setIsStatePickerOpen(false);
                  }}
                  style={[styles.stateOption, selected && styles.stateOptionSelected]}
                >
                  <Text style={[styles.stateOptionText, selected && styles.optionTextSelected]}>
                    {state}
                  </Text>
                  {selected ? <Ionicons name="checkmark" size={19} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </ScreenWrapper>
      </Modal>
    </ScreenWrapper>
  );
}

function RankField({
  label,
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel: string;
}) {
  return (
    <View style={styles.rankField}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={accessibilityLabel}
        keyboardType="number-pad"
        maxLength={9}
        onChangeText={(text) => onChangeText(text.replace(/\D/g, '').slice(0, 9))}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        returnKeyType="done"
        value={value}
        style={styles.rankInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  flex: { flex: 1 },
  content: { gap: spacing.md, paddingBottom: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginBottom: spacing.xs },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  headerCopy: { flex: 1, gap: 4, paddingTop: 1 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: colors.text, ...typography.h3 },
  subtitle: { color: colors.textSecondary, ...typography.caption, lineHeight: 19 },
  formCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  helper: { color: colors.textSecondary, ...typography.caption, lineHeight: 18 },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  optionText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  optionTextSelected: { color: colors.primary, fontWeight: '800' },
  divider: { height: 1, backgroundColor: colors.divider, marginVertical: spacing.xs },
  examOptions: { flexDirection: 'row', gap: spacing.sm },
  examOption: {
    flex: 1,
    minHeight: 66,
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  examTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  examCaption: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  rankField: { gap: 6 },
  fieldLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  rankInput: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: 14,
    backgroundColor: colors.white,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: theme.radius.md,
    backgroundColor: colors.primaryTint,
  },
  infoText: { flex: 1, color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  selectButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  categorySelectOpen: { borderColor: colors.primaryLight },
  selectButtonText: { flex: 1, color: colors.text, fontSize: 12, fontWeight: '600' },
  placeholderText: { color: colors.textMuted, fontWeight: '400' },
  categoryDropdown: {
    overflow: 'hidden',
    maxHeight: 300,
    marginTop: -spacing.xs / 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  categoryDropdownOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
  },
  categoryDropdownOptionSelected: { backgroundColor: colors.neutralSoft },
  categoryDropdownText: { color: colors.textSecondary, fontSize: 14 },
  categoryDropdownTextSelected: { color: colors.text, fontWeight: '800' },
  seatPoolOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  seatPoolOption: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.full,
    backgroundColor: colors.white,
  },
  validationMessage: { color: colors.error, fontSize: 12, fontWeight: '600' },
  submitButton: { marginTop: spacing.xs },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.errorBorder,
    borderRadius: theme.radius.md,
    backgroundColor: colors.errorSoft,
  },
  errorCopy: { flex: 1, gap: 4 },
  errorTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  errorText: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  retryButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  loadingCard: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  loadingTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  resultsSection: { gap: spacing.sm },
  resultHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  resultIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.primaryTint,
  },
  resultHeadingCopy: { flex: 1, gap: 3 },
  resultsTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  preferenceNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: theme.radius.md,
    backgroundColor: colors.warningSoft,
  },
  preferenceText: { flex: 1, color: colors.warningNote, fontSize: 11, lineHeight: 16 },
  emptyCard: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  recommendationCard: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  recommendationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
  },
  priorityBadge: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.primaryTint,
  },
  priorityText: { color: colors.primary, fontSize: 13, fontWeight: '900' },
  collegeCopy: { flex: 1, minWidth: 0, gap: 4 },
  collegeMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  collegeType: {
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: theme.radius.full,
    color: colors.primary,
    backgroundColor: colors.primaryTint,
    fontSize: 10,
    fontWeight: '900',
  },
  metaSeparator: { color: colors.textMuted, fontSize: 12, fontWeight: '800' },
  collegeState: { flexShrink: 1, color: colors.textMuted, fontSize: 11 },
  collegeName: { color: colors.text, fontSize: 14, fontWeight: '800', lineHeight: 20 },
  cutoffYear: { color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  programToggle: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  programToggleText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  programList: { gap: spacing.sm, padding: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider },
  programRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: colors.background,
  },
  programIcon: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: colors.primaryTint,
  },
  programCopy: { flex: 1, minWidth: 0, gap: 6 },
  branchName: { color: colors.text, fontSize: 13, fontWeight: '800', lineHeight: 18 },
  programTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  programTag: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radius.full,
    color: colors.textSecondary,
    backgroundColor: colors.neutralTint,
    fontSize: 10,
    fontWeight: '700',
  },
  cutoffCard: {
    gap: 8,
    padding: spacing.sm,
    borderRadius: 10,
    backgroundColor: colors.primaryTint,
  },
  cutoffHeader: { gap: 3 },
  cutoffCategory: { color: colors.primary, fontSize: 11, fontWeight: '800', lineHeight: 15 },
  cutoffRound: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  rankComparison: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rankComparisonItem: { flex: 1, minWidth: 0, gap: 2 },
  rankComparisonDivider: { width: 1, height: 28, backgroundColor: colors.border },
  rankLabel: { color: colors.textMuted, fontSize: 10, lineHeight: 13 },
  rankNumber: { color: colors.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  disclaimer: { paddingHorizontal: spacing.xs, color: colors.textMuted, fontSize: 10, lineHeight: 16 },
  modalScreen: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  modalTitle: { color: colors.text, fontSize: 19, fontWeight: '800' },
  modalClose: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: colors.white,
  },
  stateList: { flex: 1, marginTop: spacing.sm },
  stateOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  stateOptionSelected: { backgroundColor: colors.primaryTint },
  stateOptionText: { color: colors.text, fontSize: 13 },
});
