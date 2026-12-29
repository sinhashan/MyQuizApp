import { Router } from 'express';

import * as catalogController from '../controllers/catalog.controller';
import * as ncertBooksController from '../controllers/ncert-books.controller';
import * as notesController from '../controllers/notes.controller';
import * as syllabusController from '../controllers/syllabus.controller';
import * as studyLibraryController from '../controllers/study-library.controller';
import * as studyProgressController from '../controllers/study-progress.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.get('/study/index', requireAuth, studyLibraryController.getIndex);
router.get('/study/chapter', requireAuth, studyLibraryController.getChapter);
router.get('/study/pdf', requireAuth, studyLibraryController.getChapterPdf);
router.get('/study/progress', requireAuth, studyProgressController.get);
router.post('/study/progress', requireAuth, studyProgressController.save);
router.get('/ncert-books/index', requireAuth, ncertBooksController.getIndex);
router.get('/ncert-books/question', requireAuth, ncertBooksController.getQuestion);
router.get('/ncert-books/pdf', requireAuth, ncertBooksController.getPdf);
router.get('/notes/:subject/index', requireAuth, notesController.getSubjectIndex);
router.get('/notes/:subject/pdf', requireAuth, notesController.getPdfUrl);
router.get('/syllabus/index', requireAuth, syllabusController.getIndex);
router.get('/syllabus/pdf', requireAuth, syllabusController.getPdfUrl);
router.get('/:collection/index', requireAuth, catalogController.getIndex);
router.get('/:collection/file', requireAuth, catalogController.getFile);
router.post('/colleges/predict', requireAuth, catalogController.postCollegePrediction);

export default router;
