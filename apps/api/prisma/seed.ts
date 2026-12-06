/**
 * Idempotent seed script.
 *
 * Reference data (permissions, roles, stores, channels, attributes, categories)
 * is safe to run repeatedly. The admin password is only set when the admin user
 * is first created; rotating it afterwards happens through the application.
 *
 * Demo products are only created when SEED_DEMO_DATA=true.
 */
import { PrismaClient, Prisma } from '@prisma/client';
import { hashSync } from 'bcryptjs';
import { DEFAULT_ROLES, PERMISSIONS, buildVariantSku } from '@tasnim/shared';

const prisma = new PrismaClient();

const slug = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

async function seedPermissions() {
  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: { group: permission.group, label: permission.label, description: permission.description },
      create: {
        key: permission.key,
        group: permission.group,
        label: permission.label,
        description: permission.description,
      },
    });
  }
  return prisma.permission.findMany();
}

async function seedRoles() {
  const permissions = await prisma.permission.findMany();
  const byKey = new Map(permissions.map((permission) => [permission.key, permission.id]));

  for (const role of DEFAULT_ROLES) {
    const saved = await prisma.role.upsert({
      where: { key: role.key },
      update: { name: role.name, description: role.description, isSystem: true },
      create: { key: role.key, name: role.name, description: role.description, isSystem: true },
    });
    const keys = role.permissions === '*' ? permissions.map((permission) => permission.key) : role.permissions;
    await prisma.rolePermission.deleteMany({ where: { roleId: saved.id } });
    const rows = keys
      .map((key) => byKey.get(key))
      .filter((id): id is string => Boolean(id))
      .map((permissionId) => ({ roleId: saved.id, permissionId }));
    if (rows.length) await prisma.rolePermission.createMany({ data: rows, skipDuplicates: true });
  }
}

async function seedStores() {
  const dhaka = await prisma.store.upsert({
    where: { code: 'DHAKA-01' },
    update: {},
    create: {
      code: 'DHAKA-01',
      name: 'Tasnim Dhaka Store',
      address: 'Dhaka, Bangladesh',
      phone: '01700000000',
      metadata: { timezone: 'Asia/Dhaka', kind: 'PHYSICAL' },
    },
  });
  const online = await prisma.store.upsert({
    where: { code: 'ONLINE-01' },
    update: {},
    create: {
      code: 'ONLINE-01',
      name: 'Tasnim Online & Warehouse',
      address: 'Dhaka, Bangladesh',
      phone: '01700000001',
      metadata: { timezone: 'Asia/Dhaka', kind: 'ONLINE' },
    },
  });
  return { dhaka, online };
}

async function seedAdmin(stores: Array<{ id: string }>) {
  const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@tasnim.local').toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!';
  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'ADMIN' } });
  const existing = await prisma.user.findUnique({ where: { email } });

  const user =
    existing ??
    (await prisma.user.create({
      data: {
        email,
        name: 'Business Admin',
        passwordHash: hashSync(password, 12),
        status: 'ACTIVE',
        mustChangePassword: true,
      },
    }));

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });

  for (const [index, store] of stores.entries()) {
    await prisma.userStore.upsert({
      where: { userId_storeId: { userId: user.id, storeId: store.id } },
      update: { isDefault: index === 0 ? true : undefined },
      create: { userId: user.id, storeId: store.id, isDefault: index === 0 },
    });
  }
  return user;
}

async function seedChannels() {
  const channels = [
    { code: 'FACEBOOK', name: 'Facebook', sortOrder: 1 },
    { code: 'WEBSITE', name: 'Website', sortOrder: 2 },
    { code: 'OFFLINE', name: 'Walk-in / Offline', sortOrder: 3 },
    { code: 'WHATSAPP', name: 'WhatsApp', sortOrder: 4 },
    { code: 'PHONE', name: 'Phone order', sortOrder: 5 },
  ];
  for (const channel of channels) {
    await prisma.salesChannel.upsert({
      where: { code: channel.code },
      update: { name: channel.name, sortOrder: channel.sortOrder },
      create: channel,
    });
  }
}

async function seedCatalogReference() {
  const categories = [
    { name: 'Heels', sortOrder: 1 },
    { name: 'Flats', sortOrder: 2 },
    { name: 'Sandals & Slippers', sortOrder: 3 },
    { name: 'Sneakers', sortOrder: 4 },
    { name: 'Bags', sortOrder: 5 },
    { name: 'Wallets & Clutches', sortOrder: 6 },
    { name: 'Accessories', sortOrder: 7 },
  ];
  for (const category of categories) {
    await prisma.category.upsert({
      where: { slug: slug(category.name) },
      update: { name: category.name, sortOrder: category.sortOrder },
      create: { name: category.name, slug: slug(category.name), sortOrder: category.sortOrder },
    });
  }

  const brands = ['Tasnim Select', 'Local Artisan', 'Imported'];
  for (const brand of brands) {
    await prisma.brand.upsert({
      where: { slug: slug(brand) },
      update: { name: brand },
      create: { name: brand, slug: slug(brand) },
    });
  }

  const attributeDefs: Array<{ name: string; code: string; values: Array<{ value: string; code: string }> }> = [
    {
      name: 'Color',
      code: 'color',
      values: ['Black', 'Nude', 'White', 'Brown', 'Red', 'Gold', 'Silver', 'Beige'].map((value) => ({
        value,
        code: slug(value),
      })),
    },
    {
      name: 'Shoe Size',
      code: 'shoe-size',
      values: ['35', '36', '37', '38', '39', '40', '41', '42'].map((value) => ({ value, code: `eu-${value}` })),
    },
    {
      name: 'Bag Size',
      code: 'bag-size',
      values: ['Mini', 'Small', 'Medium', 'Large', 'Oversized'].map((value) => ({ value, code: slug(value) })),
    },
  ];

  for (const [definitionIndex, definition] of attributeDefs.entries()) {
    const attribute = await prisma.attribute.upsert({
      where: { code: definition.code },
      update: { name: definition.name, sortOrder: definitionIndex },
      create: { name: definition.name, code: definition.code, sortOrder: definitionIndex },
    });
    for (const [valueIndex, value] of definition.values.entries()) {
      await prisma.attributeValue.upsert({
        where: { attributeId_code: { attributeId: attribute.id, code: value.code } },
        update: { value: value.value, sortOrder: valueIndex },
        create: {
          attributeId: attribute.id,
          value: value.value,
          code: value.code,
          sortOrder: valueIndex,
        },
      });
    }
  }
}

