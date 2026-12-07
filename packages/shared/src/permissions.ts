/**
 * Configurable permission catalog.
 *
 * Permissions are seeded into the database (`Permission` table) and mapped to
 * roles via `RolePermission`. The API always re-checks permissions server side;
 * the frontend only uses this list to hide/disable UI it cannot use.
 */
export const PERMISSION_GROUPS = [
  'product',
  'inventory',
  'purchase',
  'order',
  'courier',
  'settlement',
  'return',
  'exchange',
  'customer',
  'report',
  'employee',
  'user',
  'store',
  'settings',
  'audit',
  'accounting',
] as const;
export type PermissionGroup = (typeof PERMISSION_GROUPS)[number];

export interface PermissionDefinition {
  key: string;
  group: PermissionGroup;
  label: string;
  description: string;
}

export const PERMISSIONS: PermissionDefinition[] = [
  { key: 'product.view', group: 'product', label: 'View products', description: 'Browse catalog, products and variants.' },
  { key: 'product.manage', group: 'product', label: 'Manage products', description: 'Create and edit products, categories, brands and attributes.' },
  { key: 'product.archive', group: 'product', label: 'Archive products', description: 'Archive or permanently delete unreferenced products.' },
  { key: 'inventory.view', group: 'inventory', label: 'View inventory', description: 'View stock balances and movement history.' },
  { key: 'inventory.adjust', group: 'inventory', label: 'Adjust stock', description: 'Create stock adjustments and damage records.' },
  { key: 'inventory.transfer', group: 'inventory', label: 'Manage transfers', description: 'Create, dispatch and receive store transfers.' },
  { key: 'inventory.transfer.discrepancy', group: 'inventory', label: 'Approve transfer discrepancies', description: 'Authorize receipts that differ from dispatch.' },
  { key: 'purchase.view', group: 'purchase', label: 'View purchases', description: 'View purchases, suppliers and receipts.' },
  { key: 'purchase.manage', group: 'purchase', label: 'Manage purchases', description: 'Create and edit purchases and suppliers.' },
  { key: 'purchase.receive', group: 'purchase', label: 'Receive purchases', description: 'Record purchase receipts and additional costs.' },
  { key: 'order.view', group: 'order', label: 'View orders', description: 'View orders, items and status history.' },
  { key: 'order.create', group: 'order', label: 'Create orders', description: 'Create and import orders.' },
  { key: 'order.edit', group: 'order', label: 'Edit orders', description: 'Edit orders before dispatch.' },
  { key: 'order.cancel', group: 'order', label: 'Cancel orders', description: 'Cancel eligible orders and release reservations.' },
  { key: 'order.status', group: 'order', label: 'Change order status', description: 'Move orders through allowed lifecycle transitions.' },
  { key: 'order.dispatch', group: 'order', label: 'Dispatch orders', description: 'Dispatch order items from the active store.' },
  { key: 'order.delivery', group: 'order', label: 'Record delivery outcomes', description: 'Record item-level delivery and return outcomes.' },
  { key: 'courier.view', group: 'courier', label: 'View couriers', description: 'View courier bookings and tracking.' },
  { key: 'courier.book', group: 'courier', label: 'Book couriers', description: 'Create single and bulk courier bookings.' },
  { key: 'courier.track', group: 'courier', label: 'Sync tracking', description: 'Refresh courier tracking information.' },
  { key: 'settlement.view', group: 'settlement', label: 'View settlements', description: 'View settlement batches and history.' },
  { key: 'settlement.fetch', group: 'settlement', label: 'Fetch settlements', description: 'Fetch Payment IDs from the courier provider.' },
  { key: 'settlement.confirm', group: 'settlement', label: 'Confirm settlements', description: 'Confirm settlement allocations onto orders.' },
  { key: 'settlement.correct', group: 'settlement', label: 'Correct settlements', description: 'Authorized corrections to confirmed settlements.' },
  { key: 'return.view', group: 'return', label: 'View returns', description: 'View returns and inspections.' },
  { key: 'return.manage', group: 'return', label: 'Manage returns', description: 'Create returns and record physical receipt.' },
  { key: 'return.inspect', group: 'return', label: 'Inspect returns', description: 'Accept or reject returned goods and restock.' },
  { key: 'exchange.view', group: 'exchange', label: 'View exchanges', description: 'View exchanges.' },
  { key: 'exchange.manage', group: 'exchange', label: 'Manage exchanges', description: 'Create exchanges and replacement fulfilments.' },
  { key: 'customer.view', group: 'customer', label: 'View customers', description: 'Search and view customers.' },
  { key: 'customer.manage', group: 'customer', label: 'Manage customers', description: 'Create and edit customers.' },
  { key: 'report.view', group: 'report', label: 'View store reports', description: 'View dashboards and reports for assigned stores.' },
  { key: 'report.view_all', group: 'report', label: 'View business-wide reports', description: 'View reports across every store.' },
  { key: 'report.export', group: 'report', label: 'Export reports', description: 'Export report data as CSV.' },
  { key: 'employee.view', group: 'employee', label: 'View employees', description: 'View employee records.' },
  { key: 'employee.manage', group: 'employee', label: 'Manage employees', description: 'Create and edit employees.' },
  { key: 'user.view', group: 'user', label: 'View users', description: 'View user accounts and assignments.' },
  { key: 'user.manage', group: 'user', label: 'Manage users', description: 'Create users, assign roles and stores.' },
  { key: 'role.manage', group: 'user', label: 'Manage roles', description: 'Create roles and edit permission mappings.' },
  { key: 'store.switch', group: 'store', label: 'Switch active store', description: 'Switch between assigned stores.' },
  { key: 'settings.view', group: 'settings', label: 'View settings', description: 'View channels and system settings.' },
  { key: 'settings.manage', group: 'settings', label: 'Manage settings', description: 'Edit channels and system settings.' },
  { key: 'audit.view', group: 'audit', label: 'View audit history', description: 'Read the immutable audit trail.' },
  { key: 'accounting.view', group: 'accounting', label: 'View accounting', description: 'View chart of accounts, periods, journals and pending accounting events.' },
  { key: 'accounting.configure', group: 'accounting', label: 'Configure accounting', description: 'Manage chart of accounts and accountant-approved posting mappings.' },
  { key: 'accounting.journal.create', group: 'accounting', label: 'Create manual journals', description: 'Create balanced draft manual journals.' },
  { key: 'accounting.journal.post', group: 'accounting', label: 'Post manual journals', description: 'Post balanced journals into an open period.' },
  { key: 'accounting.period.close', group: 'accounting', label: 'Close accounting periods', description: 'Close accounting periods after review.' },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

/** Default role templates. Roles remain editable in the database. */
export const DEFAULT_ROLES: Array<{
  key: string;
  name: string;
  description: string;
  permissions: string[] | '*';
}> = [
  {
    key: 'ADMIN',
    name: 'Admin',
    description: 'Full access across all assigned stores, including settings and audit.',
    permissions: '*',
  },
  {
    key: 'MANAGER',
    name: 'Manager',
    description: 'Runs day-to-day store operations, purchasing, orders and staff.',
    permissions: [
      'product.view', 'product.manage', 'product.archive',
      'inventory.view', 'inventory.adjust', 'inventory.transfer', 'inventory.transfer.discrepancy',
      'purchase.view', 'purchase.manage', 'purchase.receive',
      'order.view', 'order.create', 'order.edit', 'order.cancel', 'order.status', 'order.dispatch', 'order.delivery',
      'courier.view', 'courier.book', 'courier.track',
      'settlement.view', 'settlement.fetch', 'settlement.confirm',
      'return.view', 'return.manage', 'return.inspect',
      'exchange.view', 'exchange.manage',
      'customer.view', 'customer.manage',
      'report.view', 'report.export',
      'employee.view', 'employee.manage',
      'user.view', 'store.switch', 'settings.view', 'audit.view',
    ],
  },
  {
    key: 'SALES',
    name: 'Sales',
    description: 'Store sales: orders, customers and courier booking.',
    permissions: [
      'product.view', 'inventory.view',
      'order.view', 'order.create', 'order.edit', 'order.status', 'order.delivery',
      'courier.view', 'courier.book', 'settlement.view',
      'return.view', 'return.manage', 'exchange.view',
      'customer.view', 'customer.manage', 'report.view', 'store.switch',
    ],
  },
  {
    key: 'INVENTORY',
    name: 'Inventory',
    description: 'Stock receiving, transfers, adjustments and returns inspection.',
    permissions: [
      'product.view', 'inventory.view', 'inventory.adjust', 'inventory.transfer',
      'purchase.view', 'purchase.receive', 'order.view',
      'return.view', 'return.inspect', 'report.view', 'store.switch',
    ],
  },
  {
    key: 'COURIER',
    name: 'Courier',
    description: 'Courier booking, tracking and settlement operations.',
    permissions: [
      'order.view', 'order.status', 'order.delivery',
      'courier.view', 'courier.book', 'courier.track',
      'settlement.view', 'settlement.fetch', 'settlement.confirm',
      'report.view', 'store.switch',
    ],
  },
  {
    key: 'ACCOUNTANT',
    name: 'Accountant',
    description: 'Accounting access and authorized journal/period duties; no operational module permissions by default.',
    permissions: [
      'accounting.view', 'accounting.configure', 'accounting.journal.create',
      'accounting.journal.post', 'accounting.period.close', 'report.view', 'report.export',
    ],
  },
  {
    key: 'VIEWER',
    name: 'Viewer',
    description: 'Read-only access to store data.',
    permissions: [
      'product.view', 'inventory.view', 'purchase.view', 'order.view',
      'courier.view', 'settlement.view', 'return.view', 'exchange.view',
      'customer.view', 'report.view', 'store.switch',
    ],
  },
];

/** Permission keys are dot-separated; `store.switch` needs an explicit grant. */
export function hasPermission(granted: readonly string[], required: string): boolean {
  return granted.includes(required) || granted.includes('*');
}

export function hasAnyPermission(granted: readonly string[], required: readonly string[]): boolean {
  return required.some((r) => hasPermission(granted, r));
}
