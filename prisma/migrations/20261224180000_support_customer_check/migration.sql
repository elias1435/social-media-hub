-- Existing-customer check cache. Additive only.
-- AlterTable
ALTER TABLE `SupportConversation` ADD COLUMN `customerCheckedAt` DATETIME(3) NULL;

