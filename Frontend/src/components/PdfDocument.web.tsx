import { useEffect, useState } from 'react';
import { createElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PdfLoadingIndicator } from './PdfLoadingIndicator';
import { colors, spacing } from '../theme';

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return 'This PDF could not be downloaded. Check your connection and try again.';
}

export function PdfDocument({
  uri,
  title,
  onRetry,
  horizontal: _horizontal = false,
  showPageControls: _showPageControls = false,
}: {
  uri: string;
  title: string;
  onRetry: () => void;
  horizontal?: boolean;
  showPageControls?: boolean;
}) {
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let objectUrl: string | undefined;

    setPdfUri(null);
    setError(null);
    setProgress(0);

    async function downloadPdf() {
      try {
        const response = await fetch(uri, { signal: controller.signal });
        if (!response.ok) throw new Error(`PDF download failed (HTTP ${response.status}).`);

        const contentLength = Number(response.headers.get('content-length'));
        const reader = response.body?.getReader();
        if (!reader) {
          const blob = await response.blob();
          if (active) setProgress(1);
          objectUrl = URL.createObjectURL(blob);
          if (active) setPdfUri(objectUrl);
          return;
        }

        const chunks: BlobPart[] = [];
        let received = 0;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          const copy = new Uint8Array(chunk.value.length);
          copy.set(chunk.value);
          chunks.push(copy);
          received += chunk.value.length;
          if (active && contentLength > 0) {
            setProgress(Math.min(1, received / contentLength));
          }
        }
        if (received === 0) throw new Error('The PDF file is empty.');

        const blob = new Blob(chunks, { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setProgress(1);
          setPdfUri(objectUrl);
        }
      } catch (downloadError) {
        if (!active || controller.signal.aborted) return;
        setError(getErrorMessage(downloadError));
      }
    }

    void downloadPdf();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, uri]);

  return (
    <View style={styles.container}>
      {pdfUri ? createElement('iframe', {
        src: pdfUri,
        title: `${title} PDF`,
        referrerPolicy: 'no-referrer',
        style: { width: '100%', height: '100%', flex: 1, border: 0, background: colors.surface },
      }) : null}
      {error ? (
        <View style={styles.state}>
          <Text style={styles.title}>{title}</Text>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setError(null);
              setProgress(0);
              setAttempt((value) => value + 1);
              onRetry();
            }}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Reload PDF</Text>
          </Pressable>
        </View>
      ) : !pdfUri ? (
        <PdfLoadingIndicator progress={progress} label="Loading PDF" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, position: 'relative', backgroundColor: colors.surface },
  state: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  error: { color: colors.error, textAlign: 'center' },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.xl, borderRadius: 14, backgroundColor: colors.primary },
  buttonText: { color: colors.white, fontWeight: '700' },
});
