-- Support Suite Phase 5: follow-ups and comment automation. Additive only.
-- AlterTable
ALTER TABLE `SupportConversation` ADD COLUMN `followUpCount` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `followUpLastAt` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `FollowUpRule` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `socialAccountId` VARCHAR(191) NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `delayMinutes` INTEGER NOT NULL DEFAULT 120,
    `maxAttempts` INTEGER NOT NULL DEFAULT 1,
    `message` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `FollowUpRule_organizationId_socialAccountId_idx`(`organizationId`, `socialAccountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CommentRule` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `socialAccountId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `postId` VARCHAR(191) NULL,
    `keywords` JSON NULL,
    `publicReply` TEXT NULL,
    `privateReply` TEXT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `enabledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommentRule_organizationId_socialAccountId_idx`(`organizationId`, `socialAccountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CommentReplyLog` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `commentId` VARCHAR(191) NOT NULL,
    `ruleId` VARCHAR(191) NULL,
    `outcome` VARCHAR(191) NOT NULL,
    `publicReplyId` VARCHAR(191) NULL,
    `privateReplyId` VARCHAR(191) NULL,
    `error` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CommentReplyLog_commentId_key`(`commentId`),
    INDEX `CommentReplyLog_organizationId_createdAt_idx`(`organizationId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `FollowUpRule` ADD CONSTRAINT `FollowUpRule_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommentRule` ADD CONSTRAINT `CommentRule_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

