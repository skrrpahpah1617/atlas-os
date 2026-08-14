export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  context?: Record<string, unknown>;
}

function write(
  level: LogLevel,
  message: string,
  context?: Record<string, unknown>,
): void {
  const entry: LogEntry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    context,
  };

  const output = JSON.stringify(entry);

  if (level === "error") {
    console.error(output);
    return;
  }

  if (level === "warn") {
    console.warn(output);
    return;
  }

  console.log(output);
}

export const logger = {
  debug(message: string, context?: Record<string, unknown>): void {
    write("debug", message, context);
  },

  info(message: string, context?: Record<string, unknown>): void {
    write("info", message, context);
  },

  warn(message: string, context?: Record<string, unknown>): void {
    write("warn", message, context);
  },

  error(message: string, context?: Record<string, unknown>): void {
    write("error", message, context);
  },
};
