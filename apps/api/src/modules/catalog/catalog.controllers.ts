import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CategoriesService } from './categories.service';
import { BrandsService } from './brands.service';
import { AttributesService } from './attributes.service';
import { ProductsService } from './products.service';
import { VariantsService } from './variants.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  ArchiveProductDto,
  AttributeValueDto,
  BrandDto,
  CategoryDto,
  CreateAttributeDto,
  CreateProductDto,
  ProductQueryDto,
  SellableProductQueryDto,
  UpdateAttributeDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateVariantDto,
  VariantHistoryQueryDto,
  VariantInputDto,
  VariantPreviewDto,
} from './dto/catalog.dto';

@ApiTags('products')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @RequirePermissions('product.view')
  @ApiOperation({ summary: 'List product categories' })
  list(@Query('includeInactive') includeInactive?: string) {
    return this.categoriesService.list(includeInactive === 'true');
  }

  @Post()
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Create a category' })
  create(@Body() dto: CategoryDto, @CurrentAuth() auth: AuthContext) {
    return this.categoriesService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Update a category' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.categoriesService.update(id, dto, auth);
  }

  @Delete(':id')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Delete an unused category' })
  remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.categoriesService.remove(id, auth);
  }
}

@ApiTags('products')
@Controller('brands')
export class BrandsController {
  constructor(private readonly brandsService: BrandsService) {}

  @Get()
  @RequirePermissions('product.view')
  @ApiOperation({ summary: 'List brands' })
  list(@Query('includeInactive') includeInactive?: string) {
    return this.brandsService.list(includeInactive === 'true');
  }

  @Post()
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Create a brand' })
  create(@Body() dto: BrandDto, @CurrentAuth() auth: AuthContext) {
    return this.brandsService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Update a brand' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: BrandDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.brandsService.update(id, dto, auth);
  }

  @Delete(':id')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Delete an unused brand' })
  remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.brandsService.remove(id, auth);
  }
}

@ApiTags('products')
@Controller('attributes')
export class AttributesController {
  constructor(private readonly attributesService: AttributesService) {}

  @Get()
  @RequirePermissions('product.view')
  @ApiOperation({ summary: 'List attributes with reusable values' })
  list(@Query('includeInactive') includeInactive?: string) {
    return this.attributesService.list(includeInactive === 'true');
  }

  @Post()
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Create an attribute and its values' })
  create(@Body() dto: CreateAttributeDto, @CurrentAuth() auth: AuthContext) {
    return this.attributesService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Update an attribute and manage its values' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAttributeDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.attributesService.update(id, dto, auth);
  }

  @Delete(':id')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Delete an unused attribute' })
  remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.attributesService.remove(id, auth);
  }

  @Post('suggest-code')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Suggest a normalized value code' })
  suggest(@Body() dto: AttributeValueDto) {
    return this.attributesService.suggestCode(dto.value);
  }
}

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly variantsService: VariantsService,
  ) {}

  @Get()
  @RequirePermissions('product.view')
  @ApiOperation({ summary: 'Search, filter and page products with stock summary' })
  list(@Query() query: ProductQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.productsService.list(query, auth);
  }

  @Get('sellable')
  @RequirePermissions('order.create')
  @ApiOperation({ summary: 'Active products and in-store available variants for the order picker' })
  sellable(@Query() query: SellableProductQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.productsService.sellable(query, auth);
  }

  @Post('variants/preview')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Preview every attribute combination and SKU before saving' })
  preview(@Body() dto: VariantPreviewDto) {
    return this.productsService.previewCombinations(dto);
  }

  @Post()
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Create a product with generated variants' })
  create(@Body() dto: CreateProductDto, @CurrentAuth() auth: AuthContext) {
    return this.productsService.create(dto, auth);
  }

  @Get(':id')
  @RequirePermissions('product.view')
  @ApiOperation({ summary: 'Product detail with variants and stock by store' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.productsService.detail(id, auth);
  }

  @Patch(':id')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Update product fields and images' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.productsService.update(id, dto, auth);
  }

  @Post(':id/variants')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Add a missing variant combination' })
  addVariant(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: VariantInputDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.variantsService.addToProduct(id, dto, auth);
  }

  @Post(':id/archive')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Archive a product (history preserved)' })
  archive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ArchiveProductDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.productsService.archive(id, dto.reason, auth);
  }

  @Post(':id/restore')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Restore an archived product as draft' })
  restore(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.productsService.restore(id, auth);
  }

  @Delete(':id')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Permanently delete a product with no business references' })
  remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.productsService.remove(id, auth);
  }
}

@ApiTags('products')
@Controller('variants')
export class VariantsController {
  constructor(private readonly variantsService: VariantsService) {}

  @Get('search')
  @RequirePermissions('product.view')
  @ApiOperation({ summary: 'Search variants across the catalog, including zero-stock variants' })
  search(@Query() query: PaginationQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.variantsService.search(query, auth);
  }

  @Patch(':id')
  @RequirePermissions('product.manage')
  @ApiOperation({ summary: 'Edit an individual variant (price, SKU, barcode, status, image)' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateVariantDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.variantsService.update(id, dto, auth);
  }

  @Post(':id/archive')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Archive a variant with no remaining stock' })
  archive(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.variantsService.archive(id, auth);
  }

  @Get(':id/history')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Stock movement and order history for a variant' })
  history(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: VariantHistoryQueryDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.variantsService.history(id, query, auth);
  }
}
