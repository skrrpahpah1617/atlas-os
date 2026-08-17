import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { createDeliveryArtifact } from "../core/delivery";
import type { DeliverableQualityReport } from "../core/quality-gate";

export const operatorAgent: AtlasAgent = {
  id: "operator",
  name: "Operator",
  description: "Packages only independently verified client output into a delivery-ready artifact.",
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

    if (!qualityGate?.passed) throw new Error("Delivery is blocked because the independent customer quality gate did not pass");

    const artifact = createDeliveryArtifact(projectName, deliverableType, content, qualityGate);

    task.result = {
      agent: "operator",
      status: "completed",
      objective: task.title,
      artifact,
      successCriteriaMet: ["delivery artifact produced", "customer quality verified"],
      summary: `Created a delivery-ready ${artifact.mimeType} artifact only after the customer quality gate passed at ${qualityGate.score}/100.`,
      completedAt: artifact.createdAt,
    };
  },
};
