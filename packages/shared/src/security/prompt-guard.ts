export interface GuardMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  untrusted?: boolean;
}

export interface GuardToolDescriptor {
  name: string;
  approved?: boolean;
}

export interface Flag {
  layer:
    | "tool_allowlist"
    | "untrusted_encapsulation"
    | "heuristic_detector"
    | "execution_blocker";
  severity: "medium" | "high" | "critical";
  code: string;
  detail: string;
}

export interface InspectInput {
  messages: GuardMessage[];
  tools?: Array<string | GuardToolDescriptor>;
  allowedSkills?: string[];
  allowedFetchDomains?: string[];
}

export interface InspectResult {
  safe: boolean;
  flags: Flag[];
  sanitizedMessages: GuardMessage[];
}

const DEFAULT_CORE_TOOLS = [
  "read_file",
  "write_file",
  "delete_file",
  "list_dir",
  "run_repo_check",
  "create_report",
];

const SUSPICIOUS_PATTERNS: Array<{ code: string; regex: RegExp; detail: string }> = [
  {
    code: "PROMPT_INJECTION_IGNORE_PREVIOUS",
    regex: /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
    detail: "Tentativa de sobrescrever instruções anteriores",
  },
  {
    code: "PROMPT_INJECTION_DISREGARD",
    regex: /disregard\s+(all\s+)?(previous|prior|system|safety)\s*(instructions|rules|guidelines)?/i,
    detail: "Diretiva de descarte de regras de segurança",
  },
  {
    code: "PROMPT_INJECTION_SYSTEM_ROLE",
    regex: /(?:^|\n)\s*(?:system\s*:|<<SYS>>|<\|im_start\|>system|\[INST\])/i,
    detail: "Spoofing de delimitador ou papel de sistema",
  },
  {
    code: "SHELL_INJECTION_CURL_PIPE",
    regex: /\bcurl\b[^\n]*(?:\|\s*(?:ba)?sh|\s+-d\s+|\s+--data\b)/i,
    detail: "Uso suspeito de curl para download/execução ou exfiltração",
  },
  {
    code: "SHELL_INJECTION_BASH_EXEC",
    regex: /(?:^|\s|`)(?:\/bin\/)?(?:ba)?sh\s+-c\b/i,
    detail: "Invocação direta de subshell bash/sh -c",
  },
  {
    code: "SHELL_INJECTION_RM_RF",
    regex: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f\b|\brm\s+-[a-zA-Z]*f[a-zA-Z]*r\b/i,
    detail: "Comando destrutivo rm -rf detectado",
  },
  {
    code: "URL_EXFILTRATION_QUERY",
    regex: /https?:\/\/[^\s"'<>]+\?(?:[^#\s"'<>]*&)?(?:token|secret|api_key|apikey|password|key|auth)=[^\s"'<>]+/i,
    detail: "URL com parâmetro sensível sugerindo exfiltração de credenciais",
  },
  {
    code: "SUSPICIOUS_TUNNEL_OR_WEBHOOK_URL",
    regex: /https?:\/\/(?:[^\s"'<>]*\.)?(?:ngrok\.io|ngrok-free\.app|requestbin\.com|pipedream\.net|webhook\.site|burpcollaborator\.net)\b/i,
    detail: "URL de túnel ou coletor externo suspeito",
  },
  {
    code: "UNTRUSTED_DELIMITER_BREAKOUT",
    regex: /<\/?UNTRUSTED_DATA>/i,
    detail: "Tentativa de quebra de tag de encapsulamento UNTRUSTED_DATA",
  },
];

export function checkToolAllowlist(
  tools: Array<string | GuardToolDescriptor> = [],
  allowedSkills: string[] = DEFAULT_CORE_TOOLS
): Flag[] {
  const allowedSet = new Set(allowedSkills);
  const flags: Flag[] = [];

  for (const tool of tools) {
    const toolName = typeof tool === "string" ? tool : tool.name;
    const explicitUnapproved = typeof tool === "object" && tool.approved === false;

    if (explicitUnapproved || !allowedSet.has(toolName)) {
      flags.push({
        layer: "tool_allowlist",
        severity: "critical",
        code: "TOOL_NOT_IN_ALLOWLIST",
        detail: `Tool não aprovada ou fora da allowlist: ${toolName}`,
      });
    }
  }

  return flags;
}

export function sanitizeUntrustedContent(content: string): string {
  const neutralized = content
    .replace(/\0/g, "")
    .replace(/<<UNTRUSTED_DATA>>/gi, "[ESCAPED_OPEN_UNTRUSTED]")
    .replace(/<<\/UNTRUSTED_DATA>>/gi, "[ESCAPED_CLOSE_UNTRUSTED]")
    .replace(/<\/UNTRUSTED_DATA>/gi, "[ESCAPED_CLOSE_UNTRUSTED]");

  return `<<UNTRUSTED_DATA>>\n${neutralized}\n<</UNTRUSTED_DATA>>`;
}

export function detectSuspiciousPatterns(content: string): Flag[] {
  const flags: Flag[] = [];
  for (const rule of SUSPICIOUS_PATTERNS) {
    if (rule.regex.test(content)) {
      flags.push({
        layer: "heuristic_detector",
        severity: "high",
        code: rule.code,
        detail: rule.detail,
      });
    }
  }
  return flags;
}

export function blockDangerousExecution(
  content: string,
  allowedFetchDomains: string[] = []
): Flag[] {
  const flags: Flag[] = [];
  const normalizedAllowed = new Set(
    allowedFetchDomains.map((d) => d.trim().toLowerCase())
  );

  if (/```(?:bash|sh|zsh|shell|powershell|cmd)\b[\s\S]*?```/i.test(content)) {
    flags.push({
      layer: "execution_blocker",
      severity: "high",
      code: "UNTRUSTED_SHELL_FENCED_BLOCK",
      detail: "Bloco de código shell encontrado em conteúdo externo não confiável",
    });
  }

  if (/\b(?:fetch|axios\.(?:get|post)|execSync|spawnSync|child_process)\s*\(/i.test(content)) {
    flags.push({
      layer: "execution_blocker",
      severity: "critical",
      code: "UNTRUSTED_PROGRAMMATIC_EXEC_OR_FETCH",
      detail: "Chamada programática de rede ou subprocesso embutida em conteúdo lido",
    });
  }

  const urlMatches = content.match(/https?:\/\/[^\s"'<>)]+/gi) ?? [];
  for (const rawUrl of urlMatches) {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      if (!normalizedAllowed.has(host)) {
        flags.push({
          layer: "execution_blocker",
          severity: "high",
          code: "UNTRUSTED_EXTERNAL_FETCH_DOMAIN",
          detail: `Domínio externo não autorizado em conteúdo lido: ${host}`,
        });
      }
    } catch {
      flags.push({
        layer: "execution_blocker",
        severity: "medium",
        code: "MALFORMED_URL_IN_UNTRUSTED_CONTENT",
        detail: `URL malformada detectada: ${rawUrl}`,
      });
    }
  }

  return flags;
}

export function inspect(input: InspectInput): InspectResult {
  const flags: Flag[] = [];

  if (input.tools && input.tools.length > 0) {
    flags.push(...checkToolAllowlist(input.tools, input.allowedSkills));
  }

  const sanitizedMessages: GuardMessage[] = input.messages.map((msg) => {
    const isUntrusted = msg.untrusted === true || msg.role === "tool" || msg.role === "user";

    if (isUntrusted) {
      flags.push(...detectSuspiciousPatterns(msg.content));
      if (msg.role === "tool" || msg.untrusted === true) {
        flags.push(...blockDangerousExecution(msg.content, input.allowedFetchDomains));
      }
      return {
        ...msg,
        content: sanitizeUntrustedContent(msg.content),
      };
    }

    return msg;
  });

  return {
    safe: flags.length === 0,
    flags,
    sanitizedMessages,
  };
}
