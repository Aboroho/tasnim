import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CategoryDto, UpdateCategoryDto } from './dto/catalog.dto';
import { slugify } from './catalog.utils';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(includeInactive = false) {
    const categories = await this.prisma.category.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { products: true, children: true } },
        parent: { select: { id: true, name: true } },
      },
    });
    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      parentId: category.parentId,
      parentName: category.parent?.name ?? null,
      isActive: category.isActive,
      sortOrder: category.sortOrder,
      productCount: category._count.products,
      childCount: category._count.children,
    }));
  }

  private async uniqueSlug(name: string, excludeId?: string): Promise<string> {
    const base = slugify(name) || 'category';
    let slug = base;
    for (let attempt = 1; attempt < 100; attempt += 1) {
      const existing = await this.prisma.category.findFirst({
        where: { slug, ...(excludeId ? { id: { not: excludeId } } : {}) },
        select: { id: true },
      });
      if (!existing) return slug;
      slug = `${base}-${attempt + 1}`;
    }
    return `${base}-${Date.now()}`;
  }

  async create(dto: CategoryDto, auth: AuthContext) {
    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({ where: { id: dto.parentId } });
      if (!parent) throw Errors.validation('Parent category does not exist');
    }
    const category = await this.prisma.category.create({
      data: {
        name: dto.name.trim(),
        slug: await this.uniqueSlug(dto.name),
        description: dto.description ?? null,
        parentId: dto.parentId ?? null,
        isActive: dto.isActive ?? true,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Category',
      entityId: category.id,
      after: category,
    });
    return category;
  }

  async update(id: string, dto: UpdateCategoryDto, auth: AuthContext) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw Errors.notFound('Category');
    if (dto.parentId === id) throw Errors.validation('A category cannot be its own parent');
    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({ where: { id: dto.parentId } });
      if (!parent) throw Errors.validation('Parent category does not exist');
      let cursor: string | null = parent.parentId;
      while (cursor) {
        if (cursor === id) throw Errors.validation('Category hierarchy cannot contain a cycle');
        const next: { parentId: string | null } | null = await this.prisma.category.findUnique({
          where: { id: cursor },
          select: { parentId: true },
        });
        cursor = next?.parentId ?? null;
      }
    }
    const updated = await this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.name === undefined
          ? {}
          : { name: dto.name.trim(), slug: await this.uniqueSlug(dto.name, id) }),
        ...(dto.description === undefined ? {} : { description: dto.description }),
        ...(dto.parentId === undefined ? {} : { parentId: dto.parentId }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Category',
      entityId: id,
      before: category,
      after: updated,
    });
    return updated;
  }

  async remove(id: string, auth: AuthContext) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { products: true, children: true } } },
    });
    if (!category) throw Errors.notFound('Category');
    if (category._count.products > 0 || category._count.children > 0) {
      throw Errors.conflict(
        'Category has products or subcategories. Deactivate it instead.',
        'CATEGORY_IN_USE',
      );
    }
    await this.prisma.category.delete({ where: { id } });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'Category',
      entityId: id,
      before: category.createdAt ? { name: category.name, slug: category.slug } : undefined,
    });
    return { deleted: true };
  }
}
