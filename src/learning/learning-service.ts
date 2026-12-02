import type {
  AnswerSubmission,
  CardRecord,
  CorrectionResult,
  DeckRecord,
  LearningItem,
  MultipleChoiceQuestion,
  Question,
  ReviewLogRecord,
  ReviewRating,
  SenseQuestionPlan,
  SelfRatedLevel,
  SpellingQuestion,
  SpellingSubmission,
  SubmissionResult,
  UserCorrection,
  WordQuestionPlan,
  WordRecord,
} from '@/types';
import {
  CardUniquenessError,
  SubmissionLogConflictError,
  type CardRepositoryPort,
} from '@/storage/repositories/card-repository';
import type { ReviewLogRepositoryPort } from '@/storage/repositories/review-log-repository';
import type { ReviewSchedulerPort } from '@/learning/review-scheduler';
import { FsrsReviewScheduler } from '@/learning/review-scheduler';
import { chooseQuestionType } from '@/learning/question-generator';
import {
  ContentUnavailableError,
  generatePlannedContextChoice,
  generatePlannedEnToZh,
  generatePlannedSpelling,
  generatePlannedZhToEn,
} from '@/learning/planned-questions';

/**
 * 本地词库端口：学习服务通过此端口读取单词与词库。
 *
 * Issue #25：全部方法异步化，支持按词库查询、分页和候选抽样。
 * 默认实现为 IndexedDB 词库（见 `src/dictionary/`）。
 */
export interface WordBankPort {
  /** 获取默认词库。 */
  getDefaultDeck(): Promise<DeckRecord>;
  /** 按 ID 获取词库。 */
  getDeck(deckId: string): Promise<DeckRecord | null>;
  /** 按 ID 获取单词。 */
  getWord(wordId: string): Promise<WordRecord | null>;
  /** 批量按 ID 获取单词（用于干扰项池）。 */
  getWordsByIds(wordIds: string[]): Promise<WordRecord[]>;
  /**
   * 从指定词库中抽样候选新词。
   *
   * @param deckId - 词库 ID
   * @param count - 需要抽样的数量
   * @param preferredDifficulty - 优先难度区间（如 [1, 2]）
   * @param excludeWordIds - 排除的单词 ID（已有学习卡、已展示等）
   * @returns 按优先级排序的候选单词列表
   */
  sampleDeckWords(params: {
    deckId: string;
    count: number;
    preferredDifficulty: number[];
    excludeWordIds: string[];
  }): Promise<WordRecord[]>;
  /** 列出所有单词。 */
  listWords(): Promise<WordRecord[]>;
  /** 获取单词的当前固定题组。 */
  getQuestionPlan(wordId: string): Promise<WordQuestionPlan | null>;
}

/** 时钟端口，便于测试注入。 */
interface Clock {
  now(): number;
}

/** 短期学习词接受后最早可测试的延迟（CONTEXT.md：最早十分钟后才可测试）。 */
const SHORT_TERM_DELAY_MS = 10 * 60_000;

/** 返回当前步骤之后第一个有固定题组的短期题型。 */
function nextShortTermStep(step: number, plan: WordQuestionPlan): number | undefined {
  if (step < 1 && plan.zhToEn) return 1;
  if (step < 2 && plan.contextChoice) return 2;
  return undefined;
}

/** 返回当前步骤之前最近的可用题型；英选中始终可用。 */
function previousShortTermStep(step: number, plan: WordQuestionPlan): number {
  return step > 1 && plan.zhToEn ? 1 : 0;
}

interface SelectedSensePlan {
  plan: SenseQuestionPlan;
  senseIndex: number;
}

/** 长期复习按调度次数轮换主释义；短期和验证题固定使用首义。 */
function selectSensePlan(card: CardRecord, plan: WordQuestionPlan): SelectedSensePlan {
  const additional = plan.additionalSensePlans ?? [];
  const senseIndex =
    card.stage === 'long-term' && additional.length > 0
      ? (card.schedulerState?.reps ?? 0) % (additional.length + 1)
      : 0;
  if (senseIndex === 0) return { plan, senseIndex };

  const selected = additional[senseIndex - 1];
  if (!selected) {
    throw new ContentUnavailableError(card.wordId, `缺少第 ${senseIndex + 1} 个主释义题组`);
  }
  return { plan: selected, senseIndex };
}

/** 同一题已完成提交的幂等窗口，覆盖重复按钮和迟到的重复消息。 */
const SUBMISSION_IDEMPOTENCY_MS = 30_000;

/** 同一道题的复习日志使用稳定 ID，供持久化事务跨 Service Worker 查重。 */
function submissionLogId(questionId: string): string {
  return `question:${questionId}`;
}

/** 自报认识词验证题延迟区间：一至两天后（CONTEXT.md）。 */
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SELF_REPORTED_MIN_DELAY_MS = ONE_DAY_MS;
const SELF_REPORTED_MAX_DELAY_MS = 2 * ONE_DAY_MS;

/**
 * 自动评分阈值（Issue #7 验收标准 5）。
 *
 * - 慢速提交阈值（ms）：超过视为费力。
 * - 多次切换阈值：超过视为犹豫。
 */
