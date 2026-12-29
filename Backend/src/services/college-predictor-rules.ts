export const predictorIndexObjectKeyPattern =
  /^College_Cutoff_Data\/predictor\/v2\/builds\/[a-z0-9-]+\/[a-z0-9-]+\.json$/;

function normalizeState(value: string): string {
  const normalized = value.toLowerCase().replace(/[^a-z]/g, '');
  if (['jammuandkashmir', 'jammukashmir', 'jammuandkashmirut', 'jk'].includes(normalized)) {
    return 'jammuandkashmir';
  }
  if (['ladakh', 'ladakhut'].includes(normalized)) return 'ladakh';
  if (normalized === 'orissa') return 'odisha';
  if (normalized === 'pondicherry') return 'puducherry';
  return normalized;
}

export function matchesCollegeQuota(
  quota: string,
  candidateState: string,
  collegeState: string,
): boolean {
  if (quota === 'AI') return true;
  if (!candidateState.trim()) return false;

  const candidate = normalizeState(candidateState);
  const college = normalizeState(collegeState);
  const sameState = candidate === college;

  if (quota === 'HS') return sameState;
  if (quota === 'OS') {
    if (college === 'jammuandkashmir' && candidate === 'ladakh') return false;
    return !sameState;
  }
  if (quota === 'GO') return candidate === 'goa';
  if (quota === 'JK') return candidate === 'jammuandkashmir';
  if (quota === 'LA') return candidate === 'ladakh';
  return false;
}

export function rankMeetsClosingRank(rank: number, closingRank: number): boolean {
  return Number.isSafeInteger(rank) && rank > 0 &&
    Number.isSafeInteger(closingRank) && closingRank > 0 && rank <= closingRank;
}

export function getRankForCutoffCategory(
  rankType: 'CRL' | 'category',
  airRank: number,
  categoryRank: number | undefined,
): { rank: number; rankType: 'CRL' | 'category' } | null {
  if (rankType === 'CRL') return { rank: airRank, rankType };
  if (categoryRank === undefined) return null;
  return { rank: categoryRank, rankType };
}
