import rateLimit from 'express-rate-limit';

// One limiter (own counter) per public write endpoint.
export const publicWriteLimiter = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests. Please try again in a few minutes.' },
  });
