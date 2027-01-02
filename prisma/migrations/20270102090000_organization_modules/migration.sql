-- Modules switched on or off per company. Additive only. No row = the default in lib/modules/registry.ts,
-- so existing companies keep everything they have today.
-- CreateTable
CREATE TABLE `OrganizationModule` (
    `organizationId` VARCHAR(191) NOT NULL,
    `moduleKey` VARCHAR(40) NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`organizationId`, `moduleKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `OrganizationModule` ADD CONSTRAINT `OrganizationModule_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
