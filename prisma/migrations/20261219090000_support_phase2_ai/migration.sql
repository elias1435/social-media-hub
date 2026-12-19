-- CreateTable
CREATE TABLE `AiProvider` (
    `id` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(191) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `baseUrl` TEXT NULL,
    `apiKeyCiphertext` TEXT NULL,
    `apiKeyLast4` VARCHAR(191) NULL,
    `defaultModel` VARCHAR(191) NULL,
    `inputPricePer1M` DECIMAL(10, 4) NULL,
    `outputPricePer1M` DECIMAL(10, 4) NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `priority` INTEGER NOT NULL DEFAULT 100,
    `lastTestOk` BOOLEAN NULL,
    `lastTestAt` DATETIME(3) NULL,
    `lastTestLatencyMs` INTEGER NULL,
    `lastTestError` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AiProvider_enabled_priority_idx`(`enabled`, `priority`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AiRoute` (
    `id` VARCHAR(191) NOT NULL,
    `task` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NULL,
    `socialAccountId` VARCHAR(191) NULL,
    `providerId` VARCHAR(191) NOT NULL,
    `model` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AiRoute_task_organizationId_socialAccountId_idx`(`task`, `organizationId`, `socialAccountId`),
    INDEX `AiRoute_providerId_idx`(`providerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AiSettings` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `socialAccountId` VARCHAR(191) NULL,
    `mode` VARCHAR(191) NOT NULL DEFAULT 'OFF',
    `schedule` JSON NULL,
    `mergeWaitSeconds` INTEGER NOT NULL DEFAULT 10,
    `replyLimitPerCustomer` INTEGER NOT NULL DEFAULT 10,
    `humanTakeoverResumeHours` INTEGER NULL,
    `photoPolicy` VARCHAR(191) NOT NULL DEFAULT 'WHEN_ASKED',
    `unknownImageAction` VARCHAR(191) NOT NULL DEFAULT 'PAUSE_TICKET',
    `unknownImageMessage` TEXT NULL,
    `maxProductsPerReply` INTEGER NOT NULL DEFAULT 3,
    `alwaysMentionDelivery` BOOLEAN NOT NULL DEFAULT true,
    `productTemplate` TEXT NULL,
    `orderChangeWindowHours` INTEGER NOT NULL DEFAULT 2,
    `monthlyCostCapUsd` DECIMAL(10, 2) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AiSettings_organizationId_socialAccountId_idx`(`organizationId`, `socialAccountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BusinessProfile` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `socialAccountId` VARCHAR(191) NULL,
    `businessName` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NULL,
    `paymentMethods` TEXT NULL,
    `openingHours` TEXT NULL,
    `deliveryPolicy` TEXT NULL,
    `refundPolicy` TEXT NULL,
    `servicesSummary` TEXT NULL,
    `deliveryChargeInside` DECIMAL(12, 2) NULL,
    `deliveryChargeOutside` DECIMAL(12, 2) NULL,
    `deliveryZonesNote` TEXT NULL,
    `useEmoji` BOOLEAN NOT NULL DEFAULT false,
    `language` VARCHAR(191) NULL,
    `tone` VARCHAR(191) NULL,
    `faq` TEXT NULL,
    `customInstructions` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `BusinessProfile_organizationId_socialAccountId_idx`(`organizationId`, `socialAccountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogItem` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `socialAccountId` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `price` DECIMAL(12, 2) NOT NULL,
    `oldPrice` DECIMAL(12, 2) NULL,
    `details` TEXT NULL,
    `images` JSON NULL,
    `link` TEXT NULL,
    `stockNote` VARCHAR(191) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CatalogItem_organizationId_active_idx`(`organizationId`, `active`),
    INDEX `CatalogItem_socialAccountId_idx`(`socialAccountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AiUsage` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NULL,
    `task` VARCHAR(191) NOT NULL,
    `providerId` VARCHAR(191) NULL,
    `providerLabel` VARCHAR(191) NULL,
    `model` VARCHAR(191) NULL,
    `inputTokens` INTEGER NOT NULL DEFAULT 0,
    `outputTokens` INTEGER NOT NULL DEFAULT 0,
    `estimatedCostUsd` DECIMAL(10, 6) NOT NULL DEFAULT 0,
    `latencyMs` INTEGER NOT NULL DEFAULT 0,
    `ok` BOOLEAN NOT NULL DEFAULT true,
    `fallbackUsed` BOOLEAN NOT NULL DEFAULT false,
    `error` TEXT NULL,
    `sandbox` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AiUsage_organizationId_createdAt_idx`(`organizationId`, `createdAt`),
    INDEX `AiUsage_conversationId_idx`(`conversationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AiRoute` ADD CONSTRAINT `AiRoute_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `AiProvider`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AiSettings` ADD CONSTRAINT `AiSettings_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AiSettings` ADD CONSTRAINT `AiSettings_socialAccountId_fkey` FOREIGN KEY (`socialAccountId`) REFERENCES `SocialAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BusinessProfile` ADD CONSTRAINT `BusinessProfile_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BusinessProfile` ADD CONSTRAINT `BusinessProfile_socialAccountId_fkey` FOREIGN KEY (`socialAccountId`) REFERENCES `SocialAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CatalogItem` ADD CONSTRAINT `CatalogItem_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CatalogItem` ADD CONSTRAINT `CatalogItem_socialAccountId_fkey` FOREIGN KEY (`socialAccountId`) REFERENCES `SocialAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AiUsage` ADD CONSTRAINT `AiUsage_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

