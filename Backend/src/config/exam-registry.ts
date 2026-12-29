export const examRegistry = [
  { id: 'aiims', title: 'AIIMS', subtitle: 'Medical entrance practice', category: 'neet', root: 'AIIMS_DATA' },
  { id: 'bitsat', title: 'BITSAT', subtitle: 'BITS admission practice', category: 'jee', root: 'BITSAT_DATA' },
  { id: 'comedk', title: 'COMEDK', subtitle: 'Engineering entrance practice', category: 'jee', root: 'Comedk' },
  { id: 'jee-advance', title: 'JEE Advanced', subtitle: 'Advanced engineering entrance practice', category: 'jee', root: 'JEE_ADVANCE_DATA' },
  { id: 'jee-mains', title: 'JEE Main', subtitle: 'Engineering entrance practice', category: 'jee', root: 'JEE_MAINS_DATA' },
  { id: 'neet', title: 'NEET', subtitle: 'Medical entrance practice', category: 'neet', root: 'NEET_DATA' },
] as const;
export type ExamId = (typeof examRegistry)[number]['id'];
export type AttemptCategory = 'jee' | 'neet' | 'bitsat' | 'comedk' | 'cbse';
export const examIds = examRegistry.map((exam) => exam.id) as [ExamId, ...ExamId[]];
export const datasetRoots: readonly string[] = [
  ...examRegistry.map((exam) => `${exam.root}/`),
  'CBSE_Previous_Year_Question/', 'College_Cutoff_Data/', 'Formula_Card/',
  'NCERT_Exampler_Data/', 'NCERT_Data/', 'Phy_Chem_Math_Bio_Notes/',
  'Syllabus/',
  'Daily_Quiz_Chapter_Wise/All_Json_Files/', 'Daily_Quiz_Chapter_Wise/All_Images/',
  'Weekly_Quiz_of_All_Chapters/All_Json_Files/', 'Weekly_Quiz_of_All_Chapters/All_Images/',
  'All_Exam_Mock_Test/',
];
export function getAttemptCategory(source: 'exam' | 'cbse', id: string | null): AttemptCategory {
  if (source === 'cbse') return 'cbse';
  const exam = examRegistry.find((entry) => entry.id === id);
  if (!exam) throw new RangeError('Unsupported exam.');
  if (exam.id === 'bitsat' || exam.id === 'comedk') return exam.id;
  return exam.category;
}
export function getExamCatalog() {
  return { exams: examRegistry.map((exam) => ({
    id: exam.id, title: exam.title, subtitle: exam.subtitle, category: exam.category,
    ...('icon' in exam && typeof exam.icon === 'string' ? { icon: exam.icon } : {}),
  })) };
}
