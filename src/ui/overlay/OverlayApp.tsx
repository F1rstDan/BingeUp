import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button, Card, Input, Radio, Tag } from 'animal-island-ui';
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  BadgeXIcon,
  CheckmarkBadge03Icon,
} from '@hugeicons/core-free-icons';
import type { LearningItem, OverlayAction, SubmissionResult } from '@/types';
import { HugeIcon } from '@/ui/icons/HugeIcon';
import { localSpeech } from '@/ui/speech/local-speech';
import { PronunciationTag, WordSummary } from '@/ui/overlay/WordSummary';

export type { OverlayAction };

/** 快捷键提示：按钮内的装饰性提示，用原版令牌着色，不覆盖按钮组件样式。 */
function KeyHint({ children }: { children: string }) {
  return (
    <span className="bingeup-key-hint" aria-hidden="true">
      {children}
    </span>
  );
}

function consumeKeyboardEvent(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function isKeyboardControl(event: KeyboardEvent): boolean {
  const origin = event.composedPath()[0] ?? event.target;
  return (
    origin instanceof Element &&
    origin.closest(
      'button, input, textarea, select, a[href], summary, [contenteditable="true"], [role="button"], [role="link"]',
    ) !== null
  );
}

function focusableElements(container: HTMLElement | null): HTMLElement[] {
  if (container === null) return [];
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => {
    if (element.closest('[inert], [hidden], [aria-hidden="true"]') !== null) return false;
    return typeof element.checkVisibility !== 'function' || element.checkVisibility();
  });
}

interface OverlayAppProps {
  item: LearningItem;
  onAction: (action: OverlayAction) => unknown | Promise<unknown>;
  /** 是否处于连续学习模式。 */
  isContinuous?: boolean;
  /** 连续学习提交后，在下一题顶部显示上一题正误与答案对比。 */
  previousResult?: SubmissionResult;
}

/**
 * 学习遮罩 React 应用（Issue #6 / #7 / #8；M5 工单 #44 原版视觉迁移）。
 *
 * 渲染在 OverlayController 的 ShadowRoot 内，使用 animal-island-ui 的原版
 * Card/Button/Input/Tag 与 --animal-* 令牌；自定义外壳只负责布局与令牌着色，
 * 不覆盖库组件的颜色、圆角或阴影。
 *
 * 单题模式：根据 LearningItem 渲染新词展示或题目。
 * - 新词展示：词形、释义、例句 + "学到了"/"我认识，换一个"/"跳过"；
 * - 题目：选择或输入答案，再提交；结果由控制器关闭当前题卡后以独立非模态提示展示。
 * - 快捷键仅在组件挂载期间生效（document 级监听，卸载即移除）。
 *
 * 连续学习模式（Issue #8）：
 * - 选择题/拼写题动作固定为"跳过" + "提交并继续" + "提交并结束"；
 * - 新词展示动作变为"学到了，继续" / "我认识，换一个" + "结束学习"；
 * - "提交并继续"由控制器直接打开下一题，并在新题顶部显示上一题正误；
 * - "跳过"不提交当前题；"提交并结束"提交当前题并按完成处理。
 *
 * 所有动作均锁定当前界面，防止保存期间改答、跳过或重复提交。
 * Enter 单题提交或连续提交并结束；Shift + Enter 始终提交并继续。
 */
