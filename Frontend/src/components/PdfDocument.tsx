import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReactNativeBlobUtil, {
  type FetchBlobResponse,
  type StatefulPromise,
} from 'react-native-blob-util';
import Pdf, { type PdfRef } from 'react-native-pdf';

import { PdfLoadingIndicator } from './PdfLoadingIndicator';
import { colors, spacing } from '../theme';

const cacheDurationMs = 24 * 60 * 60 * 1000;
const downloadTimeoutMs = 180_000;
const maxPdfBytes = 100 * 1024 * 1024;

function getPdfCachePath(uri: string, title: string) {
  const objectKey = new URL(uri).searchParams.get('key') ?? title;
  let hash = 2166136261;
  for (let index = 0; index < objectKey.length; index += 1) {
    hash = Math.imul(hash ^ objectKey.charCodeAt(index), 16777619) >>> 0;
  }
  return `${ReactNativeBlobUtil.fs.dirs.CacheDir}/myquiz-pdf-${hash.toString(16)}.pdf`;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return 'This PDF could not be downloaded. Check your connection and try again.';
}

export function PdfDocument({
  uri,
  title,
  onRetry,
  horizontal = false,
  showPageControls = false,
}: {
  uri: string;
  title: string;
  onRetry: () => void;
  horizontal?: boolean;
  showPageControls?: boolean;
}) {
  const pdfRef = useRef<PdfRef | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const cachePath = getPdfCachePath(uri, title);

  useEffect(() => {
    let active = true;
    let download: StatefulPromise<FetchBlobResponse> | undefined;

    setError(null);
    setLocalUri(null);
    setLoaded(false);
    setProgress(0);
    setCurrentPage(1);
    setPageCount(0);

    async function preparePdf() {
      try {
        if (await ReactNativeBlobUtil.fs.exists(cachePath)) {
          const cached = await ReactNativeBlobUtil.fs.stat(cachePath);
          if (cached.size > 0 && Date.now() - cached.lastModified < cacheDurationMs) {
            if (active) {
              setProgress(1);
              setLocalUri(`file://${cachePath}`);
            }
            return;
          }
          await ReactNativeBlobUtil.fs.unlink(cachePath);
        }

        download = ReactNativeBlobUtil.config({
          path: cachePath,
          timeout: downloadTimeoutMs,
          trusty: false,
        }).fetch('GET', uri);
        download.progress((received, total) => {
          if (active && total > 0) setProgress(Math.max(0, Math.min(1, received / total)));
        });

        const response = await download;
        if (response.status < 200 || response.status >= 300) {
          throw new Error(`PDF download failed (HTTP ${response.status}).`);
        }
        const downloaded = await ReactNativeBlobUtil.fs.stat(cachePath);
        if (downloaded.size < 1 || downloaded.size > maxPdfBytes) {
          throw new Error('The PDF is empty or exceeds the supported size.');
        }
        if (active) {
          setProgress(1);
          setLocalUri(`file://${cachePath}`);
        }
      } catch (downloadError) {
        await ReactNativeBlobUtil.fs.unlink(cachePath).catch(() => undefined);
        if (active) setError(getErrorMessage(downloadError));
      }
    }

    void preparePdf();
    return () => {
      active = false;
      if (download) void download.cancel().catch(() => undefined);
    };
  }, [attempt, cachePath, uri]);

  return (
    <View style={styles.container}>
      {localUri && !error ? (
        <Pdf
          key={localUri}
          ref={pdfRef}
          source={{ uri: localUri, cache: false }}
          style={styles.pdf}
          trustAllCerts={false}
          enableAntialiasing
          enableDoubleTapZoom
          horizontal={horizontal}
          fitPolicy={0}
          onLoadComplete={(numberOfPages) => {
            setProgress(1);
            setLoaded(true);
            setPageCount(numberOfPages);
          }}
          onPageChanged={(page, numberOfPages) => {
            setCurrentPage(page);
            setPageCount(numberOfPages);
          }}
          onError={(loadError) => {
            setLoaded(false);
            setError(loadError.message || 'This PDF could not be opened.');
            void ReactNativeBlobUtil.fs.unlink(cachePath).catch(() => undefined);
          }}
        />
      ) : null}
      {showPageControls && loaded && !error && pageCount > 1 ? (
        <View style={styles.pageControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous slide"
            accessibilityState={{ disabled: currentPage <= 1 }}
            disabled={currentPage <= 1}
            onPress={() => pdfRef.current?.setPage(currentPage - 1)}
            style={({ pressed }) => [
              styles.pageButton,
              currentPage <= 1 && styles.pageButtonDisabled,
              pressed && styles.pageButtonPressed,
            ]}
          >
            <Ionicons name="chevron-back" size={21} color={colors.primary} />
          </Pressable>
          <Text accessibilityLiveRegion="polite" style={styles.pageLabel}>
            Scroll or swipe · {currentPage} of {pageCount}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next slide"
            accessibilityState={{ disabled: currentPage >= pageCount }}
            disabled={currentPage >= pageCount}
            onPress={() => pdfRef.current?.setPage(currentPage + 1)}
            style={({ pressed }) => [
              styles.pageButton,
              currentPage >= pageCount && styles.pageButtonDisabled,
              pressed && styles.pageButtonPressed,
            ]}
          >
            <Ionicons name="chevron-forward" size={21} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}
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
      ) : !loaded ? (
        <PdfLoadingIndicator
          progress={progress}
          label={localUri ? 'Opening PDF' : 'Loading PDF'}
          compact={Boolean(localUri)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, position: 'relative', overflow: 'hidden', backgroundColor: colors.surface },
  pdf: { flex: 1, width: '100%', backgroundColor: colors.surface },
  pageControls: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 3,
  },
  pageButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primaryTint },
  pageButtonDisabled: { opacity: 0.4 },
  pageButtonPressed: { opacity: 0.72 },
  pageLabel: { color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  state: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  error: { color: colors.error, textAlign: 'center' },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.xl, borderRadius: 14, backgroundColor: colors.primary },
  buttonText: { color: colors.white, fontWeight: '700' },
});