const SLOW_RESPONSE_MS = 10_000;
const MANY_ANSWER_CHANGES = 2;
const RECENT_REVIEW_COUNT = 3;

export interface LearningServiceDeps {
  cards: CardRepositoryPort;
  logs: ReviewLogRepositoryPort;
  words: WordBankPort;
  clock: Clock;
  /** 复习调度器（Issue #7 验收标准 4）。缺省时使用 FsrsReviewScheduler。 */
  scheduler?: ReviewSchedulerPort;
  /** 每次学习选择读取的唯一设置源。 */
  settings: {
    get(): Promise<{
      dailyNewWordLimit: number;
      selectedDeckId: string;
      selfRatedLevel: SelfRatedLevel;
      spellingEnabled: boolean;
    }>;
  };
  /** 随机函数，用于自报认识词验证题延迟（[1,2) 天），缺省 Math.random。 */
  random?: () => number;
}

interface CardSelection {
  dueCard: CardRecord | undefined;
  earlyShortTerm: CardRecord | undefined;
  todayNewWordCount: number;
  existingWordIds: Set<string>;
}

/**
 * 学习服务：编排词库、新词展示、题目生成、学习卡与复习日志（Issue #5 / #6 / #7）。
 *
 * 职责：
 * - 按学习优先级返回下一个学习项目（新词展示或题目）；
 * - 候选新词展示不创建学习卡；只有“知道了”创建新词并计入每日上限；
 * - “我认识，换一个”创建自报认识词并安排一至两天后的验证题；
 * - 提交答案后持久化复习日志、更新学习卡，并返回带解释的反馈；
 * - 短期学习词完成可用题型后进入长期复习；答错后按短期规则重新安排；
 * - 长期复习词通过隔离的 FSRS 调度接口持久化完整复习历史与下次时间；
 * - 自动评分来自正误、用时、选项切换次数与历史；用户可在反馈阶段纠正评分。
 *
 * 出词优先级（CONTEXT.md / Issue #7 验收标准 1）：
 * 1. 近期答错的到期长期复习词；
 * 2. 其他到期长期复习词；
 * 3. 到期自报认识词验证题；
 * 4. 到期短期学习词；
 * 5. 候选新词（仅在无到期复习且每日上限未满时）。
 */
export class LearningService {
  readonly deps: LearningServiceDeps;

  constructor(deps: LearningServiceDeps) {
    this.deps = deps;
  }

  private get random(): () => number {
    return this.deps.random ?? Math.random;
  }

  private get scheduler(): ReviewSchedulerPort {
    return this.deps.scheduler ?? this.defaultScheduler;
  }

  private readonly defaultScheduler: ReviewSchedulerPort = new FsrsReviewScheduler();

  /** 当前词库 ID（Issue #25）。 */
  private async getSelectedDeckId(selectedDeckId: string): Promise<string> {
    if (selectedDeckId) {
      const deck = await this.deps.words.getDeck(selectedDeckId);
      if (deck) return selectedDeckId;
    }
    const defaultDeck = await this.deps.words.getDefaultDeck();
    return defaultDeck.id;
  }

  /**
   * 自评水平对应的优先难度区间（Issue #25）。
   * - beginner → [1, 2]
   * - intermediate → [2, 3]
   * - advanced → [3, 4]
   */
  private getPreferredDifficulty(level: SelfRatedLevel): number[] {
    switch (level) {
      case 'beginner':
        return [1, 2];
      case 'intermediate':
        return [2, 3];
      case 'advanced':
        return [3, 4];
    }
  }

  /**
   * 获取下一个学习项目。
   *
   * 出词优先级（Issue #7 验收标准 1）：
   * 1. 近期答错的到期长期复习词；
   * 2. 其他到期长期复习词；
   * 3. 到期自报认识词验证题；
   * 4. 到期短期学习词；
   * 5. 候选新词（受每日上限约束）。
   *
   * 连续学习模式（Issue #8 验收标准 3、5）：
   * - `allowSpelling` 为 true 时，可用的短期拼写题会出现一次，长期复习词可与选择题交替；
   * - `excludedWordIds` 中的单词不会被选为新词或复习题，避免同一轮重复展示。
   */
  async getNextItem(options?: {
    includedWordIds?: Set<string>;
    excludedWordIds?: Set<string>;
    allowSpelling?: boolean;
    allowEarlyShortTermReview?: boolean;
  }): Promise<LearningItem | null> {
    const now = this.deps.clock.now();
    const [allCards, settings] = await Promise.all([
      this.deps.cards.getAll(),
      this.deps.settings.get(),
    ]);
    const allowSpelling = (options?.allowSpelling ?? false) && settings.spellingEnabled;
    const excludedWordIds = options?.excludedWordIds;
    const includedWordIds = options?.includedWordIds;
    const selection = this.selectCards(allCards, now, excludedWordIds, includedWordIds);

    if (selection.dueCard) {
      return this.wrapQuestion(await this.makeQuestionForCard(selection.dueCard, allowSpelling));
    }

    // 5. 无到期复习：候选新词（受每日上限约束）
    const dailyLimit = settings.dailyNewWordLimit;
    if (selection.todayNewWordCount >= dailyLimit) {
      if (options?.allowEarlyShortTermReview) {
        if (selection.earlyShortTerm) {
          return this.wrapQuestion(
            await this.makeQuestionForCard(selection.earlyShortTerm, allowSpelling),
          );
        }
      }
      return null;
    }

    const candidate = await this.pickCandidateNewWord(
      selection.existingWordIds,
      settings.selectedDeckId,
      settings.selfRatedLevel,
      excludedWordIds,
      includedWordIds,
    );
    if (candidate) {
      return { kind: 'new-word-presentation', presentation: { word: candidate } };
    }

    return null;
  }

