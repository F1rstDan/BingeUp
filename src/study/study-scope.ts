const SCOPE_KEY = 'bingeup-study-scope';
const SCOPE_MAX_AGE_MS = 60 * 60 * 1000;

interface StoredStudyScope {
  id: string;
  wordIds: string[];
  savedAt: number;
}

export async function saveStudyScope(wordIds: readonly string[]): Promise<string> {
  const id = crypto.randomUUID();
  const scope: StoredStudyScope = { id, wordIds: [...wordIds], savedAt: Date.now() };
  await chrome.storage.session.set({ [SCOPE_KEY]: scope });
  return id;
}

export async function readStudyScope(id: string): Promise<string[] | null> {
  const stored = await chrome.storage.session.get(SCOPE_KEY);
  const scope = stored[SCOPE_KEY] as Partial<StoredStudyScope> | undefined;
  if (
    scope?.id !== id ||
    !Array.isArray(scope.wordIds) ||
    typeof scope.savedAt !== 'number' ||
    Date.now() - scope.savedAt > SCOPE_MAX_AGE_MS
  ) {
    return null;
  }
  return scope.wordIds.filter((wordId): wordId is string => typeof wordId === 'string');
}
