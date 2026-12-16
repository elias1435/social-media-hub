-- Let the Manager role create WhatsApp message templates. Additive only.
INSERT IGNORE INTO `RolePermission` (`roleId`, `permissionId`)
SELECT r.`id`, p.`id`
FROM `Role` r
JOIN `Permission` p ON p.`key` = 'whatsapp.templates.manage'
WHERE r.`key` = 'manager';