  /** 将 Question 包装为对应的 LearningItem。 */
  private wrapQuestion(question: Question): LearningItem {
    if (question.type === 'spelling') {
      return { kind: 'spelling-question', question: question as SpellingQuestion };
    }
    return { kind: 'question', question: question as MultipleChoiceQuestion };
  }

  /**
   * “知道了”：接受候选新词，创建短期学习词学习卡，计入每日新词上限。
   *
   * Issue #19 AC2：多标签并发接受同一候选新词时结果幂等。先查询避免常见重复写入；
   * 若两标签在查询与保存之间竞态，持久化层唯一索引会拒绝第二次写入，
   * 此处捕获 `CardUniquenessError` 并视为“已存在”，保证最终只有一张学习卡。
   */
  async acceptNewWord(wordId: string): Promise<void> {
    await this.createCardIfAbsent(wordId, (deckId, now) => ({
      id: crypto.randomUUID(),
      wordId,
      deckId,
      stage: 'short-term',
      origin: 'accepted-new',
      createdAt: now,
      updatedAt: now,
      nextReviewAt: now + SHORT_TERM_DELAY_MS,
      shortTermStep: 0,
    }));
  }

  /**
   * “我认识，换一个”：创建自报认识词，安排一至两天后的验证题。
   * 不占用每日新词上限。已存在学习卡时不重复创建（Issue #19 AC2 幂等）。
   */
  async selfReportKnown(wordId: string): Promise<void> {
    const delay =
      SELF_REPORTED_MIN_DELAY_MS +
      this.random() * (SELF_REPORTED_MAX_DELAY_MS - SELF_REPORTED_MIN_DELAY_MS);
    await this.createCardIfAbsent(wordId, (deckId, now) => ({
      id: crypto.randomUUID(),
      wordId,
      deckId,
      stage: 'self-reported-known',
      origin: 'self-reported',
      createdAt: now,
      updatedAt: now,
      nextReviewAt: now + delay,
    }));
  }

  /**
   * 幂等地为新词创建学习卡（Issue #19 AC2）。
   *
   * 流程：
   * 1. 先查 `getByWordId`：已存在则直接返回，避免常见重复写入；
   * 2. 尝试 `save`：若两调用方在查询与保存之间竞态，持久化层唯一索引拒绝重复创建，
   *    抛出 `CardUniquenessError`；此处捕获并视为“已存在”，保证幂等。
   */
  private async createCardIfAbsent(
    wordId: string,
    buildCard: (deckId: string, now: number) => CardRecord,
  ): Promise<void> {
    const existing = await this.deps.cards.getByWordId(wordId);
    if (existing) return;

    const now = this.deps.clock.now();
    const { selectedDeckId } = await this.deps.settings.get();
    const deckId = await this.getSelectedDeckId(selectedDeckId);
    const card = buildCard(deckId, now);
    try {
      await this.deps.cards.save(card);
    } catch (error) {
      if (error instanceof CardUniquenessError) {
        // 并发接受同一候选新词：另一调用方先写入成功，本次视为幂等成功。
        return;
      }
      throw error;
    }
  }

  /**
   * 提交选择题答案并持久化结果（Issue #7 验收标准 3、4、5）。
   *
   * - 判定正误并写入复习日志（含自动评分）；
   * - 短期学习词答对 → 进入下一个可用题型或长期复习；答错 → 10 分钟后重测；
   * - 自报认识词验证题答对 → 进入长期复习；答错 → 短期学习词（10 分钟后重测）；
   * - 长期复习词 → 通过调度器更新状态与下次时间；
   * - 返回带可展开学习信息和评分的判定结果。
   *
   * Issue #19 AC4：同一题目在途调用去重。重复按钮、重复键盘事件或并发消息
   * 触发同一 `question.id` 的并发提交时，共享同一次持久化结果，不会写入多条复习日志。
   */
  async submitAnswer(submission: AnswerSubmission): Promise<SubmissionResult> {
    return this.dedupeSubmission(submission.question.id, () => {
      const { question } = submission;
      const isCorrect = submission.selectedIndex === question.correctIndex;
      const correctAnswer = question.options[question.correctIndex]!;
      const selectedAnswer = question.options[submission.selectedIndex]!;

      return this.processSubmission({
        question,
        isCorrect,
        selectedAnswer,
        correctAnswer,
        responseTimeMs: submission.responseTimeMs,
        answerChanges: submission.answerChanges ?? 0,
        source: submission.source,
        correctIndex: question.correctIndex,
      });
    });
  }

