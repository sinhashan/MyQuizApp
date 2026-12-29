import { contentApi } from '../../redux/api/contentApi';
import type { AppDispatch } from '../../redux/store';
import { prefetchMockSeries } from '../../redux/api/mockSeriesApi';

function failureMessage(reason: unknown): string {
  if (typeof reason !== 'object' || reason === null) return 'Unknown request error.';
  if ('message' in reason && typeof reason.message === 'string') return reason.message;
  if ('status' in reason && (typeof reason.status === 'number' || typeof reason.status === 'string')) {
    return `Request failed with status ${reason.status}.`;
  }
  return 'Unknown request error.';
}

export async function prefetchLandingTabs(dispatch: AppDispatch, userId: string): Promise<void> {
  const names = [
    'Home attempt history',
    'Home exam catalog',
    'Home mock-test progress',
  ];
  const requests = [
    dispatch(contentApi.endpoints.getAttempts.initiate({ page: 1 }, { subscribe: false })).unwrap(),
    dispatch(contentApi.endpoints.getExamCatalog.initiate(undefined, { subscribe: false })).unwrap(),
    prefetchMockSeries(dispatch, userId),
  ];
  const results = await Promise.allSettled(requests);
  const failures = results.flatMap((result, index) =>
    result.status === 'rejected'
      ? [`${names[index]}: ${failureMessage(result.reason)}`]
      : [],
  );
  if (failures.length) {
    console.warn(
      `[startup] ${failures.length} tab prefetch request(s) failed; data will load when opened.`,
      failures,
    );
  }
}
