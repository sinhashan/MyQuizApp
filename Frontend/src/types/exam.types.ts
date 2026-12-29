export const examIds = [
  'aiims',
  'bitsat',
  'comedk',
  'jee-advance',
  'jee-mains',
  'neet',
] as const;

export type ExamId = string;

export interface ExamDefinition {
  id: ExamId;
  title: string;
  subtitle: string;
  category: AttemptCategory;
  icon?: string;
  questionCount?: number;
}

export const examIndexModes = ['year-wise', 'chapter-wise'] as const;
export type ExamIndexMode = (typeof examIndexModes)[number];
const validExamIndexModes: ReadonlySet<string> = new Set(examIndexModes);

export type ExamSubject = string;

export interface ChapterIndexEntry {
  chapter: string;
  file: string;
  count: number;
}

export interface ChapterIndex {
  subjects: Partial<Record<ExamSubject, ChapterIndexEntry[]>>;
  total_chapters?: number;
  total_questions?: number;
}

export interface YearIndexEntry {
  exam: string;
  exam_slug: string;
  folder: string;
  file: string;
  count: number;
  subject_counts?: Record<string, number>;
}

export interface YearIndex {
  total_exams?: number;
  total_questions?: number;
  exams: YearIndexEntry[];
}

export type ExamIndex = ChapterIndex | YearIndex;

export interface ExamIndexResponse {
  examId: ExamId;
  mode: ExamIndexMode;
  index: ExamIndex;
}

export interface CbseChapter {
  id: string;
  title: string;
  localFolder: string;
  questionsCount: number;
  imagesCount?: number;
  communitySolutionsCount?: number;
}

export interface CbseSubject {
  id: string;
  title: string;
  localFolder: string;
  summary: {
    years?: string;
    papersCount?: number;
    questionsCount?: number;
    icon?: string;
  };
  chapters: CbseChapter[];
}

export interface CbseIndex {
  generatedAt?: string;
  totals?: Record<string, number>;
  subjects: CbseSubject[];
}

export interface FormulaTopic {
  topic: string;
  topic_name: string;
  topic_title: string;
  data_file: string;
  total_images: number;
}

export interface FormulaChapter {
  chapter: string;
  chapter_name: string;
  chapter_title: string;
  topics: FormulaTopic[];
}

export interface FormulaSubject {
  subject: string;
  subject_name: string;
  chapters: FormulaChapter[];
}

export interface FormulaCatalog {
  totals: {
    subjects: number;
    chapters: number;
    topics: number;
    images: number;
  };
  subjects: FormulaSubject[];
}

export type NotesSubjectId = 'PHYSICS' | 'CHEMISTRY' | 'MATHEMATICS' | 'BIOLOGY';

export interface SyllabusPdf {
  key: string;
  title: string;
  size: number;
}

export interface SyllabusIndex {
  files: SyllabusPdf[];
}

export interface SyllabusPdfUrl {
  title: string;
  url: string;
}

export interface NotesPdf {
  key: string;
  title: string;
  size: number;
}

export interface NotesSubjectIndex {
  subject: NotesSubjectId;
  title: string;
  files: NotesPdf[];
}

export interface NotesPdfUrl {
  title: string;
  url: string;
}

export interface NcertChapter {
  title: string;
  file: string;
  questionCount: number;
  kind: string;
}

export interface NcertBook {
  id: string;
  title: string;
  subject: string;
  classLevel: 'XI' | 'XII';
  chapterCount: number;
  questionCount: number;
  chapters: NcertChapter[];
}

export type NcertExerciseSubjectId = 'CHEMISTRY' | 'PHYSICS' | 'MATHEMATICS' | 'BIOLOGY';

export interface NcertExerciseChapter {
  code: string;
  title: string;
  jsonFile: string;
  pdfFile: string;
  pdfAvailable: boolean;
  questionCount: number;
}

export interface NcertExerciseClass {
  classLevel: '11' | '12';
  chapters: NcertExerciseChapter[];
}

export interface NcertExerciseIndex {
  subject: NcertExerciseSubjectId;
  title: string;
  classes: NcertExerciseClass[];
}

export interface NcertExerciseQuestion {
  number: string | number;
  question_html: string;
  solution_html: string;
}

export interface NcertExerciseQuestionPage {
  question: NcertExerciseQuestion;
  page: number;
  total: number;
  hasMore: boolean;
}

