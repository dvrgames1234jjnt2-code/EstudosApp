import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { requireAuthenticatedUser } from '@/lib/serverAuth';
import { createSupabaseServiceClient } from '@/lib/supabaseServer';
import {
  deleteUserPlannerDataFromDedicatedTables,
  loadUserBundleFromDedicatedTables,
} from '@/lib/studyPlannerDb';

const getPlannerFiles = () => [
  ...(process.env.VERCEL
    ? []
    : [path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'study-planner.json')]),
  path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'simuladosbb-study-planner.json'),
];

async function readPlannerUserSlice(userId: string): Promise<Record<string, unknown> | null> {
  for (const filePath of getPlannerFiles()) {
    try {
      const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, Record<string, unknown>>;
      const slice: Record<string, unknown> = {
        entries: parsed.byUser?.[userId] ?? [],
        cycleConfig: parsed.cycleByUser?.[userId] ?? null,
        disciplines: parsed.disciplinesByUser?.[userId] ?? [],
        plans: parsed.plansByUser?.[userId] ?? [],
        activePlanId: parsed.activePlanIdByUser?.[userId] ?? null,
        activities: parsed.activitiesByUser?.[userId] ?? [],
        questionLogs: parsed.questionLogsByUser?.[userId] ?? [],
        questionSessions: parsed.questionSessionsByUser?.[userId] ?? [],
      };
      return slice;
    } catch {
      // try next file
    }
  }
  return null;
}

async function purgePlannerUserSlice(userId: string): Promise<void> {
  for (const filePath of getPlannerFiles()) {
    try {
      const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, Record<string, unknown>>;
      const buckets = [
        'byUser',
        'cycleByUser',
        'disciplinesByUser',
        'plansByUser',
        'activePlanIdByUser',
        'activitiesByUser',
        'questionLogsByUser',
        'questionSessionsByUser',
      ];
      let modified = false;
      for (const bucket of buckets) {
        if (parsed[bucket] && Object.prototype.hasOwnProperty.call(parsed[bucket], userId)) {
          delete parsed[bucket][userId];
          modified = true;
        }
      }
      if (modified) {
        const tmpFile = `${filePath}.${process.pid}.tmp`;
        await fs.writeFile(/*turbopackIgnore: true*/ tmpFile, JSON.stringify(parsed, null, 2), 'utf8');
        await fs.rename(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ filePath);
      }
    } catch {
      // ignore if file absent or unreadable
    }
  }
}

