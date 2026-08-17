import fs from "node:fs";
import path from "node:path";

export interface DeliveryArtifact {
  id: string;
  missionId: string;
  projectName: string;
  deliverableType: string;
  filename: string;
  path: string;
  content: string;
  createdAt: string;
}

const deliveryDirectory = path.join(process.cwd(), "data", "deliverables");

function safeFilename(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || "deliverable";
}

export function writeDeliveryArtifact(input: {
  missionId: string;
  projectName: string;
  deliverableType: string;
  content: string;
}): DeliveryArtifact {
  if (!input.missionId.trim()) throw new Error("Delivery artifact requires missionId");
  if (!input.projectName.trim()) throw new Error("Delivery artifact requires projectName");
  if (!input.deliverableType.trim()) throw new Error("Delivery artifact requires deliverableType");
  if (input.content.trim().length < 100) throw new Error("Delivery artifact requires substantial content");

  fs.mkdirSync(deliveryDirectory, { recursive: true });

  const id = crypto.randomUUID();
  const filename = `${safeFilename(input.projectName)}-${id}.md`;
  const artifactPath = path.join(deliveryDirectory, filename);
  const tempPath = `${artifactPath}.tmp`;
  const content = `# ${input.projectName}\n\n**Deliverable:** ${input.deliverableType}\n\n${input.content.trim()}\n`;

  fs.writeFileSync(tempPath, content, "utf-8");
  fs.renameSync(tempPath, artifactPath);

  return {
    id,
    missionId: input.missionId,
    projectName: input.projectName,
    deliverableType: input.deliverableType,
    filename,
    path: artifactPath,
    content: input.content.trim(),
    createdAt: new Date().toISOString(),
  };
}
