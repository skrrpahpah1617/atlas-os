import type {
  AtlasEvent,
  AtlasMission,
  AtlasState,
  AtlasTask,
  AtlasTaskKind,
  AtlasAgentId,
  TaskPriority,
  MissionStatus,
} from "./types";
import { TaskEngine } from "./task-engine";
import { loadState, saveState } from "../data/store";
import { ATLAS_CONFIG } from "./config";
import { validateMissionCheckpoint } from "./checkpoints";

const LEASE_RENEWAL_INTERVAL_DIVISOR = 3;

function dependenciesReady(state: AtlasState, task: AtlasTask): boolean {
  const dependencies = task.dependsOnTaskIds ?? [];
  if (dependencies.length === 0) return true;
  return dependencies.every((dependencyId) => state.tasks.some((candidate) => candidate.id === dependencyId && candidate.status === "completed"));
}

export class AtlasCore {
  private state: AtlasState;
  private taskEngine: TaskEngine;

  constructor() {
    this.state = loadState();
    this.state.missions ??= [];
    this.taskEngine = new TaskEngine(this.state, {
      onRecoveryPersist: () => this.persist(),
    });
  }

  getState(): AtlasState {
    return structuredClone(this.state);
  }

  setStatus(status: AtlasState["status"]): void {
    this.state.status = status;
    this.persist();
  }

  createMission(
    title: string,
    objective: string,
    options: {
      constraints?: string[];
      successCriteria?: string[];
      priority?: TaskPriority;
    } = {},
  ): AtlasMission {
    const normalizedTitle = title.trim();
    const normalizedObjective = objective.trim();

    if (!normalizedTitle || !normalizedObjective) {
      throw new Error("Mission title and objective are required");
    }

    const now = new Date().toISOString();
    const mission: AtlasMission = {
      id: crypto.randomUUID(),
      title: normalizedTitle,
      objective: normalizedObjective,
      constraints: options.constraints ?? [],
      successCriteria: options.successCriteria ?? [],
      priority: options.priority ?? "medium",
      status: "planned",
      createdAt: now,
      updatedAt: now,
    };

    this.state.missions!.push(mission);
    this.emit("mission.created", {
      missionId: mission.id,
      title: mission.title,
    });
    this.persist();

    return structuredClone(mission);
  }

  updateMissionStatus(id: string, status: MissionStatus): AtlasMission | null {
    const mission = this.state.missions?.find((item) => item.id === id);
    if (!mission) return null;

    if (mission.status === "completed" || mission.status === "failed" || mission.status === "cancelled") {
      throw new Error(`Mission is terminal and cannot transition from status: ${mission.status}`);
    }

    if (status === "completed") {
      const missionTasks = this.state.tasks.filter((task) => task.missionId === id);
      if (missionTasks.length === 0 || missionTasks.some((task) => task.status !== "completed")) {
        throw new Error("Mission cannot be completed until all mission tasks are completed");
      }

      const hasDeliveryTask = missionTasks.some((task) => task.kind === "delivery");
      if (hasDeliveryTask) {
        const deliveryCheckpoint = (this.state.checkpoints ?? [])
          .filter((checkpoint) => checkpoint.missionId === id && checkpoint.stage === "delivery_verified")
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (!deliveryCheckpoint || !validateMissionCheckpoint(this.state, deliveryCheckpoint)) {
          throw new Error("Commercial mission cannot be completed until a valid delivery verification checkpoint exists");
        }
      }

      if (mission.successCriteria.length > 0) {
        const completedCriteria = new Set(
          missionTasks.flatMap((task) => {
            const criteria = task.result?.successCriteriaMet;
            return Array.isArray(criteria)
              ? criteria.filter((item): item is string => typeof item === "string").map((item) => item.trim())
              : [];
          }),
        );
        const unmet = mission.successCriteria.filter((criterion) => !completedCriteria.has(criterion.trim()));
        if (unmet.length > 0) {
          throw new Error(`Mission success criteria not verified: ${unmet.join("; ")}`);
        }
      }
    }

    const allowedTransitions: Record<MissionStatus, MissionStatus[]> = {
      planned: ["running", "cancelled"],
      running: ["blocked", "completed", "failed", "cancelled"],
      blocked: ["running", "cancelled"],
      completed: [],
      failed: [],
      cancelled: [],
    };

    if (mission.status !== status && !allowedTransitions[mission.status].includes(status)) {
      throw new Error(`Invalid mission status transition: ${mission.status} -> ${status}`);
    }

    mission.status = status;
    mission.updatedAt = new Date().toISOString();
    this.emit("mission.status_changed", {
      missionId: id,
      status,
    });
    this.persist();

    return structuredClone(mission);
  }

