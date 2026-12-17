import { createContext } from "react";
import type { DocumentStore } from "@layouthero/core";
import type { LoadedProject, ProjectStorageSession } from "../storage/index";

export interface LocalProject {
  opened: LoadedProject;
  commands: DocumentStore;
  session: ProjectStorageSession;
}

export const LocalProjectContext = createContext<LocalProject | null>(null);
