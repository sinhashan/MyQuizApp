import { z } from 'zod';

import { AppError, errors } from '../utils/errors';
import { getR2JsonObject } from './r2-storage.service';
import {
  getRankForCutoffCategory,
  matchesCollegeQuota,
  predictorIndexObjectKeyPattern,
  rankMeetsClosingRank,
} from './college-predictor-rules';

export {
  getRankForCutoffCategory,
  matchesCollegeQuota,
  rankMeetsClosingRank,
} from './college-predictor-rules';

export const collegePredictionCategories = {
  general: { code: 'op', label: 'General', reserved: false },
  ews: { code: 'ew', label: 'EWS', reserved: true },
  obc: { code: 'bc', label: 'OBC-NCL', reserved: true },
  sc: { code: 'sc', label: 'SC', reserved: true },
  st: { code: 'st', label: 'ST', reserved: true },
  'general-pwd': { code: 'oppd', label: 'General-PwD', reserved: true },
  'ews-pwd': { code: 'ewpd', label: 'EWS-PwD', reserved: true },
  'obc-pwd': { code: 'bcpd', label: 'OBC-NCL-PwD', reserved: true },
  'sc-pwd': { code: 'scpd', label: 'SC-PwD', reserved: true },
  'st-pwd': { code: 'stpd', label: 'ST-PwD', reserved: true },
} as const;

const collegeTypes = ['GFTI', 'IIEST', 'IIIT', 'IIT', 'NIT'] as const;
const seatPools = ['all', 'Gender Neutral', 'Female Only'] as const;
const IndianStates = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;

export type CollegePredictionCategory = keyof typeof collegePredictionCategories;
export type CollegePredictionExam = 'jee-main' | 'jee-advanced';
export type CollegePredictionSeatPool = (typeof seatPools)[number];
export type CollegePredictionState = (typeof IndianStates)[number];

export const collegePredictionRequestSchema = z.object({
  exam: z.enum(['jee-main', 'jee-advanced']),
  category: z.enum(Object.keys(collegePredictionCategories) as [
    CollegePredictionCategory,
    ...CollegePredictionCategory[],
  ]),
  airRank: z.number().int().min(1).max(100_000_000),
  categoryRank: z.number().int().min(1).max(100_000_000).optional(),
  seatPool: z.enum(seatPools),
  stateOfEligibility: z.enum(IndianStates).optional(),
}).strict().superRefine((request, context) => {
  const category = collegePredictionCategories[request.category];
  if (category.reserved && request.categoryRank === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['categoryRank'],
      message: 'A category rank is required for the selected category.',
    });
  }
});

export type CollegePredictionRequest = z.infer<typeof collegePredictionRequestSchema>;

const predictorProgramSchema = z.object({
  course: z.string().min(1),
  branch: z.string().min(1),
  quota: z.string().min(1),
  seatPool: z.enum(['Gender Neutral', 'Female Only']),
  round: z.string().min(1),
  cutoffYear: z.string().regex(/^\d{4}$/),
  rankType: z.enum(['CRL', 'category']),
  openingRank: z.number().int().positive().nullable(),
  closingRank: z.number().int().positive(),
});

const predictorCollegeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  type: z.enum(collegeTypes),
  state: z.string().min(1),
  year: z.string().regex(/^\d{4}$/),
  programs: z.array(predictorProgramSchema),
});

const predictorIndexSchema = z.object({
  schemaVersion: z.literal(2),
  exam: z.enum(['jee-main', 'jee-advanced']),
  collegeType: z.enum(collegeTypes),
  categoryCode: z.string().min(1),
  colleges: z.array(predictorCollegeSchema),
});

const predictorManifestSchema = z.object({
  schemaVersion: z.literal(2),
  revision: z.string().regex(/^[a-z0-9-]+$/),
  indexes: z.array(z.object({
    exam: z.enum(['jee-main', 'jee-advanced']),
    collegeType: z.enum(collegeTypes),
    categoryCode: z.string().min(1),
    key: z.string().regex(predictorIndexObjectKeyPattern),
  })),
});

export interface CollegePredictionProgram {
  course: string;
  branch: string;
  quota: string;
  seatPool: Exclude<CollegePredictionSeatPool, 'all'>;
  matchingCutoffs: {
    seatCategory: string;
    round: string;
    cutoffYear: string;
    openingRank: number | null;
    closingRank: number;
    comparedRank: number;
    rankType: 'CRL' | 'category';
  }[];
}

export interface CollegeRecommendation {
  id: string;
  name: string;
  type: (typeof collegeTypes)[number];
  state: string;
  cutoffYear: string;
  programs: CollegePredictionProgram[];
}

export interface CollegePredictionResponse {
  exam: CollegePredictionExam;
  category: CollegePredictionCategory;
  seatPool: CollegePredictionSeatPool;
  totalColleges: number;
  totalPrograms: number;
  recommendations: CollegeRecommendation[];
}

const predictionObjectPrefix = 'College_Cutoff_Data/predictor/v2';

function isAppErrorWithStatus(error: unknown, status: number): error is AppError {
  return error instanceof AppError && error.status === status;
}

function getCollegeTypes(exam: CollegePredictionExam): readonly (typeof collegeTypes)[number][] {
  return exam === 'jee-advanced'
    ? ['IIT']
    : ['NIT', 'IIIT', 'IIEST', 'GFTI'];
}

