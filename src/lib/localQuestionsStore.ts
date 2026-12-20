import fs from 'fs';
import path from 'path';

export interface LocalQuestionRawRow {
  id: string;
  Materia: string;
  Disciplina: string;
  Tema?: string;
  Enunciado: string;
  'Texto de apoio'?: string;
  'Alternativa A'?: string;
  'Alternativa B'?: string;
  'Alternativa C'?: string;
  'Alternativa D'?: string;
  'Alternativa E'?: string;
  Gabarito?: string;
  'Comentário'?: string;
  PROVA?: string;
  Banca?: string;
  Ano?: string;
  Ordem: number;
}

interface RawQuestionInput {
  id?: string | number;
  texto?: string;
  pergunta?: string;
  enunciado?: string;
  texto_apoio?: string;
  alternativas?: Record<string, string>;
  respostaCorreta?: string;
  gabarito?: string;
  explicacao?: string;
  comentario?: string;
  meta?: string;
  tema?: string;
}

interface RawDisciplineGroup {
  nome?: string;
  questoes?: RawQuestionInput[];
}

interface RawFileDataset {
  id?: string;
  titulo?: string;
  materia?: string;
  disciplinas?: RawDisciplineGroup[];
  questoes?: RawQuestionInput[];
  data_json?: {
    disciplinas?: RawDisciplineGroup[];
    questoes?: RawQuestionInput[];
  };
}

const DATASET_SPECS: {
  relPath: string;
  prefix: string;
  defaultProva: string;
  ano: string;
}[] = [
  {
    relPath: 'src/data/simulado.json',
    prefix: 'ed2026',
    defaultProva: 'Simulado Completo Banco do Brasil - Edital 2026',
    ano: '2026',
  },
  {
    relPath: 'simulado_bb.json',
    prefix: 'elite',
    defaultProva: 'Simulado Completo - Banco do Brasil (Elite Banker)',
    ano: '2025',
  },
  {
    relPath: 'simulado_bb_2.json',
    prefix: 'esp3',
    defaultProva: '3º Simulado Especial - Banco do Brasil',
    ano: '2025',
  },
  {
    relPath: 'CB_simulado_v01.json',
    prefix: 'cbv1',
    defaultProva: 'Simulado Específico - Conhecimentos Bancários v.01',
    ano: '2025',
  },
  {
    relPath: 'CB_simulado_v02.json',
    prefix: 'cbv2',
    defaultProva: 'Simulado Específico - Conhecimentos Bancários v.02',
    ano: '2025',
  },
  {
    relPath: 'Informatica_Backup_30Q.json',
    prefix: 'infbkp',
    defaultProva: 'Informática - Backup Estratégico (30 Questões)',
    ano: '2025',
  },
  {
    relPath: 'Informatica_Simulado_10Q.json',
    prefix: 'infred',
    defaultProva: 'Informática - Redes de Computadores e Protocolos',
    ano: '2025',
  },
  {
    relPath: 'informatica_linux_26.json',
    prefix: 'inflnx',
    defaultProva: 'Simulado de Informática - Redes, Protocolos e Linux',
    ano: '2025',
  },
];

function normalizeDisciplineLabel(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return 'Geral';
  const upper = clean.toUpperCase();
  if (upper.includes('PORTUGUESA')) return 'Língua Portuguesa';
  if (upper.includes('INGLESA')) return 'Língua Inglesa';
  if (upper === 'MATEMÁTICA' || upper === 'MATEMATICA') return 'Matemática';
  if (upper.includes('MATEMÁTICA FINANCEIRA') || upper.includes('MATEMATICA FINANCEIRA')) {
    return 'Matemática Financeira';
  }
  if (upper.includes('ATUALIDADES')) return 'Atualidades do Mercado Financeiro';
  if (upper.includes('BANCÁRIOS') || upper.includes('BANCARIOS')) return 'Conhecimentos Bancários';
  if (upper.includes('INFORMÁTICA') || upper.includes('INFORMATICA')) return 'Informática';
  if (upper.includes('VENDAS')) return 'Vendas e Negociação';
  return clean;
}

let cachedLocalQuestions: LocalQuestionRawRow[] | null = null;

export function loadLocalQuestions(): LocalQuestionRawRow[] {
  if (cachedLocalQuestions) return cachedLocalQuestions;

  const rootDir = process.cwd();
  const rows: LocalQuestionRawRow[] = [];
  const seenIds = new Set<string>();

  for (const spec of DATASET_SPECS) {
    const absPath = path.join(/*turbopackIgnore: true*/ rootDir, spec.relPath);
    if (!fs.existsSync(/*turbopackIgnore: true*/ absPath)) continue;

    try {
      const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ absPath, 'utf8')) as RawFileDataset;
      const provaName = (parsed.titulo || spec.defaultProva).trim();

      const groups: { discipline: string; items: RawQuestionInput[] }[] = [];
      const topDisciplines = parsed.disciplinas || parsed.data_json?.disciplinas;
      const topQuestions = parsed.questoes || parsed.data_json?.questoes;

      if (Array.isArray(topDisciplines)) {
        for (const grp of topDisciplines) {
          if (Array.isArray(grp.questoes)) {
            groups.push({
              discipline: normalizeDisciplineLabel(grp.nome || parsed.materia),
              items: grp.questoes,
            });
          }
        }
      } else if (Array.isArray(topQuestions)) {
        groups.push({
          discipline: normalizeDisciplineLabel(parsed.materia),
          items: topQuestions,
        });
      }

      let orderCounter = 1;
      for (const grp of groups) {
        for (const q of grp.items) {
          const enunciado = (q.texto || q.pergunta || q.enunciado || '').trim();
          if (!enunciado) continue;

          const baseId = q.id !== undefined && q.id !== null ? String(q.id).trim() : `q${orderCounter}`;
          let uid = `${spec.prefix}_${baseId}`;
          if (seenIds.has(uid)) {
            uid = `${spec.prefix}_${orderCounter}_${baseId}`;
          }
          seenIds.add(uid);

          const disciplina = normalizeDisciplineLabel(q.meta || grp.discipline);
          const alts = q.alternativas || {};

          rows.push({
            id: uid,
            Materia: disciplina,
            Disciplina: disciplina,
            Tema: q.tema ? String(q.tema).trim() : undefined,
            Enunciado: enunciado,
            'Texto de apoio': q.texto_apoio ? String(q.texto_apoio).trim() : undefined,
            'Alternativa A': alts.A || undefined,
            'Alternativa B': alts.B || undefined,
            'Alternativa C': alts.C || undefined,
            'Alternativa D': alts.D || undefined,
            'Alternativa E': alts.E || undefined,
            Gabarito: (q.respostaCorreta || q.gabarito || '').trim() || undefined,
            'Comentário': (q.explicacao || q.comentario || '').trim() || undefined,
            PROVA: provaName,
            Banca: 'Cesgranrio',
            Ano: spec.ano,
            Ordem: orderCounter,
          });
          orderCounter += 1;
        }
      }
    } catch {
      // Ignore malformed individual JSON dataset so remaining files load cleanly
    }
  }

  cachedLocalQuestions = rows;
  return rows;
}
