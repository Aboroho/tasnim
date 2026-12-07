import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marks a route as accessible without a session. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const SKIP_CSRF_KEY = 'skipCsrf';
/** Used only for session-establishing or provider webhook endpoints. */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);
