import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Tenant from '../models/Tenant.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
export async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new AppError('Sign in to continue.', 401, 'UNAUTHENTICATED');
    const payload = jwt.verify(header.slice(7), env.jwtSecret);
    const user = await User.findOne({ _id: payload.sub, status: 'active' }).select('+passwordHash');
    if (!user) throw new AppError('Your session is no longer valid. Please sign in again.', 401, 'INVALID_SESSION');
    const tenant = await Tenant.findOne({ _id: user.tenantId, status: 'active' });
    if (!tenant) throw new AppError('Workspace is unavailable.', 403, 'WORKSPACE_UNAVAILABLE');
    req.user = user;
    req.tenant = tenant;
    // Never derive tenant identity from request body, query or URL.
    req.tenantId = user.tenantId;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') return next(new AppError('Session expired or invalid. Please sign in again.', 401, 'INVALID_TOKEN'));
    next(error);
  }
}
