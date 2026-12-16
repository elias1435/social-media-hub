-- Read state for WhatsApp messages (unread badges). Additive only.
ALTER TABLE `WhatsAppMessage` ADD COLUMN `readAt` DATETIME(3) NULL;

-- Treat everything received before this release as already read.
UPDATE `WhatsAppMessage` SET `readAt` = NOW(3) WHERE `readAt` IS NULL;

CREATE INDEX `WhatsAppMessage_unread_idx` ON `WhatsAppMessage`(`organizationId`, `direction`, `readAt`);
