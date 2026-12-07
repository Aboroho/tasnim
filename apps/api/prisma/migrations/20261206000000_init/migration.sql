-- Generated from prisma/schema.prisma via Prisma DMMF (offline).
-- Review prisma/README.md before applying to a production database.
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE `Store` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `address` VARCHAR(500),
  `phone` VARCHAR(30),
  `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Store_code_key` ON `Store` (`code`);
CREATE INDEX `Store_status_idx` ON `Store` (`status`);

CREATE TABLE `User` (
  `id` CHAR(36) NOT NULL,
  `email` VARCHAR(190) NOT NULL,
  `passwordHash` VARCHAR(255) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30),
  `status` ENUM('ACTIVE', 'INACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
  `mustChangePassword` TINYINT(1) NOT NULL DEFAULT 0,
  `failedLoginCount` INT NOT NULL DEFAULT 0,
  `lockedUntil` DATETIME(3),
  `lastLoginAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `User_email_key` ON `User` (`email`);
CREATE INDEX `User_status_idx` ON `User` (`status`);

CREATE TABLE `Role` (
  `id` CHAR(36) NOT NULL,
  `key` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(500),
  `isSystem` TINYINT(1) NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Role_key_key` ON `Role` (`key`);

CREATE TABLE `Permission` (
  `id` CHAR(36) NOT NULL,
  `key` VARCHAR(80) NOT NULL,
  `group` VARCHAR(50) NOT NULL,
  `label` VARCHAR(150) NOT NULL,
  `description` VARCHAR(500),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Permission_key_key` ON `Permission` (`key`);
CREATE INDEX `Permission_group_idx` ON `Permission` (`group`);

CREATE TABLE `RolePermission` (
  `roleId` CHAR(36) NOT NULL,
  `permissionId` CHAR(36) NOT NULL,
  PRIMARY KEY (`roleId`, `permissionId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `RolePermission_permissionId_idx` ON `RolePermission` (`permissionId`);

CREATE TABLE `UserRole` (
  `userId` CHAR(36) NOT NULL,
  `roleId` CHAR(36) NOT NULL,
  PRIMARY KEY (`userId`, `roleId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `UserRole_roleId_idx` ON `UserRole` (`roleId`);

CREATE TABLE `UserStore` (
  `userId` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `isDefault` TINYINT(1) NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`userId`, `storeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `UserStore_storeId_idx` ON `UserStore` (`storeId`);

CREATE TABLE `Session` (
  `id` CHAR(36) NOT NULL,
  `userId` CHAR(36) NOT NULL,
  `tokenHash` VARCHAR(128) NOT NULL,
  `activeStoreId` CHAR(36),
  `userAgent` VARCHAR(500),
  `ipAddress` VARCHAR(60),
  `expiresAt` DATETIME(3) NOT NULL,
  `lastUsedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `revokedAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Session_tokenHash_key` ON `Session` (`tokenHash`);
CREATE INDEX `Session_userId_revokedAt_idx` ON `Session` (`userId`, `revokedAt`);
CREATE INDEX `Session_expiresAt_idx` ON `Session` (`expiresAt`);

CREATE TABLE `Employee` (
  `id` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `userId` CHAR(36),
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30),
  `designation` VARCHAR(100),
  `joinedAt` DATETIME(3),
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `notes` VARCHAR(1000),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Employee_userId_key` ON `Employee` (`userId`);
CREATE INDEX `Employee_storeId_isActive_idx` ON `Employee` (`storeId`, `isActive`);

CREATE TABLE `Category` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `slug` VARCHAR(170) NOT NULL,
  `description` VARCHAR(1000),
  `parentId` CHAR(36),
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Category_slug_key` ON `Category` (`slug`);
CREATE INDEX `Category_parentId_idx` ON `Category` (`parentId`);
CREATE INDEX `Category_isActive_idx` ON `Category` (`isActive`);

CREATE TABLE `Brand` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `slug` VARCHAR(170) NOT NULL,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Brand_slug_key` ON `Brand` (`slug`);

CREATE TABLE `Attribute` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `code` VARCHAR(50) NOT NULL,
  `type` ENUM('TEXT', 'SELECT') NOT NULL DEFAULT 'SELECT',
  `sortOrder` INT NOT NULL DEFAULT 0,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Attribute_code_key` ON `Attribute` (`code`);

CREATE TABLE `AttributeValue` (
  `id` CHAR(36) NOT NULL,
  `attributeId` CHAR(36) NOT NULL,
  `value` VARCHAR(100) NOT NULL,
  `code` VARCHAR(100) NOT NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `AttributeValue_attributeId_code_key` ON `AttributeValue` (`attributeId`, `code`);
CREATE UNIQUE INDEX `AttributeValue_attributeId_value_key` ON `AttributeValue` (`attributeId`, `value`);
CREATE INDEX `AttributeValue_attributeId_sortOrder_idx` ON `AttributeValue` (`attributeId`, `sortOrder`);

CREATE TABLE `Product` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `baseSku` VARCHAR(60) NOT NULL,
  `description` TEXT,
  `categoryId` CHAR(36) NOT NULL,
  `brandId` CHAR(36),
  `sellingPrice` DECIMAL(14,2) NOT NULL,
  `discountPrice` DECIMAL(14,2),
  `status` ENUM('DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  `metadata` JSON,
  `createdById` CHAR(36),
  `archivedAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Product_baseSku_key` ON `Product` (`baseSku`);
CREATE INDEX `Product_categoryId_idx` ON `Product` (`categoryId`);
CREATE INDEX `Product_brandId_idx` ON `Product` (`brandId`);
CREATE INDEX `Product_status_idx` ON `Product` (`status`);
CREATE INDEX `Product_name_idx` ON `Product` (`name`);

CREATE TABLE `ProductImage` (
  `id` CHAR(36) NOT NULL,
  `productId` CHAR(36) NOT NULL,
  `url` VARCHAR(1000) NOT NULL,
  `altText` VARCHAR(200),
  `isPrimary` TINYINT(1) NOT NULL DEFAULT 0,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `ProductImage_productId_sortOrder_idx` ON `ProductImage` (`productId`, `sortOrder`);

CREATE TABLE `ProductAttribute` (
  `productId` CHAR(36) NOT NULL,
  `attributeId` CHAR(36) NOT NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`productId`, `attributeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `ProductAttribute_attributeId_idx` ON `ProductAttribute` (`attributeId`);

CREATE TABLE `ProductVariant` (
  `id` CHAR(36) NOT NULL,
  `productId` CHAR(36) NOT NULL,
  `sku` VARCHAR(120) NOT NULL,
  `price` DECIMAL(14,2),
  `purchaseCost` DECIMAL(20,6),
  `barcode` VARCHAR(120),
  `status` ENUM('ACTIVE', 'INACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  `imageUrl` VARCHAR(1000),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `ProductVariant_sku_key` ON `ProductVariant` (`sku`);
CREATE UNIQUE INDEX `ProductVariant_barcode_key` ON `ProductVariant` (`barcode`);
CREATE INDEX `ProductVariant_productId_status_idx` ON `ProductVariant` (`productId`, `status`);

CREATE TABLE `VariantAttributeValue` (
  `variantId` CHAR(36) NOT NULL,
  `attributeId` CHAR(36) NOT NULL,
  `attributeValueId` CHAR(36) NOT NULL,
  PRIMARY KEY (`variantId`, `attributeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `VariantAttributeValue_variantId_attributeValueId_key` ON `VariantAttributeValue` (`variantId`, `attributeValueId`);
CREATE INDEX `VariantAttributeValue_attributeValueId_idx` ON `VariantAttributeValue` (`attributeValueId`);

CREATE TABLE `InventoryBalance` (
  `id` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `onHand` INT NOT NULL DEFAULT 0,
  `reserved` INT NOT NULL DEFAULT 0,
  `damaged` INT NOT NULL DEFAULT 0,
  `awaitingInspection` INT NOT NULL DEFAULT 0,
  `withCourier` INT NOT NULL DEFAULT 0,
  `inTransitOut` INT NOT NULL DEFAULT 0,
  `version` INT NOT NULL DEFAULT 0,
  `updatedAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `InventoryBalance_storeId_variantId_key` ON `InventoryBalance` (`storeId`, `variantId`);
CREATE INDEX `InventoryBalance_variantId_idx` ON `InventoryBalance` (`variantId`);
CREATE INDEX `InventoryBalance_storeId_onHand_idx` ON `InventoryBalance` (`storeId`, `onHand`);

CREATE TABLE `InventoryMovement` (
  `id` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `type` ENUM('PURCHASE_RECEIPT', 'PURCHASE_RECEIPT_REVERSAL', 'SALE_RESERVE', 'SALE_RESERVATION_RELEASE', 'SALE_DISPATCH', 'SALE_DELIVERED', 'SALE_RETURN_PENDING_INSPECTION', 'SALE_RETURN_ACCEPTED', 'SALE_RETURN_REJECTED', 'TRANSFER_OUT', 'TRANSFER_IN', 'TRANSFER_IN_TRANSIT_CLEARED', 'TRANSFER_CANCEL', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'DAMAGE', 'COURIER_LOSS', 'OPENING_BALANCE') NOT NULL,
  `onHandDelta` INT NOT NULL DEFAULT 0,
  `reservedDelta` INT NOT NULL DEFAULT 0,
  `damagedDelta` INT NOT NULL DEFAULT 0,
  `awaitingInspectionDelta` INT NOT NULL DEFAULT 0,
  `withCourierDelta` INT NOT NULL DEFAULT 0,
  `inTransitOutDelta` INT NOT NULL DEFAULT 0,
  `onHandAfter` INT NOT NULL,
  `reservedAfter` INT NOT NULL,
  `referenceType` VARCHAR(60),
  `referenceId` CHAR(36),
  `note` VARCHAR(500),
  `createdById` CHAR(36),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `InventoryMovement_storeId_variantId_createdAt_idx` ON `InventoryMovement` (`storeId`, `variantId`, `createdAt`);
CREATE INDEX `InventoryMovement_referenceType_referenceId_idx` ON `InventoryMovement` (`referenceType`, `referenceId`);
CREATE INDEX `InventoryMovement_createdAt_idx` ON `InventoryMovement` (`createdAt`);

CREATE TABLE `StockReservation` (
  `id` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `orderItemId` CHAR(36),
  `quantity` INT NOT NULL,
  `status` ENUM('ACTIVE', 'RELEASED', 'CONSUMED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `releasedAt` DATETIME(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `StockReservation_orderItemId_key` ON `StockReservation` (`orderItemId`);
CREATE INDEX `StockReservation_storeId_variantId_status_idx` ON `StockReservation` (`storeId`, `variantId`, `status`);
CREATE INDEX `StockReservation_orderId_idx` ON `StockReservation` (`orderId`);

CREATE TABLE `StockAdjustment` (
  `id` CHAR(36) NOT NULL,
  `reference` VARCHAR(40) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `reason` ENUM('COUNT_CORRECTION', 'DAMAGE', 'LOSS', 'FOUND', 'SAMPLE', 'OTHER') NOT NULL,
  `note` VARCHAR(1000),
  `createdById` CHAR(36),
  `appliedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `metadata` JSON,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `StockAdjustment_reference_key` ON `StockAdjustment` (`reference`);
CREATE INDEX `StockAdjustment_storeId_appliedAt_idx` ON `StockAdjustment` (`storeId`, `appliedAt`);

CREATE TABLE `StockAdjustmentItem` (
  `id` CHAR(36) NOT NULL,
  `adjustmentId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `direction` ENUM('IN', 'OUT') NOT NULL,
  `quantity` INT NOT NULL,
  `unitCost` DECIMAL(20,6),
  `note` VARCHAR(500),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `StockAdjustmentItem_adjustmentId_idx` ON `StockAdjustmentItem` (`adjustmentId`);
CREATE INDEX `StockAdjustmentItem_variantId_idx` ON `StockAdjustmentItem` (`variantId`);

CREATE TABLE `StockTransfer` (
  `id` CHAR(36) NOT NULL,
  `reference` VARCHAR(40) NOT NULL,
  `fromStoreId` CHAR(36) NOT NULL,
  `toStoreId` CHAR(36) NOT NULL,
  `status` ENUM('DRAFT', 'DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
  `notes` VARCHAR(1000),
  `createdById` CHAR(36),
  `dispatchedById` CHAR(36),
  `dispatchedAt` DATETIME(3),
  `receivedById` CHAR(36),
  `receivedAt` DATETIME(3),
  `discrepancyApprovedById` CHAR(36),
  `discrepancyNotes` VARCHAR(1000),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `StockTransfer_reference_key` ON `StockTransfer` (`reference`);
CREATE INDEX `StockTransfer_fromStoreId_status_idx` ON `StockTransfer` (`fromStoreId`, `status`);
CREATE INDEX `StockTransfer_toStoreId_status_idx` ON `StockTransfer` (`toStoreId`, `status`);

CREATE TABLE `StockTransferItem` (
  `id` CHAR(36) NOT NULL,
  `transferId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `dispatchedQty` INT NOT NULL,
  `receivedQty` INT NOT NULL DEFAULT 0,
  `discrepancyQty` INT NOT NULL DEFAULT 0,
  `discrepancyReason` VARCHAR(500),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `StockTransferItem_transferId_variantId_key` ON `StockTransferItem` (`transferId`, `variantId`);
CREATE INDEX `StockTransferItem_variantId_idx` ON `StockTransferItem` (`variantId`);

CREATE TABLE `StockInspection` (
  `id` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `source` VARCHAR(40) NOT NULL,
  `referenceId` CHAR(36),
  `expectedQty` INT NOT NULL DEFAULT 0,
  `receivedQty` INT NOT NULL DEFAULT 0,
  `acceptedQty` INT NOT NULL DEFAULT 0,
  `rejectedQty` INT NOT NULL DEFAULT 0,
  `damagedQty` INT NOT NULL DEFAULT 0,
  `inspectedById` CHAR(36),
  `inspectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `notes` VARCHAR(1000),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `StockInspection_storeId_inspectedAt_idx` ON `StockInspection` (`storeId`, `inspectedAt`);
CREATE INDEX `StockInspection_variantId_idx` ON `StockInspection` (`variantId`);

CREATE TABLE `VariantCost` (
  `id` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `averageCost` DECIMAL(20,6) NOT NULL,
  `totalQuantity` INT NOT NULL DEFAULT 0,
  `totalValue` DECIMAL(20,6) NOT NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `VariantCost_variantId_key` ON `VariantCost` (`variantId`);

CREATE TABLE `VariantCostLedgerEntry` (
  `id` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `type` VARCHAR(40) NOT NULL,
  `quantityDelta` INT NOT NULL,
  `unitCost` DECIMAL(20,6) NOT NULL,
  `valueDelta` DECIMAL(20,6) NOT NULL,
  `resultingAverageCost` DECIMAL(20,6) NOT NULL,
  `referenceType` VARCHAR(60),
  `referenceId` CHAR(36),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `VariantCostLedgerEntry_variantId_createdAt_idx` ON `VariantCostLedgerEntry` (`variantId`, `createdAt`);

CREATE TABLE `Supplier` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `phone` VARCHAR(30),
  `email` VARCHAR(190),
  `address` VARCHAR(500),
  `notes` VARCHAR(1000),
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `Supplier_name_idx` ON `Supplier` (`name`);

CREATE TABLE `Purchase` (
  `id` CHAR(36) NOT NULL,
  `reference` VARCHAR(40) NOT NULL,
  `supplierId` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `status` ENUM('DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
  `purchaseDate` DATETIME(3) NOT NULL,
  `expectedDate` DATETIME(3),
  `subtotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `additionalCostTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `inventoryCostTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `notes` VARCHAR(2000),
  `createdById` CHAR(36),
  `confirmedAt` DATETIME(3),
  `completedAt` DATETIME(3),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Purchase_reference_key` ON `Purchase` (`reference`);
CREATE INDEX `Purchase_storeId_status_idx` ON `Purchase` (`storeId`, `status`);
CREATE INDEX `Purchase_supplierId_idx` ON `Purchase` (`supplierId`);
CREATE INDEX `Purchase_purchaseDate_idx` ON `Purchase` (`purchaseDate`);

CREATE TABLE `PurchaseItem` (
  `id` CHAR(36) NOT NULL,
  `purchaseId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `orderedQty` INT NOT NULL,
  `receivedQty` INT NOT NULL DEFAULT 0,
  `unitCost` DECIMAL(20,6) NOT NULL,
  `lineTotal` DECIMAL(14,2) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `PurchaseItem_purchaseId_variantId_key` ON `PurchaseItem` (`purchaseId`, `variantId`);
CREATE INDEX `PurchaseItem_variantId_idx` ON `PurchaseItem` (`variantId`);

CREATE TABLE `PurchaseReceipt` (
  `id` CHAR(36) NOT NULL,
  `purchaseId` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `reference` VARCHAR(40),
  `receivedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `receivedById` CHAR(36),
  `inspectionNotes` VARCHAR(1000),
  `notes` VARCHAR(1000),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `PurchaseReceipt_purchaseId_idx` ON `PurchaseReceipt` (`purchaseId`);
CREATE INDEX `PurchaseReceipt_storeId_receivedAt_idx` ON `PurchaseReceipt` (`storeId`, `receivedAt`);

CREATE TABLE `PurchaseReceiptItem` (
  `id` CHAR(36) NOT NULL,
  `receiptId` CHAR(36) NOT NULL,
  `purchaseItemId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `receivedQty` INT NOT NULL,
  `damagedQty` INT NOT NULL DEFAULT 0,
  `rejectedQty` INT NOT NULL DEFAULT 0,
  `unitCost` DECIMAL(20,6) NOT NULL,
  `landedUnitCost` DECIMAL(20,6) NOT NULL,
  `note` VARCHAR(500),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `PurchaseReceiptItem_receiptId_idx` ON `PurchaseReceiptItem` (`receiptId`);
CREATE INDEX `PurchaseReceiptItem_purchaseItemId_idx` ON `PurchaseReceiptItem` (`purchaseItemId`);
CREATE INDEX `PurchaseReceiptItem_variantId_idx` ON `PurchaseReceiptItem` (`variantId`);

CREATE TABLE `PurchaseAdditionalCost` (
  `id` CHAR(36) NOT NULL,
  `purchaseId` CHAR(36) NOT NULL,
  `type` ENUM('FREIGHT', 'CUSTOMS', 'PACKAGING', 'COURIER', 'OTHER') NOT NULL,
  `description` VARCHAR(300),
  `amount` DECIMAL(14,2) NOT NULL,
  `allocationBasis` ENUM('EXTENDED_VALUE', 'QUANTITY', 'EQUAL', 'DIRECT') NOT NULL DEFAULT 'EXTENDED_VALUE',
  `isInventoryCost` TINYINT(1) NOT NULL DEFAULT 1,
  `approved` TINYINT(1) NOT NULL DEFAULT 0,
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `PurchaseAdditionalCost_purchaseId_idx` ON `PurchaseAdditionalCost` (`purchaseId`);

CREATE TABLE `PurchaseCostAllocation` (
  `id` CHAR(36) NOT NULL,
  `additionalCostId` CHAR(36) NOT NULL,
  `purchaseItemId` CHAR(36) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `basis` VARCHAR(30) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `PurchaseCostAllocation_additionalCostId_purchaseItemId_key` ON `PurchaseCostAllocation` (`additionalCostId`, `purchaseItemId`);
CREATE INDEX `PurchaseCostAllocation_purchaseItemId_idx` ON `PurchaseCostAllocation` (`purchaseItemId`);

CREATE TABLE `Customer` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `phone` VARCHAR(30) NOT NULL,
  `altPhone` VARCHAR(30),
  `address` VARCHAR(500),
  `notes` VARCHAR(1000),
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `Customer_phone_idx` ON `Customer` (`phone`);
CREATE INDEX `Customer_name_idx` ON `Customer` (`name`);
CREATE INDEX `Customer_isActive_idx` ON `Customer` (`isActive`);

CREATE TABLE `SalesChannel` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `SalesChannel_code_key` ON `SalesChannel` (`code`);

CREATE TABLE `Order` (
  `id` CHAR(36) NOT NULL,
  `orderNumber` VARCHAR(40) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `customerId` CHAR(36),
  `channelId` CHAR(36) NOT NULL,
  `status` ENUM('PENDING', 'CONFIRMED', 'ON_HOLD', 'DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `orderDate` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `customerName` VARCHAR(200) NOT NULL,
  `customerPhone` VARCHAR(30) NOT NULL,
  `customerAddress` VARCHAR(500) NOT NULL,
  `subtotal` DECIMAL(14,2) NOT NULL,
  `discountTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `shippingCharge` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `packagingCharge` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `totalAmount` DECIMAL(14,2) NOT NULL,
  `codAmount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `paidAmount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `paymentMethod` ENUM('COD', 'CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK') NOT NULL DEFAULT 'COD',
  `notes` VARCHAR(2000),
  `cancelReason` VARCHAR(500),
  `cancelledAt` DATETIME(3),
  `cancelledById` CHAR(36),
  `createdById` CHAR(36),
  `dispatchedAt` DATETIME(3),
  `deliveredAt` DATETIME(3),
  `courierStatus` VARCHAR(60),
  `metadata` JSON,
  `courierPaymentId` VARCHAR(60),
  `courierCollectedAmount` DECIMAL(14,2),
  `courierTotalCharge` DECIMAL(14,2),
  `courierReturnCharge` DECIMAL(14,2),
  `courierOtherDeductions` DECIMAL(14,2),
  `courierNetPayable` DECIMAL(14,2),
  `courierSettlementDate` DATETIME(3),
  `courierSettlementStatus` ENUM('UNSETTLED', 'PENDING', 'SETTLED', 'PARTIAL', 'CORRECTED') NOT NULL DEFAULT 'UNSETTLED',
  `courierSettlementUpdatedAt` DATETIME(3),
  `courierSettlementBatchId` CHAR(36),
  `idempotencyKey` VARCHAR(100),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Order_orderNumber_key` ON `Order` (`orderNumber`);
CREATE UNIQUE INDEX `Order_idempotencyKey_key` ON `Order` (`idempotencyKey`);
CREATE INDEX `Order_storeId_status_idx` ON `Order` (`storeId`, `status`);
CREATE INDEX `Order_storeId_orderDate_idx` ON `Order` (`storeId`, `orderDate`);
CREATE INDEX `Order_customerId_idx` ON `Order` (`customerId`);
CREATE INDEX `Order_customerPhone_idx` ON `Order` (`customerPhone`);
CREATE INDEX `Order_channelId_idx` ON `Order` (`channelId`);
CREATE INDEX `Order_courierPaymentId_idx` ON `Order` (`courierPaymentId`);
CREATE INDEX `Order_courierSettlementDate_idx` ON `Order` (`courierSettlementDate`);
CREATE INDEX `Order_courierSettlementStatus_idx` ON `Order` (`courierSettlementStatus`);
CREATE INDEX `Order_courierSettlementBatchId_idx` ON `Order` (`courierSettlementBatchId`);
CREATE INDEX `Order_orderDate_idx` ON `Order` (`orderDate`);

CREATE TABLE `OrderItem` (
  `id` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `productId` CHAR(36),
  `variantId` CHAR(36),
  `productName` VARCHAR(200) NOT NULL,
  `baseSku` VARCHAR(60) NOT NULL,
  `variantSku` VARCHAR(120) NOT NULL,
  `attributeValues` JSON NOT NULL,
  `unitPrice` DECIMAL(14,2) NOT NULL,
  `quantity` INT NOT NULL,
  `lineDiscount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `lineTotal` DECIMAL(14,2) NOT NULL,
  `unitCostSnapshot` DECIMAL(20,6),
  `deliveredQty` INT NOT NULL DEFAULT 0,
  `returnedQty` INT NOT NULL DEFAULT 0,
  `deliveryOutcome` ENUM('PENDING', 'DELIVERED', 'RETURNED', 'REFUSED', 'DAMAGED', 'LOST') NOT NULL DEFAULT 'PENDING',
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `OrderItem_orderId_idx` ON `OrderItem` (`orderId`);
CREATE INDEX `OrderItem_variantId_idx` ON `OrderItem` (`variantId`);
CREATE INDEX `OrderItem_deliveryOutcome_idx` ON `OrderItem` (`deliveryOutcome`);

CREATE TABLE `OrderStatusHistory` (
  `id` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `fromStatus` ENUM('PENDING', 'CONFIRMED', 'ON_HOLD', 'DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED'),
  `toStatus` ENUM('PENDING', 'CONFIRMED', 'ON_HOLD', 'DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED') NOT NULL,
  `note` VARCHAR(500),
  `changedById` CHAR(36),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `OrderStatusHistory_orderId_createdAt_idx` ON `OrderStatusHistory` (`orderId`, `createdAt`);

CREATE TABLE `DeliveryEvent` (
  `id` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `outcome` ENUM('PENDING', 'DELIVERED', 'RETURNED', 'REFUSED', 'DAMAGED', 'LOST') NOT NULL,
  `deliveredQty` INT NOT NULL DEFAULT 0,
  `returnedQty` INT NOT NULL DEFAULT 0,
  `courierStatus` VARCHAR(60),
  `note` VARCHAR(1000),
  `occurredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `recordedById` CHAR(36),
  `metadata` JSON,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `DeliveryEvent_orderId_occurredAt_idx` ON `DeliveryEvent` (`orderId`, `occurredAt`);
CREATE INDEX `DeliveryEvent_outcome_idx` ON `DeliveryEvent` (`outcome`);

CREATE TABLE `OrderItemDeliveryOutcome` (
  `id` CHAR(36) NOT NULL,
  `orderItemId` CHAR(36) NOT NULL,
  `outcome` ENUM('PENDING', 'DELIVERED', 'RETURNED', 'REFUSED', 'DAMAGED', 'LOST') NOT NULL,
  `deliveredQty` INT NOT NULL DEFAULT 0,
  `returnedQty` INT NOT NULL DEFAULT 0,
  `refusedQty` INT NOT NULL DEFAULT 0,
  `damagedQty` INT NOT NULL DEFAULT 0,
  `lostQty` INT NOT NULL DEFAULT 0,
  `note` VARCHAR(1000),
  `recordedById` CHAR(36),
  `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `metadata` JSON,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `OrderItemDeliveryOutcome_orderItemId_recordedAt_idx` ON `OrderItemDeliveryOutcome` (`orderItemId`, `recordedAt`);

CREATE TABLE `OrderNote` (
  `id` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `body` VARCHAR(2000) NOT NULL,
  `isInternal` TINYINT(1) NOT NULL DEFAULT 1,
  `createdById` CHAR(36),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `OrderNote_orderId_createdAt_idx` ON `OrderNote` (`orderId`, `createdAt`);

CREATE TABLE `OrderStatusDefinition` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `label` VARCHAR(80) NOT NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `OrderStatusDefinition_code_key` ON `OrderStatusDefinition` (`code`);

CREATE TABLE `Return` (
  `id` CHAR(36) NOT NULL,
  `reference` VARCHAR(40) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `customerId` CHAR(36),
  `status` ENUM('REQUESTED', 'EXPECTED', 'RECEIVED', 'INSPECTED', 'ACCEPTED', 'REJECTED', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
  `source` ENUM('COURIER', 'CUSTOMER', 'OTHER') NOT NULL DEFAULT 'CUSTOMER',
  `reason` ENUM('CUSTOMER_REFUSED', 'WRONG_SIZE', 'WRONG_ITEM', 'DAMAGED', 'NOT_AS_DESCRIBED', 'COURIER_RETURN', 'OTHER') NOT NULL,
  `notes` VARCHAR(2000),
  `expectedAt` DATETIME(3),
  `receivedAt` DATETIME(3),
  `inspectedAt` DATETIME(3),
  `closedAt` DATETIME(3),
  `requestedById` CHAR(36),
  `receivedById` CHAR(36),
  `inspectedById` CHAR(36),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Return_reference_key` ON `Return` (`reference`);
CREATE INDEX `Return_storeId_status_idx` ON `Return` (`storeId`, `status`);
CREATE INDEX `Return_orderId_idx` ON `Return` (`orderId`);

CREATE TABLE `ReturnItem` (
  `id` CHAR(36) NOT NULL,
  `returnId` CHAR(36) NOT NULL,
  `orderItemId` CHAR(36) NOT NULL,
  `variantId` CHAR(36) NOT NULL,
  `expectedQty` INT NOT NULL,
  `receivedQty` INT NOT NULL DEFAULT 0,
  `acceptedQty` INT NOT NULL DEFAULT 0,
  `rejectedQty` INT NOT NULL DEFAULT 0,
  `damagedQty` INT NOT NULL DEFAULT 0,
  `condition` ENUM('SELLABLE', 'DAMAGED', 'UNSELLABLE'),
  `restock` TINYINT(1) NOT NULL DEFAULT 0,
  `note` VARCHAR(500),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `ReturnItem_returnId_orderItemId_key` ON `ReturnItem` (`returnId`, `orderItemId`);
CREATE INDEX `ReturnItem_variantId_idx` ON `ReturnItem` (`variantId`);

CREATE TABLE `ReturnInspection` (
  `id` CHAR(36) NOT NULL,
  `returnId` CHAR(36) NOT NULL,
  `inspectedById` CHAR(36),
  `inspectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `acceptedQty` INT NOT NULL DEFAULT 0,
  `rejectedQty` INT NOT NULL DEFAULT 0,
  `damagedQty` INT NOT NULL DEFAULT 0,
  `restocked` TINYINT(1) NOT NULL DEFAULT 0,
  `notes` VARCHAR(2000),
  `metadata` JSON,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `ReturnInspection_returnId_inspectedAt_idx` ON `ReturnInspection` (`returnId`, `inspectedAt`);

CREATE TABLE `Exchange` (
  `id` CHAR(36) NOT NULL,
  `reference` VARCHAR(40) NOT NULL,
  `returnId` CHAR(36) NOT NULL,
  `originalOrderId` CHAR(36) NOT NULL,
  `replacementOrderId` CHAR(36),
  `storeId` CHAR(36) NOT NULL,
  `status` ENUM('REQUESTED', 'APPROVED', 'REPLACEMENT_RESERVED', 'REPLACEMENT_DISPATCHED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
  `priceDifference` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `notes` VARCHAR(2000),
  `createdById` CHAR(36),
  `approvedById` CHAR(36),
  `completedAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Exchange_reference_key` ON `Exchange` (`reference`);
CREATE UNIQUE INDEX `Exchange_replacementOrderId_key` ON `Exchange` (`replacementOrderId`);
CREATE INDEX `Exchange_storeId_status_idx` ON `Exchange` (`storeId`, `status`);

CREATE TABLE `ExchangeItem` (
  `id` CHAR(36) NOT NULL,
  `exchangeId` CHAR(36) NOT NULL,
  `returnItemId` CHAR(36),
  `orderItemId` CHAR(36),
  `variantId` CHAR(36) NOT NULL,
  `direction` ENUM('IN', 'OUT') NOT NULL,
  `quantity` INT NOT NULL,
  `unitPrice` DECIMAL(14,2) NOT NULL,
  `note` VARCHAR(500),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `ExchangeItem_exchangeId_idx` ON `ExchangeItem` (`exchangeId`);

CREATE TABLE `CourierProvider` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `CourierProvider_code_key` ON `CourierProvider` (`code`);

CREATE TABLE `CourierBooking` (
  `id` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `providerId` CHAR(36) NOT NULL,
  `storeId` CHAR(36) NOT NULL,
  `status` ENUM('PENDING', 'BOOKED', 'FAILED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `invoiceRef` VARCHAR(60) NOT NULL,
  `consignmentId` VARCHAR(60),
  `trackingCode` VARCHAR(60),
  `recipientName` VARCHAR(150) NOT NULL,
  `recipientPhone` VARCHAR(30) NOT NULL,
  `recipientAddress` VARCHAR(500) NOT NULL,
  `codAmount` DECIMAL(14,2) NOT NULL,
  `note` VARCHAR(500),
  `requestPayload` JSON,
  `rawResponse` JSON,
  `courierStatus` VARCHAR(60),
  `deliveryCharge` DECIMAL(14,2),
  `errorMessage` VARCHAR(1000),
  `idempotencyKey` VARCHAR(100) NOT NULL,
  `bookedAt` DATETIME(3),
  `lastSyncedAt` DATETIME(3),
  `createdById` CHAR(36),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `CourierBooking_invoiceRef_key` ON `CourierBooking` (`invoiceRef`);
CREATE UNIQUE INDEX `CourierBooking_idempotencyKey_key` ON `CourierBooking` (`idempotencyKey`);
CREATE INDEX `CourierBooking_orderId_idx` ON `CourierBooking` (`orderId`);
CREATE INDEX `CourierBooking_storeId_status_idx` ON `CourierBooking` (`storeId`, `status`);
CREATE INDEX `CourierBooking_consignmentId_idx` ON `CourierBooking` (`consignmentId`);
CREATE INDEX `CourierBooking_courierStatus_idx` ON `CourierBooking` (`courierStatus`);

CREATE TABLE `CourierTrackingEvent` (
  `id` CHAR(36) NOT NULL,
  `bookingId` CHAR(36) NOT NULL,
  `status` VARCHAR(60) NOT NULL,
  `message` VARCHAR(1000),
  `raw` JSON,
  `occurredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `syncedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `CourierTrackingEvent_bookingId_occurredAt_idx` ON `CourierTrackingEvent` (`bookingId`, `occurredAt`);

CREATE TABLE `CourierSettlement` (
  `id` CHAR(36) NOT NULL,
  `reference` VARCHAR(40) NOT NULL,
  `providerId` CHAR(36) NOT NULL,
  `paymentId` VARCHAR(60) NOT NULL,
  `status` ENUM('DRAFT', 'PREVIEWED', 'CONFIRMED', 'PARTIALLY_MATCHED', 'CORRECTED', 'FAILED') NOT NULL DEFAULT 'DRAFT',
  `settlementDate` DATETIME(3),
  `collectedTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `courierChargeTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `returnChargeTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `otherDeductionTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `netPayableTotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `matchedLineCount` INT NOT NULL DEFAULT 0,
  `unmatchedLineCount` INT NOT NULL DEFAULT 0,
  `conflictLineCount` INT NOT NULL DEFAULT 0,
  `fetchedAt` DATETIME(3),
  `confirmedAt` DATETIME(3),
  `confirmedById` CHAR(36),
  `createdById` CHAR(36),
  `metadata` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `CourierSettlement_reference_key` ON `CourierSettlement` (`reference`);
CREATE UNIQUE INDEX `CourierSettlement_providerId_paymentId_key` ON `CourierSettlement` (`providerId`, `paymentId`);
CREATE INDEX `CourierSettlement_status_idx` ON `CourierSettlement` (`status`);
CREATE INDEX `CourierSettlement_settlementDate_idx` ON `CourierSettlement` (`settlementDate`);

CREATE TABLE `CourierSettlementSnapshot` (
  `id` CHAR(36) NOT NULL,
  `settlementId` CHAR(36) NOT NULL,
  `version` INT NOT NULL,
  `rawResponse` JSON NOT NULL,
  `checksum` VARCHAR(64),
  `fetchedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `fetchedById` CHAR(36),
  `note` VARCHAR(500),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `CourierSettlementSnapshot_settlementId_version_key` ON `CourierSettlementSnapshot` (`settlementId`, `version`);
CREATE INDEX `CourierSettlementSnapshot_settlementId_fetchedAt_idx` ON `CourierSettlementSnapshot` (`settlementId`, `fetchedAt`);

CREATE TABLE `CourierSettlementLine` (
  `id` CHAR(36) NOT NULL,
  `settlementId` CHAR(36) NOT NULL,
  `snapshotId` CHAR(36) NOT NULL,
  `providerLineKey` VARCHAR(120) NOT NULL,
  `courierInvoiceRef` VARCHAR(120),
  `consignmentId` VARCHAR(60),
  `orderId` CHAR(36),
  `matchStatus` ENUM('MATCHED', 'UNMATCHED', 'CONFLICT', 'IGNORED') NOT NULL DEFAULT 'UNMATCHED',
  `matchReason` VARCHAR(500),
  `collectedAmount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `deliveryCharge` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `returnCharge` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `otherDeduction` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `netPayable` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `raw` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `CourierSettlementLine_settlementId_providerLineKey_key` ON `CourierSettlementLine` (`settlementId`, `providerLineKey`);
CREATE INDEX `CourierSettlementLine_settlementId_matchStatus_idx` ON `CourierSettlementLine` (`settlementId`, `matchStatus`);
CREATE INDEX `CourierSettlementLine_orderId_idx` ON `CourierSettlementLine` (`orderId`);

CREATE TABLE `CourierSettlementAllocation` (
  `id` CHAR(36) NOT NULL,
  `settlementId` CHAR(36) NOT NULL,
  `lineId` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `paymentId` VARCHAR(60) NOT NULL,
  `collectedAmount` DECIMAL(14,2) NOT NULL,
  `deliveryCharge` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `returnCharge` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `otherDeduction` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `netPayable` DECIMAL(14,2) NOT NULL,
  `settlementDate` DATETIME(3),
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `confirmedById` CHAR(36),
  `confirmedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `supersededAt` DATETIME(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `CourierSettlementAllocation_lineId_key` ON `CourierSettlementAllocation` (`lineId`);
CREATE INDEX `CourierSettlementAllocation_settlementId_isActive_idx` ON `CourierSettlementAllocation` (`settlementId`, `isActive`);
CREATE INDEX `CourierSettlementAllocation_orderId_confirmedAt_idx` ON `CourierSettlementAllocation` (`orderId`, `confirmedAt`);

CREATE TABLE `CourierSettlementCorrection` (
  `id` CHAR(36) NOT NULL,
  `settlementId` CHAR(36) NOT NULL,
  `orderId` CHAR(36),
  `reason` VARCHAR(1000) NOT NULL,
  `beforeValues` JSON NOT NULL,
  `afterValues` JSON NOT NULL,
  `correctedById` CHAR(36),
  `correctedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `CourierSettlementCorrection_settlementId_correctedAt_idx` ON `CourierSettlementCorrection` (`settlementId`, `correctedAt`);

CREATE TABLE `AuditLog` (
  `id` CHAR(36) NOT NULL,
  `userId` CHAR(36),
  `userName` VARCHAR(150),
  `storeId` CHAR(36),
  `action` VARCHAR(60) NOT NULL,
  `entityType` VARCHAR(60) NOT NULL,
  `entityId` VARCHAR(60),
  `before` JSON,
  `after` JSON,
  `reason` VARCHAR(500),
  `ipAddress` VARCHAR(60),
  `userAgent` VARCHAR(500),
  `requestId` VARCHAR(60),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `AuditLog_entityType_entityId_createdAt_idx` ON `AuditLog` (`entityType`, `entityId`, `createdAt`);
CREATE INDEX `AuditLog_userId_createdAt_idx` ON `AuditLog` (`userId`, `createdAt`);
CREATE INDEX `AuditLog_storeId_createdAt_idx` ON `AuditLog` (`storeId`, `createdAt`);
CREATE INDEX `AuditLog_action_idx` ON `AuditLog` (`action`);
CREATE INDEX `AuditLog_createdAt_idx` ON `AuditLog` (`createdAt`);

CREATE TABLE `FileAttachment` (
  `id` CHAR(36) NOT NULL,
  `storeId` CHAR(36),
  `entityType` VARCHAR(60) NOT NULL,
  `entityId` VARCHAR(60),
  `url` VARCHAR(1000) NOT NULL,
  `storageKey` VARCHAR(500) NOT NULL,
  `originalName` VARCHAR(255) NOT NULL,
  `mimeType` VARCHAR(120) NOT NULL,
  `sizeBytes` INT NOT NULL,
  `uploadedById` CHAR(36),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `FileAttachment_entityType_entityId_idx` ON `FileAttachment` (`entityType`, `entityId`);

CREATE TABLE `Notification` (
  `id` CHAR(36) NOT NULL,
  `userId` CHAR(36),
  `storeId` CHAR(36),
  `type` VARCHAR(60) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `body` VARCHAR(1000),
  `link` VARCHAR(500),
  `isRead` TINYINT(1) NOT NULL DEFAULT 0,
  `readAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `Notification_userId_isRead_idx` ON `Notification` (`userId`, `isRead`);
CREATE INDEX `Notification_storeId_createdAt_idx` ON `Notification` (`storeId`, `createdAt`);

CREATE TABLE `SystemSetting` (
  `id` CHAR(36) NOT NULL,
  `key` VARCHAR(100) NOT NULL,
  `value` JSON NOT NULL,
  `description` VARCHAR(500),
  `updatedById` CHAR(36),
  `updatedAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `SystemSetting_key_key` ON `SystemSetting` (`key`);

CREATE TABLE `IdempotencyRequest` (
  `id` CHAR(36) NOT NULL,
  `key` VARCHAR(100) NOT NULL,
  `scope` VARCHAR(60) NOT NULL,
  `requestHash` VARCHAR(64) NOT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS',
  `responseStatus` INT,
  `responseBody` JSON,
  `resourceId` CHAR(36),
  `userId` CHAR(36),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `expiresAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `IdempotencyRequest_key_key` ON `IdempotencyRequest` (`key`);
CREATE INDEX `IdempotencyRequest_scope_createdAt_idx` ON `IdempotencyRequest` (`scope`, `createdAt`);

CREATE TABLE `DocumentSequence` (
  `id` CHAR(36) NOT NULL,
  `key` VARCHAR(80) NOT NULL,
  `value` INT NOT NULL DEFAULT 0,
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `DocumentSequence_key_key` ON `DocumentSequence` (`key`);

CREATE TABLE `SyncJob` (
  `id` CHAR(36) NOT NULL,
  `type` VARCHAR(60) NOT NULL,
  `status` ENUM('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED') NOT NULL DEFAULT 'PENDING',
  `scheduledFor` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `startedAt` DATETIME(3),
  `finishedAt` DATETIME(3),
  `attempts` INT NOT NULL DEFAULT 0,
  `lastError` VARCHAR(2000),
  `payload` JSON,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `SyncJob_type_status_scheduledFor_idx` ON `SyncJob` (`type`, `status`, `scheduledFor`);

ALTER TABLE `RolePermission` ADD CONSTRAINT `RolePermission_role_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `RolePermission` ADD CONSTRAINT `RolePermission_permission_fkey` FOREIGN KEY (`permissionId`) REFERENCES `Permission` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `UserRole` ADD CONSTRAINT `UserRole_user_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `UserRole` ADD CONSTRAINT `UserRole_role_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `UserStore` ADD CONSTRAINT `UserStore_user_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `UserStore` ADD CONSTRAINT `UserStore_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Session` ADD CONSTRAINT `Session_user_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Session` ADD CONSTRAINT `Session_activeStore_fkey` FOREIGN KEY (`activeStoreId`) REFERENCES `Store` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Employee` ADD CONSTRAINT `Employee_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Employee` ADD CONSTRAINT `Employee_user_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Category` ADD CONSTRAINT `Category_parent_fkey` FOREIGN KEY (`parentId`) REFERENCES `Category` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `AttributeValue` ADD CONSTRAINT `AttributeValue_attribute_fkey` FOREIGN KEY (`attributeId`) REFERENCES `Attribute` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Product` ADD CONSTRAINT `Product_category_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Product` ADD CONSTRAINT `Product_brand_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ProductImage` ADD CONSTRAINT `ProductImage_product_fkey` FOREIGN KEY (`productId`) REFERENCES `Product` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ProductAttribute` ADD CONSTRAINT `ProductAttribute_product_fkey` FOREIGN KEY (`productId`) REFERENCES `Product` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ProductAttribute` ADD CONSTRAINT `ProductAttribute_attribute_fkey` FOREIGN KEY (`attributeId`) REFERENCES `Attribute` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductVariant` ADD CONSTRAINT `ProductVariant_product_fkey` FOREIGN KEY (`productId`) REFERENCES `Product` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `VariantAttributeValue` ADD CONSTRAINT `VariantAttributeValue_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `VariantAttributeValue` ADD CONSTRAINT `VariantAttributeValue_attributeValue_fkey` FOREIGN KEY (`attributeValueId`) REFERENCES `AttributeValue` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `InventoryBalance` ADD CONSTRAINT `InventoryBalance_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `InventoryBalance` ADD CONSTRAINT `InventoryBalance_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockReservation` ADD CONSTRAINT `StockReservation_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockReservation` ADD CONSTRAINT `StockReservation_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockReservation` ADD CONSTRAINT `StockReservation_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StockReservation` ADD CONSTRAINT `StockReservation_orderItem_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `StockAdjustment` ADD CONSTRAINT `StockAdjustment_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockAdjustmentItem` ADD CONSTRAINT `StockAdjustmentItem_adjustment_fkey` FOREIGN KEY (`adjustmentId`) REFERENCES `StockAdjustment` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StockAdjustmentItem` ADD CONSTRAINT `StockAdjustmentItem_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockTransfer` ADD CONSTRAINT `StockTransfer_fromStore_fkey` FOREIGN KEY (`fromStoreId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockTransfer` ADD CONSTRAINT `StockTransfer_toStore_fkey` FOREIGN KEY (`toStoreId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockTransferItem` ADD CONSTRAINT `StockTransferItem_transfer_fkey` FOREIGN KEY (`transferId`) REFERENCES `StockTransfer` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `StockTransferItem` ADD CONSTRAINT `StockTransferItem_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockInspection` ADD CONSTRAINT `StockInspection_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `StockInspection` ADD CONSTRAINT `StockInspection_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `VariantCost` ADD CONSTRAINT `VariantCost_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `VariantCostLedgerEntry` ADD CONSTRAINT `VariantCostLedgerEntry_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Purchase` ADD CONSTRAINT `Purchase_supplier_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Purchase` ADD CONSTRAINT `Purchase_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `PurchaseItem` ADD CONSTRAINT `PurchaseItem_purchase_fkey` FOREIGN KEY (`purchaseId`) REFERENCES `Purchase` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PurchaseItem` ADD CONSTRAINT `PurchaseItem_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `PurchaseReceipt` ADD CONSTRAINT `PurchaseReceipt_purchase_fkey` FOREIGN KEY (`purchaseId`) REFERENCES `Purchase` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PurchaseReceipt` ADD CONSTRAINT `PurchaseReceipt_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `PurchaseReceiptItem` ADD CONSTRAINT `PurchaseReceiptItem_receipt_fkey` FOREIGN KEY (`receiptId`) REFERENCES `PurchaseReceipt` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PurchaseReceiptItem` ADD CONSTRAINT `PurchaseReceiptItem_purchaseItem_fkey` FOREIGN KEY (`purchaseItemId`) REFERENCES `PurchaseItem` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `PurchaseReceiptItem` ADD CONSTRAINT `PurchaseReceiptItem_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `PurchaseAdditionalCost` ADD CONSTRAINT `PurchaseAdditionalCost_purchase_fkey` FOREIGN KEY (`purchaseId`) REFERENCES `Purchase` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PurchaseCostAllocation` ADD CONSTRAINT `PurchaseCostAllocation_additionalCost_fkey` FOREIGN KEY (`additionalCostId`) REFERENCES `PurchaseAdditionalCost` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PurchaseCostAllocation` ADD CONSTRAINT `PurchaseCostAllocation_purchaseItem_fkey` FOREIGN KEY (`purchaseItemId`) REFERENCES `PurchaseItem` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Order` ADD CONSTRAINT `Order_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Order` ADD CONSTRAINT `Order_customer_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Order` ADD CONSTRAINT `Order_channel_fkey` FOREIGN KEY (`channelId`) REFERENCES `SalesChannel` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `OrderStatusHistory` ADD CONSTRAINT `OrderStatusHistory_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `DeliveryEvent` ADD CONSTRAINT `DeliveryEvent_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `OrderItemDeliveryOutcome` ADD CONSTRAINT `OrderItemDeliveryOutcome_orderItem_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `OrderNote` ADD CONSTRAINT `OrderNote_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Return` ADD CONSTRAINT `Return_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Return` ADD CONSTRAINT `Return_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Return` ADD CONSTRAINT `Return_customer_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ReturnItem` ADD CONSTRAINT `ReturnItem_return_fkey` FOREIGN KEY (`returnId`) REFERENCES `Return` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ReturnItem` ADD CONSTRAINT `ReturnItem_orderItem_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ReturnItem` ADD CONSTRAINT `ReturnItem_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ReturnInspection` ADD CONSTRAINT `ReturnInspection_return_fkey` FOREIGN KEY (`returnId`) REFERENCES `Return` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Exchange` ADD CONSTRAINT `Exchange_return_fkey` FOREIGN KEY (`returnId`) REFERENCES `Return` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Exchange` ADD CONSTRAINT `Exchange_originalOrder_fkey` FOREIGN KEY (`originalOrderId`) REFERENCES `Order` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Exchange` ADD CONSTRAINT `Exchange_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ExchangeItem` ADD CONSTRAINT `ExchangeItem_exchange_fkey` FOREIGN KEY (`exchangeId`) REFERENCES `Exchange` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ExchangeItem` ADD CONSTRAINT `ExchangeItem_returnItem_fkey` FOREIGN KEY (`returnItemId`) REFERENCES `ReturnItem` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ExchangeItem` ADD CONSTRAINT `ExchangeItem_orderItem_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ExchangeItem` ADD CONSTRAINT `ExchangeItem_variant_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CourierBooking` ADD CONSTRAINT `CourierBooking_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CourierBooking` ADD CONSTRAINT `CourierBooking_provider_fkey` FOREIGN KEY (`providerId`) REFERENCES `CourierProvider` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CourierBooking` ADD CONSTRAINT `CourierBooking_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CourierTrackingEvent` ADD CONSTRAINT `CourierTrackingEvent_booking_fkey` FOREIGN KEY (`bookingId`) REFERENCES `CourierBooking` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `CourierSettlement` ADD CONSTRAINT `CourierSettlement_provider_fkey` FOREIGN KEY (`providerId`) REFERENCES `CourierProvider` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementSnapshot` ADD CONSTRAINT `CourierSettlementSnapshot_settlement_fkey` FOREIGN KEY (`settlementId`) REFERENCES `CourierSettlement` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementLine` ADD CONSTRAINT `CourierSettlementLine_settlement_fkey` FOREIGN KEY (`settlementId`) REFERENCES `CourierSettlement` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementLine` ADD CONSTRAINT `CourierSettlementLine_snapshot_fkey` FOREIGN KEY (`snapshotId`) REFERENCES `CourierSettlementSnapshot` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementLine` ADD CONSTRAINT `CourierSettlementLine_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementAllocation` ADD CONSTRAINT `CourierSettlementAllocation_settlement_fkey` FOREIGN KEY (`settlementId`) REFERENCES `CourierSettlement` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementAllocation` ADD CONSTRAINT `CourierSettlementAllocation_line_fkey` FOREIGN KEY (`lineId`) REFERENCES `CourierSettlementLine` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementAllocation` ADD CONSTRAINT `CourierSettlementAllocation_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementCorrection` ADD CONSTRAINT `CourierSettlementCorrection_settlement_fkey` FOREIGN KEY (`settlementId`) REFERENCES `CourierSettlement` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `CourierSettlementCorrection` ADD CONSTRAINT `CourierSettlementCorrection_order_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `FileAttachment` ADD CONSTRAINT `FileAttachment_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_user_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_store_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

SET FOREIGN_KEY_CHECKS = 1;
