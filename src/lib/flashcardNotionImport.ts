import {
  isSafeImageUrl,
  plainTextToRichContent,
  richContentToPlainText,
  type FlashcardContentBlock,
  type FlashcardRichContent,
  type FlashcardTextRun,
} from '@/types/flashcardContent';
import type { ParsedBlockNode } from '@/lib/notionClipboardParser';

export interface ImportedFlashcardDraft {
  front: string;
  back: string;
  front_content: FlashcardRichContent;
  back_content: FlashcardRichContent;
}

export const MAX_CARD_IMAGE_UPLOAD_BYTES = 1_500_000;

export function readImageFileAsSafeDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      reject(new Error('Use apenas imagens PNG, JPG, WebP ou GIF.'));
      return;
    }
    if (file.size > MAX_CARD_IMAGE_UPLOAD_BYTES) {
      reject(new Error('A imagem deve ter no máximo 1,5 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result || !isSafeImageUrl(result)) {
        reject(new Error('Não foi possível validar a imagem selecionada.'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Converte marcação inline leve (**negrito**, *itálico*, `código`, ~~tachado~~)
 * em runs estruturados do flashcard.
 */
export function parseMarkdownLineToRuns(text: string): FlashcardTextRun[] {
  if (!text) return [];
  const tokenRegex = /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*\s][^*]*\*)/g;
  const parts = text.split(tokenRegex);
  const runs: FlashcardTextRun[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      runs.push({ text: part.slice(2, -2), bold: true });
    } else if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      runs.push({ text: part.slice(2, -2), strike: true });
    } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      runs.push({ text: part.slice(1, -1), code: true });
    } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      runs.push({ text: part.slice(1, -1), italic: true });
    } else {
      runs.push({ text: part });
    }
  }

  return runs.length > 0 ? runs : [{ text }];
}

function isAnswerToggleTitle(content: string): boolean {
  const clean = content
    .trim()
    .toLowerCase()
    .replace(/^[▸▾►•\-\s]+/, '');
  return /^(resposta|gabarito|verso|back|answer|solu[cç][aã]o|resolu[cç][aã]o)\b/.test(
    clean
  );
}

function parsedNodesToRichBlocks(nodes: ParsedBlockNode[]): FlashcardContentBlock[] {
  const blocks: FlashcardContentBlock[] = [];
  let pendingList: { kind: 'bullet_list' | 'numbered_list'; items: FlashcardTextRun[][] } | null =
    null;

  const flushList = () => {
    if (!pendingList) return;
    if (pendingList.items.length > 0) {
      blocks.push({ type: pendingList.kind, items: pendingList.items });
    }
    pendingList = null;
  };

  for (const node of nodes) {
    if (node.type === 'bullet' || node.type === 'numbered') {
      const kind = node.type === 'bullet' ? 'bullet_list' : 'numbered_list';
      if (!pendingList || pendingList.kind !== kind) {
        flushList();
        pendingList = { kind, items: [] };
      }
      const trimmed = node.content.trim();
      if (trimmed) {
        pendingList.items.push(parseMarkdownLineToRuns(trimmed));
      }
      if (node.children.length > 0) {
        flushList();
        blocks.push(...parsedNodesToRichBlocks(node.children));
      }
      continue;
    }

    flushList();

    switch (node.type) {
      case 'image': {
        const url = (node.imageUrl ?? '').trim();
        if (url && isSafeImageUrl(url)) {
          blocks.push({
            type: 'image',
            url,
            ...(node.imageCaption ? { caption: node.imageCaption, alt: node.imageCaption } : {}),
            width: 'full',
          });
        }
        break;
      }
      case 'heading_1':
      case 'heading_2':
      case 'heading_3': {
        const txt = node.content.trim();
        if (txt) {
          blocks.push({
            type: 'heading',
            level: node.type === 'heading_1' ? 1 : node.type === 'heading_2' ? 2 : 3,
            runs: parseMarkdownLineToRuns(txt),
          });
        }
        break;
      }
      case 'callout': {
        const txt = node.content.trim();
        if (txt) {
          blocks.push({
            type: 'callout',
            tone: 'info',
            runs: parseMarkdownLineToRuns(txt),
          });
        }
        break;
      }
      case 'code': {
        if (node.content.trim()) {
          blocks.push({ type: 'code', text: node.content });
        }
        break;
      }
      case 'divider': {
        blocks.push({ type: 'divider' });
        break;
      }
      case 'toggle': {
        const title = node.content.trim();
        if (title) {
          blocks.push({
            type: 'paragraph',
            runs: [{ text: title, bold: true }],
          });
        }
        if (node.children.length > 0) {
          blocks.push(...parsedNodesToRichBlocks(node.children));
        }
        break;
      }
      default: {
        const txt = node.content.trim();
        if (txt) {
          blocks.push({
            type: 'paragraph',
            runs: parseMarkdownLineToRuns(txt),
          });
        }
        if (node.children.length > 0) {
          blocks.push(...parsedNodesToRichBlocks(node.children));
        }
        break;
      }
    }
  }

  flushList();
  return blocks;
}

