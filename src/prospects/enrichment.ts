import type { Prospect } from "./types";
import type { WebPage } from "../tools/web/fetch";

const NEED_SIGNALS: Array<[RegExp, string]> = [
  [/contact us|book a call|request a quote|schedule/i, "Active lead-generation or sales intent is visible."],
  [/wordpress|wix|squarespace|shopify/i, "The business relies on a managed web platform that may have optimization opportunities."],
  [/outdated|old website|under construction|coming soon/i, "The website indicates a possible modernization opportunity."],
  [/automation|crm|workflow|integrat/i, "The website references operational workflows or automation-related needs."],
];

function inferProblem(text: string): string | undefined {
  const match = NEED_SIGNALS.find(([pattern]) => pattern.test(text));
  return match?.[1];
}

function inferService(problem?: string): string | undefined {
  if (!problem) {
    return undefined;
  }

  if (/lead-generation|sales intent/i.test(problem)) {
    return "Website conversion and lead-capture optimization";
  }

  if (/managed web platform|modernization/i.test(problem)) {
    return "Website optimization and redesign";
  }

  if (/workflow|automation/i.test(problem)) {
    return "AI workflow and business automation";
  }

  return "Website and growth optimization";
}

export function enrichProspect(
  prospect: Prospect,
  page: WebPage,
): Prospect {
  const searchableText = `${page.title} ${page.text}`.slice(0, 20000);
  const observedProblem = inferProblem(searchableText);
  const recommendedService = inferService(observedProblem);

  return {
    ...prospect,
    observedProblem: observedProblem ?? prospect.observedProblem,
    recommendedService:
      recommendedService ?? prospect.recommendedService,
    potentialNeed:
      observedProblem ?? prospect.potentialNeed,
    updatedAt: new Date().toISOString(),
  };
}