  /**
   * 提交拼写题答案并持久化结果（Issue #8 验收标准 3）。
   *
   * 判定逻辑：忽略大小写和首尾空格后与目标 lemma 比较。
   *
   * Issue #19 AC4：同一题目在途调用去重（同 `submitAnswer`）。
   */
  async submitSpellingAnswer(submission: SpellingSubmission): Promise<SubmissionResult> {
    return this.dedupeSubmission(submission.question.id, () => {
      const { question } = submission;
      const normalized = submission.spelledAnswer.trim().toLowerCase();
      const correct = question.correctAnswer.trim().toLowerCase();
      const isCorrect = normalized === correct;

      return this.processSubmission({
        question,
        isCorrect,
        selectedAnswer: submission.spelledAnswer,
        correctAnswer: question.correctAnswer,
        responseTimeMs: submission.responseTimeMs,
        answerChanges: submission.answerChanges ?? 0,
        source: submission.source,
      });
    });
  }

  /**
   * 提交判定的通用逻辑：写入复习日志、更新学习卡、调度下次复习。
   * 选择题和拼写题共用此方法（Issue #8）。
   *
   * 学习卡更新与复习日志写入通过 `saveSubmission` 在同一持久化事务内提交，
   * 事务还会按稳定日志 ID 查重；失败回滚后调度状态与历史始终一致。
   */
  private async processSubmission(input: {
    question: Question;
    isCorrect: boolean;
    selectedAnswer: string;
    correctAnswer: string;
    responseTimeMs: number;
    answerChanges: number;
    source: AnswerSubmission['source'];
    correctIndex?: number;
  }): Promise<SubmissionResult> {
    const { question, isCorrect, selectedAnswer, correctAnswer } = input;
    const { cards, logs, clock } = this.deps;

    // 已提交的重试优先返回持久化结果；当前题组缺失或内容升级不应阻止反馈恢复。
    const committedLog = await logs.getById(submissionLogId(question.id));
    if (committedLog) {
      this.assertSubmissionLogIdentity(committedLog, question);
      const currentCard = await cards.getById(committedLog.cardId);
      return this.buildSubmissionResult(
        question,
        committedLog,
        input.correctIndex,
        currentCard?.nextReviewAt,
      );
    }

    const now = clock.now();

    const card = await cards.getById(question.cardId);
    if (!card) {
      throw new ContentUnavailableError(question.wordId, `学习卡已失效：${question.cardId}`);
    }
    const recentLogs = await logs.getByCardId(card.id);
    const rating = this.autoRate({
      isCorrect,
      responseTimeMs: input.responseTimeMs,
      answerChanges: input.answerChanges,
      recentLogs,
      stage: card.stage,
    });

    const reviewLog: ReviewLogRecord = {
      id: submissionLogId(question.id),
      cardId: question.cardId,
      wordId: question.wordId,
      questionType: question.type,
      selectedAnswer,
      correctAnswer,
      isCorrect,
      responseTimeMs: input.responseTimeMs,
      reviewedAt: now,
      stageAtSubmission: card.stage,
      source: input.source,
      rating,
      answerChanges: input.answerChanges,
    };

    // 记录评分前的调度器状态，供用户纠正评分时回滚重放（Issue #7 验收标准 5）
    reviewLog.previousSchedulerState = card.schedulerState;
    if (card.stage === 'self-reported-known') {
      // 验证题流转（CONTEXT.md：答对进入长期复习，答错进入普通学习流程）
      if (isCorrect) {
        const { state, nextReviewAt: due } = this.scheduler.init(rating, now);
        card.stage = 'long-term';
        card.schedulerState = state;
        card.nextReviewAt = due;
      } else {
        card.stage = 'short-term';
        card.shortTermStep = 0;
        card.nextReviewAt = now + SHORT_TERM_DELAY_MS;
      }
    } else if (card.stage === 'short-term') {
      // 短期学习只安排有固定题组的题型；答错后停留在当前步骤。
      const currentStep = card.shortTermStep ?? 0;
      if (isCorrect) {
        if (question.type === 'spelling') {
          // 连续学习中的拼写是额外练习，之后仍完成当前的选择题。
          card.shortTermStep = currentStep;
          card.nextReviewAt = now + SHORT_TERM_DELAY_MS;
        } else {
          const plan = await this.getRequiredQuestionPlan(card);
          const nextStep = nextShortTermStep(currentStep, plan);
          if (nextStep !== undefined) {
            card.shortTermStep = nextStep;
            card.nextReviewAt = now + SHORT_TERM_DELAY_MS;
          } else {
            const { state, nextReviewAt: due } = this.scheduler.init(rating, now);
            card.stage = 'long-term';
            card.shortTermStep = undefined;
            card.schedulerState = state;
            card.nextReviewAt = due;
          }
        }
      } else {
        card.shortTermStep = currentStep;
        card.nextReviewAt = now + SHORT_TERM_DELAY_MS;
      }
    } else if (card.stage === 'long-term') {
      // 长期复习词：通过调度器更新状态与下次时间（Issue #7 验收标准 4）
      const currentState = card.schedulerState;
      if (currentState) {
        const { state, nextReviewAt: due } = this.scheduler.schedule(currentState, rating, now);
        card.schedulerState = state;
        card.nextReviewAt = due;
      }
      // 近期答错以当前提交结束后的最近三条日志为准；一次答对不会抹掉仍在窗口内的错误。
      card.lastWrongAt = [...recentLogs, reviewLog]
        .sort((a, b) => b.reviewedAt - a.reviewedAt)
        .slice(0, RECENT_REVIEW_COUNT)
        .find((log) => !log.isCorrect)?.reviewedAt;
    }
    card.updatedAt = now;
    // 仓储事务在写入前按稳定日志 ID 最终查重，覆盖跨 Service Worker 的响应丢失重试。
    const saved = await cards.saveSubmission(card, reviewLog);
    return this.buildSubmissionResult(
      question,
      saved.log,
      input.correctIndex,
      saved.card.nextReviewAt,
    );
  }

