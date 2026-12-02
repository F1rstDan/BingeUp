import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LearningItem, SessionLogRecord, SubmissionResult } from '@/types';
import { StudyApp } from '@/ui/study/StudyApp';

const mocks = vi.hoisted(() => ({
  getGlobalPauseStatus: vi.fn(),
  resumeGlobalPause: vi.fn(),
  getNextLearningItem: vi.fn(),
  acceptNewWord: vi.fn(),
  selfReportKnown: vi.fn(),
  submitLearningAnswer: vi.fn(),
  submitLearningSpelling: vi.fn(),
  correctLearningRating: vi.fn(),
  saveLearningSession: vi.fn(),
}));

vi.mock('@/messaging/message-client', () => ({
  messageClient: mocks,
}));

const ITEM: LearningItem = {
  kind: 'question',
  question: {
    id: 'q-influence',
    type: 'en-to-zh',
    cardId: 'card-influence',
    wordId: 'w-influence',
    prompt: 'influence',
    options: ['影响', '提高', '利益', '放弃'],
    correctIndex: 0,
    explanation: {
      word: 'influence',
      partOfSpeech: ['n.', 'v.'],
      meanings: ['影响'],
      exampleSentence: 'Bad weather can influence your mood.',
      exampleTranslation: '坏天气会影响你的心情。',
    },
  },
};

const RESULT: SubmissionResult = {
  isCorrect: true,
  correctAnswer: '影响',
  cardId: 'card-influence',
  reviewLogId: 'review-influence',
  explanation: ITEM.question.explanation,
};

describe('StudyApp — 独立学习页', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getGlobalPauseStatus.mockResolvedValue({ globalPausedUntil: 0 });
    mocks.resumeGlobalPause.mockResolvedValue({ globalPausedUntil: 0 });
    mocks.getNextLearningItem.mockResolvedValue(ITEM);
    mocks.submitLearningAnswer.mockResolvedValue(RESULT);
    mocks.saveLearningSession.mockResolvedValue(undefined);
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('完成一题后保存手动连续学习会话并显示总结', async () => {
    render(<StudyApp />);

    await screen.findByText('influence');
    fireEvent.click(screen.getByText('影响'));
    fireEvent.click(screen.getByRole('button', { name: /提交并结束/ }));

    await waitFor(() => expect(mocks.saveLearningSession).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('本轮学习完成')).toBeInTheDocument();
    expect(screen.getByText('influence')).toBeInTheDocument();

    const session = mocks.saveLearningSession.mock.calls[0]![0] as SessionLogRecord;
    expect(session.mode).toBe('continuous');
    expect(session.source).toBe('manual');
    expect(session.outcome).toBe('submitted');
    expect(session.questionsAnswered).toBe(1);
    expect(session.continuousQuestionsAnswered).toBe(1);
    expect(session.initialOutcome).toBe('submitted');
    expect(mocks.submitLearningAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'manual', selectedIndex: 0 }),
    );
  });

  it('全局暂停时允许恢复后开始', async () => {
    mocks.getGlobalPauseStatus.mockResolvedValue({
      globalPausedUntil: Date.now() + 60_000,
    });
    render(<StudyApp />);

    expect(await screen.findByText('学习已暂停')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '恢复并开始' }));

    await waitFor(() => expect(mocks.resumeGlobalPause).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('influence')).toBeInTheDocument();
  });

  it('没有可学内容时显示空状态', async () => {
    mocks.getNextLearningItem.mockResolvedValue(null);
    render(<StudyApp />);

    expect(await screen.findByText('暂无可学内容')).toBeInTheDocument();
    expect(mocks.saveLearningSession).not.toHaveBeenCalled();
  });

  it('提交失败后从当前进度重试，不清空本轮统计', async () => {
    mocks.submitLearningAnswer
      .mockRejectedValueOnce(new Error('保存失败'))
      .mockResolvedValueOnce(RESULT);
    render(<StudyApp />);

    await screen.findByText('influence');
    fireEvent.click(screen.getByText('影响'));
    fireEvent.click(screen.getByRole('button', { name: /提交并结束/ }));

    expect(await screen.findByText('保存失败')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '从当前进度重试' }));

    expect(await screen.findByText('本轮学习完成')).toBeInTheDocument();
    expect(screen.getByText('完成 1 道题，答对 1 道。')).toBeInTheDocument();
    const session = mocks.saveLearningSession.mock.calls[0]![0] as SessionLogRecord;
    expect(session.questionsAnswered).toBe(1);
  });

  it('读取词库传入的专项复习范围', async () => {
    window.history.replaceState(null, '', '/study.html?scope=scope-1');
    vi.stubGlobal('chrome', {
      storage: {
        session: {
          get: vi.fn(async () => ({
            'bingeup-study-scope': {
              id: 'scope-1',
              wordIds: ['w-influence'],
              savedAt: Date.now(),
            },
          })),
        },
      },
    });
    render(<StudyApp />);

    await waitFor(() => {
      expect(mocks.getNextLearningItem).toHaveBeenCalledWith(
        expect.objectContaining({ includedWordIds: new Set(['w-influence']) }),
      );
    });
  });

  it('学习中检测到新的全局暂停时保存本轮并停止提交', async () => {
    const intervalSpy = vi.spyOn(window, 'setInterval');
    render(<StudyApp />);

    await screen.findByText('influence');
    fireEvent.click(screen.getByText('影响'));
    fireEvent.click(screen.getByRole('button', { name: /提交并继续/ }));
    await screen.findByText('influence');

    mocks.getGlobalPauseStatus.mockResolvedValue({
      globalPausedUntil: Date.now() + 60_000,
    });
    const checkPause = intervalSpy.mock.calls.filter(([, delay]) => delay === 15_000).at(-1)?.[0];
    expect(checkPause).toBeTypeOf('function');
    await act(async () => {
      (checkPause as () => void)();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(await screen.findByText('学习已暂停，本轮已保存')).toBeInTheDocument();
    expect(mocks.saveLearningSession).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'exit', questionsAnswered: 1 }),
    );
    intervalSpy.mockRestore();
  });
});
