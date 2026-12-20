import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_SIMULADOS_CONFIG,
  normalizeSimuladosConfig,
  type SimuladosConfig,
} from "@/lib/simuladosConfig";
import { requireAdminUser } from "@/lib/serverAuth";

const DATA_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");
const CONFIG_FILE = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "simulados-config.json");
const TMP_CONFIG_FILE = path.join(/*turbopackIgnore: true*/ os.tmpdir(), "simuladosbb-simulados-config.json");
const SUPABASE_CACHE_KEY = "simulados_config_v1";

const globalForSimuladosConfig = globalThis as typeof globalThis & {
  __simuladosConfigCache?: SimuladosConfig;
};

function getServerSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("placeholder")) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function tryReadJson(filePath: string): Promise<Partial<SimuladosConfig> | null> {
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, "utf8");
    return JSON.parse(raw) as Partial<SimuladosConfig>;
  } catch {
    return null;
  }
}

async function tryWriteJson(filePath: string, config: SimuladosConfig): Promise<boolean> {
  try {
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(/*turbopackIgnore: true*/ filePath), { recursive: true });
    const tmpFile = `${filePath}.${process.pid}.tmp`;
    await fs.writeFile(/*turbopackIgnore: true*/ tmpFile, JSON.stringify(config, null, 2), "utf8");
    await fs.rename(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ filePath);
    return true;
  } catch {
    return false;
  }
}

async function readConfigFile(): Promise<SimuladosConfig> {
  if (globalForSimuladosConfig.__simuladosConfigCache) {
    return globalForSimuladosConfig.__simuladosConfigCache;
  }

  const fromPrimary = await tryReadJson(CONFIG_FILE);
  if (fromPrimary) {
    const normalized = normalizeSimuladosConfig(fromPrimary);
    globalForSimuladosConfig.__simuladosConfigCache = normalized;
    return normalized;
  }

  const fromTmp = await tryReadJson(TMP_CONFIG_FILE);
  if (fromTmp) {
    const normalized = normalizeSimuladosConfig(fromTmp);
    globalForSimuladosConfig.__simuladosConfigCache = normalized;
    return normalized;
  }

  try {
    const sb = getServerSupabase();
    if (sb) {
      const { data } = await sb
        .from("notion_cache_blocos")
        .select("data_json")
        .eq("block_id", SUPABASE_CACHE_KEY)
        .maybeSingle();
      if (data?.data_json) {
        const parsed =
          typeof data.data_json === "string" ? JSON.parse(data.data_json) : data.data_json;
        const normalized = normalizeSimuladosConfig(parsed as Partial<SimuladosConfig>);
        globalForSimuladosConfig.__simuladosConfigCache = normalized;
        return normalized;
      }
    }
  } catch {
    // ignore fallback errors
  }

  const fallback = normalizeSimuladosConfig(DEFAULT_SIMULADOS_CONFIG);
  globalForSimuladosConfig.__simuladosConfigCache = fallback;
  return fallback;
}

async function writeConfigFile(config: SimuladosConfig): Promise<void> {
  globalForSimuladosConfig.__simuladosConfigCache = config;

  const wrotePrimary = await tryWriteJson(CONFIG_FILE, config);
  if (!wrotePrimary) {
    await tryWriteJson(TMP_CONFIG_FILE, config);
  }

  try {
    const sb = getServerSupabase();
    if (sb) {
      await sb.from("notion_cache_blocos").upsert(
        {
          block_id: SUPABASE_CACHE_KEY,
          data_json: config,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "block_id" }
      );
    }
  } catch {
    // ignore remote cache failure
  }
}

export async function GET() {
  const config = await readConfigFile();
  return NextResponse.json({ config });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as { config?: Partial<SimuladosConfig> } | Partial<SimuladosConfig>;
    const rawConfig =
      body && typeof body === "object" && "config" in body && body.config
        ? body.config
        : (body as Partial<SimuladosConfig>);

    const normalized = normalizeSimuladosConfig(rawConfig);
    await writeConfigFile(normalized);
    return NextResponse.json({ ok: true, config: normalized });
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar as configurações." }, { status: 400 });
  }
}
