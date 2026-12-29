import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../theme';
import { parseReaderEvent, type StudyReaderProps } from '../utils/ncert-reader';

export function StudyReader({ html, state, onEvent }: StudyReaderProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const stateRef = useRef(state);
  const eventRef = useRef(onEvent);
  const readyRef = useRef(false);
  stateRef.current = state;
  eventRef.current = onEvent;

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || typeof event.data !== 'string') return;
      try {
        const message = parseReaderEvent(event.data);
        if (message.type === 'ready') {
          readyRef.current = true;
          setReady(true);
          frame.current?.contentWindow?.postMessage({ type: 'state', state: stateRef.current }, '*');
        }
        eventRef.current(message);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'The reader sent an invalid message.';
        setFailure(message);
        eventRef.current({ type: 'error', message });
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ type: 'state', state }, '*');
  }, [ready, state]);

  useEffect(() => {
    readyRef.current = false;
    setReady(false);
    setFailure(null);
    const timeout = setTimeout(() => {
      if (readyRef.current) return;
      const message = 'The study reader took too long to open. Please retry.';
      setFailure(message);
      eventRef.current({ type: 'error', message });
    }, 15000);
    return () => clearTimeout(timeout);
  }, [html, attempt]);

  return (
    <View style={styles.frame}>
      <iframe
        key={attempt}
        ref={frame}
        title="NCERT question reader"
        srcDoc={html}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        style={{ border: 0, width: '100%', height: '100%', flex: 1, background: 'transparent' }}
        onError={() => {
          const message = 'The study reader could not open.';
          setFailure(message);
          onEvent({ type: 'error', message });
        }}
      />
      {!ready || failure ? (
        <View style={styles.overlay} pointerEvents={failure ? 'auto' : 'none'}>
          {failure ? <Text accessibilityRole="alert" style={styles.message}>{failure}</Text> : <ActivityIndicator color={colors.primary} />}
          {failure ? (
            <Pressable accessibilityRole="button" onPress={() => { setFailure(null); setReady(false); setAttempt((value) => value + 1); }} style={styles.retry}>
              <Text style={styles.retryText}>Reopen reader</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, position: 'relative', overflow: 'hidden' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.surface },
  message: { color: colors.textSecondary, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  retry: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: 14, backgroundColor: colors.primary },
  retryText: { color: colors.white, fontWeight: '600' },
});