  /** 使用已持久化日志重建反馈；当前题组不再参与重复提交判定。 */
  private buildSubmissionResult(
    question: Question,
    log: ReviewLogRecord,
    correctIndex: number | undefined,
    nextReviewAt: number | undefined,
  ): SubmissionResult {
    return {
      isCorrect: log.isCorrect,
      correctIndex,
      correctAnswer: log.correctAnswer,
      cardId: log.cardId,
      reviewLogId: log.id,
      submittedAnswer: log.selectedAnswer,
      explanation: question.explanation,
      rating: log.rating,
      nextReviewAt,
    };
  }

  /** 稳定日志 ID 命中后仍核对题目身份，禁止跨卡、跨词或跨题型复用。 */
  private assertSubmissionLogIdentity(log: ReviewLogRecord, question: Question): void {
    const mismatchedField =
      log.cardId !== question.cardId
        ? 'cardId'
        : log.wordId !== question.wordId
          ? 'wordId'
          : log.questionType !== question.type
            ? 'questionType'
            : null;
    if (mismatchedField !== null) {
      throw new SubmissionLogConflictError(log.id, mismatchedField);
    }
  }

  /**
   * 用户在反馈阶段纠正评分（Issue #7 验收标准 5）。
   *
   * - `guessed`（其实是蒙的）：将评分降低至 again（如果是答对的话）；
   * - `too-easy`（这个太简单）：将评分提升至 easy。
   * - `too-hard`（太难了）：将评分降低至 hard。
   *
   * 纠正会回滚到评分前的调度器状态，再用纠正后的评分重新调度，
   * 避免重复推进调度器状态。并更新复习日志的评分与纠正标记。
   *
   * Issue #19 AC3：学习卡调度更新与复习日志标记更新通过 `saveCardAndLog` 原子提交。
   * Issue #19 AC4：同一复习日志的并发纠正通过在途缓存去重，不会重复推进调度。
   */
  async correctRating(reviewLogId: string, correction: UserCorrection): Promise<CorrectionResult> {
    return this.dedupeCorrection(reviewLogId, async () => {
      const { cards, logs, clock } = this.deps;
      const now = clock.now();

      const log = await logs.getById(reviewLogId);
      if (!log) {
        throw new Error(`复习日志不存在：${reviewLogId}`);
      }
      if (!log.isCorrect) {
        throw new Error('答错记录不能进行评分纠正');
      }
      if (log.userCorrection !== undefined) {
        throw new Error('评分已经纠正');
      }
      const cardLogs = await logs.getByCardId(log.cardId);
      if (cardLogs.some((entry) => entry.id !== log.id && entry.reviewedAt > log.reviewedAt)) {
        throw new Error('这道题之后已有新的答题记录，无法纠正评分');
      }

      const correctedRating = this.applyCorrection(correction);

      log.rating = correctedRating;
      log.userCorrection = correction;

      const card = await cards.getById(log.cardId);
      if (!card) {
        throw new ContentUnavailableError(log.wordId, `学习卡已失效：${log.cardId}`);
      }
      let nextReviewAt: number | undefined;

      if (
        log.stageAtSubmission === 'short-term' &&
        (correction === 'too-hard' || (correction === 'guessed' && card.stage === 'short-term'))
      ) {
        const plan = await this.getRequiredQuestionPlan(card);
        const submittedStep =
          card.stage === 'short-term'
            ? (card.shortTermStep ?? 0)
            : log.questionType === 'context-choice'
              ? 2
              : log.questionType === 'zh-to-en'
                ? 1
                : 0;
        card.stage = 'short-term';
        card.shortTermStep = previousShortTermStep(submittedStep, plan);
        card.schedulerState = undefined;
        card.nextReviewAt = log.reviewedAt + SHORT_TERM_DELAY_MS;
        card.updatedAt = now;
        nextReviewAt = card.nextReviewAt;
        await cards.saveCardAndLog(card, log);
      } else if (card.stage === 'long-term') {
        // 回滚-重放：用评分前的调度器状态 + 纠正后评分重新调度（Issue #7 验收标准 5）
        const previousState = log.previousSchedulerState;
        if (previousState) {
          // 评分前已是长期复习词：从评分前状态重新 schedule
          const { state, nextReviewAt: due } = this.scheduler.schedule(
            previousState,
            correctedRating,
            log.reviewedAt,
          );
          card.schedulerState = state;
          card.nextReviewAt = due;
          nextReviewAt = due;
        } else {
          // 评分前尚未进入长期复习（本次评分使其首次进入）：用纠正后评分重新 init
          const { state, nextReviewAt: due } = this.scheduler.init(correctedRating, log.reviewedAt);
          card.schedulerState = state;
          card.nextReviewAt = due;
          nextReviewAt = due;
        }
        card.updatedAt = now;
        // Issue #19 AC3：学习卡调度更新与复习日志标记更新在同一事务内提交。
        await cards.saveCardAndLog(card, log);
      } else if (card.stage === 'short-term') {
        // 拼写是额外练习；纠正后立即开放当前选择题。
        // 其他题型太简单时跳过下一个可用题型，没有后续题型则进入长期复习。
        const plan = await this.getRequiredQuestionPlan(card);
        const nextStep =
          log.questionType === 'spelling'
            ? (card.shortTermStep ?? 0)
            : nextShortTermStep(card.shortTermStep ?? 0, plan);
        if (nextStep !== undefined) {
          card.shortTermStep = nextStep;
          card.nextReviewAt =
            log.reviewedAt + (log.questionType === 'spelling' ? 0 : SHORT_TERM_DELAY_MS);
        } else {
          const { state, nextReviewAt: due } = this.scheduler.init(correctedRating, log.reviewedAt);
          card.stage = 'long-term';
          card.shortTermStep = undefined;
          card.schedulerState = state;
          card.nextReviewAt = due;
        }
        card.updatedAt = now;
        nextReviewAt = card.nextReviewAt;
        await cards.saveCardAndLog(card, log);
      } else {
        // 其他阶段：纠正只更新复习日志的评分与标记，不推进调度。
        await logs.save(log);
      }

      return {
        cardId: log.cardId,
        reviewLogId: log.id,
        rating: correctedRating,
        nextReviewAt,
      };
    });
  }