  createTask(
    title: string,
    description = "",
    priority: TaskPriority = "medium",
    options: {
      missionId?: string;
      kind?: AtlasTaskKind;
      assignedAgent?: AtlasAgentId;
      input?: Record<string, unknown>;
      maxAttempts?: number;
      dependsOnTaskIds?: string[];
    } = {},
  ): AtlasTask {
    const normalizedTitle = title.trim();
    if (!normalizedTitle) throw new Error("Task title is required");

    if (this.state.tasks.length >= ATLAS_CONFIG.limits.maxTasks) {
      throw new Error(`Task limit reached: ${ATLAS_CONFIG.limits.maxTasks}`);
    }

    if (options.missionId && !this.state.missions?.some((item) => item.id === options.missionId)) {
      throw new Error(`Mission not found: ${options.missionId}`);
    }

    const dependencies = [...new Set((options.dependsOnTaskIds ?? []).map((id) => id.trim()).filter(Boolean))];
    const taskId = crypto.randomUUID();
    for (const dependencyId of dependencies) {
      const dependency = this.state.tasks.find((item) => item.id === dependencyId);
      if (!dependency) throw new Error(`Task dependency not found: ${dependencyId}`);
      if (options.missionId && dependency.missionId !== options.missionId) {
        throw new Error(`Task dependency must belong to the same mission: ${dependencyId}`);
      }
    }

    const dependencyGraph = new Map(this.state.tasks.map((task) => [task.id, task.dependsOnTaskIds ?? []]));
    dependencyGraph.set(taskId, dependencies);
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const hasCycle = (id: string): boolean => {
      if (visiting.has(id)) return true;
      if (visited.has(id)) return false;
      visiting.add(id);
      for (const dependencyId of dependencyGraph.get(id) ?? []) {
        if (hasCycle(dependencyId)) return true;
      }
      visiting.delete(id);
      visited.add(id);
      return false;
    };
    if (hasCycle(taskId)) throw new Error("Task dependency graph contains a cycle");

    const now = new Date().toISOString();
    const task: AtlasTask = {
      id: taskId,
      missionId: options.missionId,
      dependsOnTaskIds: dependencies.length > 0 ? dependencies : undefined,
      title: normalizedTitle,
      description,
      priority,
      status: "pending",
      kind: options.kind,
      assignedAgent: options.assignedAgent,
      input: options.input,
      attempts: 0,
      maxAttempts: Math.max(1, options.maxAttempts ?? ATLAS_CONFIG.limits.defaultMaxTaskAttempts),
      createdAt: now,
      updatedAt: now,
    };

    this.state.tasks.push(task);

    this.emit("task.created", {
      taskId: task.id,
      missionId: task.missionId,
      title: task.title,
      dependsOnTaskIds: task.dependsOnTaskIds ?? [],
    });

    this.persist();

    return structuredClone(task);
  }

  claimTask(
    id: string,
    workerId: string,
    leaseMs = ATLAS_CONFIG.limits.defaultTaskLeaseMs,
  ): AtlasTask | null {
    const normalizedWorkerId = workerId.trim();
    if (!normalizedWorkerId) throw new Error("Worker ID is required");

    const duration = Math.max(1_000, leaseMs);
    const task = this.state.tasks.find((item) => item.id === id);
    if (!task) return null;

    if (!dependenciesReady(this.state, task)) {
      this.emit("task.claim_blocked", {
        taskId: task.id,
        workerId: normalizedWorkerId,
        reason: "Task prerequisites are not completed.",
        dependencyIds: task.dependsOnTaskIds ?? [],
      });
      return null;
    }

    const now = Date.now();
    const leaseExpiresAt = task.leaseExpiresAt ? Date.parse(task.leaseExpiresAt) : 0;
    const leaseActive = Boolean(task.leaseOwner && leaseExpiresAt > now);

    if (task.status !== "pending" || (leaseActive && task.leaseOwner !== normalizedWorkerId)) {
      return null;
    }

    task.leaseOwner = normalizedWorkerId;
    task.leaseToken = crypto.randomUUID();
    task.leaseExpiresAt = new Date(now + duration).toISOString();
    task.updatedAt = new Date(now).toISOString();

    this.emit("task.claimed", {
      taskId: task.id,
      workerId: normalizedWorkerId,
      leaseExpiresAt: task.leaseExpiresAt,
    });
    this.persist();

    return structuredClone(task);
  }

