import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../../src/components/ScreenWrapper';
import {
  getContentErrorMessage,
  useGetCollegeCutoffQuery,
  useGetCollegeIndexQuery,
} from '../../../src/redux/api/contentApi';
import { colors, spacing } from '../../../src/theme';
import type { CollegeCutoffRow } from '../../../src/types/exam.types';

interface DisplayRow {
  id: string;
  row: CollegeCutoffRow;
}

interface FilterSelectProps {
  label: string;
  value: string;
  options: string[];
  disabled?: boolean;
  onSelect: (value: string) => void;
}

function FilterSelect({
  label,
  value,
  options,
  disabled = false,
  onSelect,
}: FilterSelectProps) {
  const [visible, setVisible] = useState(false);

  return (
    <>
      <View style={styles.selectorGroup}>
        <Text style={styles.selectorLabel}>{label}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value || 'Select'}`}
          accessibilityState={{ disabled }}
          disabled={disabled || options.length === 0}
          onPress={() => setVisible(true)}
          style={({ pressed }) => [
            styles.selector,
            disabled && styles.selectorDisabled,
            pressed && !disabled && styles.selectorPressed,
          ]}
        >
          <Text numberOfLines={1} style={[styles.selectorValue, !value && styles.placeholder]}>
            {value || `Select ${label.toLowerCase()}`}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={() => setVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setVisible(false)}>
          <Pressable style={styles.optionsPanel} onPress={(event) => event.stopPropagation()}>
            <View style={styles.optionsHeader}>
              <Text style={styles.optionsTitle}>Choose {label.toLowerCase()}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close options"
                onPress={() => setVisible(false)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
            <ScrollView style={styles.optionsList} keyboardShouldPersistTaps="handled">
              {options.map((option) => {
                const selected = option === value;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      onSelect(option);
                      setVisible(false);
                    }}
                    style={[styles.option, selected && styles.optionSelected]}
                  >
                    <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
                      {option}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function displayRank(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  return typeof value === 'number' ? value.toLocaleString() : value;
}

export default function CollegeCutoffScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const collegeId = Array.isArray(id) ? id[0] : id;
  const { currentData: colleges } = useGetCollegeIndexQuery();
  const college = colleges?.find((item) => item.id === collegeId);
  const years = college?.cutoff_years ?? [];
  const [selectedYear, setSelectedYear] = useState('');
  const activeYear = years.includes(selectedYear) ? selectedYear : (years.at(-1) ?? '');
  const {
    currentData: cutoff,
    isLoading,
    error,
    refetch,
  } = useGetCollegeCutoffQuery(
    { id: collegeId ?? '', year: activeYear },
    { skip: !collegeId || !activeYear },
  );

  const categories = useMemo(
    () => [...new Set(cutoff?.data.map((group) => group.category) ?? [])],
    [cutoff],
  );
  const [selectedCategory, setSelectedCategory] = useState('');
  const category = categories.includes(selectedCategory)
    ? selectedCategory
    : categories.includes('General')
      ? 'General'
      : (categories[0] ?? '');
  const categoryGroups = useMemo(
    () => cutoff?.data.filter((group) => group.category === category) ?? [],
    [category, cutoff],
  );
  const seatPools = useMemo(
    () => [...new Set(categoryGroups.map((group) => group.seat_pool))],
    [categoryGroups],
  );
  const [selectedSeatPool, setSelectedSeatPool] = useState('');
  const seatPool = seatPools.includes(selectedSeatPool)
    ? selectedSeatPool
    : seatPools.includes('Gender Neutral')
      ? 'Gender Neutral'
      : (seatPools[0] ?? '');
  const poolGroups = categoryGroups.filter((group) => group.seat_pool === seatPool);
  const rounds = useMemo(
    () => [...new Set(poolGroups.flatMap((group) => group.rounds.map((item) => item.round)))],
    [poolGroups],
  );
  const [selectedRound, setSelectedRound] = useState('');
  const [appliedFilters, setAppliedFilters] = useState<{
    year: string;
    category: string;
    seatPool: string;
  } | null>(null);

  const rows = useMemo<DisplayRow[]>(() => {
    if (
      !appliedFilters ||
      appliedFilters.year !== activeYear ||
      appliedFilters.category !== category ||
      appliedFilters.seatPool !== seatPool ||
      !rounds.includes(selectedRound) ||
      !cutoff
    ) {
      return [];
    }

    const result: DisplayRow[] = [];
    for (const [groupIndex, group] of cutoff.data.entries()) {
      if (group.category !== category || group.seat_pool !== seatPool) continue;
      const selectedRoundData = group.rounds.find((item) => item.round === selectedRound);
      if (!selectedRoundData) continue;
      for (const [rowIndex, row] of selectedRoundData.rows.entries()) {
        result.push({
          id: `${group.category_code ?? groupIndex}-${group.seat_pool_code ?? groupIndex}-${selectedRound}-${row.branch}-${rowIndex}`,
          row,
        });
      }
    }
    return result;
  }, [activeYear, appliedFilters, category, cutoff, rounds, seatPool, selectedRound]);

  const resetAppliedFilters = () => setAppliedFilters(null);

  const handleYearSelect = (year: string) => {
    setSelectedYear(year);
    setSelectedCategory('');
    setSelectedSeatPool('');
    setSelectedRound('');
    resetAppliedFilters();
  };

  const handleCategorySelect = (value: string) => {
    setSelectedCategory(value);
    setSelectedSeatPool('');
    setSelectedRound('');
    resetAppliedFilters();
  };

  const handleSeatPoolSelect = (value: string) => {
    setSelectedSeatPool(value);
    setSelectedRound('');
    resetAppliedFilters();
  };

  const applyFilters = () => {
    if (activeYear && category && seatPool) {
      setSelectedRound(rounds.find((item) => item === 'Round 1') ?? rounds[0] ?? '');
      setAppliedFilters({ year: activeYear, category, seatPool });
    }
  };

  return (
    <ScreenWrapper style={styles.screen}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={21} color={colors.text} />
        </Pressable>
        <Text style={styles.topTitle}>College cutoffs</Text>
        <View style={styles.backButtonPlaceholder} />
      </View>

      {!college && !colleges ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.centerMessage}>Loading college details...</Text>
        </View>
      ) : !college ? (
        <View style={styles.centerState}>
          <Ionicons name="alert-circle-outline" size={30} color={colors.textSecondary} />
          <Text style={styles.centerMessage}>This college isn’t available.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <Text style={styles.backLink}>Back to colleges</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <FlatList
            data={rows}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              <View style={styles.listHeader}>
                <View style={styles.collegeCard}>
                  <View style={styles.collegeIcon}>
                    <Ionicons name="school" size={23} color={colors.primary} />
                  </View>
                  <View style={styles.collegeNameWrap}>
                    <View style={styles.collegeMeta}>
                      <Text style={styles.typePill}>{college.type}</Text>
                      {college.state ? (
                        <Text numberOfLines={1} style={styles.location}>{college.state}</Text>
                      ) : null}
                    </View>
                    <Text style={styles.collegeTitle}>{college.name}</Text>
                  </View>
                </View>

                <View style={styles.filtersCard}>
                  <Text style={styles.filtersTitle}>Choose cutoff details</Text>
                  <FilterSelect
                    label="Year"
                    value={activeYear}
                    options={years}
                    onSelect={handleYearSelect}
                  />
                  {cutoff ? (
                    <>
                      <FilterSelect
                        label="Category"
                        value={category}
                        options={categories}
                        onSelect={handleCategorySelect}
                      />
                      <FilterSelect
                        label="Seat pool"
                        value={seatPool}
                        options={seatPools}
                        disabled={!category}
                        onSelect={handleSeatPoolSelect}
                      />
                    </>
                  ) : isLoading ? (
                    <View style={styles.loadingInline}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.loadingLabel}>Loading cutoff options...</Text>
                    </View>
                  ) : error ? (
                    <View style={styles.inlineError}>
                      <Text style={styles.inlineErrorText}>
                        {getContentErrorMessage(error, 'Couldn’t load cutoff options.')}
                      </Text>
                      <Pressable accessibilityRole="button" onPress={() => void refetch()}>
                        <Text style={styles.retryLabel}>Retry</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    disabled={!cutoff || !category || !seatPool}
                    onPress={applyFilters}
                    style={({ pressed }) => [
                      styles.goButton,
                      (!cutoff || !category || !seatPool) && styles.goButtonDisabled,
                      pressed && styles.goButtonPressed,
                    ]}
                  >
                    <Text style={styles.goButtonLabel}>Show rounds</Text>
                    <Ionicons name="arrow-forward" size={17} color={colors.white} />
                  </Pressable>
                </View>

                {appliedFilters && cutoff ? (
                  <>
                    <View style={styles.roundSection}>
                      <Text style={styles.roundSectionTitle}>Select counselling round</Text>
                      <View style={styles.roundOptions}>
                        {rounds.map((item) => {
                          const isSelected = selectedRound === item;
                          return (
                            <Pressable
                              key={item}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isSelected }}
                              onPress={() => setSelectedRound(item)}
                              style={[styles.roundOption, isSelected && styles.roundOptionSelected]}
                            >
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.roundOptionLabel,
                                  isSelected && styles.roundOptionLabelSelected,
                                ]}
                              >
                                {item.replace(/^Counselling\s*/i, '').replace(/^Round\s*/i, 'Round ').trim()}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                    <View style={styles.resultsHeading}>
                      <View>
                        <Text style={styles.resultsTitle}>Branch cutoffs</Text>
                        <Text style={styles.resultsSubtitle}>
                          {appliedFilters.year} · {appliedFilters.category} · {appliedFilters.seatPool} · {selectedRound}
                        </Text>
                      </View>
                      <View style={styles.rowsBadge}>
                        <Text style={styles.rowsBadgeText}>{rows.length}</Text>
                      </View>
                    </View>
                    <View style={styles.tableHeader}>
                      <Text style={[styles.headerCell, styles.branchCell]}>Branch name</Text>
                      <Text style={[styles.headerCell, styles.rankCell]}>Opening</Text>
                      <Text style={[styles.headerCell, styles.rankCell]}>Closing</Text>
                    </View>
                  </>
                ) : null}
              </View>
            }
            renderItem={({ item, index }) => (
              <>
                {item.row.course &&
                (index === 0 || item.row.course !== rows[index - 1]?.row.course) ? (
                  <View style={styles.courseRow}>
                    <Text style={styles.courseTitle}>{item.row.course}</Text>
                  </View>
                ) : null}
                <View style={[styles.tableRow, index % 2 === 1 && styles.alternateRow]}>
                  <Text style={[styles.branchCell, styles.branchValue]}>{item.row.branch}</Text>
                  <Text style={[styles.rankCell, styles.rankValue]}>
                    {displayRank(item.row.opening_rank)}
                  </Text>
                  <Text style={[styles.rankCell, styles.rankValue, styles.closingValue]}>
                    {displayRank(item.row.closing_rank)}
                  </Text>
                </View>
              </>
            )}
            ListEmptyComponent={
              !appliedFilters ? (
                <View style={styles.emptyHintCard}>
                  <Ionicons name="options-outline" size={20} color={colors.primary} />
                  <Text style={styles.emptyHintText}>
                    Select Year, Category and Seat pool, then tap “Show rounds”.
                  </Text>
                </View>
              ) : isLoading ? (
                <View style={styles.centerState}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={styles.centerMessage}>Loading branch cutoffs...</Text>
                </View>
              ) : error ? (
                <View style={styles.centerState}>
                  <Ionicons name="cloud-offline-outline" size={28} color={colors.error} />
                  <Text style={styles.centerMessage}>
                    {getContentErrorMessage(error, 'Couldn’t load cutoff data.')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void refetch()}
                    style={styles.retryButton}
                  >
                    <Text style={styles.retryLabel}>Try again</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.centerState}>
                  <Ionicons name="search-outline" size={27} color={colors.textSecondary} />
                  <Text style={styles.centerMessage}>No branch cutoffs for this selection.</Text>
                </View>
              )
            }
          />
          {isLoading && cutoff ? (
            <View style={styles.refreshIndicator}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingLabel}>Loading selected year...</Text>
            </View>
          ) : null}
        </>
      )}
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: spacing.md, paddingTop: spacing.xs },
  topBar: {
    height: 47,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  backButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.white,
  },
  backButtonPlaceholder: { width: 38 },
  topTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  listContent: { paddingBottom: spacing.lg, gap: 0 },
  listHeader: { gap: spacing.md, paddingBottom: spacing.sm },
  collegeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    backgroundColor: colors.white,
  },
  collegeIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.primaryTint,
  },
  collegeNameWrap: { flex: 1, gap: 4 },
  collegeMeta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  typePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    overflow: 'hidden',
    backgroundColor: colors.primaryTint,
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
  },
  location: { color: colors.textSecondary, fontSize: 11 },
  collegeTitle: { color: colors.text, fontSize: 15, fontWeight: '800', lineHeight: 21 },
  filtersCard: {
    gap: 12,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  filtersTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  selectorGroup: { gap: 5 },
  selectorLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  selector: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.background,
  },
  selectorDisabled: { opacity: 0.55 },
  selectorPressed: { backgroundColor: colors.primaryTint },
  selectorValue: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '600' },
  placeholder: { color: colors.textMuted },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
  },
  optionsPanel: {
    maxHeight: '75%',
    overflow: 'hidden',
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  optionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  optionsTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  optionsList: { paddingHorizontal: spacing.sm },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  optionSelected: { backgroundColor: colors.primaryTint },
  optionLabel: { flex: 1, color: colors.text, fontSize: 13 },
  optionLabelSelected: { color: colors.primary, fontWeight: '700' },
  loadingInline: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  loadingLabel: { color: colors.textSecondary, fontSize: 11 },
  inlineError: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inlineErrorText: { flex: 1, color: colors.error, fontSize: 11 },
  goButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 2,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  goButtonDisabled: { opacity: 0.45 },
  goButtonPressed: { backgroundColor: colors.primaryDark },
  goButtonLabel: { color: colors.white, fontSize: 13, fontWeight: '800' },
  roundSection: { gap: 8, paddingTop: 2 },
  roundSectionTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  roundOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
  },
  roundOption: {
    minWidth: 78,
    minHeight: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.neutralSoft,
  },
  roundOptionSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  roundOptionLabel: { color: colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  roundOptionLabelSelected: { color: colors.white, fontWeight: '800' },
  resultsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 3,
  },
  resultsTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  resultsSubtitle: { marginTop: 3, color: colors.textSecondary, fontSize: 10 },
  rowsBadge: {
    minWidth: 34,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: colors.primaryTint,
  },
  rowsBadgeText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  tableHeader: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    paddingHorizontal: 10,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    backgroundColor: colors.primaryTint,
  },
  headerCell: { color: colors.primaryDark, fontSize: 10, fontWeight: '800' },
  branchCell: { flex: 1, paddingRight: 8 },
  rankCell: { width: 72, textAlign: 'right' },
  courseRow: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.neutralSoft,
  },
  courseTitle: { color: colors.text, fontSize: 11, fontWeight: '700', fontStyle: 'italic' },
  tableRow: {
    minHeight: 49,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  alternateRow: { backgroundColor: colors.background },
  branchValue: { color: colors.text, fontSize: 11, lineHeight: 16 },
  rankValue: { color: colors.text, fontSize: 11, fontVariant: ['tabular-nums'] },
  closingValue: { color: colors.primary, fontWeight: '800' },
  emptyHintCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: 14,
    backgroundColor: colors.primaryTint,
  },
  emptyHintText: { flex: 1, color: colors.primaryDark, fontSize: 11, lineHeight: 16 },
  centerState: {
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: spacing.lg,
  },
  centerMessage: { color: colors.text, fontSize: 13, textAlign: 'center' },
  backLink: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  retryButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: colors.primary,
  },
  retryLabel: { color: colors.white, fontSize: 11, fontWeight: '700' },
  refreshIndicator: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: colors.white,
    elevation: 3,
  },
});
