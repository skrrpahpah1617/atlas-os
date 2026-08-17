import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { writeDeliveryArtifact } from "../delivery/artifacts";

export const operatorAgent: AtlasAgent = {
  id: "operator",
  name: "Operator",
  description: "Creates delivery-ready artifacts from verified client output.",
  capabilities: [
    "execution",
    "delivery",
    "artifact-generation",
  ],

  async run(task: AtlasTask): Promise<void> {
    const missionId = typeof task.missionId === "string" ? task.missionId : undefined;
    const projectName = typeof task.input?.projectName === "string" ? task.input.projectName : undefined;
    const deliverableType = typeof task.input?.deliverableType === "string" ? task.input.deliverableType : undefined;
    const content = typeof task.input?.content === "string" ? task.input.content : undefined;

    if (!missionId) throw new Error("Operator requires task.missionId for delivery");
    if (!projectName?.trim()) throw new Error("Operator requires input.projectName");
    if (!deliverableType?.trim()) throw new Error("Operator requires input.deliverableType");
    if (!content?.trim()) throw new Error("Operator requires verified input.content");

    const artifact = writeDeliveryArtifact({
      missionId,
      projectName,
      deliverableType,
      content,
    });

    task.result = {
      agent: "operator",
      status: "completed",
      objective: task.title,
      artifact,
      successCriteriaMet: ["delivery artifact created"],
      summary: `Delivery artifact created: ${artifact.filename}`,
      completedAt: artifact.createdAt,
    };
  },
};