  // ─── Issue #19 AC4：在途调用去重 ───────────────────────────────

  /** 同一题目在途提交的 Promise 缓存；完成或失败后移除。 */
  private readonly inFlightSubmissions = new Map<string, Promise<SubmissionResult>>();
  /** 已完成提交的短幂等窗口：重复消息在第一条完成后到达时仍返回同一结果。 */
  private readonly recentSubmissions = new Map<
    string,
    { result: SubmissionResult; expiresAt: number }
  >();
  /** 同一复习日志在途纠正的 Promise 缓存；完成或失败后移除。 */
  private readonly inFlightCorrections = new Map<string, Promise<CorrectionResult>>();

  /**
   * 同一题目的并发提交共享同一次持久化结果（Issue #19 AC4）。
   * 重复按钮、重复键盘事件或并发消息触发同一 `questionId` 的提交时，
   * 第二个及后续调用方等待第一个调用方完成并返回同一结果，不会写入多条复习日志。
   */
  private dedupeSubmission(
    questionId: string,
    run: () => Promise<SubmissionResult>,
  ): Promise<SubmissionResult> {
    const now = this.deps.clock.now();
    const cached = this.recentSubmissions.get(questionId);
    if (cached) {
      if (cached.expiresAt > now) return Promise.resolve(cached.result);
      this.recentSubmissions.delete(questionId);
    }
    const existing = this.inFlightSubmissions.get(questionId);
    if (existing) return existing;
    const promise = run()
      .then((result) => {
        this.recentSubmissions.set(questionId, {
          result,
          expiresAt: this.deps.clock.now() + SUBMISSION_IDEMPOTENCY_MS,
        });
        this.pruneRecentSubmissions();
        return result;
      })
      .finally(() => {
        this.inFlightSubmissions.delete(questionId);
      });
    this.inFlightSubmissions.set(questionId, promise);
    return promise;
  }

  private pruneRecentSubmissions(): void {
    const now = this.deps.clock.now();
    for (const [questionId, entry] of this.recentSubmissions) {
      if (entry.expiresAt <= now) this.recentSubmissions.delete(questionId);
    }
  }

  /** 同一复习日志的并发纠正共享同一次结果（Issue #19 AC4）。 */
  private dedupeCorrection(
    reviewLogId: string,
    run: () => Promise<CorrectionResult>,
  ): Promise<CorrectionResult> {
    const existing = this.inFlightCorrections.get(reviewLogId);
    if (existing) return existing;
    const promise = run().finally(() => {
      this.inFlightCorrections.delete(reviewLogId);
    });
    this.inFlightCorrections.set(reviewLogId, promise);
    return promise;
  }

  // ─── 内部辅助 ───────────────────────────────────────────────

