import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type NativeTouchEvent,
} from 'react-native';
import { colors } from '../theme';

interface FullscreenZoomImageProps {
  uri: string;
  label: string;
  onClose: () => void;
}

interface ZoomGesture {
  mode: 'idle' | 'pan' | 'pinch';
  initialDistance: number;
  initialScale: number;
  startX: number;
  startY: number;
  startTranslateX: number;
  startTranslateY: number;
}

function distance(first: NativeTouchEvent, second: NativeTouchEvent) {
  return Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY);
}

export function FullscreenZoomImage({ uri, label, onClose }: FullscreenZoomImageProps) {
  const [scale] = useState(() => new Animated.Value(1));
  const [translateX] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(0));
  const scaleValue = useRef(1);
  const translateValue = useRef({ x: 0, y: 0 });
  const gesture = useRef<ZoomGesture>({
    mode: 'idle',
    initialDistance: 0,
    initialScale: 1,
    startX: 0,
    startY: 0,
    startTranslateX: 0,
    startTranslateY: 0,
  });

  function startTouch(event: { nativeEvent: { touches: readonly NativeTouchEvent[] } }) {
    const touches = event.nativeEvent.touches;
    if (touches.length >= 2) {
      gesture.current = {
        ...gesture.current,
        mode: 'pinch',
        initialDistance: distance(touches[0], touches[1]),
        initialScale: scaleValue.current,
      };
    } else if (touches.length === 1 && scaleValue.current > 1) {
      gesture.current = {
        ...gesture.current,
        mode: 'pan',
        startX: touches[0].pageX,
        startY: touches[0].pageY,
        startTranslateX: translateValue.current.x,
        startTranslateY: translateValue.current.y,
      };
    }
  }

  function moveTouch(event: { nativeEvent: { touches: readonly NativeTouchEvent[] } }) {
    const touches = event.nativeEvent.touches;
    if (touches.length >= 2 && gesture.current.mode === 'pinch') {
      const ratio = distance(touches[0], touches[1]) / Math.max(gesture.current.initialDistance, 1);
      const next = Math.max(1, Math.min(5, gesture.current.initialScale * ratio));
      scaleValue.current = next;
      scale.setValue(next);
      return;
    }
    if (touches.length === 1 && gesture.current.mode === 'pan' && scaleValue.current > 1) {
      const x = gesture.current.startTranslateX + touches[0].pageX - gesture.current.startX;
      const y = gesture.current.startTranslateY + touches[0].pageY - gesture.current.startY;
      translateValue.current = { x, y };
      translateX.setValue(x);
      translateY.setValue(y);
    }
  }

  function endTouch(event: { nativeEvent: { touches: readonly NativeTouchEvent[] } }) {
    const remaining = event.nativeEvent.touches;
    if (scaleValue.current <= 1) {
      scaleValue.current = 1;
      translateValue.current = { x: 0, y: 0 };
      scale.setValue(1);
      translateX.setValue(0);
      translateY.setValue(0);
      gesture.current.mode = 'idle';
    } else if (remaining.length === 1) {
      gesture.current = {
        ...gesture.current,
        mode: 'pan',
        startX: remaining[0].pageX,
        startY: remaining[0].pageY,
        startTranslateX: translateValue.current.x,
        startTranslateY: translateValue.current.y,
      };
    } else {
      gesture.current.mode = 'idle';
    }
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <StatusBar hidden />
      <View style={styles.backdrop} onTouchStart={startTouch} onTouchMove={moveTouch} onTouchEnd={endTouch}>
        <Animated.Image
          source={{ uri }}
          resizeMode="contain"
          accessibilityLabel={label}
          style={[styles.image, { transform: [{ translateX }, { translateY }, { scale }] }]}
        />
        <View pointerEvents="box-none" style={styles.topBar}>
          <Text numberOfLines={1} style={styles.label}>{label}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close full-screen image" onPress={onClose} style={styles.closeButton}>
            <Ionicons name="close" size={23} color={colors.white} />
          </Pressable>
        </View>
        <Text pointerEvents="none" style={styles.hint}>Pinch to zoom · Drag to explore</Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backdrop },
  image: { width: '100%', height: '100%' },
  topBar: { position: 'absolute', top: 24, left: 18, right: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flex: 1, color: colors.white, fontSize: 15, fontWeight: '600' },
  closeButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)' },
  hint: { position: 'absolute', bottom: 30, color: 'rgba(255,255,255,0.72)', fontSize: 12 },
});
