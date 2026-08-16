import assert from "node:assert/strict";
import type { AtlasProjectBrief } from "../core/brief";
import { validateProjectBrief } from "../core/brief";

const validInput: AtlasProjectBrief = {
  projectName: " Example report ",
  objective: " Produce a research-backed report ",
  requirements: [" Clear findings ", "Actionable recommendations", ""],
  constraints: ["Use public sources"],
  audience: " Business buyer ",
  tone: " Direct and professional ",
  deliverableType: " Report ",
  successCriteria: ["Every material claim is supported"],
  referenceUrls: ["https://example.com/reference"],
};

const valid = validateProjectBrief(validInput);
assert.equal(valid.valid, true);
assert.deepEqual(valid.errors, []);
assert.equal(valid.brief?.projectName, "Example report");
assert.deepEqual(valid.brief?.requirements, ["Clear findings", "Actionable recommendations"]);
assert.equal(valid.brief?.audience, "Business buyer");
assert.equal(valid.brief?.tone, "Direct and professional");

const invalid = validateProjectBrief({
  ...validInput,
  projectName: "",
  objective: " ",
  deliverableType: "",
  successCriteria: [],
  referenceUrls: ["not-a-url", "ftp://example.com/file"],
});
assert.equal(invalid.valid, false);
assert.ok(invalid.errors.includes("projectName is required"));
assert.ok(invalid.errors.includes("objective is required"));
assert.ok(invalid.errors.includes("deliverableType is required"));
assert.ok(invalid.errors.includes("at least one success criterion is required"));
assert.ok(invalid.errors.some((error) => error.includes("invalid reference URL")));
assert.ok(invalid.errors.some((error) => error.includes("must use http or https")));

console.log("Brief validation tests passed.");
