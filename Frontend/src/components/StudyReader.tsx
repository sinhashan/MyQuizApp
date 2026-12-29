import { type ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import NativeWebView from 'react-native-webview';

const WebView = NativeWebView as unknown as ComponentType<any>;

import { colors, spacing } from '../theme';
import { parseReaderEvent, readerStateScript, type StudyReaderProps } from '../utils/ncert-reader';

export function StudyReader({ html, state, onEvent }: StudyReaderProps) {
  const webView = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const source = useMemo(() => ({ html }), [html]);
  const latestState = useRef(state);
  const latestEvent = useRef(onEvent);
  const readyRef = useRef(false);
  latestState.current = state;
  latestEvent.current = onEvent;

  useEffect(() => {
    if (ready) webView.current?.injectJavaScript(readerStateScript(state));
  }, [ready, state]);

  useEffect(() => {
    readyRef.current = false;
    setReady(false);
    setFailure(null);
    const timeout = setTimeout(() => {
      if (readyRef.current) return;
      const message = 'The study reader took too long to open. Please retry.';
      setFailure(message);
      latestEvent.current({ type: 'error', message });
    }, 15000);
    return () => clearTimeout(timeout);
  }, [html, attempt]);

  function fail(message: string) {
    setFailure(message);
    onEvent({ type: 'error', message });
  }

  return (
    <View style={styles.frame}>
      <WebView
        key={attempt}
        ref={webView}
        source={source}
        style={styles.webView}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={(request: any) => request.url === 'about:blank'}
        javaScriptEnabled
        domStorageEnabled={false}
        mixedContentMode="never"
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        showsVerticalScrollIndicator={false}
        onMessage={({ nativeEvent }: any) => {
          try {
            const event = parseReaderEvent(nativeEvent.data);
            if (event.type === 'ready') {
              readyRef.current = true;
              setReady(true);
              webView.current?.injectJavaScript(readerStateScript(latestState.current));
            }
            onEvent(event);
          } catch (error) {
            fail(error instanceof Error ? error.message : 'The reader sent an invalid message.');
          }
        }}
        onError={({ nativeEvent }: any) => fail(nativeEvent.description || 'The study reader could not open.')}
        onContentProcessDidTerminate={() => fail('The study reader stopped. Please reopen it.')}
        onRenderProcessGone={() => fail('The study reader stopped. Please reopen it.')}
      />
      {!ready && !failure ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.message}>Preparing question...</Text>
        </View>
      ) : null}
      {failure ? (
        <View style={styles.overlay}>
          <Text accessibilityRole="alert" style={styles.message}>{failure}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => { setFailure(null); setReady(false); setAttempt((value) => value + 1); }}
            style={styles.retry}
          >
            <Text style={styles.retryText}>Reopen reader</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden' },
  webView: { flex: 1, backgroundColor: 'transparent' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.surface },
  message: { color: colors.textSecondary, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  retry: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: 14, backgroundColor: colors.primary },
  retryText: { color: colors.white, fontWeight: '600' },
});
