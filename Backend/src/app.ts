import express, { type Application } from 'express';
import { errorHandler } from './middleware/error.middleware';
import { errors } from './utils/errors';
import examRoutes from './routes/exam.routes';
import catalogRoutes from './routes/catalog.routes';
import attemptRoutes from './routes/attempt.routes';
import mockSeriesRoutes from './routes/mock-series.routes';
import mockTestRoutes from './routes/mock-tests.routes';
import authRoutes from './routes/auth.routes';
import profileRoutes from './routes/profile.routes';
import socialRoutes from './routes/social.routes';
import notificationRoutes from './routes/notifications.routes';
import adminNotificationRoutes from './routes/admin-notification.routes';

export function createApp(): Application {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  app.use(express.json({ limit: '1mb', strict: true }));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/social', socialRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminNotificationRoutes);
  app.use('/api/exams', examRoutes);
  app.use('/api/content', catalogRoutes);
  app.use('/api/attempts', attemptRoutes);
  app.use('/api/mock-series', mockSeriesRoutes);
  app.use('/api/mock-tests', mockTestRoutes);
  app.use((_req, _res, next) => next(errors.notFound()));
  app.use(errorHandler);
  return app;
}