function finalizeDraft(
  frontBlocks: FlashcardContentBlock[],
  backBlocks: FlashcardContentBlock[],
  fallbackFront = '',
  fallbackBack = ''
): ImportedFlashcardDraft | null {
  const safeFrontBlocks =
    frontBlocks.length > 0
      ? frontBlocks
      : fallbackFront.trim()
      ? plainTextToRichContent(fallbackFront).blocks
      : [];
  const safeBackBlocks =
    backBlocks.length > 0
      ? backBlocks
      : fallbackBack.trim()
      ? plainTextToRichContent(fallbackBack).blocks
      : [];

  const frontContent: FlashcardRichContent = { version: 1, blocks: safeFrontBlocks };
  const backContent: FlashcardRichContent = { version: 1, blocks: safeBackBlocks };

  const hasFrontImage = safeFrontBlocks.some((b) => b.type === 'image');
  const hasBackImage = safeBackBlocks.some((b) => b.type === 'image');

  const frontText =
    richContentToPlainText(frontContent) ||
    fallbackFront.trim() ||
    (hasFrontImage ? '[Imagem]' : '');
  const backText =
    richContentToPlainText(backContent) ||
    fallbackBack.trim() ||
    (hasBackImage ? '[Imagem]' : '');

  if (!frontText && !backText) return null;

  return {
    front: frontText || 'Sem pergunta',
    back: backText || '—',
    front_content:
      frontContent.blocks.length > 0
        ? frontContent
        : plainTextToRichContent(frontText || 'Sem pergunta'),
    back_content:
      backContent.blocks.length > 0
        ? backContent
        : plainTextToRichContent(backText || '—'),
  };
}

/**
 * Converte toggles/blocos colados do Notion em flashcards prontos.
 * Regra inteligente:
 * - Se um toggle contiver um sub-toggle chamado "Resposta" / "Gabarito" / "Verso":
 *   coloca o título + itens anteriores (ex.: print da questão) na FRENTE,
 *   e o conteúdo do sub-toggle no VERSO.
 * - Se um toggle tiver filhos comuns: título -> FRENTE, filhos -> VERSO.
 * - Se não houver toggles, tenta separar linhas "Pergunta :: Resposta" ou "Q: / A:".
 */
