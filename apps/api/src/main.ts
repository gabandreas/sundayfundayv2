import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import express, { Request, Response, NextFunction } from 'express';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';

// Ensure .env is loaded when running in development/local
if (!process.env.DATABASE_URL) {
  const possiblePaths = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../.env'),
  ];
  for (const envPath of possiblePaths) {
    if (fs.existsSync(envPath)) {
      const lines = fs.readFileSync(envPath, 'utf8').split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
          const [key, ...vals] = trimmed.split('=');
          process.env[key.trim()] = vals.join('=').trim().replace(/^["']|["']$/g, '');
        }
      }
      break;
    }
  }
}

const ALLOWED_PROD_ORIGINS = new Set([
  'https://sundayfunday-erp.vercel.app',
  'https://sundayfunday-api.vercel.app',
  'https://erp.sundayfunday.online',
  'https://app.sundayfunday.online',
  'https://api.sundayfunday.online',
  'https://sundayfunday.online',
]);

export function isAllowedCorsOrigin(
  origin: string | undefined,
  extraOrigins: string[] = [],
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  if (!origin) return true;
  if (extraOrigins.includes(origin)) return true;
  if (ALLOWED_PROD_ORIGINS.has(origin)) return true;
  if (/^https:\/\/sundayfunday-[a-z0-9-]+-sundayfunday-org\.vercel\.app$/.test(origin)) {
    return true;
  }
  if (
    nodeEnv !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  ) {
    return true;
  }
  return false;
}

export function applySecurityMiddleware(app: {
  use: (...args: any[]) => any;
  useGlobalPipes: (...args: any[]) => any;
  useGlobalFilters: (...args: any[]) => any;
  enableCors: (...args: any[]) => any;
  getHttpAdapter?: () => { getInstance?: () => { disable?: (s: string) => void } };
}) {
  app.getHttpAdapter?.()?.getInstance?.()?.disable?.('x-powered-by');
  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true, limit: '8mb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incomingReqId = req.headers['x-request-id'];
    const rawReqId = Array.isArray(incomingReqId) ? incomingReqId[0] : incomingReqId;
    const reqId =
      typeof rawReqId === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(rawReqId)
        ? rawReqId
        : crypto.randomUUID();
    res.setHeader('X-Request-Id', reqId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    next();
  });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
    }),
  );

  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : ['http://localhost:3000'];

  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (isAllowedCorsOrigin(origin, corsOrigins)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'idempotency-key',
      'Idempotency-Key',
      'x-device-id',
      'X-Device-Id',
      'x-device-platform',
      'X-Device-Platform',
      'x-app-version',
      'X-App-Version',
      'x-user-id',
      'X-User-Id',
      'x-snapshot-id',
      'X-Snapshot-Id',
      'x-marquee-token',
      'X-Marquee-Token',
      'x-request-id',
      'X-Request-Id',
    ],
    exposedHeaders: ['Authorization', 'X-Idempotency-Replayed', 'X-Request-Id'],
  });
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  applySecurityMiddleware(app);
  await app.listen(process.env.PORT ?? 3001);
}
if (require.main === module) {
  void bootstrap();
}
