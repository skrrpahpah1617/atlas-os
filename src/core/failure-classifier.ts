import type { AtlasTask, FailureClass, RecoveryAction } from "./types";

export interface FailureAssessment {
  class: FailureClass;
  action: RecoveryAction;
  retryable: boolean;
  reason: string;
}

const SECURITY_PATTERNS = [
  /ssrf/i,
  /private ip/i,
  /loopback/i,
  /blocked.*protocol/i,
  /security policy/i,
  /capability policy/i,
  /permission denied/i,
];

const BUDGET_PATTERNS = [
  /economic governor/i,
  /budget exceeded/i,
  /zero-cost/i,
  /resource allowance/i,
];

const QUALITY_PATTERNS = [
  /quality gate/i,
  /customer quality/i,
  /customer review/i,
  /deliverable.*quality/i,
  /unsupported.*claim/i,
  /missing.*requirement/i,
  /revision/i,
];

const VERIFICATION_PATTERNS = [
  /verification failed/i,
  /cannot be verified/i,
  /not verified/i,
  /invalid.*artifact/i,
  /success criteria.*not/i,
];

const INPUT_PATTERNS = [
  /required/i,
  /invalid input/i,
  /invalid configuration/i,
  /configuration/i,
  /malformed.*input/i,
  /missing.*brief/i,
];

const TRANSIENT_PATTERNS = [
  /timeout/i,
  /timed out/i,
  /network/i,
  /dns/i,
  /econnreset/i,
  /econnrefused/i,
  /enotfound/i,
  /temporarily unavailable/i,
  /rate limit/i,
  /429\b/i,
  /502\b/i,
  /503\b/i,
  /504\b/i,
  /provider.*unavailable/i,
];

const TOOL_PATTERNS = [
  /tool/i,
  /agent.*not registered/i,
  /tool.*failed/i,
  /malformed.*response/i,
];

function matches(patterns: RegExp[], message: string): boolean {
  return patterns.some((pattern) => pattern.test(message));
}

export function classifyFailure(error: unknown, task?: AtlasTask): FailureAssessment {
  const message = error instanceof Error ? error.message : String(error);

  if (/cancellation was not confirmed/i.test(message)) {
    return { class: "terminal", action: "fail", retryable: false, reason: "The original operation may still be active; retrying could duplicate side effects." };
  }

  if (matches(SECURITY_PATTERNS, message)) {
    return { class: "security", action: "block", retryable: false, reason: "A security boundary rejected the operation; automatic retry is unsafe." };
  }

  if (matches(BUDGET_PATTERNS, message)) {
    return { class: "budget", action: "block", retryable: false, reason: "The configured resource or zero-cost allowance would be exceeded; ATLAS must stop or use a safe free alternative." };
  }

  if (matches(QUALITY_PATTERNS, message) || task?.kind === "content-generation" && /quality|customer/i.test(message)) {
    return { class: "quality", action: "revise", retryable: false, reason: "The output failed a customer-quality condition and should be revised rather than blindly retried." };
  }

  if (matches(VERIFICATION_PATTERNS, message)) {
    return { class: "verification", action: "replan", retryable: false, reason: "The operation completed without establishing an independently verified result." };
  }

  if (matches(INPUT_PATTERNS, message)) {
    return { class: "input", action: "replan", retryable: false, reason: "The mission or task input is invalid or incomplete and requires replanning or escalation." };
  }

  if (matches(TRANSIENT_PATTERNS, message)) {
    return { class: "transient", action: "retry", retryable: true, reason: "The failure is consistent with a transient provider, network, or infrastructure condition." };
  }

  if (matches(TOOL_PATTERNS, message)) {
    return { class: "tool", action: "fallback", retryable: true, reason: "The failure appears to originate in a tool or agent boundary and may be recoverable through fallback." };
  }

  return { class: "terminal", action: "fail", retryable: false, reason: "The failure could not be safely classified as transient or recoverable." };
}
