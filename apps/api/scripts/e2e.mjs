#!/usr/bin/env node
/**
 * End-to-end business-flow test.
 *
 * Unlike scripts/smoke.mjs (read-only checks), this drives the real inventory
 * and order lifecycle through the HTTP API against a migrated + seeded MySQL
 * database:
 *
 *   catalog → product/variant → purchase → confirm → receive
 *   → order (idempotent) → oversell guard → confirm → dispatch → delivery
 *   → return → physical receipt → inspection
 *   → exchange (replacement order reserves stock)
 *   → store transfer → dispatch → receive at the second store
 *   → reports reflect the movements
 *
 * Every record it creates is namespaced with a unique suffix, so repeated runs
 * are safe; it never edits seeded catalog data and never touches settlements or
 * a real courier. Run it after the API is booted:
 *
 *   node apps/api/scripts/e2e.mjs
 *   API_BASE=http://127.0.0.1:4000 SEED_ADMIN_EMAIL=... SEED_ADMIN_PASSWORD=... \
 *     node apps/api/scripts/e2e.mjs
 */

const BASE = (process.env.API_BASE ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@tasnim.local';
const PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!';

const jar = new Map();
let passed = 0;
let failed = 0;

function rememberCookies(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  for (const entry of raw) {
    const [pair] = entry.split(';');
    const index = pair.indexOf('=');
    if (index > 0) jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
  }
}

async function rawRequest(method, path, body) {
  const headers = { Accept: 'application/json' };
  const cookies = Array.from(jar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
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
    payload = { raw: text.slice(0, 500) };
  }
  return { status: response.status, payload, ms: Date.now() - started };
}

class ApiError extends Error {
  constructor(label, result) {
    const detail = result.payload?.error;
    super(
      `${label} failed: HTTP ${result.status}${detail ? ` ${detail.code ?? ''} ${detail.message ?? ''}` : ''}`,
    );
    this.result = result;
  }
}

/** Perform a request and require a 2xx envelope; returns `data`. */
async function api(method, path, body, expected = null) {
  const result = await rawRequest(method, path, body);
  if (result.status >= 400) throw new ApiError(`${method} ${path}`, result);
  if (expected) assert(path, result.status === expected, `HTTP ${result.status}`);
  return result.payload?.data;
}

function check(label, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
  return Boolean(condition);
}

function assert(label, condition, detail) {
  if (!check(label, condition, detail)) {
    throw new Error(`Assertion failed: ${label}${detail ? ` (${detail})` : ''}`);
  }
}

async function expectFailure(label, method, path, body, expected) {
  const result = await rawRequest(method, path, body);
  const code = result.payload?.error?.code;
  const ok =
    result.status === expected.status && (!expected.code || code === expected.code);
  check(
    label,
    ok,
    ok
      ? `HTTP ${result.status} ${code ?? ''}`
      : `expected HTTP ${expected.status}${expected.code ? ` ${expected.code}` : ''}, got HTTP ${result.status} ${code ?? ''} ${result.payload?.error?.message ?? ''}`,
  );
  return ok;
}

function balanceFor(payload, storeId) {
  return payload?.balances?.find((balance) => balance.storeId === storeId);
}

async function main() {
  console.log(`E2E business flow → ${BASE}\n`);
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)
    .toString(36)}`.toUpperCase();
  const sku = `E2E-${stamp}`;
  const variantSku = `${sku}-38`;
  const phone = `017${String(Math.floor(10000000 + Math.random() * 89999999))}`;
  const idempotencyKey = `e2e-${stamp}`;

  // ── Auth + store context ────────────────────────────────────────────────
  const health = await rawRequest('GET', '/health');
  check('health', health.status === 200, `HTTP ${health.status}`);

  const login = await api('POST', '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
  let activeStoreId = login.activeStoreId;
  if (!activeStoreId) {
    const preferred = login.stores.find((store) => store.isDefault) ?? login.stores[0];
    const switched = await api('POST', '/api/v1/auth/switch-store', {
      storeId: preferred.id,
    });
    activeStoreId = switched.activeStoreId;
  }
  const storeA = login.stores.find((store) => store.id === activeStoreId);
  const storeB = login.stores.find((store) => store.id !== activeStoreId);
  assert('signed in with an active store', Boolean(activeStoreId && storeA), storeA?.name);

  const channels = await api('GET', '/api/v1/settings/sales-channels');
  assert('a sales channel exists', Array.isArray(channels) && channels.length > 0);
  const channelId = channels[0].id;

  const categories = await api('GET', '/api/v1/categories?pageSize=1');
  const categoryId = categories.items?.[0]?.id ?? categories[0]?.id;
  assert('a category exists for the new product', Boolean(categoryId));

  // ── Catalog: category-scoped attribute + product/variant ────────────────
  const attribute = await api('POST', '/api/v1/attributes', {
    name: `E2E Size ${stamp}`,
    code: `e2e${stamp.toLowerCase()}`,
    values: [{ value: '38' }],
  });
  const valueIds = (attribute.values ?? []).map((value) => value.id);
  assert('attribute values created', valueIds.length === 1);

  const product = await api('POST', '/api/v1/products', {
    name: `E2E Product ${stamp}`,
    baseSku: sku,
    categoryId,
    sellingPrice: '1500.00',
    status: 'ACTIVE',
    attributeIds: [attribute.id],
    variants: [
      {
        attributeValueIds: valueIds,
        sku: variantSku,
        price: '1500.00',
        purchaseCost: '800.500000',
      },
    ],
  });
  const variant = product.variants?.[0];
  assert('product variant created', Boolean(variant?.id), variant?.sku ?? 'missing variant');
  const variantId = variant.id;

  // ── Purchasing: supplier → purchase → confirm → receive ────────────────
  const supplier = await api('POST', '/api/v1/suppliers', {
    name: `E2E Supplier ${stamp}`,
    phone: '01700000000',
  });

  const purchase = await api('POST', '/api/v1/purchases', {
    supplierId: supplier.id,
    purchaseDate: new Date().toISOString(),
    items: [{ variantId, quantity: 5, unitCost: '800.500000' }],
    additionalCosts: [
      {
        type: 'FREIGHT',
        description: 'E2E inbound freight',
        amount: '100.00',
        allocationBasis: 'QUANTITY',
        isInventoryCost: true,
        approved: true,
      },
    ],
  });
  check('purchase created as draft', purchase.status === 'DRAFT', purchase.status);
  const purchaseItemId = purchase.items?.[0]?.id;
  assert('purchase line returned', Boolean(purchaseItemId));

  const confirmedPurchase = await api('POST', `/api/v1/purchases/${purchase.id}/confirm`);
  check('purchase confirmed', confirmedPurchase.status === 'CONFIRMED', confirmedPurchase.status);

  const firstReceipt = await api('POST', `/api/v1/purchases/${purchase.id}/receive`, {
    items: [{ purchaseItemId, receivedQty: 2 }],
  });
  check('partial receipt recorded', firstReceipt.status === 'PARTIALLY_RECEIVED', firstReceipt.status);

  let stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
  let balanceA = balanceFor(stock, storeA.id);
  check('partial receipt moved only received units', balanceA?.onHand === 2, `onHand=${balanceA?.onHand}`);

  const receivedPurchase = await api('POST', `/api/v1/purchases/${purchase.id}/receive`, {
    items: [{ purchaseItemId, receivedQty: 3 }],
  });
  check(
    'purchase fully received',
    receivedPurchase.status === 'FULLY_RECEIVED',
    receivedPurchase.status,
  );

  const completedPurchase = await api('POST', `/api/v1/purchases/${purchase.id}/complete`);
  check('purchase completed', completedPurchase.status === 'COMPLETED', completedPurchase.status);

  stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
  balanceA = balanceFor(stock, storeA.id);
  assert('received stock landed in the active store', balanceA?.onHand === 5, `onHand=${balanceA?.onHand}`);
  check(
    'landed freight is in the weighted average cost',
    Number(stock.variant.averageCost) === 820.5,
    stock.variant.averageCost,
  );

  await expectFailure(
    'additional costs are locked after receipt',
    'POST',
    `/api/v1/purchases/${purchase.id}/costs`,
    { type: 'OTHER', amount: '10.00' },
    { status: 409, code: 'PURCHASE_COSTS_LOCKED' },
  );

  // ── Orders: create (idempotent), reserve, oversell guard, ship, deliver ─
  const orderBody = {
    customerName: `E2E Customer ${stamp}`,
    customerPhone: phone,
    customerAddress: 'House 1, Road 2, Dhanmondi, Dhaka',
    channelId,
    items: [{ variantId, quantity: 2, unitPrice: '1500.00' }],
    shippingCharge: '60.00',
    paidAmount: '500.00',
    paymentMethod: 'COD',
    idempotencyKey,
  };
  const order = await api('POST', '/api/v1/orders', orderBody);
  check('order created as pending', order.status === 'PENDING', order.status);
  check('order total uses server pricing', Number(order.totalAmount) === 3060, order.totalAmount);
  check('COD amount computed', Number(order.codAmount) === 2560, order.codAmount);
  const orderItemId = order.items?.[0]?.id;
  assert('order item returned', Boolean(orderItemId));

  const replay = await api('POST', '/api/v1/orders', orderBody);
  check('idempotency key returns the same order', replay.id === order.id, `${order.id} vs ${replay.id}`);

  await expectFailure('oversell rejected', 'POST', '/api/v1/orders', {
    ...orderBody,
    idempotencyKey: `${idempotencyKey}-oversell`,
    items: [{ variantId, quantity: 999 }],
  }, { status: 409, code: 'INSUFFICIENT_STOCK' });

  stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
  balanceA = balanceFor(stock, storeA.id);
  check('order reserved stock', balanceA?.reserved === 2, `reserved=${balanceA?.reserved}`);
  check('available never negative', balanceA?.available === 3, `available=${balanceA?.available}`);

  const confirmedOrder = await api('POST', `/api/v1/orders/${order.id}/status`, {
    status: 'CONFIRMED',
  });
  check('order confirmed', confirmedOrder.status === 'CONFIRMED', confirmedOrder.status);

  const dispatched = await api('POST', `/api/v1/orders/${order.id}/dispatch`, {});
  check('order dispatched', dispatched.status === 'DISPATCHED', dispatched.status);

  await expectFailure('dispatched order cannot be cancelled', 'POST', `/api/v1/orders/${order.id}/cancel`, {
    reason: 'E2E guard check',
  }, { status: 409, code: 'ORDER_NOT_CANCELLABLE' });

  const delivered = await api('POST', `/api/v1/orders/${order.id}/delivery-outcomes`, {
    items: [{ orderItemId, deliveredQty: 2 }],
    courierStatus: 'delivered',
  });
  check('order delivered', delivered.status === 'DELIVERED', delivered.status);

  stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
  balanceA = balanceFor(stock, storeA.id);
  check(
    'dispatch cleared reserved and courier stock',
    balanceA?.reserved === 0 && balanceA?.withCourier === 0 && balanceA?.onHand === 3,
    `onHand=${balanceA?.onHand} reserved=${balanceA?.reserved} courier=${balanceA?.withCourier}`,
  );

  // ── Returns: request → expected → physical receipt → inspection ─────────
  const returnRecord = await api('POST', '/api/v1/returns', {
    orderId: order.id,
    reason: 'WRONG_SIZE',
    source: 'CUSTOMER',
    items: [{ orderItemId, expectedQty: 1 }],
  });
  check('return requested', returnRecord.status === 'REQUESTED', returnRecord.status);
  const returnItemId = returnRecord.items?.[0]?.id;
  assert('return line returned', Boolean(returnItemId));

  await expectFailure('return quantity cannot exceed sold quantity', 'POST', '/api/v1/returns', {
    orderId: order.id,
    reason: 'WRONG_SIZE',
    items: [{ orderItemId, expectedQty: 99 }],
  }, { status: 422 });

  const expectedReturn = await api('POST', `/api/v1/returns/${returnRecord.id}/expect`);
  check('return expected', expectedReturn.status === 'EXPECTED', expectedReturn.status);

  const receivedReturn = await api('POST', `/api/v1/returns/${returnRecord.id}/receive`, {
    items: [{ returnItemId, receivedQty: 1 }],
  });
  check('return physically received', receivedReturn.status === 'RECEIVED', receivedReturn.status);

  const inspectedReturn = await api('POST', `/api/v1/returns/${returnRecord.id}/inspect`, {
    items: [{ returnItemId, acceptedQty: 1, condition: 'SELLABLE' }],
  });
  check('return inspected and accepted', inspectedReturn.status === 'ACCEPTED', inspectedReturn.status);

  stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
  balanceA = balanceFor(stock, storeA.id);
  check('accepted return restocked', balanceA?.onHand === 4, `onHand=${balanceA?.onHand}`);

  // ── Exchanges: replacement order + reservation ──────────────────────────
  const exchange = await api('POST', '/api/v1/exchanges', {
    returnId: returnRecord.id,
    replacements: [{ variantId, quantity: 1, unitPrice: '1500.00' }],
    notes: 'E2E replacement',
  });
  check('exchange created', Boolean(exchange.reference), exchange.reference);
  check(
    'exchange keeps the original order intact',
    exchange.originalOrderId === order.id,
    exchange.originalOrderId,
  );
  check(
    'replacement order is separate',
    Boolean(exchange.replacementOrderId) && exchange.replacementOrderId !== order.id,
    exchange.replacementOrderId,
  );

  stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
  balanceA = balanceFor(stock, storeA.id);
  check('replacement reserved returned stock', balanceA?.reserved === 1, `reserved=${balanceA?.reserved}`);

  // ── Transfers: source dispatch → destination receipt ────────────────────
  if (storeB) {
    const transfer = await api('POST', '/api/v1/transfers', {
      toStoreId: storeB.id,
      items: [{ variantId, quantity: 1 }],
    });
    check('transfer drafted', transfer.status === 'DRAFT', transfer.status);
    const transferItemId = transfer.items?.[0]?.id;
    assert('transfer line returned', Boolean(transferItemId));

    const sent = await api('POST', `/api/v1/transfers/${transfer.id}/dispatch`, {});
    check('transfer dispatched', sent.status === 'DISPATCHED', sent.status);

    stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
    balanceA = balanceFor(stock, storeA.id);
    check('source stock left on hand', balanceA?.onHand === 3, `onHand=${balanceA?.onHand}`);
    check('stock is in transit', balanceA?.inTransitOut === 1, `inTransitOut=${balanceA?.inTransitOut}`);

    await api('POST', '/api/v1/auth/switch-store', { storeId: storeB.id });
    const arrived = await api('POST', `/api/v1/transfers/${transfer.id}/receive`, {
      items: [{ transferItemId, receivedQty: 1 }],
    });
    check('transfer received', arrived.status === 'RECEIVED', arrived.status);

    stock = await api('GET', `/api/v1/inventory/variants/${variantId}`);
    const balanceB = balanceFor(stock, storeB.id);
    check('destination stock increased', balanceB?.onHand === 1, `onHand=${balanceB?.onHand}`);
    await api('POST', '/api/v1/auth/switch-store', { storeId: storeA.id });
  } else {
    console.log('SKIP  transfer flow — the admin session has only one store');
  }

  // ── Reporting / audit reflect the executed flow ─────────────────────────
  const sales = await api('GET', '/api/v1/reports/sales');
  check(
    'sales report counts the delivered order',
    sales.totals?.orders >= 1 && Number(sales.totals?.grossSales) >= 3060,
    `orders=${sales.totals?.orders} gross=${sales.totals?.grossSales}`,
  );

  const valuation = await api('GET', '/api/v1/reports/inventory-valuation');
  const valuationRows = valuation.rows ?? valuation.items ?? valuation;
  check(
    'inventory valuation includes the variant at cost',
    Array.isArray(valuationRows) &&
      valuationRows.some((row) => row.variantId === variantId || row.variant?.id === variantId),
    `${valuationRows?.length ?? 0} rows`,
  );

  const audit = await api(
    'GET',
    `/api/v1/audit-logs?entityType=Order&entityId=${order.id}&pageSize=10`,
  );
  const auditRows = Array.isArray(audit) ? audit : audit?.items ?? [];
  check(
    'audit trail recorded the order flow',
    auditRows.some((entry) => entry.entityType === 'Order' && entry.entityId === order.id),
    `${auditRows.length} entries`,
  );

  console.log(`\nE2E complete: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  failed += 1;
  console.error(`\nE2E aborted: ${error.message}`);
  if (error.result?.payload) {
    console.error(JSON.stringify(error.result.payload, null, 2).slice(0, 4000));
  }
  process.exitCode = 1;
});
