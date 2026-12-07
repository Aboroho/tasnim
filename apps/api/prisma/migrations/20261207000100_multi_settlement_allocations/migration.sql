-- Permit immutable allocation history per provider line. Application code
-- enforces at most one ACTIVE allocation while allowing one order to be paid
-- across multiple Payment IDs/lines.
DROP INDEX `CourierSettlementAllocation_lineId_key` ON `CourierSettlementAllocation`;
CREATE INDEX `CourierSettlementAllocation_lineId_idx` ON `CourierSettlementAllocation` (`lineId`);
