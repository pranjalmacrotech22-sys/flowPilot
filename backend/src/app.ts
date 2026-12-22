import cors, { type CorsOptions } from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { API_PREFIX } from './constants/http';
import { globalErrorHandler, notFoundHandler } from './middlewares/error-handler';
import { apiRateLimiter } from './middlewares/rate-limiter';
import { requestLogger } from './middlewares/request-logger';
import { apiRouter } from './routes';
import { razorpayWebhookRouter } from './routes/billing.routes';
import { AppError } from './utils/app-error';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const corsOptions: CorsOptions = {
    origin: (origin, callback) => {
      if (!origin || env.allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(AppError.forbidden(`Origin not allowed by CORS policy: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  };

  app.use(helmet());
  app.use(cors(corsOptions));
  app.use(requestLogger);

  // Mount Razorpay webhook BEFORE express.json() so raw request bytes are preserved for HMAC verification
  app.use(`${API_PREFIX}/billing`, razorpayWebhookRouter);

  app.use(express.json({ limit: env.BODY_SIZE_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: env.BODY_SIZE_LIMIT }));

  app.use(API_PREFIX, apiRateLimiter, apiRouter);

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

export const app = createApp();
export default app;
