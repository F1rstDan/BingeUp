import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Card, Tag, Title } from 'animal-island-ui';
import { OVERLAY_SHELL_CSS } from '@/content/overlay-controller';
import { messageClient } from '@/messaging/message-client';
import { isGloballyPaused } from '@/pause/pause-rules';
import { readStudyScope } from '@/study/study-scope';
import type {
  AnswerSubmission,
  LearningItem,
  OverlayAction,
  SessionLogRecord,
  SpellingSubmission,
  SubmissionResult,
} from '@/types';
import { IslandPage } from '@/ui/island';
import { OverlayApp } from '@/ui/overlay/OverlayApp';
import { WordSummary } from '@/ui/overlay/WordSummary';
import { WORD_SUMMARY_CSS } from '@/ui/overlay/word-summary-styles';
import { SPEECH_CONTROLS_CSS } from '@/ui/speech/speech-controls-styles';

type StudyPhase = 'loading' | 'learning' | 'summary' | 'paused' | 'empty' | 'error';

const PAUSE_CHECK_INTERVAL_MS = 15_000;

type RetryState =
  | { kind: 'start' }
  | { kind: 'load'; result: SubmissionResult | null }
  | { kind: 'action'; action: OverlayAction };

interface StudySessionState {
  startedAt: number;
  questionsAnswered: number;
  correctAnswers: number;
  acceptedNewWords: number;
  selfReportedWords: number;
  skipped: number;
  initialOutcome?: SessionLogRecord['initialOutcome'];
}

function emptySession(): StudySessionState {
  return {
    startedAt: Date.now(),
    questionsAnswered: 0,
    correctAnswers: 0,
    acceptedNewWords: 0,
    selfReportedWords: 0,
    skipped: 0,
  };
}

function hasSessionActivity(session: StudySessionState): boolean {
  return (
    session.questionsAnswered > 0 ||
    session.acceptedNewWords > 0 ||
    session.selfReportedWords > 0 ||
    session.skipped > 0
  );
}

function itemWordId(item: LearningItem): string {
  return item.kind === 'new-word-presentation' ? item.presentation.word.id : item.question.wordId;
}

function studyItemVisible(item: LearningItem | null): item is LearningItem {
  return item !== null;
}

