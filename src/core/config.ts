export const ATLAS_CONFIG = {
  name: "ATLAS",
  version: "0.1.0",
  description: "AI-native business operating system",
  environment: process.env.NODE_ENV ?? "development",

  limits: {
    maxTasks: 1000,
    maxEvents: 5000,
  },

  features: {
    agents: true,
    memory: true,
    taskEngine: true,
    eventSystem: true,
  },
} as const;
