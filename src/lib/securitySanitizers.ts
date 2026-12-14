/**
 * Utilitários compartilhados de sanitização HTML, URLs e identificadores.
 * Podem ser usados com segurança tanto no navegador quanto no servidor.
 */

const DANGEROUS_TAG_BLOCKS_RE =
  /<\s*(script|style|iframe|object|embed|applet|meta|link|base|form|input|button|textarea|select|svg|math|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const DANGEROUS_VOID_OR_UNCLOSED_TAGS_RE =
  /<\s*\/?\s*(script|style|iframe|object|embed|applet|meta|link|base|form|input|button|textarea|select|svg|math|noscript)\b[^>]*>/gi;

const HTML_COMMENTS_RE = /<!--[\s\S]*?-->/g;

const ALLOWED_TAGS = new Set([
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "del",
  "div",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);

/**
 * Valida e normaliza URLs externas ou relativas seguras.
 * Bloqueia esquemas perigosos como javascript:, vbscript:, file: e data: não-imagem.
 */
export function sanitizeExternalUrl(
  rawUrl?: string | null,
  options: { allowRelative?: boolean; allowDataImage?: boolean } = {}
): string | null {
  const { allowRelative = false, allowDataImage = false } = options;
  if (!rawUrl || typeof rawUrl !== "string") return null;

  // Remove caracteres de controle e espaços ocultos usados para burlar validação de esquema
  const cleaned = rawUrl.replace(/[\u0000-\u0020\u007F]+/g, "").trim();
  if (!cleaned) return null;

  if (allowRelative && cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return cleaned;
  }

  if (
    allowDataImage &&
    /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(cleaned)
  ) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeAttributeList(tagName: string, rawAttrs: string): string {
  if (!rawAttrs) return "";
  const kept: string[] = [];

  // Casa atributos com aspas duplas, simples ou sem aspas
  const attrRe = /([a-zA-Z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;

  while ((match = attrRe.exec(rawAttrs)) !== null) {
    const attrName = match[1].toLowerCase();
    const rawVal = (match[2] ?? match[3] ?? match[4] ?? "").trim();

    // Nunca permite manipuladores de eventos inline (onclick, onerror, onload, etc.)
    if (attrName.startsWith("on") || attrName === "srcdoc" || attrName === "formaction") {
      continue;
    }

    if (attrName === "href" && tagName === "a") {
      const safeHref = sanitizeExternalUrl(rawVal, { allowRelative: true });
      if (safeHref) {
        kept.push(`href="${escapeHtmlAttr(safeHref)}"`);
      }
      continue;
    }

    if (attrName === "src" && tagName === "img") {
      const safeSrc = sanitizeExternalUrl(rawVal, {
        allowRelative: true,
        allowDataImage: true,
      });
      if (safeSrc) {
        kept.push(`src="${escapeHtmlAttr(safeSrc)}"`);
      }
      continue;
    }

    if (tagName === "a" && attrName === "target") {
      if (rawVal === "_blank") {
        kept.push('target="_blank"');
        kept.push('rel="noopener noreferrer nofollow"');
      }
      continue;
    }

    if (
      (attrName === "class" ||
        attrName === "alt" ||
        attrName === "title" ||
        attrName === "colspan" ||
        attrName === "rowspan" ||
        attrName === "width" ||
        attrName === "height") &&
      rawVal.length <= 200
    ) {
      if ((attrName === "width" || attrName === "height") && !/^\d{1,4}(?:px|%)?$/.test(rawVal)) {
        continue;
      }
      if ((attrName === "colspan" || attrName === "rowspan") && !/^\d{1,2}$/.test(rawVal)) {
        continue;
      }
      kept.push(`${attrName}="${escapeHtmlAttr(rawVal)}"`);
    }
  }

  return kept.length > 0 ? " " + Array.from(new Set(kept)).join(" ") : "";
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Sanitiza HTML rico proveniente do banco de questões ou markdown antes de renderizar
 * com dangerouslySetInnerHTML.
 */
export function sanitizeRichHtml(rawHtml?: string | null): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  let safe = rawHtml
    .replace(HTML_COMMENTS_RE, "")
    .replace(DANGEROUS_TAG_BLOCKS_RE, "")
    .replace(DANGEROUS_VOID_OR_UNCLOSED_TAGS_RE, "");

  safe = safe.replace(/<\s*(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>/g, (_full, closingSlash, rawTag, rawAttrs) => {
    const tag = String(rawTag).toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return "";
    }
    if (closingSlash === "/") {
      return `</${tag}>`;
    }
    const cleanAttrs = sanitizeAttributeList(tag, String(rawAttrs || ""));
    if (tag === "br" || tag === "hr" || tag === "img") {
      return `<${tag}${cleanAttrs} />`;
    }
    return `<${tag}${cleanAttrs}>`;
  });

  return safe;
}

/**
 * Extrai e valida estritamente um UUID/ID de 32 caracteres hexadecimais do Notion.
 * Retorna o ID no formato canônico hifenizado ou null caso inválido.
 */
export function extractValidNotionUuid(rawInput?: string | null): string | null {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return null;

  const hashMatch = trimmed.match(
    /#([0-9a-fA-F]{32}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/
  );
  const candidate = hashMatch ? hashMatch[1] : trimmed;

  const uuidMatches = candidate.match(
    /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g
  );
  if (uuidMatches && uuidMatches.length > 0) {
    return uuidMatches[uuidMatches.length - 1].toLowerCase();
  }

  const hexMatches = candidate.match(/[0-9a-fA-F]{32}/g);
  if (hexMatches && hexMatches.length > 0) {
    const hex = hexMatches[hexMatches.length - 1].toLowerCase();
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return null;
}
