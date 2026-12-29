import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../../src/components/ScreenWrapper';
import { useGetCollegeIndexQuery } from '../../../src/redux/api/contentApi';
import { colors, spacing, theme, typography } from '../../../src/theme';
import type { CollegeIndexEntry } from '../../../src/types/exam.types';

const collegeTypes = ['IIT', 'NIT', 'IIIT', 'IIEST', 'GFTI'] as const;
type CollegeTypeFilter = (typeof collegeTypes)[number];

export default function CollegeCutoffScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<CollegeTypeFilter | null>(null);
  const { currentData: colleges, isLoading, error, refetch } = useGetCollegeIndexQuery();

  const filteredColleges = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (colleges ?? []).filter((college) => {
      const matchesType = typeFilter === null || college.type === typeFilter;
      const matchesSearch =
        !query ||
        college.name.toLowerCase().includes(query) ||
        college.short_name?.toLowerCase().includes(query) ||
        college.state?.toLowerCase().includes(query);
      return matchesType && matchesSearch;
    });
  }, [colleges, search, typeFilter]);

  const openCollege = (college: CollegeIndexEntry) => {
    router.push({
      pathname: '/(tabs)/colleges/[id]',
      params: { id: college.id },
    });
  };

  return (
    <ScreenWrapper style={styles.screen}>
      <FlatList
        data={filteredColleges}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.topRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Go back to college options"
                onPress={() => router.back()}
                style={styles.backButton}
              >
                <Ionicons name="arrow-back" size={21} color={colors.text} />
              </Pressable>
              <View style={styles.heroText}>
                <Text numberOfLines={1} style={styles.heroTitle}>Find your college</Text>
                <Text numberOfLines={1} style={styles.heroSubtitle}>Compare colleges and explore cutoffs</Text>
              </View>
            </View>

            <View style={styles.searchBox}>
              <Ionicons name="search" size={20} color={colors.textMuted} />
              <TextInput
                accessibilityLabel="Search colleges by name or state"
                placeholder="Search college or state"
                placeholderTextColor={colors.textMuted}
                value={search}
                onChangeText={setSearch}
                returnKeyType="search"
                style={styles.searchInput}
              />
              {search.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setSearch('')}
                  hitSlop={8}
                >
                  <Ionicons name="close-circle" size={19} color={colors.textMuted} />
                </Pressable>
              )}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
            >
              {collegeTypes.map((type) => {
                const isSelected = typeFilter === type;
                return (
                  <Pressable
                    key={type}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setTypeFilter(isSelected ? null : type)}
                    style={[styles.filterChip, isSelected && styles.filterChipSelected]}
                  >
                    <Text style={[styles.filterLabel, isSelected && styles.filterLabelSelected]}>
                      {type}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${item.name} cutoffs`}
            onPress={() => openCollege(item)}
            style={({ pressed }) => [styles.collegeCard, pressed && styles.pressed]}
          >
            <View style={styles.collegeTop}>
              <View style={styles.collegeIcon}>
                <Ionicons name="business-outline" size={22} color={colors.primary} />
              </View>
              <View style={styles.collegeIntro}>
                <View style={styles.collegeMeta}>
                  <Text style={styles.typePill}>{item.type}</Text>
                  {item.state ? (
                    <Text numberOfLines={1} style={styles.location}>
                      {item.state}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.collegeName}>{item.name}</Text>
                {item.short_name ? (
                  <Text style={styles.shortName}>{item.short_name}</Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </View>
            <View style={styles.cardFooter}>
              <View style={styles.cardFact}>
                <Ionicons name="people-outline" size={15} color={colors.textSecondary} />
                <Text style={styles.cardFactText}>
                  {item.total_seats ? `${item.total_seats.toLocaleString()} seats` : 'Seat details'}
                </Text>
              </View>
              <View style={styles.cardFact}>
                <Ionicons name="calendar-outline" size={15} color={colors.textSecondary} />
                <Text style={styles.cardFactText}>
                  {item.cutoff_years.at(-1) ?? 'Cutoffs'} cutoff
                </Text>
              </View>
              <Text style={styles.viewCutoffs}>View cutoffs</Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.stateCard}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.stateTitle}>Finding colleges...</Text>
              <Text style={styles.stateMessage}>Loading the latest list from the server.</Text>
            </View>
          ) : error ? (
            <View style={styles.stateCard}>
              <View style={styles.stateIcon}>
                <Ionicons name="cloud-offline-outline" size={25} color={colors.error} />
              </View>
              <Text style={styles.stateTitle}>Couldn’t load colleges</Text>
              <Text style={styles.stateMessage}>
                Check your connection and try again.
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
            <View style={styles.stateCard}>
              <View style={styles.stateIcon}>
                <Ionicons name="search-outline" size={25} color={colors.textSecondary} />
              </View>
              <Text style={styles.stateTitle}>No colleges found</Text>
              <Text style={styles.stateMessage}>
                Try another name, state, or college group.
              </Text>
            </View>
          )
        }
      />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: spacing.md, paddingTop: 4 },
  listContent: { paddingBottom: spacing.lg, gap: spacing.sm },
  header: { gap: spacing.sm, paddingBottom: spacing.xs },
  topRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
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
  heroText: { flex: 1, minWidth: 0, gap: 2 },
  heroTitle: { color: colors.text, fontSize: 15, lineHeight: 18, fontWeight: '800' },
  heroSubtitle: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  searchBox: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    backgroundColor: colors.white,
  },
  searchInput: { flex: 1, paddingVertical: 0, color: colors.text, fontSize: 14 },
  filters: { gap: 8, paddingRight: spacing.sm },
  filterChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 30,
    backgroundColor: colors.white,
  },
  filterChipSelected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  filterLabel: { color: colors.textSecondary, ...typography.label },
  filterLabelSelected: { color: colors.primary },
  collegeCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.white,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 8,
    elevation: 1,
  },
  collegeTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  collegeIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.primaryTint,
  },
  collegeIntro: { flex: 1, gap: 4 },
  collegeMeta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  typePill: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: colors.primaryTint,
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
  },
  location: { flexShrink: 1, color: colors.textSecondary, fontSize: 11 },
  collegeName: { color: colors.text, ...typography.bodyBold },
  shortName: { color: colors.textSecondary, fontSize: 11 },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  cardFact: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardFactText: { color: colors.textSecondary, fontSize: 10 },
  viewCutoffs: { marginLeft: 'auto', color: colors.primary, fontSize: 10, fontWeight: '700' },
  pressed: { opacity: 0.75 },
  stateCard: {
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  stateIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.neutralSoft,
  },
  stateTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  stateMessage: { color: colors.textSecondary, fontSize: 12, textAlign: 'center' },
  retryButton: {
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  retryLabel: { color: colors.white, fontSize: 12, fontWeight: '700' },
});
