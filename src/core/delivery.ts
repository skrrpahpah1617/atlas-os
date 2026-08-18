import type { DeliverableQualityReport } from "./quality-gate";

export interface DeliveryArtifact {
  filename: string;
  mimeType: "text/markdown";
  content: string;
  byteLength: number;
  createdAt: string;
  qualityGate: DeliverableQualityReport;
}

function safeFilename(projectName: string): string {
  const normalized = projectName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${normalized || "atlas-deliverable"}.md`;
}

export function renderDeliveryContent(
  projectName: string,
  deliverableType: string,
  content: string,
): string {
  const normalizedProject = projectName.trim();
  const normalizedType = deliverableType.trim();
  const normalizedContent = content.trim();

  if (!normalizedProject) throw new Error("Delivery artifact requires a project name");
  if (!normalizedType) throw new Error("Delivery artifact requires a deliverable type");
  if (normalizedContent.length < 100) throw new Error("Delivery artifact requires substantial content");

  return [
    `# ${normalizedProject}`,
    "",
    `**Deliverable:** ${normalizedType}`,
    "",
    "---",
    "",
    normalizedContent,
    "",
  ].join("\n");
}

export function createDeliveryArtifact(
  projectName: string,
  deliverableType: string,
  content: string,
  qualityGate: DeliverableQualityReport,
): DeliveryArtifact {
  if (!qualityGate.passed) throw new Error("Delivery artifact requires a passing customer quality gate");

  const artifactContent = renderDeliveryContent(projectName, deliverableType, content);

  return {
    filename: safeFilename(projectName),
    mimeType: "text/markdown",
    content: artifactContent,
    byteLength: Buffer.byteLength(artifactContent, "utf8"),
    createdAt: new Date().toISOString(),
    qualityGate,
  };
}
