import { Module } from '@nestjs/common';
import { CategoriesService } from './categories.service';
import { BrandsService } from './brands.service';
import { AttributesService } from './attributes.service';
import { ProductsService } from './products.service';
import { VariantsService } from './variants.service';
import {
  AttributesController,
  BrandsController,
  CategoriesController,
  ProductsController,
  VariantsController,
} from './catalog.controllers';

@Module({
  controllers: [
    CategoriesController,
    BrandsController,
    AttributesController,
    ProductsController,
    VariantsController,
  ],
  providers: [CategoriesService, BrandsService, AttributesService, ProductsService, VariantsService],
  exports: [ProductsService, VariantsService],
})
export class CatalogModule {}
