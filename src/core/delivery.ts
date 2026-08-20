import { createHash } from "node:crypto";

export interface DeliveryArtifact {
  filename: string;
  mimeType: "text/markdown";
  content: string;
  byteLength: number;
  contentHash: string;
  idempotencyKey: string;
  createdAt: string;
}

function safeFilename(projectName: string): string {
  const normalized = projectName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${normalized || "atlas-deliverable"}.md`;
}

export function createDeliveryArtifact(
  projectName: string,
  deliverableType: string,
  content: string,
  idempotencyKey: string,
): DeliveryArtifact {
  const normalizedProject = projectName.trim();
  const normalizedType = deliverableType.trim();
  const normalizedContent = content.trim();
  const normalizedIdempotencyKey = idempotencyKey.trim();

  if (!normalizedProject) throw new Error("Delivery artifact requires a project name");
  if (!normalizedType) throw new Error("Delivery artifact requires a deliverable type");
  if (normalizedContent.length < 100) throw new Error("Delivery artifact requires substantial content");
  if (!normalizedIdempotencyKey) throw new Error("Delivery artifact requires an idempotency key");

  const artifactContent = [
    `# ${normalizedProject}`,
    "",
    `**Deliverable:** ${normalizedType}`,
    "",
    "---",
    "",
    normalizedContent,
    "",
  ].join("\n");
  const contentHash = createHash("sha256").update(artifactContent, "utf8").digest("hex");

  return {
    filename: safeFilename(normalizedProject),
    mimeType: "text/markdown",
    content: artifactContent,
    byteLength: Buffer.byteLength(artifactContent, "utf8"),
    contentHash,
    idempotencyKey: normalizedIdempotencyKey,
    createdAt: new Date().toISOString(),
  };
}
