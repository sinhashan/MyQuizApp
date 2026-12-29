import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ContentImage } from '../../../components/ContentImage';
import { FullscreenZoomImage } from '../../../components/FullscreenZoomImage';
import { ShimmerCard, SkeletonBlock } from '../../../components/Skeleton';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import {
  contentQueryOptions,
  getContentErrorMessage,
  useGetFormulaTopicQuery,
} from '../../../redux/api/contentApi';
import { colors, spacing } from '../../../theme';
import { useState } from 'react';

export function Formula3Screen() {
  const router = useRouter();
  const [selectedImage, setSelectedImage] = useState<{ uri: string; label: string } | null>(null);
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{ path?: string; title?: string }>();
  const path = Array.isArray(params.path) ? params.path[0] : params.path;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const {
    currentData: topic,
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetFormulaTopicQuery(path || skipToken, { ...contentQueryOptions, skip: !isFocused });
  const loading = !topic && (isLoading || isFetching);
  const error = !path
    ? 'Formula topic is missing. Go back and choose a topic.'
    : !topic && queryError
      ? getContentErrorMessage(queryError, 'Could not load formula cards.')
      : null;
  const images = topic ? [...topic.images].sort((first, second) => first.position - second.position) : [];

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.back()}
            hitSlop={10}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </Pressable>
          <Text numberOfLines={2} style={styles.title}>
            {topic?.topic_title ?? title ?? 'Formula Cards'}
          </Text>
        </View>

        {loading ? (
          <View style={styles.skeletonList} accessibilityLabel="Loading formula cards">
            {Array.from({ length: 3 }, (_, index) => (
              <ShimmerCard key={`formula-skeleton-${index}`} style={styles.skeletonImageCard}>
                <SkeletonBlock style={styles.skeletonImageTitle} />
                <SkeletonBlock style={styles.skeletonImage} />
              </ShimmerCard>
            ))}
          </View>
        ) : error ? (
          <View style={styles.state}>
            <Text style={styles.error}>{error}</Text>
            {path && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void refetch()}
                style={styles.retry}
              >
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <FlatList
            data={images}
            keyExtractor={(item) => item.id}
            initialNumToRender={2}
            windowSize={3}
            refreshing={isFetching && !loading}
            onRefresh={() => void refetch()}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.imageCard}>
                <Text style={styles.imageTitle}>{item.title}</Text>
                <ContentImage
                  key={item.image_url}
                  uri={item.image_url}
                  label={item.title}
                  aspectRatio={item.width && item.height ? item.width / item.height : undefined}
                  onRetry={() => void refetch()}
                  onPress={() => setSelectedImage({ uri: item.image_url, label: item.title })}
                />
              </View>
            )}
            ListEmptyComponent={
              <Text style={styles.empty}>No formula images are available.</Text>
            }
          />
        )}
      </View>
      {selectedImage ? (
        <FullscreenZoomImage uri={selectedImage.uri} label={selectedImage.label} onClose={() => setSelectedImage(null)} />
      ) : null}
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: spacing.lg,
    paddingTop: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  title: {
    flex: 1,
    fontSize: 19,
    fontWeight: '700',
    color: colors.text,
  },
  list: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  imageCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  skeletonList: { flex: 1, gap: spacing.md, paddingBottom: spacing.xl },
  skeletonImageCard: { padding: spacing.md, gap: spacing.sm },
  skeletonImageTitle: { width: '48%', height: 15 },
  skeletonImage: { width: '100%', height: 220, borderRadius: 12 },
  imageTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  error: {
    color: colors.error,
    textAlign: 'center',
  },
  retry: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  retryText: {
    fontWeight: '600',
    color: colors.white,
  },
  empty: {
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
