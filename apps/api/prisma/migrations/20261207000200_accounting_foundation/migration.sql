-- Accounting foundation tables. No chart of accounts or posting rules are seeded.
CREATE TABLE `Account` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `accountType` ENUM('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE') NOT NULL,
  `description` VARCHAR(500),
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `Account_code_key` ON `Account` (`code`);

CREATE TABLE `AccountingPeriod` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `startDate` DATE NOT NULL,
  `endDate` DATE NOT NULL,
  `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  `closedAt` DATETIME(3),
  `closedById` CHAR(36),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `AccountingPeriod_startDate_endDate_key` ON `AccountingPeriod` (`startDate`, `endDate`);

CREATE INDEX `AccountingPeriod_status_startDate_endDate_idx` ON `AccountingPeriod` (`status`, `startDate`, `endDate`);

CREATE TABLE `AccountingEvent` (
  `id` CHAR(36) NOT NULL,
  `eventKey` VARCHAR(160) NOT NULL,
  `eventType` VARCHAR(80) NOT NULL,
  `sourceType` VARCHAR(60) NOT NULL,
  `sourceId` VARCHAR(80) NOT NULL,
  `payload` JSON NOT NULL,
  `status` ENUM('PENDING_MAPPING', 'POSTED', 'FAILED') NOT NULL DEFAULT 'PENDING_MAPPING',
  `attempts` INT NOT NULL DEFAULT 0,
  `lastError` VARCHAR(1000),
  `processedAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `AccountingEvent_eventKey_key` ON `AccountingEvent` (`eventKey`);

CREATE INDEX `AccountingEvent_status_createdAt_idx` ON `AccountingEvent` (`status`, `createdAt`);

CREATE INDEX `AccountingEvent_sourceType_sourceId_idx` ON `AccountingEvent` (`sourceType`, `sourceId`);

CREATE TABLE `JournalEntry` (
  `id` CHAR(36) NOT NULL,
  `reference` VARCHAR(60) NOT NULL,
  `entryDate` DATE NOT NULL,
  `description` VARCHAR(500) NOT NULL,
  `status` ENUM('DRAFT', 'POSTED', 'REVERSED') NOT NULL DEFAULT 'DRAFT',
  `currency` VARCHAR(3) NOT NULL DEFAULT 'BDT',
  `periodId` CHAR(36) NOT NULL,
  `eventId` CHAR(36),
  `reversalOfId` CHAR(36),
  `createdById` CHAR(36),
  `postedById` CHAR(36),
  `postedAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `JournalEntry_reference_key` ON `JournalEntry` (`reference`);

CREATE UNIQUE INDEX `JournalEntry_eventId_key` ON `JournalEntry` (`eventId`);

CREATE INDEX `JournalEntry_entryDate_status_idx` ON `JournalEntry` (`entryDate`, `status`);

CREATE INDEX `JournalEntry_reversalOfId_idx` ON `JournalEntry` (`reversalOfId`);

CREATE TABLE `JournalLine` (
  `id` CHAR(36) NOT NULL,
  `journalEntryId` CHAR(36) NOT NULL,
  `accountId` CHAR(36) NOT NULL,
  `debit` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `credit` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `memo` VARCHAR(500),
  `storeId` CHAR(36),
  `sourceType` VARCHAR(60),
  `sourceId` VARCHAR(80),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `JournalLine_accountId_createdAt_idx` ON `JournalLine` (`accountId`, `createdAt`);

CREATE INDEX `JournalLine_journalEntryId_idx` ON `JournalLine` (`journalEntryId`);

CREATE INDEX `JournalLine_storeId_createdAt_idx` ON `JournalLine` (`storeId`, `createdAt`);

ALTER TABLE `JournalEntry` ADD CONSTRAINT `JournalEntry_period_fkey` FOREIGN KEY (`periodId`) REFERENCES `AccountingPeriod` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `JournalEntry` ADD CONSTRAINT `JournalEntry_event_fkey` FOREIGN KEY (`eventId`) REFERENCES `AccountingEvent` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `JournalLine` ADD CONSTRAINT `JournalLine_journalEntry_fkey` FOREIGN KEY (`journalEntryId`) REFERENCES `JournalEntry` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `JournalLine` ADD CONSTRAINT `JournalLine_account_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Approved-rule configuration schema; rules still require explicit activation.
CREATE TABLE `PostingRule` (
  `id` CHAR(36) NOT NULL,
  `eventType` VARCHAR(80) NOT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `status` ENUM('DRAFT', 'ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'DRAFT',
  `effectiveFrom` DATE NOT NULL,
  `effectiveTo` DATE,
  `entryDateField` VARCHAR(120) NOT NULL,
  `createdById` CHAR(36),
  `approvedById` CHAR(36),
  `approvedAt` DATETIME(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `PostingRule_eventType_version_key` ON `PostingRule` (`eventType`, `version`);

CREATE INDEX `PostingRule_eventType_status_effectiveFrom_effectiveTo_idx` ON `PostingRule` (`eventType`, `status`, `effectiveFrom`, `effectiveTo`);

CREATE TABLE `PostingRuleLine` (
  `id` CHAR(36) NOT NULL,
  `postingRuleId` CHAR(36) NOT NULL,
  `accountId` CHAR(36) NOT NULL,
  `amountField` VARCHAR(120) NOT NULL,
  `side` ENUM('DEBIT', 'CREDIT') NOT NULL,
  `memo` VARCHAR(500),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `PostingRuleLine_postingRuleId_idx` ON `PostingRuleLine` (`postingRuleId`);

CREATE INDEX `PostingRuleLine_accountId_idx` ON `PostingRuleLine` (`accountId`);

ALTER TABLE `PostingRuleLine` ADD CONSTRAINT `PostingRuleLine_postingRule_fkey` FOREIGN KEY (`postingRuleId`) REFERENCES `PostingRule` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `PostingRuleLine` ADD CONSTRAINT `PostingRuleLine_account_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
