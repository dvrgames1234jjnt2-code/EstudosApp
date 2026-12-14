import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { requireAuthenticatedUser } from '@/lib/serverAuth';

const VALID_GABARITOS = new Set(['A', 'B', 'C', 'D', 'E']);

/**
 * POST /api/gerador/gerar-questao
 * Chama a Gemini API no servidor para gerar uma questão de concurso.
 * Mantém a GEMINI_API_KEY segura no servidor via SDK oficial e exige sessão autenticada.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Serviço de geração não configurado no servidor.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 });
  }

  const conteudoRaw = typeof body.conteudo === 'string' ? body.conteudo.trim() : '';
  if (conteudoRaw.length < 50 || conteudoRaw.length > 15000) {
    return NextResponse.json(
      { error: 'O conteúdo base deve ter entre 50 e 15.000 caracteres.' },
      { status: 400 }
    );
  }

  const requestedGabarito =
    typeof body.gabarito === 'string' ? body.gabarito.trim().toUpperCase() : 'A';
  const gabaritoAlvo = VALID_GABARITOS.has(requestedGabarito) ? requestedGabarito : 'A';
  const materiaStr =
    typeof body.materia === 'string' && body.materia.trim()
      ? body.materia.trim().slice(0, 120)
      : 'Conhecimentos Gerais';
  const topicoStr =
    typeof body.topico === 'string' && body.topico.trim()
      ? body.topico.trim().slice(0, 120)
      : 'Geral';
  const estrategiaStr =
    typeof body.estrategia === 'string' && body.estrategia.trim()
      ? body.estrategia.trim().slice(0, 80)
      : 'CONCEITUAL CLÁSSICA';

  const prompt = `Você é um especialista em criar questões de concurso público de altíssima qualidade, estilo CESPE/CEBRASPE ou FCC.

CONTEÚDO BASE:
${conteudoRaw.slice(0, 4000)}

INSTRUÇÕES OBRIGATÓRIAS:
1. Crie UMA questão de múltipla escolha (A, B, C, D, E) sobre "${topicoStr}" da disciplina "${materiaStr}".
2. A alternativa CORRETA deve ser a letra ${gabaritoAlvo}.
3. Estratégia de questão: ${estrategiaStr}
4. O enunciado deve ter entre 2 e 5 linhas, baseado fielmente no conteúdo.
5. Cada alternativa deve ter entre 1 e 3 linhas.
6. Os distratores devem ser plausíveis mas claramente errados para quem estudou.
7. Inclua um comentário explicando por que ${gabaritoAlvo} está correta e por que as demais estão erradas.

Responda APENAS com JSON válido neste formato exato:
{
  "PROVA": "${materiaStr} - ${topicoStr}",
  "Disciplina": "${materiaStr}",
  "Topico": "${topicoStr}",
  "Assunto": "${topicoStr}",
  "Enunciado": "Texto do enunciado contextual aqui...",
  "Pergunta_problema": "Com base no texto acima, é CORRETO afirmar que:",
  "Alternativa_A": "Texto da alternativa A",
  "Alternativa_B": "Texto da alternativa B",
  "Alternativa_C": "Texto da alternativa C",
  "Alternativa_D": "Texto da alternativa D",
  "Alternativa_E": "Texto da alternativa E",
  "Gabarito": "${gabaritoAlvo}",
  "Comentario": "Explicação detalhada do gabarito..."
}`;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        temperature: 0.7,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
      },
    });

    const text = response.text || '{}';

    let questao: unknown = null;
    try {
      questao = JSON.parse(text);
    } catch {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          questao = JSON.parse(match[0]);
        } catch {
          questao = null;
        }
      }
    }

    if (!questao || typeof questao !== 'object') {
      return NextResponse.json(
        { error: 'Não foi possível interpretar a questão gerada. Tente novamente.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ questao });
  } catch {
    return NextResponse.json(
      { error: 'Falha ao gerar questão no momento. Tente novamente em instantes.' },
      { status: 502 }
    );
  }
}
