-- Catalog photo and video uploads. Additive only.
-- AlterTable
ALTER TABLE `CatalogItem` ADD COLUMN `videos` JSON NULL;

-- CreateTable
CREATE TABLE `CatalogMedia` (
    `id` VARCHAR(32) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(10) NOT NULL,
    `mime` VARCHAR(60) NOT NULL,
    `name` VARCHAR(191) NULL,
    `size` INTEGER NOT NULL,
    `completedAt` DATETIME(3) NULL,
    `createdByUserId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CatalogMedia_organizationId_createdAt_idx`(`organizationId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogMediaChunk` (
    `mediaId` VARCHAR(32) NOT NULL,
    `idx` INTEGER NOT NULL,
    `data` MEDIUMBLOB NOT NULL,

    PRIMARY KEY (`mediaId`, `idx`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CatalogMedia` ADD CONSTRAINT `CatalogMedia_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CatalogMediaChunk` ADD CONSTRAINT `CatalogMediaChunk_mediaId_fkey` FOREIGN KEY (`mediaId`) REFERENCES `CatalogMedia`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