  async executeTask(task: AtlasTask, workerId: string): Promise<AtlasTask> {
    const normalizedWorkerId = workerId.trim();
    if (!normalizedWorkerId) throw new Error("Worker ID is required for task execution");

    const storedTask = this.state.tasks.find((item) => item.id === task.id);
    if (!storedTask) throw new Error(`Task not found: ${task.id}`);

    const leaseExpiresAt = storedTask.leaseExpiresAt ? Date.parse(storedTask.leaseExpiresAt) : 0;
    if (
      storedTask.leaseOwner !== normalizedWorkerId ||
      storedTask.leaseToken !== task.leaseToken ||
      !task.leaseToken ||
      leaseExpiresAt <= Date.now()
    ) {
      throw new Error(`Task lease is not valid for execution: ${task.id}`);
    }

    const executionToken = task.leaseToken;
    const renewalIntervalMs = Math.max(
      1_000,
      Math.floor(Math.max(1_000, leaseExpiresAt - Date.now()) / LEASE_RENEWAL_INTERVAL_DIVISOR),
    );
    const renewalTimer = setInterval(() => {
      this.renewTaskLease(task.id, normalizedWorkerId, executionToken);
    }, renewalIntervalMs);

    try {
      await this.taskEngine.execute(storedTask);
      if (storedTask.leaseOwner !== normalizedWorkerId || storedTask.leaseToken !== executionToken) {
        throw new Error(`Task execution fencing token is no longer valid: ${task.id}`);
      }
      return structuredClone(storedTask);
    } finally {
      clearInterval(renewalTimer);
      if (storedTask.leaseOwner === normalizedWorkerId && storedTask.leaseToken === executionToken) {
        storedTask.leaseOwner = undefined;
        storedTask.leaseToken = undefined;
        storedTask.leaseExpiresAt = undefined;
        storedTask.updatedAt = new Date().toISOString();
        this.persist();
      }
    }
  }

  renewTaskLease(
    id: string,
    workerId: string,
    leaseTokenOrMs: string | number,
    leaseMs = ATLAS_CONFIG.limits.defaultTaskLeaseMs,
  ): boolean {
    const normalizedWorkerId = workerId.trim();
    if (!normalizedWorkerId) return false;

    const task = this.state.tasks.find((item) => item.id === id);
    if (!task || task.leaseOwner !== normalizedWorkerId) return false;

    const token = typeof leaseTokenOrMs === "string" ? leaseTokenOrMs : task.leaseToken;
    const duration = typeof leaseTokenOrMs === "number"
      ? Math.max(1_000, leaseTokenOrMs)
      : Math.max(1_000, leaseMs);

    if (!token || task.leaseToken !== token) return false;

    task.leaseExpiresAt = new Date(Date.now() + duration).toISOString();
    task.updatedAt = new Date().toISOString();
    this.emit("task.lease_renewed", {
      taskId: id,
      workerId: normalizedWorkerId,
      leaseExpiresAt: task.leaseExpiresAt,
    });
    this.persist();
    return true;
  }

  updateTask(
    id: string,
    updates: Partial<Pick<AtlasTask, "title" | "description" | "priority">>,
  ): AtlasTask | null {
    if (Object.prototype.hasOwnProperty.call(updates, "status")) {
      throw new Error("Task status must be changed through the task execution lifecycle");
    }

    const task = this.state.tasks.find((item) => item.id === id);

    if (!task) {
      return null;
    }

    Object.assign(task, updates);
    task.updatedAt = new Date().toISOString();

    this.emit("task.updated", {
      taskId: task.id,
      updates,
    });

    this.persist();

    return structuredClone(task);
  }

  async runPendingTasks(limit = 10, missionId?: string, workerId?: string, leaseMs?: number, maxConcurrency?: number): Promise<AtlasTask[]> {
    const { TaskScheduler } = await import("./scheduler");
    const scheduler = new TaskScheduler(this, {
      maxTasksPerCycle: limit,
      maxConcurrency,
      missionId,
      workerId,
      leaseMs,
    });

    return scheduler.runCycle();
  }

  emit(
    type: string,
    payload: Record<string, unknown> = {},
  ): AtlasEvent {
    const event: AtlasEvent = {
      id: crypto.randomUUID(),
      type,
      timestamp: new Date().toISOString(),
      payload,
    };

    this.state.events.push(event);
    if (this.state.events.length > ATLAS_CONFIG.limits.maxEvents) {
      this.state.events.splice(
        0,
        this.state.events.length - ATLAS_CONFIG.limits.maxEvents,
      );
    }
    this.persist();

    return structuredClone(event);
  }

  private persist(): void {
    saveState(this.state);
  }
}
