import assert from "node:assert/strict";
import type { AtlasProjectBrief } from "../core/brief";

const brief: AtlasProjectBrief = {
  projectName: "Example report",
  objective: "Produce a research-backed report",
  requirements: ["Clear findings", "Actionable recommendations"],
  constraints: ["Use public sources"],
  audience: "Business buyer",
  tone: "Direct and professional",
  deliverableType: "Report",
  successCriteria: ["Every material claim is supported"],
  referenceUrls: [],
};

assert.equal(brief.projectName, "Example report");
assert.equal(brief.requirements.length, 2);
assert.equal(brief.deliverableType, "Report");
console.log("Brief type tests passed.");
