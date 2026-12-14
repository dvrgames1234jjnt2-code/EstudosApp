# Security Summary

**Reviewed Files**: 31
**Issues Resolved**: 14

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Missing Admin Authorization | `src/app/api/simulados-config/route.ts` | 125 | `PUT` allowed unauthenticated callers to overwrite global simulados configuration. | High | Fixed | Enforced `requireAdminUser` session and role verification before persisting config changes. |
| Missing Admin Authorization | `src/app/api/flashcards-tree/route.ts` | 48 | `GET` and `POST` accepted unauthenticated access to privileged Notion/Supabase tree endpoints. | High | Fixed | Added `requireAdminUser` verification on both handlers and passed validated bearer token downstream. |
| Missing Admin Authorization & Input Bounds | `src/app/api/notion/builder/route.ts` | 55 | `POST` permitted unauthenticated mutations to `notion_blocks` and unvalidated external URLs. | High | Fixed | Enforced `requireAdminUser`, validated all Notion UUIDs (`extractValidNotionUuid`), sanitized image URLs (`sanitizeExternalUrl`), and bounded input lengths. |
| Unauthenticated Proxy & Path Traversal | `src/app/api/notion/[...path]/route.ts` | 14 | Catch-all proxy forwarded arbitrary Notion API paths and query strings without checking caller identity or role. | High | Fixed | Added strict route/method allowlist (`validateNotionProxyTarget`), UUID segment validation, and role enforcement (`requireAuthenticatedUser` / `requireAdminUser`). |
| Unauthenticated AI Generation & URL Key Transport | `src/app/api/gerador/gerar-questao/route.ts` | 13 | Unauthenticated callers could trigger Gemini API calls using a raw `?key=` query parameter. | High | Fixed | Enforced `requireAuthenticatedUser`, switched to official `@google/genai` SDK using server env var, and added length/enum validation. |
| Unauthenticated Notion Subtree Access | `src/app/api/blocks/[blockId]/subtree-data/route.ts` | 10 | Route exposed subtree data without sign-in verification, UUID checks, or recursion caps. | Medium | Fixed | Added `requireAuthenticatedUser`, strict `extractValidNotionUuid` check, and bounded recursion depth (`<= 6`). |
| Unauthenticated Notion Page Blocks Access | `src/app/api/pages/[pageId]/blocks/route.ts` | 10 | Route read Notion page blocks without authentication or UUID format validation. | Medium | Fixed | Added `requireAuthenticatedUser`, `extractValidNotionUuid` validation, and sanitized error responses. |
| Cross-User Planner Access | `src/app/api/study-planner/route.ts` | 931 | Requests could read or modify another user's study planner records simply by supplying their `userId`. | High | Fixed | Implemented `resolveAuthorizedPlannerUserId` to verify the Supabase JWT matches `requestedUserId`, isolating unauthenticated `'guest'` mode. |
| Unchecked Remote Image Fetching | `src/app/api/notion/sync-banco/route.ts` | 153 | Image sync fetched arbitrary remote URLs without checking private/link-local/metadata IP ranges or payload bounds. | High | Fixed | Enforced `requireAdminUser`, validated targets through `assertSafeRemoteFetchUrl` (DNS + IP range checks), verified `image/*` MIME type, and capped downloads at 10 MB. |
| Unsanitized HTML Rendering | `src/components/banco/QuestionResolver.tsx` | 271 | Question statements/alternatives rendered raw HTML directly into the DOM. | High | Fixed | Wrapped HTML output in `sanitizeRichHtml` (`src/lib/securitySanitizers.ts`) removing scripts, iframes, SVGs, event attributes, and active URI schemes. |
| Unsanitized HTML Rendering | `src/components/fixacao/FixationGame.tsx` | 479 | Five study-card and explanation HTML fields were rendered without HTML sanitization. | High | Fixed | Sanitized all five DOM sinks through `sanitizeRichHtml`. |
| Unsanitized HTML Rendering | `src/app/simulado/page.tsx` | 708 | Exam statement, table/paragraph blocks, and commentary rendered raw HTML without stripping active content. | High | Fixed | Sanitized all three DOM sinks through `sanitizeRichHtml`. |
| Missing HTTP Security Headers | `next.config.ts` | 5 | Responses lacked baseline browser hardening headers (`X-Content-Type-Options`, `CSP`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`). | Medium | Fixed | Configured global `headers()` across `/:path*` while preserving iframe embedding compatibility. |
| Unused Vulnerable Dependency | `package.json` | — | Unused `xlsx@0.18.5` dependency carried unpatched parser advisories. | High | Fixed | Confirmed zero references in codebase and removed `xlsx` from `package.json`; audited lockfile (`bun audit` flags upstream `next@16.2.4` / `postcss` / `sharp` advisories locked with framework version — tracked for next framework upgrade). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Server-Side Auth & Role Control | `src/lib/serverAuth.ts` | Verifies Supabase Bearer tokens against Supabase Auth on the server and restricts admin operations to verified admin accounts (`ADMIN_EMAILS` / `notion_blocks_admins`). |
| LGPD Data Export & Account Erasure API | `src/app/api/lgpd/route.ts` | Authenticated `GET` exports user metadata and study records (`historico_respostas`, `duvidas`, `questao_classificacoes`, planner data); authenticated `DELETE` requires `"EXCLUIR"` confirmation and erases user records across tables and auth when service key is configured. |
| LGPD Policies, Consent & Portal UI | `src/components/LgpdPrivacyCenter.tsx`, `src/app/privacidade/page.tsx`, `src/app/termos/page.tsx`, `src/components/AuthModal.tsx` | Publishes full Brazilian Portuguese Privacy Policy & Terms of Use, enforces explicit LGPD consent checkbox on signup, displays storage notice banner, and gives users one-click JSON export and data/account deletion. |
| Database Row-Level Isolation | `supabase_lgpd_rls_hardening.sql` | Provides idempotent PostgreSQL RLS policies scoping `historico_respostas`, `duvidas`, and `questao_classificacoes` strictly to `auth.uid()`. |
| Client Auth Token Propagation | `src/lib/clientAuth.ts`, `src/services/studyPlannerClient.ts`, `src/services/notionService.ts` | Propagates the user's Supabase access token via `Authorization: Bearer` headers on protected API requests. |

---

## PoC Verification

### 1. Unauthenticated Admin & Privileged Route Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication / Role Check |
| Impact | High |
| Affected File | `src/app/api/simulados-config/route.ts:125`, `src/app/api/notion/builder/route.ts:55`, `src/app/api/notion/sync-banco/route.ts:666` |
| Test Scenario | `PUT /api/simulados-config`, `POST /api/notion/builder`, `POST /api/notion/sync-banco`, and `GET /api/lgpd` sent with no `Authorization` header |

#### How It Was Fixed
Every sensitive API route validates the caller's Supabase access token via `requireAuthenticatedUser` or `requireAdminUser` (`src/lib/serverAuth.ts`) before reading or mutating any data.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `PUT /api/simulados-config` arrives at `PUT` handler | Request enters `requireAdminUser(req)` |
| 2 | `verifyRequestSupabaseUser` checks `Authorization: Bearer <token>` and finds no bearer token (`src/lib/serverAuth.ts`) | Returns `auth.ok = false` with HTTP `401` |
| 3 | Route returns `auth.response` before reading request body or touching storage | **Handled Safely (`HTTP 401`)** |

#### Conclusion
**Fix Verified** - Unauthenticated and non-admin requests cannot read or mutate protected configuration, Notion builder, sync, AI generation, or LGPD account endpoints.

---

### 2. Cross-User Study Planner Read/Write Attempt
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Authorization Bypass |
| Impact | High |
| Affected File | `src/app/api/study-planner/route.ts:931` |
| Test Scenario | `GET /api/study-planner?userId=00000000-0000-0000-0000-000000000000` without valid matching user JWT |

#### How It Was Fixed
`resolveAuthorizedPlannerUserId` permits `'guest'` only when unauthenticated, rejects malformed/invalid tokens with `401`, and verifies `auth.user.id === requestedUserId` (`403` on mismatch) for any real user ID.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller supplies a real `userId` query/body value at `src/app/api/study-planner/route.ts:978` | Enters `resolveAuthorizedPlannerUserId` |
| 2 | Since `requestedUserId !== 'guest'`, server verifies Supabase session token (`src/app/api/study-planner/route.ts:931`) | Missing or non-matching user ID fails check |
| 3 | Handler immediately responds `401` (no session) or `403` (different user) | **Handled Safely (`HTTP 401 / 403`)** |

#### Conclusion
**Fix Verified** - One user cannot inspect or tamper with another user's study planner data by forging `userId`.

---

### 3. Notion Catch-All Proxy Path Traversal & Internal Network Fetch
#### Summary
| Field | Value |
|---|---|
| Issue Type | Path Manipulation & Internal Network Fetch |
| Impact | High |
| Affected File | `src/app/api/notion/[...path]/route.ts:14`, `src/app/api/notion/sync-banco/route.ts:153` |
| Test Scenario | `GET /api/notion/../../users/me` and remote image URL `http://169.254.169.254/latest/meta-data/` |

#### How It Was Fixed
The Notion proxy rejects any path outside its strict 3-segment method/resource allowlist and UUID validator (`extractValidNotionUuid`), while image syncing resolves hostnames via DNS and blocks loopback, link-local, metadata, and private IP ranges via `assertSafeRemoteFetchUrl`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Traversal path reaches `validateNotionProxyTarget` (`src/app/api/notion/[...path]/route.ts:14`) | Segments `..` / `users` fail allowlist check -> HTTP `400` |
| 2 | Remote image URL `http://169.254.169.254/...` reaches `uploadImageToStorage` (`src/app/api/notion/sync-banco/route.ts:153`) | `assertSafeRemoteFetchUrl` detects link-local/metadata IP `169.254.169.254` and throws before `fetch()` |
| 3 | Neither upstream Notion internal endpoints nor cloud metadata IPs can be contacted | **Handled Safely** |

#### Conclusion
**Fix Verified** - Arbitrary Notion endpoints and private/metadata network addresses are blocked before any outbound request executes.

---

### 4. Unsanitized HTML Script Execution in Questions and Simulados
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized HTML Rendering |
| Impact | High |
| Affected File | `src/components/banco/QuestionResolver.tsx:271`, `src/components/fixacao/FixationGame.tsx:479`, `src/app/simulado/page.tsx:708` |
| Test Scenario | Content containing `<img src="x" onerror="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)">link</a>` |

#### How It Was Fixed
All rich-HTML `dangerouslySetInnerHTML` sinks pass content through `sanitizeRichHtml` (`src/lib/securitySanitizers.ts`), which strips dangerous tags (`script`, `iframe`, `svg`, `object`, `style`), removes all `on*` inline handlers, and neutralizes `javascript:` / `data:text/html` links.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload string enters `QuestionResolver` / `FixationGame` / `simulado` render | Passed into `sanitizeRichHtml(...)` |
| 2 | `sanitizeRichHtml` strips `<script>` tags, `onerror=...` attributes, and `javascript:` `href` values | Active markup removed |
| 3 | Only benign formatting tags remain in the DOM | **Handled Safely** |

#### Conclusion
**Fix Verified** - Stored or synced question/flashcard markup cannot execute scripts in user browsers.