async function seedSettings() {
  const settings: Array<{ key: string; value: Prisma.InputJsonValue; description: string }> = [
    { key: 'business.name', value: 'Tasnim', description: 'Business display name' },
    { key: 'business.currency', value: 'BDT', description: 'Currency code' },
    { key: 'business.timezone', value: 'Asia/Dhaka', description: 'Business timezone' },
    { key: 'business.phone', value: '01700000000', description: 'Public contact phone' },
    { key: 'ui.low_stock_threshold', value: 3, description: 'Default low stock warning threshold' },
    { key: 'orders.default_shipping_charge', value: 80, description: 'Default shipping charge (Dhaka)' },
    { key: 'orders.default_packaging_charge', value: 0, description: 'Default packaging charge' },
    { key: 'orders.cod_enabled', value: true, description: 'Allow cash on delivery' },
    { key: 'courier.default_code', value: 'steadfast', description: 'Default courier provider' },
    { key: 'courier.delivery_charge_dhaka', value: 65, description: 'Steadfast reference charge inside Dhaka (500g)' },
    { key: 'courier.delivery_charge_outside', value: 115, description: 'Steadfast reference charge outside Dhaka (500g)' },
    { key: 'courier.return_charge', value: 0, description: 'Reference return charge' },
  ];
  for (const setting of settings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: { key: setting.key, value: setting.value, description: setting.description },
    });
  }
}

async function seedCourierProvider() {
  await prisma.courierProvider.upsert({
    where: { code: 'steadfast' },
    update: { name: 'Steadfast Courier', isActive: true },
    create: { code: 'steadfast', name: 'Steadfast Courier', isActive: true },
  });
}

async function seedDemoProducts(storeId: string) {
  if (process.env.SEED_DEMO_DATA !== 'true') return;
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: 'heels' } });
  const brand = await prisma.brand.findUniqueOrThrow({ where: { slug: 'tasnim-select' } });
  const color = await prisma.attribute.findUniqueOrThrow({
    where: { code: 'color' },
    include: { values: true },
  });
  const size = await prisma.attribute.findUniqueOrThrow({
    where: { code: 'shoe-size' },
    include: { values: true },
  });
  const black = color.values.find((value) => value.value === 'Black');
  const nude = color.values.find((value) => value.value === 'Nude');
  const sizes = size.values.filter((value) => ['36', '37', '38', '39'].includes(value.value));

  const product = await prisma.product.upsert({
    where: { baseSku: 'HEEL-CLASSIC' },
    update: {},
    create: {
      name: 'Classic Block Heel',
      baseSku: 'HEEL-CLASSIC',
      description: 'Demo product (SEED_DEMO_DATA=true). Safe to archive.',
      categoryId: category.id,
      brandId: brand.id,
      sellingPrice: new Prisma.Decimal('1890.00'),
      status: 'ACTIVE',
      attributes: {
        create: [
          { attributeId: color.id, sortOrder: 0 },
          { attributeId: size.id, sortOrder: 1 },
        ],
      },
    },
  });

  for (const colorValue of [black, nude]) {
    if (!colorValue) continue;
    for (const sizeValue of sizes) {
      const sku = buildVariantSku(product.baseSku, [colorValue.value, sizeValue.value]);
      const variant = await prisma.productVariant.upsert({
        where: { sku },
        update: {},
        create: {
          productId: product.id,
          sku,
          price: new Prisma.Decimal('1890.00'),
          status: 'ACTIVE',
        },
      });
      for (const value of [colorValue, sizeValue]) {
        await prisma.variantAttributeValue.upsert({
          where: {
            variantId_attributeValueId: { variantId: variant.id, attributeValueId: value.id },
          },
          update: {},
          create: {
            variantId: variant.id,
            attributeId: value.attributeId,
            attributeValueId: value.id,
          },
        });
      }
      await prisma.inventoryBalance.upsert({
        where: { storeId_variantId: { storeId, variantId: variant.id } },
        update: {},
        create: { storeId, variantId: variant.id },
      });
    }
  }
  console.log('Demo product seeded. Use purchases/adjustments to add stock.');
}

async function main() {
  console.log('Seeding reference data...');
  await seedPermissions();
  await seedRoles();
  const stores = await seedStores();
  const admin = await seedAdmin([stores.dhaka, stores.online]);
  await seedChannels();
  await seedCatalogReference();
  await seedSettings();
  await seedCourierProvider();
  await seedDemoProducts(stores.dhaka.id);
  console.log(`Seed complete. Admin: ${admin.email} (password from SEED_ADMIN_PASSWORD, default ChangeMe123!)`);
}

main()
  .catch((error) => {
    console.error('Seed failed', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
