import { z } from 'zod';

/** Zod schemas shared between API DTO validation and frontend forms. */

export const phoneSchema = z
  .string()
  .min(1, 'Phone number is required')
  .refine((v) => /^(\+?88)?01[3-9]\d{8}$/.test(v.replace(/[\s-]/g, '')), {
    message: 'Enter a valid Bangladeshi phone number (01XXXXXXXXX)',
  });

export const optionalPhoneSchema = z
  .string()
  .optional()
  .transform((v) => (v === '' ? undefined : v))
  .refine((v) => v === undefined || /^(\+?88)?01[3-9]\d{8}$/.test(v.replace(/[\s-]/g, '')), {
    message: 'Enter a valid Bangladeshi phone number',
  });

export const moneyStringSchema = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'Enter a valid amount with up to 2 decimal places');

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password must be at most 128 characters');

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  search: z.string().trim().max(200).optional(),
  sortBy: z.string().max(60).optional(),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
  storeId: z.string().uuid().optional(),
});

export const productImageInputSchema = z.object({
  url: z.string().min(1),
  altText: z.string().max(200).optional(),
  isPrimary: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const variantInputSchema = z.object({
  id: z.string().uuid().optional(),
  attributeValueIds: z.array(z.string().uuid()).min(1, 'Select a value for each attribute'),
  sku: z.string().max(120).optional(),
  price: moneyStringSchema.optional(),
  purchaseCost: moneyStringSchema.optional(),
  barcode: z.string().max(120).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
  imageUrl: z.string().optional(),
});

export const productFormSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(200),
  baseSku: z.string().trim().min(1, 'Base SKU is required').max(60),
  description: z.string().max(5000).optional(),
  categoryId: z.string().uuid({ message: 'Choose a category' }),
  brandId: z.string().uuid().optional().nullable(),
  sellingPrice: moneyStringSchema,
  discountPrice: moneyStringSchema.optional().nullable(),
  status: z.enum(['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED']).default('DRAFT'),
  attributeIds: z.array(z.string().uuid()).min(1, 'Select at least one attribute'),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const orderItemInputSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10000),
  unitPrice: moneyStringSchema.optional(),
  lineDiscount: moneyStringSchema.optional(),
});

export const orderFormSchema = z.object({
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().min(2, 'Customer name is required').max(200),
  customerPhone: phoneSchema,
  customerAddress: z.string().trim().min(5, 'Delivery address is required').max(500),
  channelId: z.string().uuid({ message: 'Choose a sales channel' }),
  orderDate: z.string().optional(),
  items: z.array(orderItemInputSchema).min(1, 'Add at least one item'),
  orderDiscount: moneyStringSchema.optional(),
  shippingCharge: moneyStringSchema.optional(),
  packagingCharge: moneyStringSchema.optional(),
  notes: z.string().max(2000).optional(),
  paymentMethod: z.enum(['COD', 'CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK']).default('COD'),
  idempotencyKey: z.string().max(100).optional(),
});

export type ProductFormInput = z.infer<typeof productFormSchema>;
export type OrderFormInput = z.infer<typeof orderFormSchema>;

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.length ? issue.path.join('.') : 'form';
    if (!result[path]) result[path] = issue.message;
  }
  return result;
}
