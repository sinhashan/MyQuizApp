import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getRankForCutoffCategory,
  matchesCollegeQuota,
  predictorIndexObjectKeyPattern,
  rankMeetsClosingRank,
} from '../src/services/college-predictor-rules.ts';

test('rank cutoff comparison includes the closing rank and rejects worse ranks', () => {
  assert.equal(rankMeetsClosingRank(10_000, 10_000), true);
  assert.equal(rankMeetsClosingRank(9_999, 10_000), true);
  assert.equal(rankMeetsClosingRank(10_001, 10_000), false);
});

test('rank cutoff comparison rejects invalid or unsafe rank values', () => {
  assert.equal(rankMeetsClosingRank(0, 10_000), false);
  assert.equal(rankMeetsClosingRank(-1, 10_000), false);
  assert.equal(rankMeetsClosingRank(1.5, 10_000), false);
  assert.equal(rankMeetsClosingRank(Number.MAX_SAFE_INTEGER + 1, 10_000), false);
  assert.equal(rankMeetsClosingRank(10, 0), false);
});

test('CRL cutoffs compare AIR while category cutoffs compare category rank', () => {
  assert.deepEqual(getRankForCutoffCategory('CRL', 12_000, 900), {
    rank: 12_000,
    rankType: 'CRL',
  });
  assert.deepEqual(getRankForCutoffCategory('category', 12_000, 900), {
    rank: 900,
    rankType: 'category',
  });
  assert.equal(getRankForCutoffCategory('category', 12_000, undefined), null);
});

test('All India quota does not depend on state of eligibility', () => {
  assert.equal(matchesCollegeQuota('AI', 'Kerala', 'Tamil Nadu'), true);
  assert.equal(matchesCollegeQuota('AI', '', 'Tamil Nadu'), true);
});

test('missing state includes All India seats only', () => {
  assert.equal(matchesCollegeQuota('AI', '', 'Tamil Nadu'), true);
  assert.equal(matchesCollegeQuota('HS', '', 'Tamil Nadu'), false);
  assert.equal(matchesCollegeQuota('OS', '', 'Tamil Nadu'), false);
  assert.equal(matchesCollegeQuota('GO', '', 'Goa'), false);
  assert.equal(matchesCollegeQuota('JK', '', 'Jammu and Kashmir'), false);
  assert.equal(matchesCollegeQuota('LA', '', 'Ladakh'), false);
});

test('Home State and Other State quotas are mutually exclusive', () => {
  assert.equal(matchesCollegeQuota('HS', 'Tamil Nadu', 'Tamil Nadu'), true);
  assert.equal(matchesCollegeQuota('HS', 'Kerala', 'Tamil Nadu'), false);
  assert.equal(matchesCollegeQuota('OS', 'Kerala', 'Tamil Nadu'), true);
  assert.equal(matchesCollegeQuota('OS', 'Tamil Nadu', 'Tamil Nadu'), false);
});

test('quota matching handles Jammu and Kashmir, Ladakh, and state aliases', () => {
  assert.equal(matchesCollegeQuota('JK', 'Jammu & Kashmir', 'Jammu and Kashmir'), true);
  assert.equal(matchesCollegeQuota('JK', 'Ladakh', 'Jammu and Kashmir'), false);
  assert.equal(matchesCollegeQuota('LA', 'Ladakh', 'Jammu and Kashmir'), true);
  assert.equal(matchesCollegeQuota('OS', 'Ladakh', 'Jammu and Kashmir'), false);
  assert.equal(matchesCollegeQuota('OS', 'Punjab', 'Jammu and Kashmir'), true);
  assert.equal(matchesCollegeQuota('GO', 'Goa', 'Goa'), true);
  assert.equal(matchesCollegeQuota('HS', 'Orissa', 'Odisha'), true);
});

test('unknown quota codes do not produce unsupported recommendations', () => {
  assert.equal(matchesCollegeQuota('UNKNOWN', 'Tamil Nadu', 'Tamil Nadu'), false);
});

test('predictor manifest accepts v2 index paths and rejects v1 paths', () => {
  assert.equal(predictorIndexObjectKeyPattern.test(
    'College_Cutoff_Data/predictor/v2/builds/build-20261124180601089-497f2c/jee-main-gfti-bc.json',
  ), true);
  assert.equal(predictorIndexObjectKeyPattern.test(
    'College_Cutoff_Data/predictor/v1/builds/build-20261124180601089-497f2c/jee-main-gfti-bc.json',
  ), false);
});
