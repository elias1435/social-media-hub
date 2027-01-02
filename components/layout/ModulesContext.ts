"use client";
import { createContext, useContext } from "react";
import type { ModuleKey } from "@/lib/modules/registry";

/** Modules that are off for the company, provided by AppShell. Only hides things: the server enforces access. */
export const OffModulesContext = createContext<ModuleKey[]>([]);
export const useOffModules = () => useContext(OffModulesContext);
export const useModuleOn = (key: ModuleKey) => !useContext(OffModulesContext).includes(key);
