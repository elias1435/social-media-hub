-- AlterTable
ALTER TABLE `AiSettings` ADD COLUMN `newCustomersSince` DATETIME(3) NULL,
    ADD COLUMN `onlyNewCustomers` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `SupportConversation` ADD COLUMN `aiAllowedExistingAt` DATETIME(3) NULL;

