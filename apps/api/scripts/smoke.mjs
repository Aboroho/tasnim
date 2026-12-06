#!/usr/bin/env node
/**
 * Post-boot API smoke test.
 *
 * This is the runtime verification step that cannot run in the build sandbox
 * (no MySQL, no Prisma engine binaries). Run it after migrations, seed and
 * `pnpm dev:api`:
 *
 *   node apps/api/scripts/smoke.mjs
 *   API_BASE=http://127.0.0.1:4000 SEED_ADMIN_EMAIL=... SEED_ADMIN_PASSWORD=... \
 *     node apps/api/scripts/smoke.mjs
 *
 * It performs read-only checks (plus login) and never mutates business data.
 */

const BASE = (process.env.API_BASE ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@tasnim.local';
const PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!';

/** Tiny cookie jar: the API uses session + CSRF cookies. */
const jar = new Map();

function rememberCookies(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  for (const entry of raw) {
    const [pair] = entry.split(';');
    const index = pair.indexOf('=');
    if (index > 0) jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
  }
}

function cookieHeader() {
  return Array.from(jar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

async function request(method, path, body) {
  const headers = { Accept: 'application/json' };
  const cookies = cookieHeader();
  if (cookies) headers.Cookie = cookies;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const csrf = jar.get('tasnim_csrf');
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const started = Date.now();
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  rememberCookies(response);
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { raw: text.slice(0, 200) };
  }
  return { status: response.status, payload, ms: Date.now() - started };
}

let failures = 0;
const results = [];

function check(name, condition, detail) {
  results.push({ name, ok: Boolean(condition), detail });
  if (!condition) failures += 1;
}

async function main() {
  console.log(`API smoke test → ${BASE}\n`);

  const health = await request('GET', '/health');
  check('health', health.status === 200 && health.payload?.success !== false, `HTTP ${health.status}`);

  const unauth = await request('GET', '/api/v1/orders');
  check('unauthenticated order list is rejected', unauth.status === 401, `HTTP ${unauth.status}`);

  const login = await request('POST', '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
  check(
    'login',
    login.status < 300 && Boolean(login.payload?.data?.user),
    `HTTP ${login.status}${login.status >= 400 ? ` ${login.payload?.error?.message ?? ''}` : ''}`,
  );
  check('login sets session cookie', jar.has('tasnim_session'), [...jar.keys()].join(', '));
  check('login sets csrf cookie', jar.has('tasnim_csrf'));

  let activeStoreId = login.payload?.data?.activeStoreId ?? null;
  const stores = login.payload?.data?.stores ?? [];
  if (!activeStoreId && stores.length > 0) {
    const preferred = stores.find((store) => store.isDefault) ?? stores[0];
    const switched = await request('POST', '/api/v1/auth/switch-store', { storeId: preferred.id });
    activeStoreId = switched.payload?.data?.activeStoreId ?? null;
    check('select active store', switched.status < 300 && Boolean(activeStoreId), `HTTP ${switched.status}`);
  } else {
    check('active store already selected', Boolean(activeStoreId), activeStoreId ?? 'none');
  }

  const me = await request('GET', '/api/v1/auth/me');
  const permissions = me.payload?.data?.permissions ?? [];
  check('auth/me', me.status === 200 && Array.isArray(permissions), `HTTP ${me.status}, ${permissions.length} permissions`);
  check(
    'auth/me exposes the active store',
    me.payload?.data?.activeStoreId === activeStoreId,
    `session=${activeStoreId ?? 'none'} me=${me.payload?.data?.activeStoreId ?? 'none'}`,
  );
  check('admin has * permission', permissions.includes('*') || permissions.includes('settings.manage'));

  const readOnly = [
    ['/api/v1/settings/public', 'public settings'],
    ['/api/v1/stores', 'stores'],
    ['/api/v1/categories', 'categories'],
    ['/api/v1/brands', 'brands'],
    ['/api/v1/attributes', 'attributes'],
    ['/api/v1/products?pageSize=5', 'products'],
    ['/api/v1/inventory?pageSize=5', 'inventory balances'],
    ['/api/v1/inventory/summary', 'inventory summary'],
    ['/api/v1/inventory/movements?pageSize=5', 'inventory movements'],
    ['/api/v1/transfers?pageSize=5', 'transfers'],
    ['/api/v1/suppliers?pageSize=5', 'suppliers'],
    ['/api/v1/purchases?pageSize=5', 'purchases'],
    ['/api/v1/orders?pageSize=5', 'orders'],
    ['/api/v1/orders/meta', 'order meta'],
    ['/api/v1/returns?pageSize=5', 'returns'],
    ['/api/v1/exchanges?pageSize=5', 'exchanges'],
    ['/api/v1/couriers/providers', 'courier providers'],
    ['/api/v1/couriers/bookings?pageSize=5', 'courier bookings'],
    ['/api/v1/settlements?pageSize=5', 'settlements'],
    ['/api/v1/customers?pageSize=5', 'customers'],
    ['/api/v1/reports/sales', 'sales report'],
    ['/api/v1/reports/products', 'product report'],
    ['/api/v1/reports/inventory-valuation', 'inventory valuation'],
    ['/api/v1/dashboard/summary', 'dashboard summary'],
    ['/api/v1/settings', 'settings'],
    ['/api/v1/roles', 'roles'],
    ['/api/v1/permissions', 'permissions'],
    ['/api/v1/users?pageSize=5', 'users'],
    ['/api/v1/audit-logs?pageSize=5', 'audit trail'],
    ['/api/v1/variants/search?pageSize=5', 'variant search'],
  ];

  for (const [path, label] of readOnly) {
    const result = await request('GET', path);
    const failureDetail =
      result.status === 200
        ? `${result.ms} ms`
        : `HTTP ${result.status} ${result.payload?.error?.code ?? ''} ${result.payload?.error?.message ?? ''}`.trim();
    check(label, result.status === 200 && result.payload?.success !== false, failureDetail);
    if (result.status === 200 && path === '/api/v1/orders/meta') {
      check('order meta has channels', Array.isArray(result.payload?.data?.channels) && result.payload.data.channels.length > 0);
      check('order meta has defaults', Boolean(result.payload?.data?.defaults?.currency));
    }
    if (result.status === 200 && path === '/api/v1/variants/search?pageSize=5') {
      check('variant search is paginated', Array.isArray(result.payload?.data) && Boolean(result.payload?.meta));
    }
  }

  const courierPing = await request('GET', '/api/v1/couriers/ping');
  check(
    'courier ping (credentials optional)',
    [200, 400, 409, 422, 502].includes(courierPing.status),
    `HTTP ${courierPing.status} ${courierPing.payload?.error?.code ?? ''} — 200 reachable, 502/400 credential/network issue, 409 when Steadfast keys are absent`.trim(),
  );

  const badLogin = await request('POST', '/api/v1/auth/login', { email: EMAIL, password: 'definitely-wrong' });
  check('bad password rejected', [401, 422, 429].includes(badLogin.status), `HTTP ${badLogin.status}`);

  const logout = await request('POST', '/api/v1/auth/logout', {});
  check('logout', logout.status < 300, `HTTP ${logout.status}`);

  const width = Math.max(...results.map((result) => result.name.length));
  for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(width)}  ${result.detail ?? ''}`);
  }
  console.log(`\n${results.length - failures}/${results.length} checks passed.`);

  if (failures) {
    console.error('\nSmoke test failed. Check API logs and docs/operations/runbook.md.');
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Smoke test crashed: ${error.message}`);
  console.error('Is the API running and is DATABASE_URL reachable?');
  process.exitCode = 1;
});
