import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import { getBindings } from '../config/env';
import type { AuthenticatedRequest } from '../types/express.d';
import { claimAnonymousDevice, peekAnonymousDevice } from '../services/anonymous-session.service';
import { getAppAccountStatus, registerAppAccount } from '../services/app-account.service';
import { errors } from '../utils/errors';

const anonymousSessionSchema = z.object({
  deviceId: z.string().min(1).max(128),
}).strict();

// Called before any Firebase anonymous account is created, so devices that
// already used their one-time trial never produce an orphaned guest account.
export const previewAnonymousSession = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const request = anonymousSessionSchema.safeParse(req.body);
    if (!request.success) throw errors.badRequest('A valid device identifier is required.');

    const availability = await peekAnonymousDevice(getBindings().DB, request.data.deviceId);
    res.status(200).json(availability);
  },
);

export const registerAnonymousSession = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.provider !== 'anonymous') {
      throw errors.forbidden('Only a Firebase anonymous account can start a guest session.');
    }
    const request = anonymousSessionSchema.safeParse(req.body);
    if (!request.success) throw errors.badRequest('A valid device identifier is required.');

    const session = await claimAnonymousDevice(
      getBindings().DB,
      req.user.id,
      request.data.deviceId,
    );
    res.status(200).json(session);
  },
);

const accountSchema = z.object({
  email: z.string().email().max(254),
  phone: z.string().regex(/^\+91\d{10}$/),
  name: z.string().min(1).max(100),
}).strict();

// Called right after Firebase creates an email/password account. The backend
// record enforces that the email and the phone are unique across accounts.
export const createAccount = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.provider !== 'password') {
      throw errors.forbidden('Only an email and password account can be registered here.');
    }
    const request = accountSchema.safeParse(req.body);
    if (!request.success) throw errors.badRequest('Please fill in your name, email, and phone number.');

    const result = await registerAppAccount(getBindings().DB, {
      userId: req.user.id,
      email: request.data.email,
      phone: request.data.phone,
      name: request.data.name,
    });
    res.status(201).json(result);
  },
);

export const accountStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.provider !== 'password') {
      throw errors.forbidden('Only an email and password account can check this status.');
    }
    const status = await getAppAccountStatus(getBindings().DB, req.user.id);
    res.status(200).json(status);
  },
);
