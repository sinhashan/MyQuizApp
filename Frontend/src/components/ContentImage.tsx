import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../theme';
import { FullscreenZoomImage } from './FullscreenZoomImage';

interface ContentImageProps {
  uri: string;
  label: string;
  aspectRatio?: number;
  maxHeight?: number;
  onRetry?: () => void;
  onPress?: () => void;
}

export function ContentImage({ uri, label, aspectRatio, maxHeight, onRetry, onPress }: ContentImageProps) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [naturalRatio, setNaturalRatio] = useState(1.5);
  const [expanded, setExpanded] = useState(false);
  const ratio = aspectRatio !== undefined && Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : naturalRatio;
  const frameMaxHeight = maxHeight !== undefined && Number.isFinite(maxHeight) && maxHeight > 0
    ? maxHeight
    : undefined;

  useEffect(() => {
    setFailed(false);
    setNaturalRatio(1.5);
    setExpanded(false);
  }, [uri]);

  return (
    <View style={[styles.frame, { aspectRatio: ratio }, frameMaxHeight ? { maxHeight: frameMaxHeight } : null]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`View ${label} full screen`} onPress={onPress ?? (() => setExpanded(true))}
        style={StyleSheet.absoluteFill}>
        <Image
          key={`${uri}:${attempt}`}
          source={{ uri }}
          resizeMode="contain"
          style={StyleSheet.absoluteFill}
          accessibilityLabel={label}
          onError={() => setFailed(true)}
          onLoad={({ nativeEvent }) => {
            setFailed(false);
            const { width, height } = nativeEvent.source;
            if (width > 0 && height > 0) setNaturalRatio(width / height);
          }}
        />
      </Pressable>
      {failed && (
        <View style={styles.error}>
          <Text style={styles.message}>Image could not be loaded.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry image"
            style={styles.retry}
            onPress={() => {
              setFailed(false);
              setAttempt((current) => current + 1);
              onRetry?.();
            }}
          >
            <Ionicons name="refresh-outline" size={22} color={colors.primary} />
          </Pressable>
        </View>
      )}
      {expanded ? <FullscreenZoomImage uri={uri} label={label} onClose={() => setExpanded(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%' },
  error: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.white,
  },
  message: { color: colors.textSecondary, textAlign: 'center' },
  retry: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});