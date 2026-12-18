// Public exports for @layouthero/task-composer — M3-04.

export type {
  TaskStatus,
  TaskEventType,
  TaskEvent,
  TaskError,
  TaskBudget,
  TaskContext,
  TaskResult,
  TaskRun,
  TaskConfig,
  TaskExecutor,
  ComposerOptions,
  HistoryEntry,
} from "./types";

export {
  createTaskId,
  createRunId,
  nowIso,
} from "./types";

export { ContextComposer, type ComposerContextOptions } from "./composer";
export { TaskRunner } from "./runner";
export { RunHistory } from "./history";

export type { JobManifest, JobStatus, JobResult, ScopedTaskComposerOptions } from "./job";
export { ScopedTaskComposer } from "./job";
