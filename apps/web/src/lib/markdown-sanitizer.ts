/**
 * Sanitiza saída Markdown vinda de relatórios de agentes antes de renderizar no cliente,
 * neutralizando scripts, handlers inline, iframes e esquemas javascript:/data:.
 */
export function sanitizeReportMarkdown(rawMarkdown: string): string {
  return rawMarkdown
    .replace(/\0/g, "")
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "[blocked-script]")
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "[blocked-iframe]")
    .replace(/<(object|embed|form|style|meta|link)\b[^>]*>/gi, "[blocked-tag]")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(\]\s*\(\s*)(?:javascript|data|vbscript):/gi, "$1#blocked:");
}
