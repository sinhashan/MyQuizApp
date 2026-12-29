import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

interface ShimmerCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

interface ShimmerCardListProps {
  count?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function ShimmerCard({ children, style, accessibilityLabel }: ShimmerCardProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1300,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [progress]);

  const handleLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  };
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-width, width],
  });

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityLabel ? { busy: true } : undefined}
      onLayout={handleLayout}
      style={[styles.card, style]}
    >
      {children}
      <Animated.View
        pointerEvents="none"
        style={[styles.highlight, { transform: [{ translateX }, { skewX: '-18deg' }] }]}
      />
    </View>
  );
}

export function ShimmerCardList({
  count = 5,
  style,
  accessibilityLabel = 'Loading cards',
}: ShimmerCardListProps) {
  return (
    <View accessibilityLabel={accessibilityLabel} style={[styles.list, style]}>
      {Array.from({ length: count }, (_, index) => (
        <ShimmerCard key={`card-skeleton-${index}`} style={styles.listCard}>
          <SkeletonBlock style={styles.listIcon} />
          <View style={styles.listCopy}>
            <SkeletonBlock style={styles.listTitle} />
            <SkeletonBlock style={styles.listSubtitle} />
          </View>
        </ShimmerCard>
      ))}
    </View>
  );
}

export function SkeletonBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.block, style]} />;
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  highlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '42%',
    backgroundColor: 'rgba(255,255,255,0.62)',
  },
  block: {
    backgroundColor: '#E8EDF4',
    borderRadius: 8,
  },
  list: {
    gap: 12,
    paddingBottom: 24,
  },
  listCard: {
    width: '100%',
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  listIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
  },
  listCopy: {
    flex: 1,
    gap: 10,
  },
  listTitle: {
    width: '68%',
    height: 15,
  },
  listSubtitle: {
    width: '44%',
    height: 11,
  },
});