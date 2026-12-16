-- WhatsApp Cloud API (coexistence) messages + permissions. Additive only.

-- CreateTable
CREATE TABLE `WhatsAppMessage` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `socialAccountId` VARCHAR(191) NOT NULL,
    `waMessageId` VARCHAR(191) NOT NULL,
    `contactWaId` VARCHAR(191) NOT NULL,
    `contactName` VARCHAR(191) NULL,
    `direction` ENUM('INBOUND', 'OUTBOUND', 'ECHO') NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `body` TEXT NULL,
    `status` VARCHAR(191) NULL,
    `sentByUserId` VARCHAR(191) NULL,
    `timestamp` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `WhatsAppMessage_waMessageId_key`(`waMessageId`),
    INDEX `WhatsAppMessage_thread_idx`(`organizationId`, `socialAccountId`, `contactWaId`, `timestamp`),
    INDEX `WhatsAppMessage_socialAccountId_timestamp_idx`(`socialAccountId`, `timestamp`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WhatsAppMessage` ADD CONSTRAINT `WhatsAppMessage_socialAccountId_fkey` FOREIGN KEY (`socialAccountId`) REFERENCES `SocialAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Permissions (inserted here because prisma/seed.ts resets roles and the admin password)
INSERT IGNORE INTO `Permission` (`id`, `key`, `name`, `createdAt`, `updatedAt`) VALUES
    (REPLACE(UUID(), '-', ''), 'whatsapp.messages.view', 'View WhatsApp Messages', NOW(3), NOW(3)),
    (REPLACE(UUID(), '-', ''), 'whatsapp.messages.reply', 'Reply to WhatsApp Messages', NOW(3), NOW(3)),
    (REPLACE(UUID(), '-', ''), 'whatsapp.templates.manage', 'Manage WhatsApp Templates', NOW(3), NOW(3)),
    (REPLACE(UUID(), '-', ''), 'whatsapp.numbers.manage', 'Connect WhatsApp Numbers', NOW(3), NOW(3));

-- Grant to roles that already hold the matching Facebook / account permission
INSERT IGNORE INTO `RolePermission` (`roleId`, `permissionId`)
SELECT rp.`roleId`, wa.`id`
FROM `RolePermission` rp
JOIN `Permission` src ON src.`id` = rp.`permissionId`
JOIN `Permission` wa ON
    (src.`key` = 'facebook.messages.view' AND wa.`key` = 'whatsapp.messages.view') OR
    (src.`key` = 'facebook.messages.reply' AND wa.`key` = 'whatsapp.messages.reply') OR
    (src.`key` = 'social_accounts.manage' AND wa.`key` IN ('whatsapp.templates.manage', 'whatsapp.numbers.manage'));
