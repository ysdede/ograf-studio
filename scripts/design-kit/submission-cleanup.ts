export type BuiltSessionCleanup =
  | { sessionId: string; status: 'deleted' }
  | { sessionId: string; status: 'failed'; error: string };

/** Attempts deletion only for the fresh session ID owned by this build invocation. */
export async function deleteRejectedBuiltSession(
  sessionId: string,
  deleteSession: (id: string) => Promise<unknown>,
): Promise<BuiltSessionCleanup> {
  try {
    await deleteSession(sessionId);
    return { sessionId, status: 'deleted' };
  } catch (error) {
    return {
      sessionId,
      status: 'failed',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
