import "server-only";
import type { CommentRule } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { keywordsOf } from "@/lib/support/automation";

export function serializeCommentRule(r: CommentRule) {
  return { id: r.id, name: r.name, socialAccountId: r.socialAccountId, postId: r.postId, keywords: keywordsOf(r.keywords), publicReply: r.publicReply ?? "", privateReply: r.privateReply ?? "", enabled: r.enabled, enabledAt: r.enabledAt?.toISOString() ?? null };
}

/** Validates a rule from the settings form. */
type ParsedRule = { socialAccountId: string; name: string; postId: string | null; keywords: string[]; publicReply: string | null; privateReply: string | null; enabled: boolean };

export async function parseCommentRule(b: unknown, organizationId: string): Promise<{ error: string } | { data: ParsedRule }> {
  if (!b || typeof b !== "object") return { error: "Invalid request" };
  const o = b as Record<string, unknown>;
  const socialAccountId = typeof o.socialAccountId === "string" ? o.socialAccountId : "";
  if (!(await prisma.socialAccount.count({ where: { id: socialAccountId, organizationId, platform: "FACEBOOK" } }))) return { error: "Choose a Facebook Page" };
  const name = typeof o.name === "string" ? o.name.trim().slice(0, 120) : "";
  if (!name) return { error: "Give the rule a name" };
  const postId = typeof o.postId === "string" && o.postId.trim() ? o.postId.trim() : null;
  if (postId && !/^\d+(_\d+)?$/.test(postId)) return { error: "Post ID must look like 123456_789012 (leave empty for all posts)" };
  const keywords = (Array.isArray(o.keywords) ? o.keywords : typeof o.keywords === "string" ? o.keywords.split(",") : [])
    .filter((k): k is string => typeof k === "string")
    .map((k) => k.trim().toLowerCase().slice(0, 60))
    .filter(Boolean)
    .slice(0, 30);
  const publicReply = typeof o.publicReply === "string" ? o.publicReply.trim().slice(0, 2000) : "";
  const privateReply = typeof o.privateReply === "string" ? o.privateReply.trim().slice(0, 2000) : "";
  if (!publicReply && !privateReply) return { error: "Write a public reply, a private message, or both" };
  return { data: { socialAccountId, name, postId, keywords, publicReply: publicReply || null, privateReply: privateReply || null, enabled: Boolean(o.enabled) } };
}
