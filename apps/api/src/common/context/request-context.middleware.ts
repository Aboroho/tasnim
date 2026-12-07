import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { requestContext } from './request-context';

/**
 * Assigns/propagates a request id and stores request metadata for audit logs.
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.header('x-request-id');
    const requestId = incoming && incoming.length <= 64 ? incoming : randomUUID();
    res.setHeader('x-request-id', requestId);
    requestContext.run(
      {
        requestId,
        ip: req.ip,
        userAgent: req.get('user-agent')?.slice(0, 500),
      },
      () => next(),
    );
  }
}