  /**
   * 自动评分（Issue #7 验收标准 5）。
   *
   * 评分规则：
   * - 答错 → again；
   * - 答对 + 答案切换次数 > 2 → hard（犹豫）；
   * - 答对 + 用时 > 10s → hard（费力）；
   * - 答对 + 最近有答错记录 → hard（不稳定）；
   * - 答对 + 快速 + 无切换 + 无近期答错 → good；
   * - 长期复习答对 + 用时 < 2s + 无切换 + 无近期答错 + 历史 ≥ 1 → easy。
   */
  private autoRate(input: {
    isCorrect: boolean;
    responseTimeMs: number;
    answerChanges: number;
    recentLogs: ReviewLogRecord[];
    stage: CardRecord['stage'];
  }): ReviewRating {
    if (!input.isCorrect) return 'again';

    const hasRecentWrong = [...input.recentLogs]
      .sort((a, b) => b.reviewedAt - a.reviewedAt)
      .slice(0, RECENT_REVIEW_COUNT)
      .some((log) => !log.isCorrect);
    const fast = input.responseTimeMs < 2_000;
    const slow = input.responseTimeMs > SLOW_RESPONSE_MS;
    const manyChanges = input.answerChanges >= MANY_ANSWER_CHANGES;
    // 短期连续练习只相隔几分钟，不因为这些记录把首次长期调度自动升为 Easy。
    const hasHistory = input.stage === 'long-term' && input.recentLogs.length > 0;

    if (manyChanges || slow || hasRecentWrong) return 'hard';
    if (fast && !manyChanges && !hasRecentWrong && hasHistory) return 'easy';
    return 'good';
  }

  /** 应用用户纠正（Issue #7 验收标准 5）。 */
  private applyCorrection(correction: UserCorrection): ReviewRating {
    if (correction === 'guessed') {
      // 蒙对的：降低到 again（重新学习）
      return 'again';
    }
    if (correction === 'too-hard') {
      return 'hard';
    }
    // too-easy：提升到 easy
    return 'easy';
  }

  private async getRequiredQuestionPlan(card: CardRecord): Promise<WordQuestionPlan> {
    const plan = await this.deps.words.getQuestionPlan(card.wordId);
    if (!plan) throw new ContentUnavailableError(card.wordId, `固定题组缺失：${card.wordId}`);
    return plan;
  }

  /** 扫描学习卡，同时选出到期复习卡、主动巩固卡并统计新词。 */
  private selectCards(
    cards: CardRecord[],
    now: number,
    excludedWordIds?: Set<string>,
    includedWordIds?: Set<string>,
  ): CardSelection {
    let dueCard: CardRecord | undefined;
    let duePriority = 5;
    let dueReviewAt = Number.POSITIVE_INFINITY;
    let earlyShortTerm: CardRecord | undefined;
    let todayNewWordCount = 0;
    const existingWordIds = new Set<string>();

    for (const card of cards) {
      existingWordIds.add(card.wordId);
      if (card.origin === 'accepted-new' && isSameLocalDay(card.createdAt, now)) {
        todayNewWordCount += 1;
      }
      if (excludedWordIds?.has(card.wordId)) continue;
      if (includedWordIds !== undefined && !includedWordIds.has(card.wordId)) continue;

      const nextReviewAt = card.nextReviewAt;
      if (nextReviewAt !== undefined && nextReviewAt <= now) {
        let priority: number | undefined;
        if (card.stage === 'long-term') {
          priority = card.lastWrongAt !== undefined ? 1 : 2;
        } else if (card.stage === 'self-reported-known') {
          priority = 3;
        } else if (card.stage === 'short-term') {
          priority = 4;
        }
        if (
          priority !== undefined &&
          (priority < duePriority || (priority === duePriority && nextReviewAt < dueReviewAt))
        ) {
          dueCard = card;
          duePriority = priority;
          dueReviewAt = nextReviewAt;
        }
      }

      if (
        card.stage === 'short-term' &&
        nextReviewAt !== undefined &&
        nextReviewAt > now &&
        (earlyShortTerm === undefined || card.createdAt < earlyShortTerm.createdAt)
      ) {
        earlyShortTerm = card;
      }
    }

    return { dueCard, earlyShortTerm, todayNewWordCount, existingWordIds };
  }

  /**
   * 为已有学习卡生成题目。
   *
   * 只读取当前内容包中的固定题组。连续学习模式下，短期学习词可额外练习一次拼写，
   * 长期复习词可将拼写题与选择题交替安排。
   */
  private async makeQuestionForCard(
    card: CardRecord,
    allowSpelling: boolean = false,
  ): Promise<Question> {
    const [targetWord, wordPlan] = await Promise.all([
      this.deps.words.getWord(card.wordId),
      this.getRequiredQuestionPlan(card),
    ]);
    if (!targetWord) {
      throw new ContentUnavailableError(card.wordId, `学习卡引用的词条不存在：${card.wordId}`);
    }
    const selected = selectSensePlan(card, wordPlan);
    const shortTermStep = card.stage === 'short-term' ? (card.shortTermStep ?? 0) : 0;
    const cardLogs =
      (card.stage === 'short-term' || card.stage === 'long-term') &&
      allowSpelling &&
      selected.plan.spelling
        ? await this.deps.logs.getByCardId(card.id)
        : [];
    const hasShortTermSpelling =
      card.stage === 'short-term' &&
      cardLogs.some(
        (log) => log.stageAtSubmission === 'short-term' && log.questionType === 'spelling',
      );
    const lastLog = [...cardLogs].sort((a, b) => b.reviewedAt - a.reviewedAt)[0];
    const spellingAvailable =
      allowSpelling &&
      (card.stage === 'short-term' ? !hasShortTermSpelling : lastLog?.questionType !== 'spelling');
    return this.makePlannedQuestion(
      card,
      targetWord,
      selected.plan,
      spellingAvailable,
      shortTermStep,
      selected.senseIndex,
    );
  }

