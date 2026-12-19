import type { ProjectStorageSession } from "../storage/index.ts";

export async function downloadRecovery(
  session: Pick<ProjectStorageSession, "exportRecovery">,
  projectId: string,
): Promise<boolean> {
  let url: string | null = null;
  try {
    const result = await session.exportRecovery();
    if (!result.ok) return false;
    url = URL.createObjectURL(new Blob([result.value.json], { type: "application/json" }));
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `layouthero-recovery-${encodeURIComponent(projectId)}.json`;
    link.click();
    return true;
  } catch {
    return false;
  } finally {
    if (url !== null) {
      const objectUrl = url;
      setTimeout(() => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // The download already started or failed; revoking is best-effort cleanup.
        }
      }, 0);
    }
  }
}