export function convertParsedNodesToFlashcards(
  nodes: ParsedBlockNode[],
  rawPlainText = ''
): ImportedFlashcardDraft[] {
  const drafts: ImportedFlashcardDraft[] = [];

  const collectFromNodes = (list: ParsedBlockNode[]) => {
    const looseNodes: ParsedBlockNode[] = [];

    const flushLoose = () => {
      if (looseNodes.length === 0) return;
      const blocks = parsedNodesToRichBlocks(looseNodes);
      looseNodes.length = 0;
      if (blocks.length === 0) return;

      // Se não há toggles e há separador "::" ou " | ", cria 1 card por linha
      const firstBlock = blocks[0];
      if (blocks.length === 1 && firstBlock.type === 'paragraph') {
        const plain = firstBlock.runs.map((r) => r.text).join('');
        const pairMatch = plain.match(/^(.+?)\s*::\s*(.+)$/);
        if (pairMatch) {
          const d = finalizeDraft(
            [{ type: 'paragraph', runs: parseMarkdownLineToRuns(pairMatch[1].trim()) }],
            [{ type: 'paragraph', runs: parseMarkdownLineToRuns(pairMatch[2].trim()) }]
          );
          if (d) {
            drafts.push(d);
            return;
          }
        }
      }

      const d = finalizeDraft(blocks, [], '', 'Adicione a resposta');
      if (d) drafts.push(d);
    };

    for (const node of list) {
      if (node.type === 'toggle' && node.children.length > 0) {
        flushLoose();

        const answerIdx = node.children.findIndex(
          (child) => child.type === 'toggle' && isAnswerToggleTitle(child.content)
        );

        // Se é um toggle wrapper cheio de sub-toggles (ex.: "Questões" -> [29, 30, 32])
        const subToggleCount = node.children.filter(
          (child) => child.type === 'toggle' && child.children.length > 0
        ).length;
        if (answerIdx === -1 && subToggleCount >= 2 && node.children.every((c) => c.type === 'toggle')) {
          collectFromNodes(node.children);
          continue;
        }

        if (answerIdx >= 0) {
          const beforeAnswer = node.children.slice(0, answerIdx);
          const answerNode = node.children[answerIdx];
          const afterAnswer = node.children.slice(answerIdx + 1);

          const frontBlocks: FlashcardContentBlock[] = [];
          if (node.content.trim()) {
            frontBlocks.push({
              type: 'paragraph',
              runs: parseMarkdownLineToRuns(node.content.trim()),
            });
          }
          if (beforeAnswer.length > 0) {
            frontBlocks.push(...parsedNodesToRichBlocks(beforeAnswer));
          }

          const backNodes: ParsedBlockNode[] = [
            ...(answerNode.children.length > 0
              ? answerNode.children
              : answerNode.content.trim()
              ? [{ type: 'paragraph' as const, content: answerNode.content, children: [] }]
              : []),
            ...afterAnswer,
          ];
          const backBlocks = parsedNodesToRichBlocks(backNodes);

          const draft = finalizeDraft(frontBlocks, backBlocks, node.content, '—');
          if (draft) drafts.push(draft);
        } else {
          const frontBlocks: FlashcardContentBlock[] = node.content.trim()
            ? [
                {
                  type: 'paragraph',
                  runs: parseMarkdownLineToRuns(node.content.trim()),
                },
              ]
            : [];
          const backBlocks = parsedNodesToRichBlocks(node.children);
          const draft = finalizeDraft(frontBlocks, backBlocks, node.content, '—');
          if (draft) drafts.push(draft);
        }
      } else {
        looseNodes.push(node);
      }
    }

    flushLoose();
  };

  if (nodes.length > 0) {
    collectFromNodes(nodes);
  }

  // Fallback para texto simples com linhas "Frente :: Verso" ou "Frente\tVerso"
  if (drafts.length === 0 && rawPlainText.trim()) {
    const lines = rawPlainText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const paired: ImportedFlashcardDraft[] = [];
    for (const line of lines) {
      const m = line.match(/^(.+?)(?:\s*::\s*|\t+)(.+)$/);
      if (m) {
        const d = finalizeDraft(
          [{ type: 'paragraph', runs: parseMarkdownLineToRuns(m[1].trim()) }],
          [{ type: 'paragraph', runs: parseMarkdownLineToRuns(m[2].trim()) }]
        );
        if (d) paired.push(d);
      }
    }
    if (paired.length > 0) return paired;

    const single = finalizeDraft(
      plainTextToRichContent(rawPlainText).blocks,
      [],
      rawPlainText,
      '—'
    );
    if (single) return [single];
  }

  return drafts;
}

/**
 * Garante que um bloco de texto ou markdown tenha front/back consistente.
 */
export function buildQuickSideContent(
  text: string,
  existingBlocks?: FlashcardContentBlock[]
): { text: string; content: FlashcardRichContent } {
  const nonTextBlocks = (existingBlocks ?? []).filter(
    (b) => b.type !== 'paragraph'
  );
  const trimmed = text.replace(/\r\n/g, '\n').trim();
  const textBlocks: FlashcardContentBlock[] = trimmed
    ? trimmed
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => ({
          type: 'paragraph' as const,
          runs: parseMarkdownLineToRuns(p),
        }))
    : [];

  const combined = [...textBlocks, ...nonTextBlocks];
  const content: FlashcardRichContent = { version: 1, blocks: combined };
  const derivedText =
    trimmed ||
    richContentToPlainText(content) ||
    (nonTextBlocks.some((b) => b.type === 'image') ? '[Imagem]' : '');
  return { text: derivedText, content };
}