  /** 只读取已检查的固定题组，并按题型顺序回退。 */
  private async makePlannedQuestion(
    card: CardRecord,
    targetWord: WordRecord,
    plan: SenseQuestionPlan,
    allowSpelling: boolean,
    shortTermStep: number,
    senseIndex: number,
  ): Promise<Question> {
    const desired = chooseQuestionType(card.stage, card.schedulerState?.reps, shortTermStep);
    const shortTermSpelling =
      card.stage === 'short-term' &&
      (shortTermStep === 2 || (shortTermStep === 1 && !plan.contextChoice));
    const longTermSpelling = card.stage === 'long-term';
    if (allowSpelling && plan.spelling && (shortTermSpelling || longTermSpelling)) {
      return generatePlannedSpelling(targetWord, plan, card.id, senseIndex);
    }

    const referencedIds = new Set<string>();
    for (const id of plan.enToZh.distractors) referencedIds.add(id);
    for (const id of plan.zhToEn?.distractors ?? []) referencedIds.add(id);
    for (const item of plan.contextChoice?.distractors ?? []) referencedIds.add(item.wordId);
    const referenced = await this.deps.words.getWordsByIds([...referencedIds]);
    const wordsById = new Map(referenced.map((word) => [word.id, word]));
    wordsById.set(targetWord.id, targetWord);

    const tryContext = () =>
      plan.contextChoice
        ? generatePlannedContextChoice(
            targetWord,
            plan,
            wordsById,
            card.id,
            this.random,
            senseIndex,
          )
        : null;
    const tryZhToEn = () =>
      plan.zhToEn
        ? generatePlannedZhToEn(targetWord, plan, wordsById, card.id, this.random, senseIndex)
        : null;
    const tryEnToZh = () =>
      generatePlannedEnToZh(targetWord, plan, wordsById, card.id, this.random, senseIndex);

    if (desired === 'context-choice') {
      return tryContext() ?? tryZhToEn() ?? tryEnToZh();
    }
    if (desired === 'zh-to-en') {
      return tryZhToEn() ?? tryEnToZh();
    }
    return tryEnToZh();
  }

  /**
   * 选取候选新词（Issue #25：词库+水平感知）。
   *
   * 策略：
   * 1. 从当前词库获取候选单词
   * 2. 排除已有学习卡的单词 + 排除项
   * 3. 优先从当前水平区间内选取
   * 4. 区间内无候选时，逐级扩展到相邻难度
   * 5. 最低保证：从所有剩余合格词中随机选
   */
  private async pickCandidateNewWord(
    existingWordIds: ReadonlySet<string>,
    selectedDeckId: string,
    selfRatedLevel: SelfRatedLevel,
    excludedWordIds?: Set<string>,
    includedWordIds?: Set<string>,
  ): Promise<WordRecord | null> {
    const deckId = await this.getSelectedDeckId(selectedDeckId);
    const allExcluded = new Set([...existingWordIds, ...(excludedWordIds ?? [])]);
    const deck = await this.deps.words.getDeck(deckId);
    if (includedWordIds !== undefined) {
      if (deck === null) return null;
      const deckWordIds = new Set(deck.wordIds);
      const includedWords = await this.deps.words.getWordsByIds([...includedWordIds]);
      const eligible = includedWords.filter(
        (word) => deckWordIds.has(word.id) && !allExcluded.has(word.id),
      );
      if (eligible.length === 0) return null;
      const preferred = this.getPreferredDifficulty(selfRatedLevel);
      const preferredEligible = eligible.filter((word) =>
        preferred.includes(deck.wordDifficulties?.[word.id] ?? word.difficulty),
      );
      const pool = preferredEligible.length > 0 ? preferredEligible : eligible;
      return pool[Math.floor(this.random() * pool.length)]!;
    }

    // 逐级扩展的难度区间
    const preferred = this.getPreferredDifficulty(selfRatedLevel);
    const difficultyZones = this.buildDifficultyZones(preferred);

    for (const zone of difficultyZones) {
      const candidates = await this.deps.words.sampleDeckWords({
        deckId,
        count: 50,
        preferredDifficulty: zone,
        excludeWordIds: [...allExcluded],
      });

      // 排除已有学习卡的词（双重保险）
      const valid = candidates.filter((w) => !allExcluded.has(w.id));
      if (valid.length > 0) {
        // 在优先级区间内随机选一个
        return valid[Math.floor(this.random() * valid.length)]!;
      }
    }

    return null;
  }

  /**
   * 构建逐级扩展的难度区间（Issue #25 review 修正）。
   * - beginner: [1,2] → [3] → [4]
   * - intermediate: [2,3] → [1] → [4]
   * - advanced: [3,4] → [2] → [1]
   */
  private buildDifficultyZones(preferred: number[]): number[][] {
    const all: number[] = [1, 2, 3, 4];
    const zones: number[][] = [preferred];

    const remaining = all.filter((d) => !preferred.includes(d));
    for (const d of remaining) {
      zones.push([d]);
    }

    return zones;
  }
}

/** 判断两个时间戳是否属于同一个本地自然日。 */
function isSameLocalDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}
