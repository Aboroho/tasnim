import { Prisma } from '@prisma/client';
import { buildVariantSku, normalizeBaseSku, normalizeSkuSegment } from '@tasnim/shared';
import { BusinessException, Errors } from '../../common/errors/business.exception';

export interface AttributeWithValues {
  id: string;
  name: string;
  code: string;
  sortOrder: number;
  values: Array<{ id: string; value: string; code: string; sortOrder: number; isActive: boolean }>;
}

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 150);
}

export function attributeValueCode(value: string, fallback?: string): string {
  const code = normalizeSkuSegment(value).toLowerCase().replace(/-/g, '_');
  return code || (fallback ?? 'value');
}

/** Loads attributes with their active values in a stable order. */
export async function loadAttributes(
  client: Pick<Prisma.TransactionClient, 'attribute'>,
  attributeIds: string[],
): Promise<AttributeWithValues[]> {
  const unique = Array.from(new Set(attributeIds));
  const attributes = await client.attribute.findMany({
    where: { id: { in: unique } },
    include: { values: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } } },
  });
  if (attributes.length !== unique.length) {
    throw Errors.validation('One or more attributes do not exist');
  }
  if (attributes.some((attribute) => !attribute.isActive)) {
    throw Errors.validation('Inactive attributes cannot be used for new variants');
  }
  return attributes
    .map((attribute) => ({
      id: attribute.id,
      name: attribute.name,
      code: attribute.code,
      sortOrder: attribute.sortOrder,
      values: attribute.values.map((value) => ({
        id: value.id,
        value: value.value,
        code: value.code,
        sortOrder: value.sortOrder,
        isActive: value.isActive,
      })),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export interface Combination {
  attributeValueIds: string[];
  values: string[];
  attributeIds: string[];
  sku: string;
}

/** Cartesian product of attribute values, ordered by attribute. */
export function buildCombinations(baseSku: string, attributes: AttributeWithValues[]): Combination[] {
  if (attributes.some((attribute) => attribute.values.length === 0)) {
    throw Errors.validation('Every selected attribute must have at least one active value');
  }
  const ordered = [...attributes].sort((a, b) => a.sortOrder - b.sortOrder);
  let combinations: Combination[] = [
    { attributeValueIds: [], values: [], attributeIds: [], sku: normalizeBaseSku(baseSku) },
  ];
  for (const attribute of ordered) {
    const next: Combination[] = [];
    for (const combination of combinations) {
      for (const value of [...attribute.values].sort((a, b) => a.sortOrder - b.sortOrder)) {
        next.push({
          attributeValueIds: [...combination.attributeValueIds, value.id],
          values: [...combination.values, value.value],
          attributeIds: [...combination.attributeIds, attribute.id],
          sku: buildVariantSku(baseSku, [...combination.values, value.value]),
        });
      }
    }
    combinations = next;
  }
  return combinations;
}

/** Validates a single variant's value selection against the product attributes. */
export function validateVariantSelection(
  variantValueIds: string[],
  attributes: AttributeWithValues[],
): { attributeValueIds: string[]; values: string[]; attributeIds: string[] } {
  const uniqueValueIds = Array.from(new Set(variantValueIds));
  if (uniqueValueIds.length !== variantValueIds.length) {
    throw Errors.validation('A variant cannot reference the same attribute value twice');
  }
  if (uniqueValueIds.length !== attributes.length) {
    throw Errors.validation('Each variant must have exactly one value for every product attribute');
  }
  const ordered = [...attributes].sort((a, b) => a.sortOrder - b.sortOrder);
  const attributeIds: string[] = [];
  const attributeValueIds: string[] = [];
  const values: string[] = [];
  const consumed = new Set<string>();

  for (const attribute of ordered) {
    const value = attribute.values.find((candidate) => uniqueValueIds.includes(candidate.id));
    if (!value) {
      throw Errors.validation(`Select a ${attribute.name} value for every variant`);
    }
    if (consumed.has(value.id)) {
      throw Errors.validation('Duplicate attribute selection in variant');
    }
    consumed.add(value.id);
    attributeIds.push(attribute.id);
    attributeValueIds.push(value.id);
    values.push(value.value);
  }
  if (consumed.size !== uniqueValueIds.length) {
    throw Errors.validation('A selected attribute value does not belong to this product');
  }
  return { attributeValueIds, values, attributeIds };
}

export function duplicateSkuError(skus: string[]): BusinessException {
  return new BusinessException(
    'DUPLICATE_SKU',
    'One or more variant SKUs already exist. Choose different values or edit the SKU manually.',
    409,
    { skus: Array.from(new Set(skus)) },
  );
}
