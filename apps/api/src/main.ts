import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { BusinessException } from './common/errors/business.exception';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger:
      process.env.NODE_ENV === 'production'
        ? ['error', 'warn', 'log']
        : ['error', 'warn', 'log', 'debug'],
  });
  const config = app.get(ConfigService);

  app.disable('x-powered-by');
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/live'] });

  if (config.get('TRUST_PROXY') === 'true') {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());

  const origins = String(config.get('CORS_ORIGINS') ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || origins.includes(origin)) return callback(null, true);
      return callback(new Error('Origin is not allowed by CORS policy'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Store-Id', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: false,
      exceptionFactory: (errors) => {
        const flatten = (list: typeof errors, parent = ''): Array<{ field: string; messages: string[] }> =>
          list.flatMap((error) => {
            const path = parent ? `${parent}.${error.property}` : error.property;
            const own = error.constraints ? [{ field: path, messages: Object.values(error.constraints) }] : [];
            return [...own, ...flatten(error.children ?? [], path)];
          });
        return new BusinessException('VALIDATION_ERROR', 'Validation failed', 422, flatten(errors));
      },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());

  const uploadDir = resolve(config.get<string>('UPLOAD_DIR') ?? './uploads');
  mkdirSync(uploadDir, { recursive: true });
  app.useStaticAssets(uploadDir, { prefix: '/uploads/', maxAge: '7d' });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Tasnim Business Management API')
    .setDescription(
      'Multi-store shoes & bags management API. Store-scoped endpoints require an active store ' +
        'selected through POST /auth/switch-store. Permissions are enforced server side.',
    )
    .setVersion('1.0.0')
    .addCookieAuth('tasnim_session', { type: 'apiKey', in: 'cookie' }, 'session')
    .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'bearer')
    .addTag('auth')
    .addTag('users')
    .addTag('roles')
    .addTag('stores')
    .addTag('employees')
    .addTag('products')
    .addTag('inventory')
    .addTag('purchases')
    .addTag('orders')
    .addTag('returns')
    .addTag('exchanges')
    .addTag('couriers')
    .addTag('settlements')
    .addTag('reports')
    .addTag('audit')
    .addTag('settings')
    .addTag('uploads')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    useGlobalPrefix: false,
    swaggerOptions: { persistAuthorization: true },
  });

  app.enableShutdownHooks();

  const port = Number(config.get('PORT') ?? 4000);
  await app.listen(port, '0.0.0.0');
  logger.log(`API listening on http://0.0.0.0:${port}/api/v1 (docs at /api/docs)`);
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('Fatal boot error', error);
  process.exit(1);
});
