import type { ReviewLogRecord, WordErrorSummary } from '@/types';

/** 按单词聚合历史错题；次数相同时以最近答错时间排序。 */
export function summarizeWordErrors(logs: readonly ReviewLogRecord[]): WordErrorSummary[] {
  const byWordId = new Map<string, WordErrorSummary>();
  for (const log of logs) {
    if (log.isCorrect) continue;
    const current = byWordId.get(log.wordId) ?? {
      wordId: log.wordId,
      wrongCount: 0,
    };
    current.wrongCount += 1;
    if (current.lastWrongAt === undefined || log.reviewedAt >= current.lastWrongAt) {
      current.lastWrongAt = log.reviewedAt;
      current.lastWrongAnswer = log.selectedAnswer;
    }
    byWordId.set(log.wordId, current);
  }
  return [...byWordId.values()].sort(
    (left, right) =>
      right.wrongCount - left.wrongCount ||
      (right.lastWrongAt ?? 0) - (left.lastWrongAt ?? 0) ||
      left.wordId.localeCompare(right.wordId),
  );
}
