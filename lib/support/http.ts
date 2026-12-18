import "server-only";
import { NextResponse } from "next/server";

export const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status });
export const forbidden = () => fail("Your role does not allow this Support Inbox action.", 403);
