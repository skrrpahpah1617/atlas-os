import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { createDeliveryArtifact } from "../core/delivery";

export const operatorAgent: AtlasAgent = {
  id: "operator",
  name: "Operator",
  description: "Packages verified client output into a delivery-ready artifact.",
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

    const artifact = createDeliveryArtifact(projectName, deliverableType, content);

    task.result = {
      agent: "operator",
      status: "completed",
      objective: task.title,
      artifact,
      successCriteriaMet: ["delivery artifact produced"],
      summary: `Created a delivery-ready ${artifact.mimeType} artifact: ${artifact.filename}`,
      completedAt: artifact.createdAt,
    };
  },
};
