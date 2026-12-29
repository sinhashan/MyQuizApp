import { Router } from 'express';

import * as socialController from '../controllers/social.controller';
import { requireSocialAuth } from '../middleware/social-auth.middleware';

const router = Router();
router.use(requireSocialAuth);

router.get('/profile', socialController.getProfile);
router.patch('/profile', socialController.patchProfile);
router.get('/search', socialController.search);
router.get('/friends', socialController.friends);
router.delete('/friends/:id', socialController.removeFriend);
router.get('/requests', socialController.getRequests);
router.post('/requests', socialController.postRequest);
router.patch('/requests/:id', socialController.patchRequest);
router.get('/challenges/history', socialController.getChallengeHistory);
router.get('/challenges', socialController.getChallenges);
router.post('/challenges', socialController.postChallenge);
router.get('/challenges/:id', socialController.getChallengeDetail);
router.post('/challenges/:id/accept', socialController.challengeAction('accept'));
router.post('/challenges/:id/decline', socialController.challengeAction('decline'));
router.post('/challenges/:id/cancel', socialController.challengeAction('cancel'));
router.post('/challenges/:id/submit', socialController.submitChallenge);
router.post('/practice/score', socialController.practiceScore);
router.get('/leaderboard', socialController.leaderboard);

export default router;
