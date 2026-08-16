export const ATLAS_CONFIG = {
  name: "ATLAS",
  version: "0.1.0",
  description: "AI-native business operating system",
  environment: process.env.NODE_ENV ?? "development",

  limits: {
    maxTasks: 1000,
    maxEvents: 5000,
    defaultTaskTimeoutMs: 30_000,
    defaultMaxTaskAttempts: 3,
    retryBaseDelayMs: 1_000,
    defaultTaskLeaseMs: 60_000 as number,
  },

  features: {
    agents: true,
    memory: true,
    taskEngine: true,
    eventSystem: true,
  },
} as const;