export function OverlayApp({ item, onAction, isContinuous, previousResult }: OverlayAppProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [spelledAnswer, setSpelledAnswer] = useState('');
  const [answerChanges, setAnswerChanges] = useState(0);
  const [previousCorrection, setPreviousCorrection] = useState<'too-easy' | 'too-hard' | null>(
    null,
  );
  const [correctingPrevious, setCorrectingPrevious] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [contextTranslationHint, setContextTranslationHint] = useState<{
    questionId: string | null;
    open: boolean;
  }>({ questionId: null, open: false });
  const [done, setDone] = useState(false);
  const actionLockedRef = useRef(false);
  const startTimeRef = useRef<number>(Date.now());
  const spellingInputRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const ownerId = useId();

  /** 终态动作：禁用所有交互并发出回调。 */
  const fireFinal = useCallback(
    (action: OverlayAction) => {
      if (actionLockedRef.current) return;
      actionLockedRef.current = true;
      localSpeech.stopOwnedBy(ownerId);
      setDone(true);
      onAction(action);
    },
    [onAction, ownerId],
  );

  /** 提交选择或拼写答案，控制器负责关闭当前界面与后续学习。 */
  const doSubmit = useCallback(
    (continueLearning = false) => {
      if (actionLockedRef.current) return;
      if (item.kind === 'question' && selected !== null) {
        fireFinal({
          type: continueLearning
            ? 'submit-and-continue'
            : isContinuous
              ? 'submit-and-end'
              : 'submit-answer',
          question: item.question,
          selectedIndex: selected,
          responseTimeMs: Date.now() - startTimeRef.current,
          answerChanges,
        });
      } else if (item.kind === 'spelling-question' && spelledAnswer.trim() !== '') {
        fireFinal({
          type: continueLearning
            ? 'submit-spelling-and-continue'
            : isContinuous
              ? 'submit-spelling-and-end'
              : 'submit-spelling',
          question: item.question,
          spelledAnswer,
          responseTimeMs: Date.now() - startTimeRef.current,
          answerChanges,
        });
      }
    },
    [item, selected, spelledAnswer, isContinuous, fireFinal, answerChanges],
  );

  const selectAnswer = useCallback((index: number) => {
    if (actionLockedRef.current) return;
    setSelected((current) => {
      if (current !== null && current !== index) setAnswerChanges((count) => count + 1);
      return index;
    });
  }, []);

  const changeSpellingAnswer = useCallback((next: string) => {
    if (actionLockedRef.current) return;
    setSpelledAnswer((current) => {
      if (current !== '' && (next.length < current.length || !next.startsWith(current))) {
        setAnswerChanges((count) => count + 1);
      }
      return next;
    });
  }, []);

  // ─── 拼写题自动聚焦输入框（库 Input 不转发 ref，聚焦其内部 input） ──
  useEffect(() => {
    if (item.kind === 'spelling-question' && !done) {
      spellingInputRef.current?.querySelector('input')?.focus();
    }
  }, [item, done]);

  useEffect(() => {
    if (item.kind !== 'spelling-question') overlayRef.current?.focus({ preventScroll: true });
  }, [item]);

  useEffect(() => {
    setPreviousCorrection(null);
    setCorrectionError(null);
  }, [previousResult?.reviewLogId]);

  const correctPrevious = useCallback(
    async (correction: 'too-easy' | 'too-hard'): Promise<void> => {
      if (previousResult === undefined || !previousResult.isCorrect) return;
      if (correctingPrevious || previousCorrection !== null) return;
      setCorrectingPrevious(true);
      setCorrectionError(null);
      try {
        await onAction({
          type: 'correct-rating',
          reviewLogId: previousResult.reviewLogId,
          correction,
        });
        setPreviousCorrection(correction);
      } catch {
        setCorrectionError('评分纠正失败，请重试。');
      } finally {
        setCorrectingPrevious(false);
      }
    },
    [correctingPrevious, onAction, previousCorrection, previousResult],
  );

  // ─── 键盘快捷键（仅学习界面生效） ────────────────────────────
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (actionLockedRef.current) return;
      const key = e.key;
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;

      if (key === 'Tab') {
        const focusables = focusableElements(overlayRef.current);
        const origin = e.composedPath()[0];
        if (!(origin instanceof HTMLElement)) return;
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (focusables.length === 0) {
          e.preventDefault();
          overlayRef.current?.focus();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (origin === overlayRef.current || !overlayRef.current?.contains(origin)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
        if (origin === last && !e.shiftKey) {
          e.preventDefault();
          first.focus();
        } else if ((origin === first || origin === overlayRef.current) && e.shiftKey) {
          e.preventDefault();
          last.focus();
        }
        return;
      }

      if (item.kind === 'new-word-presentation') {
        if (isContinuous) {
          // 连续模式新词展示
          if (key === '1') {
            consumeKeyboardEvent(e);
            fireFinal({ type: 'accept-new-word-and-continue', wordId: item.presentation.word.id });
          } else if (key === '2') {
            consumeKeyboardEvent(e);
            fireFinal({ type: 'self-report-and-continue', wordId: item.presentation.word.id });
          } else if (key === 'Escape') {
            consumeKeyboardEvent(e);
            fireFinal({ type: 'exit-learning' });
          }
          return;
        }
        if (key === '1') {
          consumeKeyboardEvent(e);
          fireFinal({ type: 'accept-new-word', wordId: item.presentation.word.id });
        } else if (key === '2') {
          consumeKeyboardEvent(e);
          fireFinal({ type: 'self-report', wordId: item.presentation.word.id });
        } else if (key === '3' || key === 'Escape') {
          consumeKeyboardEvent(e);
          fireFinal({ type: 'skip' });
        }
        return;
      }

      if (key === 'Escape') {
        consumeKeyboardEvent(e);
        fireFinal({ type: 'skip' });
        return;
      }
      if (key === 'Enter') {
        if (isKeyboardControl(e)) return;
        consumeKeyboardEvent(e);
        doSubmit(e.shiftKey);
        return;
      }
      if (item.kind === 'spelling-question') return;

      // 选择题：数字键选择答案，不干预拼写输入。
      if (key >= '1' && key <= '4') {
        const idx = parseInt(key, 10) - 1;
        if (idx < item.question.options.length) {
          consumeKeyboardEvent(e);
          selectAnswer(idx);
        }
      }
    };

    document.addEventListener('keydown', handleKey, true);
    return () => document.removeEventListener('keydown', handleKey, true);
  }, [item, isContinuous, fireFinal, doSubmit, selectAnswer]);

  // ─── 新词展示 ──────────────────────────────────────────────
  if (item.kind === 'new-word-presentation') {
    const { word } = item.presentation;
    return (
      <div
        ref={overlayRef}
        className="bingeup-overlay"
        role="dialog"
        aria-label="单词学习"
        aria-modal="true"
        tabIndex={-1}
      >
        <Card className="bingeup-card">
          {isContinuous && previousResult && (
            <PreviousResultBanner
              result={previousResult}
              correction={previousCorrection}
              correcting={correctingPrevious}
              error={correctionError}
              onCorrect={correctPrevious}
            />
          )}
          <div className="bingeup-new-word">
            {isContinuous && (
              <div className="bingeup-new-word-badge">
                <Tag size="small">连续学习</Tag>
              </div>
            )}
            <WordSummary
              key={`new-word:${word.id}`}
              ownerId={ownerId}
              data={{
                word: word.word,
                phonetic: word.phonetic,
                partOfSpeech: word.partOfSpeech,
                meanings: word.coreMeaningZh,
                exampleSentence: word.exampleSentence,
                exampleTranslation: word.exampleTranslation,
                additionalPrimarySenses: word.additionalPrimarySenses,
                secondaryMeanings: word.secondaryMeanings,
                definitionEn: word.definitionEn,
                definitionTranslationZh: word.definitionTranslationZh,
                collocations: word.collocations,
                usageTipZh: word.usageTipZh,
              }}
              wordClassName="bingeup-prompt"
              disabled={done}
            />
          </div>
          <div className="bingeup-actions bingeup-actions-new-word">
            {isContinuous ? (
              <>
                <Button
                  type="primary"
                  aria-keyshortcuts="1"
                  onClick={() =>
                    fireFinal({ type: 'accept-new-word-and-continue', wordId: word.id })
                  }
                  disabled={done}
                >
                  学到了，继续 <KeyHint>1</KeyHint>
                </Button>
                <Button
                  aria-keyshortcuts="2"
                  onClick={() => fireFinal({ type: 'self-report-and-continue', wordId: word.id })}
                  disabled={done}
                >
                  我认识，换一个 <KeyHint>2</KeyHint>
                </Button>
                <Button
                  aria-keyshortcuts="Escape"
                  onClick={() => fireFinal({ type: 'exit-learning' })}
                  disabled={done}
                >
                  结束学习 <KeyHint>Esc</KeyHint>
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="primary"
                  aria-keyshortcuts="1"
                  onClick={() => fireFinal({ type: 'accept-new-word', wordId: word.id })}
                  disabled={done}
                >
                  学到了 <KeyHint>1</KeyHint>
                </Button>
                <Button
                  aria-keyshortcuts="2"
                  onClick={() => fireFinal({ type: 'self-report', wordId: word.id })}
                  disabled={done}
                >
                  我认识，换一个 <KeyHint>2</KeyHint>
                </Button>
                <Button
                  aria-keyshortcuts="3"
                  onClick={() => fireFinal({ type: 'skip' })}
                  disabled={done}
                >
                  跳过 <KeyHint>3</KeyHint>
                </Button>
              </>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // ─── 选择与拼写题 ──────────────────────────────────────────
  const { question } = item;
  const spellingHint = item.kind === 'spelling-question' ? item.question.hint : undefined;
  const promptLang =
    question.type === 'en-to-zh' || question.type === 'context-choice' ? 'en' : 'zh-CN';
  // 只有题干已经显示目标词时才展示读音；其余题型展示音标会泄露答案。
  const showQuestionPronunciation =
    question.type === 'en-to-zh' && Boolean(question.explanation.phonetic);
  const senseExample = question.type === 'en-to-zh' ? question.senseExample : undefined;
  const availableContextTranslationHint =
    question.type === 'context-choice' ? question.contextTranslationHint?.trim() : undefined;
  const contextTranslationHintOpen =
    Boolean(availableContextTranslationHint) &&
    contextTranslationHint.questionId === question.id &&
    contextTranslationHint.open;
  const canSubmit =
    item.kind === 'spelling-question' ? spelledAnswer.trim() !== '' : selected !== null;

  return (
    <div
      ref={overlayRef}
      className="bingeup-overlay"
      role="dialog"
      aria-label={item.kind === 'spelling-question' ? '单词拼写' : '单词学习'}
      aria-modal="true"
      tabIndex={-1}
    >
      <Card className="bingeup-card">
        {isContinuous && previousResult && (
          <PreviousResultBanner
            result={previousResult}
            correction={previousCorrection}
            correcting={correctingPrevious}
            error={correctionError}
            onCorrect={correctPrevious}
          />
        )}
        {isContinuous && (
          <div className="bingeup-continuous-badge">
            <Tag size="small">连续学习</Tag>
          </div>
        )}
        <div
          className={`bingeup-prompt${question.type === 'context-choice' ? ' bingeup-prompt--context' : ''}`}
          lang={promptLang}
        >
          {question.prompt}
        </div>
        {showQuestionPronunciation && (
          <div className="bingeup-question-pronunciation">
            <PronunciationTag
              ownerId={ownerId}
              wordText={question.explanation.word}
              phonetic={question.explanation.phonetic}
              disabled={done}
            />
          </div>
        )}
        {senseExample && (
          <p className="bingeup-sense-example" lang="en">
            {senseExample}
          </p>
        )}
        {availableContextTranslationHint && (
          <div
            className="bingeup-context-hint"
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
            }}
          >
            <Button
              type="text"
              size="small"
              icon={
                <HugeIcon
                  icon={contextTranslationHintOpen ? ArrowUp01Icon : ArrowDown01Icon}
                  size={15}
                />
              }
              aria-expanded={contextTranslationHintOpen}
              aria-controls={`${ownerId}-context-translation-hint`}
              disabled={done}
              onClick={() => {
                setContextTranslationHint((current) => ({
                  questionId: question.id,
                  open: !(current.questionId === question.id && current.open),
                }));
              }}
            >
              {contextTranslationHintOpen ? '收起中文提示' : '查看中文提示'}
            </Button>
            {contextTranslationHintOpen && (
              <p
                id={`${ownerId}-context-translation-hint`}
                className="bingeup-context-hint__text"
                role="note"
                lang="zh-CN"
              >
                {availableContextTranslationHint}
              </p>
            )}
          </div>
        )}
        {item.kind === 'spelling-question' ? (
          <>
            {spellingHint && (
              <div className="bingeup-spelling-hint" onKeyDown={(event) => event.stopPropagation()}>
                {spellingHint.exampleSentence && (
                  <p className="bingeup-spelling-example" lang="en">
                    {spellingHint.exampleSentence}
                  </p>
                )}
                <p className="bingeup-spelling-meta">
                  首字母 {spellingHint.prefix} · {spellingHint.letterCount} 个字母 · 请写出词典形式
                </p>
              </div>
            )}
            <div className="bingeup-spelling-field" ref={spellingInputRef}>
              <Input
                size="large"
                value={spelledAnswer}
                onChange={(e) => changeSpellingAnswer(e.target.value)}
                onKeyDown={(e) => {
                  if (actionLockedRef.current) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    doSubmit(e.shiftKey);
                  }
                }}
                placeholder="输入单词..."
                disabled={done}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
          </>
        ) : (
          <div className="bingeup-options" role="group" aria-label="选项">
            {item.question.options.map((option, idx) => {
              const selectedOption = selected === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`bingeup-option${selectedOption ? ' bingeup-option--selected' : ''}`}
                  aria-pressed={selectedOption}
                  onClick={() => selectAnswer(idx)}
                  disabled={done}
                >
                  <span className="bingeup-option-key" aria-hidden="true">
                    {idx + 1}
                  </span>
                  <span className="bingeup-option-text">{option}</span>
                  {selectedOption && (
                    <span
                      className="bingeup-option-radio"
                      aria-hidden="true"
                      // 外层按钮负责选择；inert 只关闭内层 Radio 的交互与焦点，保留可见的选中动画。
                      {...({ inert: '' } as Record<string, string>)}
                    >
                      <Radio size="middle" options={[{ label: '', value: idx }]} value={idx} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div
          className="bingeup-actions bingeup-question-actions"
          role="group"
          aria-label="题目操作"
        >
          <Button
            aria-keyshortcuts="Escape"
            onClick={() => fireFinal({ type: 'skip' })}
            disabled={done}
          >
            跳过 <KeyHint>Esc</KeyHint>
          </Button>
          <Button
            aria-keyshortcuts="Shift+Enter"
            onClick={() => doSubmit(true)}
            disabled={!canSubmit || done}
          >
            提交并继续 <KeyHint>Shift + Enter</KeyHint>
          </Button>
          <Button
            type="primary"
            aria-keyshortcuts="Enter"
            onClick={() => doSubmit()}
            disabled={!canSubmit || done}
          >
            {isContinuous ? '提交并结束' : '提交'} <KeyHint>Enter</KeyHint>
          </Button>
        </div>
      </Card>
    </div>
  );
}

function PreviousResultBanner({
  result,
  correction,
  correcting,
  error,
  onCorrect,
}: {
  result: SubmissionResult;
  correction: 'too-easy' | 'too-hard' | null;
  correcting: boolean;
  error: string | null;
  onCorrect: (correction: 'too-easy' | 'too-hard') => void;
}): JSX.Element {
  const showComparison = !result.isCorrect;
  return (
    <div className="bingeup-previous-result" data-correct={result.isCorrect} role="status">
      <span className="bingeup-previous-result__heading">
        <span className="bingeup-previous-result__icon" data-correct={result.isCorrect}>
          <HugeIcon icon={result.isCorrect ? CheckmarkBadge03Icon : BadgeXIcon} size={16} />
        </span>
        <span>{result.isCorrect ? '上一题答对了' : '上一题答错了'}</span>
      </span>
      {showComparison && (
        <span className="bingeup-previous-result__comparison">
          {result.submittedAnswer && (
            <span className="bingeup-previous-result__answer">
              <span className="bingeup-previous-result__answer-label">你的答案</span>
              <strong>{result.submittedAnswer}</strong>
            </span>
          )}
          <span className="bingeup-previous-result__answer" data-answer="correct">
            <span className="bingeup-previous-result__answer-label">正确答案</span>
            <strong>{result.correctAnswer}</strong>
          </span>
        </span>
      )}
      {result.isCorrect && (
        <span className="bingeup-previous-result__rating">
          {correction !== null ? (
            <span role="status">
              {correction === 'too-easy' ? '已标记为太简单' : '已标记为太难了'}
            </span>
          ) : (
            <>
              <span>上一题评分：</span>
              <Button size="small" disabled={correcting} onClick={() => onCorrect('too-easy')}>
                太简单
              </Button>
              <Button size="small" disabled={correcting} onClick={() => onCorrect('too-hard')}>
                太难了
              </Button>
            </>
          )}
          {error !== null && (
            <span className="bingeup-previous-result__error" role="alert">
              {error}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