export function StudyApp(): JSX.Element {
  const [phase, setPhase] = useState<StudyPhase>('loading');
  const [item, setItem] = useState<LearningItem | null>(null);
  const [previousResult, setPreviousResult] = useState<SubmissionResult>();
  const [lastResult, setLastResult] = useState<SubmissionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [endedByPause, setEndedByPause] = useState(false);
  const [retryState, setRetryState] = useState<RetryState>({ kind: 'start' });
  const session = useRef<StudySessionState>(emptySession());
  const excludedWordIds = useRef(new Set<string>());
  const includedWordIds = useRef<Set<string> | undefined>(undefined);
  const scopeId = useRef<string | null>(null);
  const ended = useRef(false);

  useLayoutEffect(() => {
    const style = document.createElement('style');
    style.id = 'bingeup-study-overlay-styles';
    style.textContent = [OVERLAY_SHELL_CSS, WORD_SUMMARY_CSS, SPEECH_CONTROLS_CSS].join('\n');
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  const finishSession = useCallback(
    async (
      outcome: SessionLogRecord['outcome'],
      result?: SubmissionResult | null,
    ): Promise<void> => {
      if (ended.current) return;
      ended.current = true;
      setLastResult(result ?? null);
      setItem(null);
      setPreviousResult(undefined);
      const current = session.current;
      try {
        await messageClient.saveLearningSession({
          id: crypto.randomUUID(),
          startedAt: current.startedAt,
          endedAt: Date.now(),
          mode: 'continuous',
          outcome,
          questionsAnswered: current.questionsAnswered,
          source: 'manual',
          initialOutcome: current.initialOutcome,
          continuousQuestionsAnswered: current.questionsAnswered,
        });
      } catch (cause) {
        setSessionError(
          cause instanceof Error ? cause.message : '学习会话记录保存失败，但本轮结果仍可查看。',
        );
      } finally {
        setPhase('summary');
      }
    },
    [],
  );

  const loadNextItem = useCallback(
    async (result?: SubmissionResult | null): Promise<void> => {
      if (ended.current) return;
      setPhase('loading');
      setError(null);
      try {
        const next = await messageClient.getNextLearningItem({
          includedWordIds: includedWordIds.current,
          excludedWordIds: excludedWordIds.current,
          allowSpelling: true,
          allowEarlyShortTermReview: true,
        });
        if (ended.current) return;
        if (next === null) {
          if (!hasSessionActivity(session.current)) {
            setPhase('empty');
            return;
          }
          await finishSession('submitted', result);
          return;
        }
        excludedWordIds.current.add(itemWordId(next));
        setItem(next);
        setPhase('learning');
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        setRetryState({ kind: 'load', result: result ?? null });
        setPhase('error');
      }
    },
    [finishSession],
  );

  const beginSession = useCallback(async (): Promise<void> => {
    session.current = emptySession();
    excludedWordIds.current = new Set();
    ended.current = false;
    setPreviousResult(undefined);
    setLastResult(null);
    setSessionError(null);
    setEndedByPause(false);
    setRetryState({ kind: 'start' });
    try {
      if (scopeId.current !== null) {
        const scopedWordIds = await readStudyScope(scopeId.current);
        if (scopedWordIds === null) {
          setError('专项复习范围已失效，请从词库重新进入。');
          setPhase('error');
          return;
        }
        includedWordIds.current = new Set(scopedWordIds);
      }
      await loadNextItem();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setPhase('error');
    }
  }, [loadNextItem]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        scopeId.current = new URL(window.location.href).searchParams.get('scope');
        const { globalPausedUntil } = await messageClient.getGlobalPauseStatus();
        if (cancelled) return;
        if (isGloballyPaused(globalPausedUntil, Date.now())) {
          setPhase('paused');
          return;
        }
        await beginSession();
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setRetryState({ kind: 'start' });
        setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [beginSession]);

  useEffect(() => {
    if (phase !== 'learning') return undefined;
    let cancelled = false;
    const checkPause = async (): Promise<void> => {
      try {
        const { globalPausedUntil } = await messageClient.getGlobalPauseStatus();
        if (cancelled || ended.current || !isGloballyPaused(globalPausedUntil, Date.now())) return;
        if (!hasSessionActivity(session.current)) {
          setPhase('paused');
          return;
        }
        setEndedByPause(true);
        await finishSession('exit');
      } catch {
        // 暂停状态读取失败不打断当前学习；下一轮继续检查。
      }
    };
    const timer = window.setInterval(() => void checkPause(), PAUSE_CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [finishSession, phase]);

  const resumeAndBegin = async (): Promise<void> => {
    try {
      await messageClient.resumeGlobalPause();
      await beginSession();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setPhase('error');
    }
  };

  const recordSubmission = (result: SubmissionResult): void => {
    if (ended.current) return;
    session.current.initialOutcome ??= 'submitted';
    session.current.questionsAnswered += 1;
    if (result.isCorrect) session.current.correctAnswers += 1;
  };

  const submitAnswer = async (
    action: Extract<
      OverlayAction,
      { type: 'submit-answer' | 'submit-and-continue' | 'submit-and-end' }
    >,
  ): Promise<SubmissionResult> => {
    const submission: AnswerSubmission = {
      question: action.question,
      selectedIndex: action.selectedIndex,
      responseTimeMs: action.responseTimeMs,
      answerChanges: action.answerChanges,
      source: 'manual',
    };
    return messageClient.submitLearningAnswer(submission);
  };

  const submitSpelling = async (
    action: Extract<
      OverlayAction,
      {
        type: 'submit-spelling' | 'submit-spelling-and-continue' | 'submit-spelling-and-end';
      }
    >,
  ): Promise<SubmissionResult> => {
    const submission: SpellingSubmission = {
      question: action.question,
      spelledAnswer: action.spelledAnswer,
      responseTimeMs: action.responseTimeMs,
      answerChanges: action.answerChanges,
      source: 'manual',
    };
    return messageClient.submitLearningSpelling(submission);
  };

  const handleAction = useCallback(
    async (action: OverlayAction): Promise<unknown> => {
      if (action.type === 'correct-rating') {
        return messageClient.correctLearningRating(action.reviewLogId, action.correction);
      }
      try {
        if (action.type === 'accept-new-word' || action.type === 'accept-new-word-and-continue') {
          await messageClient.acceptNewWord(action.wordId);
          session.current.initialOutcome ??= 'accepted-new';
          session.current.acceptedNewWords += 1;
          await loadNextItem();
          return;
        }
        if (action.type === 'self-report' || action.type === 'self-report-and-continue') {
          await messageClient.selfReportKnown(action.wordId);
          session.current.initialOutcome ??= 'self-reported';
          session.current.selfReportedWords += 1;
          await loadNextItem();
          return;
        }
        if (action.type === 'exit-learning') {
          await finishSession('exit');
          return;
        }
        if (action.type === 'skip') {
          session.current.initialOutcome ??= 'skipped';
          session.current.skipped += 1;
          await finishSession('skipped');
          return;
        }
        if (action.type === 'recover') {
          setError('学习界面出现错误，请重试。');
          setRetryState({ kind: 'start' });
          setPhase('error');
          return;
        }
        if (action.type === 'submit-answer' || action.type === 'submit-and-continue') {
          const result = await submitAnswer(action);
          recordSubmission(result);
          setPreviousResult(result);
          await loadNextItem(result);
          return;
        }
        if (action.type === 'submit-and-end') {
          const result = await submitAnswer(action);
          recordSubmission(result);
          await finishSession('submitted', result);
          return;
        }
        if (action.type === 'submit-spelling' || action.type === 'submit-spelling-and-continue') {
          const result = await submitSpelling(action);
          recordSubmission(result);
          setPreviousResult(result);
          await loadNextItem(result);
          return;
        }
        if (action.type === 'submit-spelling-and-end') {
          const result = await submitSpelling(action);
          recordSubmission(result);
          await finishSession('submitted', result);
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        setRetryState({ kind: 'action', action });
        setPhase('error');
      }
    },
    [finishSession, loadNextItem],
  );

  if (phase === 'loading') {
    return (
      <IslandPage className="bingeup-study" label="独立学习">
        <Card className="bingeup-study-state">
          <h1 className="bingeup-study-heading">
            <Title size="large">独立学习</Title>
          </h1>
          <p>正在准备学习内容…</p>
        </Card>
      </IslandPage>
    );
  }

  if (phase === 'paused') {
    return (
      <IslandPage className="bingeup-study" label="独立学习">
        <Card className="bingeup-study-state">
          <h1 className="bingeup-study-heading">
            <Title size="large">学习已暂停</Title>
          </h1>
          <p>你已暂停全部学习。恢复后即可继续处理待复习词。</p>
          <Button type="primary" onClick={() => void resumeAndBegin()}>
            恢复并开始
          </Button>
        </Card>
      </IslandPage>
    );
  }

  if (phase === 'empty') {
    return (
      <IslandPage className="bingeup-study" label="独立学习">
        <Card className="bingeup-study-state">
          <h1 className="bingeup-study-heading">
            <Title size="large">暂无可学内容</Title>
          </h1>
          <p>当前没有到期复习词，也没有可展示的新词。</p>
          <Button onClick={() => window.close()}>关闭页面</Button>
        </Card>
      </IslandPage>
    );
  }

  if (phase === 'error') {
    const hasProgress = hasSessionActivity(session.current);
    const retry = (): void => {
      setError(null);
      setPhase('loading');
      if (retryState.kind === 'action') {
        void handleAction(retryState.action);
      } else if (retryState.kind === 'load') {
        void loadNextItem(retryState.result);
      } else {
        void beginSession();
      }
    };
    return (
      <IslandPage className="bingeup-study" label="独立学习">
        <Card className="bingeup-study-state">
          <h1 className="bingeup-study-heading">
            <Title size="large">无法继续学习</Title>
          </h1>
          <p className="bingeup-study-error" role="alert">
            {error ?? '发生了未知错误。'}
          </p>
          <Button type="primary" onClick={retry}>
            从当前进度重试
          </Button>
          {hasProgress && (
            <Button onClick={() => void finishSession('exit')}>结束并查看总结</Button>
          )}
        </Card>
      </IslandPage>
    );
  }

  if (phase === 'learning' && studyItemVisible(item)) {
    return (
      <div className="bingeup-study-shell">
        <OverlayApp
          item={item}
          onAction={handleAction}
          isContinuous
          previousResult={previousResult}
        />
      </div>
    );
  }

  const completed = session.current.questionsAnswered;
  return (
    <IslandPage className="bingeup-study" label="独立学习">
      <Card className="bingeup-study-summary">
        <h1 className="bingeup-study-heading">
          <Title size="large">{endedByPause ? '学习已暂停，本轮已保存' : '本轮学习完成'}</Title>
        </h1>
        {endedByPause && <p>全局暂停已生效。恢复后可以再开一轮。</p>}
        <p>
          完成 {completed} 道题，答对 {session.current.correctAnswers} 道
          {session.current.acceptedNewWords > 0 &&
            `，接受 ${session.current.acceptedNewWords} 个新词`}
          {session.current.selfReportedWords > 0 &&
            `，自报认识 ${session.current.selfReportedWords} 个`}
          {session.current.skipped > 0 && `，跳过 ${session.current.skipped} 个`}。
        </p>
        {lastResult !== null && (
          <div className="bingeup-study-last-result">
            <div className="bingeup-study-result-status">
              <Tag size="small" color={lastResult.isCorrect ? 'app-green' : 'app-red'}>
                {lastResult.isCorrect ? '最后一题答对了' : '最后一题答错了'}
              </Tag>
              {!lastResult.isCorrect && lastResult.submittedAnswer && (
                <span>你的答案：{lastResult.submittedAnswer}</span>
              )}
            </div>
            <WordSummary
              ownerId="study-summary"
              data={{
                word: lastResult.explanation.word,
                phonetic: lastResult.explanation.phonetic,
                partOfSpeech: lastResult.explanation.partOfSpeech,
                meanings: lastResult.explanation.meanings,
                exampleSentence: lastResult.explanation.exampleSentence,
                exampleTranslation: lastResult.explanation.exampleTranslation,
                additionalPrimarySenses: lastResult.explanation.additionalPrimarySenses,
                secondaryMeanings: lastResult.explanation.secondaryMeanings,
                definitionEn: lastResult.explanation.definitionEn,
                definitionTranslationZh: lastResult.explanation.definitionTranslationZh,
                collocations: lastResult.explanation.collocations,
                usageTipZh: lastResult.explanation.usageTipZh,
              }}
            />
          </div>
        )}
        {sessionError !== null && (
          <p className="bingeup-study-error" role="alert">
            会话记录未保存：{sessionError}
          </p>
        )}
        <div className="bingeup-study-actions">
          <Button type="primary" onClick={() => void beginSession()}>
            再学一轮
          </Button>
          <Button onClick={() => window.close()}>关闭页面</Button>
        </div>
      </Card>
    </IslandPage>
  );
}