async function getPredictorManifest() {
  try {
    const raw = await getR2JsonObject(`${predictionObjectPrefix}/manifest.json`, 256 * 1024);
    const parsed = predictorManifestSchema.safeParse(raw);
    if (!parsed.success) throw errors.serviceUnavailable('College predictor index manifest is invalid.');
    return parsed.data;
  } catch (error) {
    if (isAppErrorWithStatus(error, 404)) {
      throw errors.serviceUnavailable(
        'College predictor data has not been prepared in Cloudflare R2. Run the backend college predictor index build command.',
      );
    }
    throw error;
  }
}

async function getPredictorIndex(
  key: string,
  exam: CollegePredictionExam,
  collegeType: (typeof collegeTypes)[number],
  categoryCode: string,
) {
  const raw = await getR2JsonObject(key, 20 * 1024 * 1024);
  const parsed = predictorIndexSchema.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.exam !== exam ||
    parsed.data.collegeType !== collegeType ||
    parsed.data.categoryCode !== categoryCode
  ) {
    throw errors.serviceUnavailable('College predictor data in Cloudflare R2 is invalid.');
  }
  return parsed.data;
}

export async function predictColleges(
  request: CollegePredictionRequest,
): Promise<CollegePredictionResponse> {
  const category = collegePredictionCategories[request.category];
  if (category.reserved && request.categoryRank === undefined) {
    throw errors.badRequest('A category rank is required for the selected category.');
  }
  const collegeTypeList = getCollegeTypes(request.exam);
  const manifest = await getPredictorManifest();
  const categoryCodes = category.code === 'op' ? ['op'] : ['op', category.code];

  const selectedIndexes = categoryCodes.flatMap((categoryCode) =>
    collegeTypeList.map((collegeType) => {
      const entry = manifest.indexes.find((index) =>
        index.exam === request.exam &&
        index.collegeType === collegeType &&
        index.categoryCode === categoryCode,
      );
      if (!entry) {
        throw errors.serviceUnavailable('College predictor index is incomplete. Rebuild the Cloudflare R2 index.');
      }
      return { collegeType, categoryCode, key: entry.key };
    }),
  );

  const indexes = await Promise.all(selectedIndexes.map(({ collegeType, categoryCode, key }) =>
    getPredictorIndex(key, request.exam, collegeType, categoryCode),
  ));
  if (category.reserved && request.categoryRank === undefined) {
    throw errors.badRequest('A category rank is required for the selected category.');
  }
  const candidateState = request.stateOfEligibility ?? '';
  const recommendations = new Map<string, CollegeRecommendation>();

  for (const index of indexes) {
    const isOpenCategory = index.categoryCode === 'op';
    const seatCategory = isOpenCategory ? 'Open' : category.label;

    for (const college of index.colleges) {
      const eligiblePrograms = college.programs
        .flatMap((program) => {
          if (
            (request.seatPool !== 'all' && program.seatPool !== request.seatPool) ||
            !matchesCollegeQuota(program.quota, candidateState, college.state)
          ) {
            return [];
          }
          const rank = getRankForCutoffCategory(
            program.rankType,
            request.airRank,
            request.categoryRank,
          );
          if (!rank || !rankMeetsClosingRank(rank.rank, program.closingRank)) return [];
          return [{
            program,
            match: {
              seatCategory,
              round: program.round,
              cutoffYear: program.cutoffYear,
              openingRank: program.openingRank,
              closingRank: program.closingRank,
              comparedRank: rank.rank,
              rankType: rank.rankType,
            },
          }];
        });

      if (eligiblePrograms.length === 0) continue;

      let recommendation = recommendations.get(college.id);
      if (!recommendation) {
        const latestMatchedYear = eligiblePrograms.reduce(
          (latest, { match }) =>
            Number(match.cutoffYear) > Number(latest) ? match.cutoffYear : latest,
          '0000',
        );
        recommendation = {
          id: college.id,
          name: college.name,
          type: college.type,
          state: college.state,
          cutoffYear: latestMatchedYear,
          programs: [],
        };
        recommendations.set(college.id, recommendation);
      }

      for (const { program, match } of eligiblePrograms) {
        let currentProgram = recommendation.programs.find((item) =>
          item.branch === program.branch &&
          item.course === program.course &&
          item.quota === program.quota &&
          item.seatPool === program.seatPool,
        );
        if (!currentProgram) {
          currentProgram = {
            course: program.course,
            branch: program.branch,
            quota: program.quota,
            seatPool: program.seatPool,
            matchingCutoffs: [],
          };
          recommendation.programs.push(currentProgram);
        }
        currentProgram.matchingCutoffs.push(match);
        if (Number(match.cutoffYear) > Number(recommendation.cutoffYear)) {
          recommendation.cutoffYear = match.cutoffYear;
        }
      }
    }
  }

  const orderedRecommendations = [...recommendations.values()]
    .map((college) => ({
      ...college,
      programs: college.programs.sort((a, b) =>
        a.branch.localeCompare(b.branch) ||
        a.course.localeCompare(b.course) ||
        a.quota.localeCompare(b.quota) ||
        a.seatPool.localeCompare(b.seatPool),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return {
    exam: request.exam,
    category: request.category,
    seatPool: request.seatPool,
    totalColleges: orderedRecommendations.length,
    totalPrograms: orderedRecommendations.reduce((total, college) => total + college.programs.length, 0),
    recommendations: orderedRecommendations,
  };
}