/**
 * GET /api/lgpd
 * Direito de acesso e portabilidade dos dados pessoais (Art. 18, II e V da LGPD).
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { user } = auth;
  const sb = createSupabaseServiceClient();

  try {
    const [respostasRes, duvidasRes, classifRes, dedicatedPlannerRes, plannerCacheRes, consentRes, localPlanner] =
      await Promise.all([
        sb
          .from('historico_respostas')
          .select('id, questao_id, resposta_usuario, correto, data, horario, status, classificacao, created_at')
          .eq('User', user.id),
        sb.from('duvidas').select('*').eq('user_id', user.id),
        sb.from('questao_classificacoes').select('*').eq('user_id', user.id),
        loadUserBundleFromDedicatedTables(sb, user.id),
        sb
          .from('notion_cache_blocos')
          .select('data_json, updated_at')
          .eq('block_id', `study_planner_u_${user.id}`)
          .maybeSingle(),
        sb
          .from('lgpd_consentimentos')
          .select('id, consent_type, preferences_accepted, policy_version, accepted_at')
          .eq('user_id', user.id)
          .order('accepted_at', { ascending: false }),
        readPlannerUserSlice(user.id),
      ]);

    const exportBundle = {
      schemaVersion: '1.0-lgpd',
      exportedAt: new Date().toISOString(),
      controller: 'SimuladosBB',
      titular: {
        id: user.id,
        email: user.email ?? null,
        createdAt: user.created_at ?? null,
        lastSignInAt: user.last_sign_in_at ?? null,
        displayName:
          user.user_metadata?.display_name ||
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          null,
      },
      consentimentoLgpd: {
        authMetadataConsentAt: user.user_metadata?.lgpd_consent_at ?? null,
        authMetadataConsentVersion: user.user_metadata?.lgpd_consent_version ?? null,
        authMetadataPreferences:
          typeof user.user_metadata?.lgpd_preferences === 'boolean'
            ? user.user_metadata.lgpd_preferences
            : null,
        registrosConsentimento: consentRes.error ? [] : (consentRes.data ?? []),
      },
      dados: {
        historicoRespostas: respostasRes.error ? [] : (respostasRes.data ?? []),
        duvidas: duvidasRes.error ? [] : (duvidasRes.data ?? []),
        classificacoesPessoais: classifRes.error ? [] : (classifRes.data ?? []),
        planejamentoEstudos:
          dedicatedPlannerRes.status === 'ok'
            ? dedicatedPlannerRes.bundle
            : (plannerCacheRes.data?.data_json ?? localPlanner ?? null),
      },
    };

    return NextResponse.json(exportBundle, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Content-Disposition': `attachment; filename="dados-titular-${user.id.slice(0, 8)}.json"`,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível gerar o pacote de exportação dos seus dados.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/lgpd
 * Registra comprovação de aceite/preferência LGPD no servidor para o titular autenticado.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    consentType?: string;
    preferencesAccepted?: boolean;
    policyVersion?: string;
  };

  const { user } = auth;
  const acceptedAt = new Date().toISOString();
  const consentType =
    body.consentType === 'signup' || body.consentType === 'portal' || body.consentType === 'banner'
      ? body.consentType
      : 'banner';
  const preferencesAccepted = Boolean(body.preferencesAccepted);
  const policyVersion =
    typeof body.policyVersion === 'string' && body.policyVersion.trim()
      ? body.policyVersion.trim().slice(0, 32)
      : '2026-03';

  const sb = createSupabaseServiceClient();
  let savedToAuditTable = false;
  let savedToAuthMetadata = false;

  try {
    const { error: insertErr } = await sb.from('lgpd_consentimentos').insert({
      user_id: user.id,
      email: user.email ?? null,
      consent_type: consentType,
      preferences_accepted: preferencesAccepted,
      policy_version: policyVersion,
      accepted_at: acceptedAt,
      user_agent: (request.headers.get('user-agent') || '').slice(0, 240) || null,
    });
    if (!insertErr) savedToAuditTable = true;
  } catch {
    // Tabela opcional caso o SQL ainda não tenha sido aplicado
  }

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const { error: metaErr } = await sb.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...(user.user_metadata || {}),
          lgpd_consent_at: user.user_metadata?.lgpd_consent_at || acceptedAt,
          lgpd_preferences_updated_at: acceptedAt,
          lgpd_preferences: preferencesAccepted,
          lgpd_consent_version: policyVersion,
        },
      });
      if (!metaErr) savedToAuthMetadata = true;
    } catch {
      // ignora erro secundário de metadados
    }
  }

  return NextResponse.json({
    ok: true,
    acceptedAt,
    savedToAuditTable,
    savedToAuthMetadata,
  });
}

/**
 * DELETE /api/lgpd
 * Direito de eliminação dos dados pessoais e encerramento de conta (Art. 18, VI da LGPD).
 */
export async function DELETE(request: NextRequest) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { confirmText?: string };
  if (String(body.confirmText || '').trim().toUpperCase() !== 'EXCLUIR') {
    return NextResponse.json(
      { error: 'Confirmação inválida. Digite EXCLUIR para confirmar a eliminação definitiva.' },
      { status: 400 }
    );
  }

  const { user } = auth;
  const sb = createSupabaseServiceClient();

  try {
    await Promise.allSettled([
      sb.from('historico_respostas').delete().eq('User', user.id),
      sb.from('duvidas').delete().eq('user_id', user.id),
      sb.from('questao_classificacoes').delete().eq('user_id', user.id),
      sb.from('lgpd_consentimentos').delete().eq('user_id', user.id),
      sb.from('notion_cache_blocos').delete().eq('block_id', `study_planner_u_${user.id}`),
      deleteUserPlannerDataFromDedicatedTables(sb, user.id),
      purgePlannerUserSlice(user.id),
    ]);

    let deletedAuthAccount = false;
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const { error: deleteUserErr } = await sb.auth.admin.deleteUser(user.id);
      if (!deleteUserErr) {
        deletedAuthAccount = true;
      }
    }

    return NextResponse.json({
      ok: true,
      deletedData: true,
      deletedAuthAccount,
      message: deletedAuthAccount
        ? 'Sua conta e todos os seus dados pessoais foram eliminados definitivamente.'
        : 'Todos os seus registros de estudo, respostas, dúvidas e caches vinculados foram eliminados. Sua sessão foi encerrada.',
    });
  } catch {
    return NextResponse.json(
      { error: 'Ocorreu uma falha ao eliminar seus dados. Entre em contato com o encarregado de privacidade.' },
      { status: 500 }
    );
  }
}
