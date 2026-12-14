"use client";

import { isSupabaseConfigured, supabase } from "./supabase";

export async function getClientAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  if (!isSupabaseConfigured || typeof window === "undefined") {
    return headers;
  }
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers["Authorization"] = `Bearer ${session.access_token}`;
    }
  } catch {
    // ignore session read errors
  }
  return headers;
}