export interface NcertExercisePdf {
  title: string;
  filename: string;
  url: string;
}

export interface CollegeIndexEntry {
  id: string;
  type: 'GFTI' | 'IIEST' | 'IIIT' | 'IIT' | 'NIT';
  name: string;
  short_name?: string | null;
  state?: string;
  established?: number;
  total_seats?: number;
  cutoff_years: string[];
}

export interface CollegeCutoffRow {
  course?: string;
  quota?: string;
  branch: string;
  opening_rank?: number | string | null;
  closing_rank?: number | string | null;
}

export interface CollegeCutoffGroup {
  category: string;
  category_code?: string;
  seat_pool: string;
  seat_pool_code?: string;
  rounds: {
    round: string;
    rows: CollegeCutoffRow[];
  }[];
}

export interface CollegeCutoffResponse {
  collegeId: string;
  year: string;
  notes: string[];
  data: CollegeCutoffGroup[];
}

export type CollegePredictionCategory =
  | 'general'
  | 'ews'
  | 'obc'
  | 'sc'
  | 'st'
  | 'general-pwd'
  | 'ews-pwd'
  | 'obc-pwd'
  | 'sc-pwd'
  | 'st-pwd';

export type CollegePredictionExam = 'jee-main' | 'jee-advanced';
export type CollegePredictionSeatPool = 'all' | 'Gender Neutral' | 'Female Only';

export interface CollegePredictionRequest {
  exam: CollegePredictionExam;
  category: CollegePredictionCategory;
  airRank: number;
  categoryRank?: number;
  seatPool: CollegePredictionSeatPool;
  stateOfEligibility?: string;
}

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
  type: CollegeIndexEntry['type'];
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

export interface FormulaImage {
  id: string;
  title: string;
  position: number;
  image_url: string;
  width?: number;
  height?: number;
}

export interface FormulaTopicData {
  topic_title: string;
  images: FormulaImage[];
}

export type QuestionRecord = Record<string, unknown>;

export interface QuestionPage {
  questions: QuestionRecord[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export type AttemptCategory = 'jee' | 'neet' | 'bitsat' | 'comedk' | 'cbse';
export type AttemptType = 'practice' | 'test';

export interface AttemptResponse {
  questionIndex: number;
  questionId?: string;
  selectedOption: string | null;
  isCorrect: boolean | null;
  markedForReview: boolean;
  visited: boolean;
}

export interface ExamQuestionSnapshot {
  id: string;
  prompt?: string;
  type?: string;
  answerMode?: 'numeric' | 'text';
  subject?: string;
  marks?: number;
  wrongMarks?: number;
  questionImages: string[];
  optionImages?: string[];
  options: {
    value: string;
    label: string;
    text?: string;
    images?: string[];
    isCorrect?: boolean;
  }[];
  answer?: string;
  explanation?: string;
  explanationImages?: string[];
}

export interface AttemptReference {
  id: string;
  category: AttemptCategory;
  sourceType: 'exam' | 'cbse';
  examId: ExamId | null;
  contentMode: ExamIndexMode | null;
  contentPath: string;
  title: string;
  attemptType: AttemptType;
  questionCount: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  markedCount: number;
  durationSeconds: number;
  score?: number;
  maxScore?: number;
  createdAt: string;
}

export interface QuizAttempt extends AttemptReference {
  responses: AttemptResponse[];
  reviewAvailable: boolean;
  questionSnapshot?: ExamQuestionSnapshot[];
}

export interface AttemptSummary extends AttemptReference {
  reviewAvailable: boolean;
}

export interface CreateAttemptPayload extends Omit<AttemptReference, 'id' | 'category' | 'createdAt'> {
  clientAttemptId: string;
  responses: AttemptResponse[];
}

export interface AttemptListResponse {
  attempts: AttemptSummary[];
  page: number;
  pageSize: number;
  total: number;
  summary: {
    totalTests: number;
    totalPractices: number;
  };
}

export type QuestionSource =
  | { kind: 'exam'; examId: ExamId; mode: ExamIndexMode; path: string }
  | { kind: 'cbse'; path: string };

export function isExamId(value: string | undefined): value is ExamId {
  return typeof value === 'string' && value.length <= 80 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export function isExamIndexMode(
  value: string | undefined,
): value is ExamIndexMode {
  return (
    typeof value === 'string' && validExamIndexModes.has(value)
  );
}
