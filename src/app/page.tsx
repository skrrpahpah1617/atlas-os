"use client";

import { useState } from "react";

type TaskStatus = "pending" | "running" | "completed" | "failed";

type Task = {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: string;
};

const initialTasks: Task[] = [
  {
    id: "demo-001",
    title: "System initialization",
    description: "ATLAS Mission Control initialized successfully.",
    status: "completed",
    priority: "high",
  },
];

export default function Home() {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const createTask = () => {
    if (!title.trim()) return;

    const task: Task = {
      id: crypto.randomUUID(),
      title: title.trim(),
      description: description.trim(),
      status: "pending",
      priority: "medium",
    };

    setTasks((current) => [task, ...current]);
    setTitle("");
    setDescription("");
  };

  const running = tasks.filter((task) => task.status === "running").length;
  const completed = tasks.filter((task) => task.status === "completed").length;
  const pending = tasks.filter((task) => task.status === "pending").length;
  const failed = tasks.filter((task) => task.status === "failed").length;

  return (
    <main className="min-h-screen bg-black text-white font-mono">
      {/* HEADER */}
      <header className="border-b border-white/10 px-5 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div>
            <div className="text-xs tracking-[0.35em] text-white/40">
              ATLAS SYSTEM
            </div>
            <h1 className="mt-1 text-xl font-medium tracking-tight">
              MISSION CONTROL
            </h1>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="h-2 w-2 rounded-full bg-white" />
            <span className="text-white/60">SYSTEM ONLINE</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-6">
        {/* SYSTEM STATUS */}
        <section className="grid grid-cols-2 gap-px overflow-hidden border border-white/10 bg-white/10 md:grid-cols-4">
          <StatusCard label="TOTAL TASKS" value={tasks.length} />
          <StatusCard label="RUNNING" value={running} />
          <StatusCard label="PENDING" value={pending} />
          <StatusCard label="COMPLETED" value={completed} />
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
          {/* TASK STREAM */}
          <section className="border border-white/10">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <div className="text-xs tracking-[0.25em] text-white/40">
                  OPERATIONS
                </div>
                <div className="mt-1 text-sm">TASK STREAM</div>
              </div>

              <div className="text-xs text-white/30">
                {tasks.length.toString().padStart(2, "0")} TASKS
              </div>
            </div>

            <div className="divide-y divide-white/10">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="px-4 py-4 transition hover:bg-white/[0.03]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            task.status === "completed"
                              ? "bg-white"
                              : task.status === "running"
                                ? "animate-pulse bg-white"
                                : "bg-white/30"
                          }`}
                        />

                        <h2 className="truncate text-sm">
                          {task.title}
                        </h2>
                      </div>

                      <p className="mt-2 text-xs leading-5 text-white/40">
                        {task.description || "No description provided."}
                      </p>
                    </div>

                    <StatusBadge status={task.status} />
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[10px] uppercase tracking-widest text-white/25">
                    <span>{task.id.slice(0, 8)}</span>
                    <span>{task.priority} priority</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* CONTROL PANEL */}
          <section className="border border-white/10">
            <div className="border-b border-white/10 px-4 py-3">
              <div className="text-xs tracking-[0.25em] text-white/40">
                COMMAND
              </div>
              <div className="mt-1 text-sm">NEW TASK</div>
            </div>

            <div className="space-y-4 p-4">
              <div>
                <label className="mb-2 block text-[10px] tracking-widest text-white/30">
                  OBJECTIVE
                </label>

                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Enter objective..."
                  className="w-full border border-white/10 bg-white/[0.03] px-3 py-3 text-sm outline-none placeholder:text-white/20 focus:border-white/30"
                />
              </div>

              <div>
                <label className="mb-2 block text-[10px] tracking-widest text-white/30">
                  CONTEXT
                </label>

                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Additional instructions..."
                  rows={5}
                  className="w-full resize-none border border-white/10 bg-white/[0.03] px-3 py-3 text-sm outline-none placeholder:text-white/20 focus:border-white/30"
                />
              </div>

              <button
                onClick={createTask}
                className="w-full border border-white/20 bg-white px-4 py-3 text-xs font-medium tracking-[0.2em] text-black transition hover:bg-white/90"
              >
                CREATE TASK
              </button>
            </div>
          </section>
        </div>

        {/* EVENT / SYSTEM FOOTER */}
        <section className="mt-6 border border-white/10">
          <div className="border-b border-white/10 px-4 py-3">
            <div className="text-xs tracking-[0.25em] text-white/40">
              SYSTEM TELEMETRY
            </div>
          </div>

          <div className="grid gap-px bg-white/10 md:grid-cols-3">
            <Telemetry label="CORE" value="ONLINE" />
            <Telemetry label="AGENT REGISTRY" value="READY" />
            <Telemetry label="EVENT BUS" value={`${tasks.length} EVENTS`} />
          </div>
        </section>

        <footer className="mt-8 flex items-center justify-between text-[10px] tracking-widest text-white/20">
          <span>ATLAS // MISSION CONTROL</span>
          <span>LOCAL CORE</span>
        </footer>
      </div>
    </main>
  );
}

function StatusCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="bg-black px-4 py-5">
      <div className="text-[10px] tracking-widest text-white/30">
        {label}
      </div>
      <div className="mt-2 text-2xl">{value.toString().padStart(2, "0")}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className="border border-white/10 px-2 py-1 text-[9px] tracking-widest text-white/50">
      {status.toUpperCase()}
    </span>
  );
}

function Telemetry({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="bg-black px-4 py-4">
      <div className="text-[9px] tracking-widest text-white/25">
        {label}
      </div>
      <div className="mt-1 text-xs">{value}</div>
    </div>
  );
}
