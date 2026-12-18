-- AlterTable
ALTER TABLE `AutomationJob` ADD COLUMN `dedupeKey` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `OrganizationSetting` ADD COLUMN `inboxVisibility` VARCHAR(191) NOT NULL DEFAULT 'ASSIGNED';

-- CreateTable
CREATE TABLE `SupportConversation` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `socialAccountId` VARCHAR(191) NOT NULL,
    `channel` ENUM('FACEBOOK', 'INSTAGRAM', 'WHATSAPP', 'WEBSITE', 'CALL') NOT NULL,
    `externalThreadId` VARCHAR(191) NOT NULL,
    `graphConversationId` VARCHAR(191) NULL,
    `igAccountId` VARCHAR(191) NULL,
    `contactName` VARCHAR(191) NULL,
    `contactPhone` VARCHAR(191) NULL,
    `contactAddress` TEXT NULL,
    `contactAvatarUrl` TEXT NULL,
    `contactProfileUrl` TEXT NULL,
    `status` ENUM('OPEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `assignedToId` VARCHAR(191) NULL,
    `unreadCount` INTEGER NOT NULL DEFAULT 0,
    `lastMessageAt` DATETIME(3) NULL,
    `lastMessagePreview` VARCHAR(255) NULL,
    `lastMessageDirection` ENUM('IN', 'OUT', 'ECHO') NULL,
    `lastInboundAt` DATETIME(3) NULL,
    `lastOutboundAt` DATETIME(3) NULL,
    `windowExpiresAt` DATETIME(3) NULL,
    `aiEnabled` BOOLEAN NOT NULL DEFAULT true,
    `aiPausedReason` VARCHAR(191) NULL,
    `aiPausedAt` DATETIME(3) NULL,
    `aiResumeAt` DATETIME(3) NULL,
    `aiReplyCount` INTEGER NOT NULL DEFAULT 0,
    `aiLockUntil` DATETIME(3) NULL,
    `aiTyping` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SupportConversation_organizationId_lastMessageAt_idx`(`organizationId`, `lastMessageAt`),
    INDEX `SupportConversation_organizationId_assignedToId_status_idx`(`organizationId`, `assignedToId`, `status`),
    INDEX `SupportConversation_organizationId_updatedAt_idx`(`organizationId`, `updatedAt`),
    UNIQUE INDEX `SupportConversation_account_thread_key`(`socialAccountId`, `channel`, `externalThreadId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupportMessage` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NOT NULL,
    `externalId` VARCHAR(191) NULL,
    `direction` ENUM('IN', 'OUT', 'ECHO') NOT NULL,
    `senderType` ENUM('CUSTOMER', 'AI', 'STAFF', 'PHONE', 'SYSTEM') NOT NULL,
    `senderUserId` VARCHAR(191) NULL,
    `type` VARCHAR(191) NOT NULL,
    `body` TEXT NULL,
    `attachments` JSON NULL,
    `replyToId` VARCHAR(191) NULL,
    `replyToExternalId` VARCHAR(191) NULL,
    `status` VARCHAR(191) NULL,
    `error` TEXT NULL,
    `aiProvider` VARCHAR(191) NULL,
    `aiModel` VARCHAR(191) NULL,
    `timestamp` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SupportMessage_externalId_key`(`externalId`),
    INDEX `SupportMessage_conversationId_timestamp_idx`(`conversationId`, `timestamp`),
    INDEX `SupportMessage_organizationId_direction_timestamp_idx`(`organizationId`, `direction`, `timestamp`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupportNote` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(191) NOT NULL,
    `text` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SupportNote_conversationId_createdAt_idx`(`conversationId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupportTag` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `color` VARCHAR(191) NOT NULL DEFAULT 'slate',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SupportTag_organizationId_name_key`(`organizationId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupportConversationTag` (
    `conversationId` VARCHAR(191) NOT NULL,
    `tagId` VARCHAR(191) NOT NULL,

    INDEX `SupportConversationTag_tagId_idx`(`tagId`),
    PRIMARY KEY (`conversationId`, `tagId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SavedReply` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `body` TEXT NOT NULL,
    `shortcut` VARCHAR(191) NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SavedReply_organizationId_title_idx`(`organizationId`, `title`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppSetting` (
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `AutomationJob_dedupeKey_key` ON `AutomationJob`(`dedupeKey`);

-- AddForeignKey
ALTER TABLE `SupportConversation` ADD CONSTRAINT `SupportConversation_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportConversation` ADD CONSTRAINT `SupportConversation_socialAccountId_fkey` FOREIGN KEY (`socialAccountId`) REFERENCES `SocialAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportConversation` ADD CONSTRAINT `SupportConversation_assignedToId_fkey` FOREIGN KEY (`assignedToId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportMessage` ADD CONSTRAINT `SupportMessage_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `SupportConversation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportMessage` ADD CONSTRAINT `SupportMessage_senderUserId_fkey` FOREIGN KEY (`senderUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportNote` ADD CONSTRAINT `SupportNote_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `SupportConversation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportNote` ADD CONSTRAINT `SupportNote_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportTag` ADD CONSTRAINT `SupportTag_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportConversationTag` ADD CONSTRAINT `SupportConversationTag_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `SupportConversation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportConversationTag` ADD CONSTRAINT `SupportConversationTag_tagId_fkey` FOREIGN KEY (`tagId`) REFERENCES `SupportTag`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SavedReply` ADD CONSTRAINT `SavedReply_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Support Suite permissions (all phases, so roles can be configured early). Additive only.
INSERT IGNORE INTO `Permission` (`id`, `key`, `name`, `createdAt`, `updatedAt`) VALUES
    (REPLACE(UUID(), '-', ''), 'support.inbox.view', 'View Support Inbox', NOW(3), NOW(3)),
    (REPLACE(UUID(), '-', ''), 'support.inbox.reply', 'Reply in Support Inbox', NOW(3), NOW(3)),
    (REPLACE(UUID(), '-', ''), 'support.ai.configure', 'Configure Support AI', NOW(3), NOW(3)),
    (REPLACE(UUID(), '-', ''), 'support.leads.manage', 'Manage Leads, Orders & Tickets', NOW(3), NOW(3)),
    (REPLACE(UUID(), '-', ''), 'support.calls.use', 'Use Support Calls', NOW(3), NOW(3));

-- Default grants by role key (roles edited later in Roles & Permissions are respected: INSERT IGNORE only adds).
INSERT IGNORE INTO `RolePermission` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id`
FROM `Role` r
JOIN `Permission` p ON p.`key` IN ('support.inbox.view', 'support.inbox.reply', 'support.ai.configure', 'support.leads.manage', 'support.calls.use')
WHERE r.`key` IN ('super_admin', 'admin', 'manager');

INSERT IGNORE INTO `RolePermission` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id`
FROM `Role` r
JOIN `Permission` p ON p.`key` IN ('support.inbox.view', 'support.inbox.reply', 'support.leads.manage', 'support.calls.use')
WHERE r.`key` = 'customer_care';

INSERT IGNORE INTO `RolePermission` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id`
FROM `Role` r
JOIN `Permission` p ON p.`key` = 'support.inbox.view'
WHERE r.`key` = 'viewer';
