# Modules

A module is a part of the hub that one company can have and another can do without. This is the base for selling modules separately. It contains no prices, packages or billing.

## For the owner

- **Settings → Modules** (system administrators only) switches modules on or off for a company.
- Switching a module off also switches off the modules that need it. Switching one on also switches on what it needs. The screen asks first when modules are switched off or when automatic replies may start again.
- Nothing is deleted. Customer messages that arrive while a module is off are still saved, and show up when it is switched on again.
- Posts that were already scheduled at Facebook are published by Facebook even when the module is off.

| Module | Needs |
| --- | --- |
| Facebook Pages | |
| Instagram | Facebook Pages |
| WhatsApp | |
| YouTube | Not ready yet: cannot be switched on |
| Unified Inbox | |
| Leads, Orders & Tickets | Unified Inbox |
| AI Customer Care | Unified Inbox, Leads, Orders & Tickets (the AI takes prices only from the catalog) |
| Automated Marketing | AI Customer Care |
| Phone Calls | Unified Inbox |
| Facebook Ads | |
| Analytics | Facebook Pages |

Without the Unified Inbox, WhatsApp and Messenger keep their own simple chat pages.

## For developers

- `lib/modules/registry.ts`: the list, names, requirements, and the rule that maps a role permission to its module. Safe for client code.
- `lib/modules/server.ts`: `activeModules(organizationId)`, `hasModule(organizationId, key)`.
- `lib/modules/page.tsx`: `moduleOffPage(key)`, the first call in every page of a module. Do not put it in a layout: layouts do not run again on navigation.
- `components/layout/ModulesContext.ts`: `useModuleOn(key)` hides buttons and tabs. It is not a security check.
- Table `OrganizationModule`: one row per saved choice. No row means the default in the registry, so a company that never touched the screen keeps everything it had.
- System administrators are not exempt: a module that is off is off for them too.

Adding a module:
1. Add it to `MODULE_KEYS` and `MODULES` with `defaultOn: false`. No migration is needed.
2. Map its permission prefix in `moduleOfPermission`.
3. Call `moduleOffPage` in its pages, give its menu entry a `module` if the permission does not already decide it, and skip companies without it in background jobs.
