import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { createDeliveryArtifact } from "../core/delivery";
import type { DeliverableQualityReport } from "../core/quality-gate";

export const operatorAgent: AtlasAgent = {
  id: "operator",
  name: "Operator",
  description: "Packages only independently quality-verified client output into a delivery-ready artifact.",
  capabilities: [
    "execution",
    "delivery",
    "artifact-packaging",
  ],

  async run(task: AtlasTask): Promise<void> {
    const input = task.input ?? {};
    const projectName = typeof input.projectName === "string" ? input.projectName : "";
    const deliverableType = typeof input.deliverableType === "string" ? input.deliverableType : "";
    const content = typeof input.content === "string" ? input.content : "";
    const qualityGate = input.qualityGate && typeof input.qualityGate === "object"
      ? input.qualityGate as DeliverableQualityReport
      : undefined;
    const brief = input.brief && typeof input.brief === "object"
      ? input.brief as { successCriteria?: unknown }
      : undefined;
    const clientSuccessCriteria = Array.isArray(brief?.successCriteria)
      ? brief.successCriteria.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())
      : [];

    if (!qualityGate?.passed) throw new Error("Delivery is blocked because the customer quality gate did not pass");
    if (qualityGate.adversarialReview?.passed !== true) throw new Error("Delivery is blocked because the independent adversarial customer review did not pass");

    const artifact = createDeliveryArtifact(projectName, deliverableType, content, `task:${task.id}`);

    task.result = {
      agent: "operator",
      status: "completed",
      objective: task.title,
      artifact,
      qualityGate,
      successCriteriaMet: [...new Set([...clientSuccessCriteria, "delivery artifact produced", "customer quality verified"])],
      summary: `Created a delivery-ready ${artifact.mimeType} artifact only after deterministic quality and adversarial customer review passed. Replay identity: ${artifact.idempotencyKey}/${artifact.contentHash}.`,
      completedAt: artifact.createdAt,
    };
  },
};
