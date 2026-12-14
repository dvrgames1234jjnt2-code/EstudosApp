import { NextRequest, NextResponse } from "next/server";
import { createClient, type User } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "./supabaseServer";

const DEFAULT_OWNER_ADMIN_EMAILS = ["jonathhaslima@gmail.com", "jonilds18@gmail.com"];

export function isServerSupabaseAuthConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "";
  return Boolean(
    url &&
      key &&
      !url.includes("placeholder") &&
      key !== "placeholder"
  );
}

export function extractBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get("authorization") || req.headers.get("Authorization");
  if (!auth) return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token && token.length > 10 ? token : null;
}

function getAuthVerificationClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "";
  if (!url || !key || url.includes("placeholder") || key === "placeholder") {
    return null;
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function verifyRequestSupabaseUser(req: NextRequest): Promise<{
  configured: boolean;
  token: string | null;
  user: User | null;
}> {
  const configured = isServerSupabaseAuthConfigured();
  const token = extractBearerToken(req);
  if (!configured || !token) {
    return { configured, token, user: null };
  }

  const client = getAuthVerificationClient();
  if (!client) {
    return { configured: false, token, user: null };
  }

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) {
      return { configured: true, token, user: null };
    }
    return { configured: true, token, user: data.user };
  } catch {
    return { configured: true, token, user: null };
  }
}

export async function requireAuthenticatedUser(
  req: NextRequest
): Promise<
  | { ok: true; user: User; token: string }
  | { ok: false; response: NextResponse }
> {
  const { configured, token, user } = await verifyRequestSupabaseUser(req);
  if (!configured) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Autenticação indisponível no servidor." },
        { status: 503 }
      ),
    };
  }
  if (!token || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Autenticação obrigatória. Entre na sua conta para continuar." },
        { status: 401 }
      ),
    };
  }
  return { ok: true, user, token };
}

function getConfiguredAdminEmailSet(): Set<string> {
  const envEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...DEFAULT_OWNER_ADMIN_EMAILS, ...envEmails]);
}

export async function isVerifiedAdminEmail(email?: string | null): Promise<boolean> {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return false;
  if (getConfiguredAdminEmailSet().has(normalized)) {
    return true;
  }
  if (!isServerSupabaseAuthConfigured()) {
    return false;
  }

  try {
    const sb = createSupabaseServiceClient();
    const { data, error } = await sb
      .from("notion_blocks_admins")
      .select("email")
      .ilike("email", normalized)
      .maybeSingle();
    return !error && Boolean(data?.email);
  } catch {
    return false;
  }
}

export async function requireAdminUser(
  req: NextRequest
): Promise<
  | { ok: true; user: User; token: string }
  | { ok: false; response: NextResponse }
> {
  const authResult = await requireAuthenticatedUser(req);
  if (!authResult.ok) return authResult;

  const isAdmin = await isVerifiedAdminEmail(authResult.user.email);
  if (!isAdmin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Acesso restrito a administradores." },
        { status: 403 }
      ),
    };
  }

  return authResult;
}
