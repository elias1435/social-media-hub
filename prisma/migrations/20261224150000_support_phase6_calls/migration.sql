-- Support Suite Phase 6: phone line settings. Additive only.
-- CreateTable
CREATE TABLE `CallSettings` (
    `organizationId` VARCHAR(191) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `providerName` VARCHAR(191) NULL,
    `sipWssUrl` TEXT NULL,
    `sipDomain` VARCHAR(191) NULL,
    `username` VARCHAR(191) NULL,
    `passwordCiphertext` TEXT NULL,
    `callerNumber` VARCHAR(191) NULL,
    `recordCalls` BOOLEAN NOT NULL DEFAULT false,
    `lastTestOk` BOOLEAN NULL,
    `lastTestAt` DATETIME(3) NULL,
    `lastTestError` TEXT NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`organizationId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CallSettings` ADD CONSTRAINT `CallSettings_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

