import type { PolicyCheckInput, PolicyDecision } from "@automator/contracts";

export interface ScopeRule {
  integration: string;
  rootPathOrId: string;
  canRead: boolean;
  canWrite: boolean;
  canDelete: boolean;
  isProtected: boolean;
}

export function evaluatePolicy(input: PolicyCheckInput, rules: ScopeRule[]): PolicyDecision {
  if (!input.skillApproved) {
    return {
      allowed: false,
      reasonCode: "SKILL_NOT_APPROVED",
      message: "Skill pendente de aprovação ou revogada pelo operador",
    };
  }

  if (!input.domainAllowed) {
    return {
      allowed: false,
      reasonCode: "NETWORK_DOMAIN_NOT_ALLOWLISTED",
      message: "Domínio de rede não consta na allowlist da skill",
    };
  }

  if (input.integration === "system") {
    return { allowed: true, reasonCode: "SYSTEM_ALLOWED", message: "Operação interna permitida" };
  }

  const matching = rules.filter((r) => r.integration === input.integration);
  if (matching.length === 0) {
    return {
      allowed: false,
      reasonCode: "NO_SCOPE_RULE_FOR_INTEGRATION",
      message: `Nenhum escopo configurado para a integração ${input.integration}`,
    };
  }

  const normalizedTarget = input.target.replace(/\\/g, "/");
  const scoped = matching.find((r) => {
    const root = r.rootPathOrId.replace(/\\/g, "/").replace(/\/+$/, "");
    return normalizedTarget === root || normalizedTarget.startsWith(`${root}/`);
  });

  if (!scoped) {
    return {
      allowed: false,
      reasonCode: "TARGET_OUTSIDE_ALLOWED_SCOPE",
      message: `Alvo fora do escopo permitido: ${input.target}`,
    };
  }

  if (scoped.isProtected || input.isProtectedTarget) {
    if (input.operation === "write" || input.operation === "delete") {
      return {
        allowed: false,
        reasonCode: "PROTECTED_TARGET_MUTATION_DENIED",
        message: "Escrita ou exclusão bloqueada em alvo protegido",
      };
    }
  }

  if (input.operation === "read" && !scoped.canRead) {
    return { allowed: false, reasonCode: "READ_NOT_ALLOWED", message: "Leitura não permitida" };
  }
  if (input.operation === "write" && !scoped.canWrite) {
    return { allowed: false, reasonCode: "WRITE_NOT_ALLOWED", message: "Escrita não permitida" };
  }
  if (input.operation === "delete" && !scoped.canDelete) {
    return { allowed: false, reasonCode: "DELETE_NOT_ALLOWED", message: "Exclusão não permitida" };
  }

  return { allowed: true, reasonCode: "POLICY_ALLOW", message: "Operação autorizada" };
}
