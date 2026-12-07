import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type { BrandDto } from './dto/catalog.dto';
import { slugify } from './catalog.utils';

@Injectable()
export class BrandsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(includeInactive = false) {
    const brands = await this.prisma.brand.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
    return brands.map((brand) => ({
      id: brand.id,
      name: brand.name,
      slug: brand.slug,
      isActive: brand.isActive,
      productCount: brand._count.products,
    }));
  }

  async create(dto: BrandDto, auth: AuthContext) {
    const base = slugify(dto.name) || 'brand';
    let slug = base;
    let attempt = 1;
    while (await this.prisma.brand.findUnique({ where: { slug } })) {
      slug = `${base}-${attempt + 1}`;
      attempt += 1;
    }
    const brand = await this.prisma.brand.create({
      data: { name: dto.name.trim(), slug, isActive: dto.isActive ?? true },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Brand',
      entityId: brand.id,
      after: brand,
    });
    return brand;
  }

  async update(id: string, dto: BrandDto, auth: AuthContext) {
    const brand = await this.prisma.brand.findUnique({ where: { id } });
    if (!brand) throw Errors.notFound('Brand');
    const updated = await this.prisma.brand.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Brand',
      entityId: id,
      before: brand,
      after: updated,
    });
    return updated;
  }

  async remove(id: string, auth: AuthContext) {
    const brand = await this.prisma.brand.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!brand) throw Errors.notFound('Brand');
    if (brand._count.products > 0) {
      throw Errors.conflict('Brand is used by products. Deactivate it instead.', 'BRAND_IN_USE');
    }
    await this.prisma.brand.delete({ where: { id } });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'Brand',
      entityId: id,
      before: { name: brand.name },
    });
    return { deleted: true };
  }
}
