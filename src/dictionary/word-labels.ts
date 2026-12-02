import type { WordRecord } from '@/types';

/** 统计分区只需词形；直接读取词条文件，避免加载完整题组包。 */
export async function loadDictionaryWordLabels(
  wordIds: readonly string[],
): Promise<Record<string, string>> {
  if (wordIds.length === 0) return {};
  const response = await fetch(chrome.runtime.getURL('dictionaries/words.json'));
  if (!response.ok) throw new Error(`读取词条失败：${response.status}`);
  const words = (await response.json()) as WordRecord[];
  const wanted = new Set(wordIds);
  return Object.fromEntries(
    words.filter((word) => wanted.has(word.id)).map((word) => [word.id, word.word]),
  );
}
