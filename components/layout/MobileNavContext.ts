"use client";
import { createContext, useContext } from "react";

/** Lets the header's menu button open the sidebar drawer on small screens. */
export const MobileNavContext = createContext<() => void>(() => {});
export const useOpenMobileNav = () => useContext(MobileNavContext);
