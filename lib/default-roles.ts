// Permissions and the standard roles every company starts with. Used by prisma/seed.ts and by lib/companies.ts.

export const PERMISSIONS = [
  ["dashboard.view", "View Dashboard"],

  ["users.view", "View Users"],
  ["users.manage", "Manage Users"],

  ["roles.view", "View Roles"],
  ["roles.manage", "Manage Roles"],

  ["facebook.pages.view", "View Facebook Pages"],
  ["facebook.posts.view", "View Facebook Posts"],
  ["facebook.posts.create", "Create Facebook Posts"],
  ["facebook.posts.publish", "Publish Facebook Posts"],
  ["facebook.comments.view", "View Facebook Comments"],
  ["facebook.comments.reply", "Reply to Facebook Comments"],
  ["facebook.messages.view", "View Facebook Messages"],
  ["facebook.messages.reply", "Reply to Facebook Messages"],

  ["whatsapp.messages.view", "View WhatsApp Messages"],
  ["whatsapp.messages.reply", "Reply to WhatsApp Messages"],
  ["whatsapp.templates.manage", "Manage WhatsApp Templates"],
  ["whatsapp.numbers.manage", "Connect WhatsApp Numbers"],

  ["support.inbox.view", "View Support Inbox"],
  ["support.inbox.reply", "Reply in Support Inbox"],
  ["support.ai.configure", "Configure Support AI"],
  ["support.leads.manage", "Manage Leads, Orders & Tickets"],
  ["support.calls.use", "Use Support Calls"],

  ["ads.view", "View Ads"],
  ["ads.manage", "Manage Ads"],

  ["analytics.view", "View Analytics"],

  ["social_accounts.view", "View Connected Accounts"],
  ["social_accounts.manage", "Manage Connected Accounts"],

  ["activity_logs.view", "View Activity Logs"],

  ["settings.view", "View Settings"],
  ["settings.manage", "Manage Settings"],
] as const;

export const DEFAULT_ROLES: { key: string; name: string; description: string; permissions: string[] }[] = [
  {
    key: "super_admin",
    name: "Super Admin",
    description: "Full access to the organization.",
    permissions: PERMISSIONS.map(([key]) => key),
  },

  {
    key: "admin",
    name: "Admin",
    description: "Administrative access excluding some system-level controls.",
    permissions: PERMISSIONS
      .map(([key]) => key)
      .filter((key) => key !== "settings.manage"),
  },

  {
    key: "manager",
    name: "Manager",
    description: "Manage social activity and team operations.",
    permissions: [
      "dashboard.view",
      "users.view",
      "facebook.pages.view",
      "facebook.posts.view",
      "facebook.posts.create",
      "facebook.posts.publish",
      "facebook.comments.view",
      "facebook.comments.reply",
      "facebook.messages.view",
      "whatsapp.messages.view",
      "facebook.messages.reply",
      "whatsapp.messages.reply",
      "whatsapp.templates.manage",
      "support.inbox.view",
      "support.inbox.reply",
      "support.ai.configure",
      "support.leads.manage",
      "support.calls.use",
      "ads.view",
      "analytics.view",
      "social_accounts.view",
      "activity_logs.view",
    ],
  },

  {
    key: "customer_care",
    name: "Customer Care",
    description: "Handle customer messages and comments.",
    permissions: [
      "dashboard.view",
      "facebook.pages.view",
      "facebook.comments.view",
      "facebook.comments.reply",
      "facebook.messages.view",
      "whatsapp.messages.view",
      "facebook.messages.reply",
      "whatsapp.messages.reply",
      "support.inbox.view",
      "support.inbox.reply",
      "support.leads.manage",
      "support.calls.use",
    ],
  },

  {
    key: "content_manager",
    name: "Content Manager",
    description: "Create and publish social content.",
    permissions: [
      "dashboard.view",
      "facebook.pages.view",
      "facebook.posts.view",
      "facebook.posts.create",
      "facebook.posts.publish",
      "facebook.comments.view",
      "analytics.view",
    ],
  },

  {
    key: "viewer",
    name: "Viewer",
    description: "Read-only access.",
    permissions: [
      "dashboard.view",
      "facebook.pages.view",
      "facebook.posts.view",
      "facebook.comments.view",
      "facebook.messages.view",
      "whatsapp.messages.view",
      "support.inbox.view",
      "ads.view",
      "analytics.view",
      "social_accounts.view",
    ],
  },
];
