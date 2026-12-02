/**
 * 刷刷升级共享领域类型。术语遵循 CONTEXT.md。
 */

/** 网站兼容等级（CONTEXT.md：完整适配 / 通用视频模式 / 基础网页模式 / 不支持）。_Avoid_: official */
export type SiteMode = 'full-adaptation' | 'generic-video' | 'basic-web' | 'unsupported';

/** 遮罩覆盖方式 */
export type OverlayMode = 'video-region' | 'full-page';

/** 学习模式 */
export type LearningMode = 'single' | 'continuous';

/** 全局冷却状态：只持久化这两个字段（见规格 Implementation Decisions）。 */
export interface CooldownState {
  /** 下次允许触发的时间戳（ms）。 */
  nextAllowedAt: number;
  /** 连续跳过次数。正常完成题目后清零。 */
  consecutiveSkipCount: number;
}

/** 站点设置 */
export interface SiteSettings {
  enabled: boolean;
  mode: SiteMode;
  /** 首次触发是否仍待处理。 */
  firstQuestionPending: boolean;
  /**
   * 跳过引导后的有限启用提示拒绝次数（Issue #9 AC2）。
   * 达到 MAX_PROMPT_DECLINES（2）后不再主动提示。undefined 视为 0。
   */
  promptDeclineCount?: number;
  /**
   * 基础网页模式下的页面加载触发开关（Issue #10 AC2）。
   * 仅 mode === 'basic-web' 时有意义；缺省视为 true。
   */
  pageLoadTrigger?: boolean;
  /**
   * 基础网页模式下的明显滚动触发开关（Issue #10 AC2）。
   * 仅 mode === 'basic-web' 时有意义；缺省视为 true。
   */
  scrollTrigger?: boolean;
}

/** 用户自评学习水平（执行计划书第四节）。 */
export type SelfRatedLevel = 'beginner' | 'intermediate' | 'advanced';

/**
 * 应用设置（Issue #10 扩展为完整设置模型）。
 * 默认值只有一个来源：src/settings/defaults.ts。
 */
export interface AppSettings {
  /** 默认全局冷却分钟数（CONTEXT.md：全局冷却）。 */
  defaultCooldownMinutes: number;
  /** 连续跳过降频冷却分钟数，例如 [5, 15, 60]。 */
  consecutiveSkipCooldowns: number[];
  /** 是否启用连续跳过自动降频。 */
  consecutiveSkipSlowdownEnabled: boolean;
  /** 每日新词上限：一个本地自然日内通过“知道了”接受的新词数量上限（CONTEXT.md）。 */
  dailyNewWordLimit: number;
  /** 当前词库 ID（执行计划书：学习设置）。 */
  selectedDeckId: string;
  /** 自评学习水平（执行计划书：学习设置）。 */
  selfRatedLevel: SelfRatedLevel;
  /** 拼写题开关：仅连续学习模式出现拼写题（执行计划书：学习设置）。 */
  spellingEnabled: boolean;
  /** 朗读音色名称；默认 Microsoft Zira，匹配不到时回退到其他本地英语语音。 */
  speechVoiceName: string;
  /** 长视频定时学习开关（CONTEXT.md：长视频定时学习）。 */
  longVideoTimedLearningEnabled: boolean;
  /** 长视频定时学习间隔（分钟）。 */
  longVideoIntervalMinutes: number;
}

/** 视频播放快照：用于在交互后恢复正确播放状态。 */
export interface PlaybackSnapshot {
  wasPlaying: boolean;
  currentTime: number;
  playbackRate: number;
}

/** 视频变化事件：由站点适配器发出。 */
export interface VideoChangeEvent {
  /** 视频身份标识；变化才视为新视频。 */
  identity: string;
  video: HTMLVideoElement | null;
  overlayTarget: HTMLElement | DOMRect | null;
  overlayMode: OverlayMode;
}

/** 用户在单题交互中的结果。 */
export type InteractionOutcome = 'submitted' | 'skipped';

// ─── 本地词库与学习卡基础（Issue #5） ─────────────────────────────

/** 题型：英文选中文 / 中文选英文 / 例句语境题 / 拼写题。 */
export type QuestionType = 'en-to-zh' | 'zh-to-en' | 'context-choice' | 'spelling';

// ─── 复习调度与评分（Issue #7） ───────────────────────────────────

/**
 * FSRS 评分等级（封装 ts-fsrs 的 Rating 枚举，学习代码不直接依赖 ts-fsrs）。
 * - `again`：答错，重新学习；
 * - `hard`：答对但费力/蒙对；
 * - `good`：正常答对；
 * - `easy`：轻松答对。
 */
export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

/**
 * 用户在反馈阶段的纠正评分（Issue #1 规格：其实是蒙的 / 这个太简单）。
 * - `guessed`：用户声明其实是蒙对的，应降低评分；
 * - `too-easy`：用户声明太简单，应提高评分。
 * - `too-hard`：用户声明太难，应降低到 hard。
 */
export type UserCorrection = 'guessed' | 'too-easy' | 'too-hard';
export type LearningItemSource = 'natural' | 'manual' | 'continuous';

/**
 * 调度器状态：FSRS 内部记忆状态的领域投影（Issue #7 验收标准 4）。
 *
 * 学习代码通过 `ReviewSchedulerPort` 操作此状态，不直接引用 ts-fsrs 类型。
 * 字段语义与 ts-fsrs 的 Card 对应，但作为领域数据持久化。
 */
export interface SchedulerState {
  /** 记忆稳定性（FSRS stability）。 */
  stability: number;
  /** 难度（FSRS difficulty，范围 1-10）。 */
  difficulty: number;
  /** 已复习次数。 */
  reps: number;
  /** 遗忘次数（答错导致重新学习的次数）。 */
  lapses: number;
  /** FSRS 状态：0=New 1=Learning 2=Review 3=Relearning。 */
  state: number;
  /** 计划间隔天数。 */
  scheduledDays: number;
  /** 学习阶段步数。 */
  learningSteps: number;
  /** 上次复习时间戳（ms），首次为 undefined。 */
  lastReviewAt?: number;
}

/**
 * 学习卡来源（Issue #6）。
 * - `accepted-new`：用户在候选新词展示中选择“知道了”接受的新词；
 * - `self-reported`：用户选择“我认识，换一个”创建的自报认识词。
 */
export type CardOrigin = 'accepted-new' | 'self-reported';

/** 学习卡阶段：新词 / 短期学习词 / 长期复习词 / 自报认识词（术语见 CONTEXT.md）。 */
export type CardStage = 'new' | 'short-term' | 'long-term' | 'self-reported-known';

/** 单词记录：词库中的一条可学习内容，不包含用户进度。 */
export interface SecondaryMeaning {
  /** 该义项的词性。 */
  partOfSpeech: string;
  /** 中文释义，只展示，不参与出题。 */
  meaningZh: string;
}

/** 按需提供的词条详情，不用作答题提示。 */
export interface SenseDetails {
  definitionEn?: string;
  definitionTranslationZh?: string;
  collocations?: { en: string; zh: string }[];
  usageTipZh?: string;
}

/** 可出题的主释义。例句、译文和句中词形均对应此义项。 */
export interface PrimarySense extends SenseDetails {
  partOfSpeech: string;
  meaningZh: string;
  exampleSentence: string;
  exampleTranslation: string;
  surfaceFormInExample: string;
}

export interface WordRecord extends SenseDetails {
  id: string;
  /** 词形（lemma）。 */
  word: string;
  lemma: string;
  phonetic?: string;
  /** 首个主释义的词性。正式词条仅一项。 */
  partOfSpeech: string[];
  /** 首个主释义的中文释义。正式词条仅一项。 */
  coreMeaningZh: string[];
  /** 第 2、3 个可出题的主释义。顺序与固定题组一致。 */
  additionalPrimarySenses?: PrimarySense[];
  /**
   * 其他常见义项（0–2 项），只用于详情展示。
   * 正式内置词条每项必须带词性，且不与主释义或彼此重复。
   */
  secondaryMeanings?: SecondaryMeaning[];
  exampleSentence?: string;
  exampleTranslation?: string;
  /**
   * 例句中目标词的表层词形（如 abandoned, benefits）。
   * 用于语境选择题，确保正确答案与空位一致。
   * 无例句时可为空。
   */
  surfaceFormInExample?: string;
  /** 通用难度（1-4），基于词频和考试标签。 */
  difficulty: number;
  /** 词频排名（越小越常用），用于候选新词的同档排序。 */
  frequencyRank: number;
  /** 数据来源标识，用于追溯。 */
  source: string;
  /** 许可证标识。 */
  license: string;
}

/** 语境题干扰项：在本句中的实际词形。 */
export interface ContextChoiceDistractor {
  wordId: string;
  surfaceForm: string;
}

/** 一组已检查的固定干扰项。 */
export interface CheckedDistractorSet<T> {
  distractors: [T, T, T];
  /** 绑定模板、可见题面、答案、选项和引用词条内容的 SHA-256。 */
  checkedContentHash: string;
}

/** 单个主释义的固定题组。 */
export interface SenseQuestionPlan {
  /** 英文选中文必填；干扰项保存单词 ID。 */
  enToZh: CheckedDistractorSet<string>;
  /** 中文选英文；无法消歧时为 null。 */
  zhToEn: CheckedDistractorSet<string> | null;
  /** 语境选择；无法保证唯一合理答案时为 null。 */
  contextChoice:
    | (CheckedDistractorSet<ContextChoiceDistractor> & {
        /** 中文语境提示。目标词对应的译文以空位代替。 */
        translationHint?: string;
      })
    | null;
  /** 拼写提示；无法消歧、词元过短或泄露全词时为 null。 */
  spelling: {
    prefixLength: number;
    checkedContentHash: string;
  } | null;
}

/** 单词的固定题组。首组用于短期学习，全部组参与长期复习。 */
export interface WordQuestionPlan extends SenseQuestionPlan {
  wordId: string;
  additionalSensePlans?: SenseQuestionPlan[];
}

/** 包内文件哈希。 */
export interface ContentFileHash {
  sha256: string;
  bytes: number;
}

/** 当前内置内容包的 manifest。 */
export interface DictionaryContentManifest {
  schemaVersion: 1;
  contentContractVersion: string;
  dictionaryVersion: string;
  generatedAt: string;
  datasetId: string;
  questionTemplateVersion: string;
  files: {
    words: ContentFileHash;
    decks: ContentFileHash;
    questions: ContentFileHash;
    sourceMetadata: ContentFileHash;
    license: ContentFileHash;
  };
  counts: {
    effectiveWords: number;
    decks: number;
    questionPlans: number;
  };
  source: {
    content: string;
    license: string;
  };
}

/** 词库记录：围绕某个学习目标整理的一组单词。 */
export interface DeckRecord {
  id: string;
  name: string;
  description?: string;
  source: string;
  license: string;
  wordIds: string[];
  /**
   * 词库内每个单词的难度 (wordId → 1-4)。
   * 由构建流水线基于该词在词库中的相对位置计算。
   * 与 WordRecord.difficulty（通用词频分）不同，此字段反映特定词库语境下的难度。
   */
  wordDifficulties?: Record<string, number>;
}

/** 学习卡：用户与一个单词之间唯一的学习关系。 */
export interface CardRecord {
  id: string;
  wordId: string;
  deckId: string;
  stage: CardStage;
  /** 用户创建该学习卡时的选择。 */
  origin: CardOrigin;
  createdAt: number;
  updatedAt: number;
  /**
   * 下次可测试/复习的时间戳（ms）。
   * - 短期学习词：接受后 now + 10 分钟（CONTEXT.md：最早十分钟后才可测试）；
   * - 自报认识词：创建后 1–2 天，验证题到期时间；
   * - 长期复习词：由 FSRS 调度（Issue #7）。undefined 表示暂不自动出题。
   */
  nextReviewAt?: number;
  /**
   * 短期学习词的题型轮换进度：0=英选中，1=中选英，2=语境。
   * 仅 stage === 'short-term' 时使用；未设置时从英选中开始。
   */
  shortTermStep?: number;
  /**
   * FSRS 调度器状态（Issue #7 验收标准 4）。
   * 仅在 stage === 'long-term' 时存在；由 ReviewSchedulerPort 管理，
   * 学习代码将其视为可持久化的不透明数据。
   */
  schedulerState?: SchedulerState;
  /**
   * 最近一次答错的时间戳（ms），用于优先级排序（Issue #7 验收标准 1）。
   * 仅投影最近三条复习日志；undefined 表示该窗口内没有答错。
   */
  lastWrongAt?: number;
}

/** 复习日志：一次完成题目的判定记录。 */
export interface ReviewLogRecord {
  id: string;
  cardId: string;
  wordId: string;
  questionType: QuestionType;
  selectedAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  responseTimeMs: number;
  reviewedAt: number;
  /** 提交判定前学习卡所处阶段。 */
  stageAtSubmission: CardStage;
  /** 当前题目为何被呈现。 */
  source: LearningItemSource;
  /** 自动评分或用户纠正后的最终评分（Issue #7 验收标准 5）。 */
  rating: ReviewRating;
  /** 用户纠正类型（Issue #7 验收标准 5）。未纠正时缺省。 */
  userCorrection?: UserCorrection;
  /** 提交前的选项切换次数（Issue #7 自动评分输入）。 */
  answerChanges?: number;
  /**
   * 本次评分前该学习卡的调度器状态（Issue #7 验收标准 5）。
   * 用于用户纠正评分时回滚到评分前状态并重新调度，避免重复推进。
   * undefined 表示本次评分前该卡尚未进入长期复习（init 而非 schedule）。
   */
  previousSchedulerState?: SchedulerState;
}

/** 题目解释：提交后展示给用户的单词详情。 */
export interface QuestionExplanation extends SenseDetails {
  word: string;
  phonetic?: string;
  partOfSpeech: string[];
  meanings: string[];
  /** 当前义项之外的其他主释义，只用于详情展示。 */
  additionalPrimarySenses?: PrimarySense[];
  /** 其他常见义项，只用于详情展示。 */
  secondaryMeanings?: SecondaryMeaning[];
  exampleSentence?: string;
  exampleTranslation?: string;
}

/** 英文选中文选择题。每题只有一个正确答案，四个选项互不重复。 */
export interface MultipleChoiceQuestion {
  id: string;
  type: QuestionType;
  cardId: string;
  wordId: string;
  prompt: string;
  /** 英选中在多义词中用于区分目标义项的例句。 */
  senseExample?: string;
  /** 语境题按需显示的中文提示，不包含目标译文。 */
  contextTranslationHint?: string;
  options: string[];
  correctIndex: number;
  explanation: QuestionExplanation;
}

/**
 * 拼写题：用户根据中文释义输入英文词形（Issue #8 验收标准 3）。
 * 仅用于连续学习模式；普通自然触发的单题模式不会出现拼写题。
 */
export interface SpellingQuestion {
  id: string;
  type: 'spelling';
  cardId: string;
  wordId: string;
  /** 题干：中文释义（用户据此拼写英文词）。 */
  prompt: string;
  /** 正确答案（英文词形）。 */
  correctAnswer: string;
  /** 固定拼写计划提供的消歧提示。 */
  hint: {
    partOfSpeech: string;
    exampleSentence: string;
    prefix: string;
    letterCount: number;
  };
  explanation: QuestionExplanation;
}

/** 统一题目类型：选择题或拼写题。 */
export type Question = MultipleChoiceQuestion | SpellingQuestion;

/** 新词展示：呈现候选新词的词形、释义和例句，不测试也不判分（CONTEXT.md：新词展示）。 */
export interface NewWordPresentation {
  word: WordRecord;
}

/**
 * 学习项目：一个自然触发点或连续学习一帧要呈现的内容。
 * - `new-word-presentation`：候选新词展示，不创建学习卡；
 * - `question`：针对已有学习卡的选择题（含验证题）；
 * - `spelling-question`：拼写题，仅连续学习模式（Issue #8 验收标准 3）。
 */
export type LearningItem =
  | { kind: 'new-word-presentation'; presentation: NewWordPresentation }
  | { kind: 'question'; question: MultipleChoiceQuestion }
  | { kind: 'spelling-question'; question: SpellingQuestion };

/** 提交选择题答案的内容。 */
export interface AnswerSubmission {
  question: MultipleChoiceQuestion;
  selectedIndex: number;
  responseTimeMs: number;
  /** 提交前的选项切换次数（Issue #7 自动评分输入，缺省 0）。 */
  answerChanges?: number;
  source: LearningItemSource;
}

/** 提交拼写题答案的内容（Issue #8 验收标准 3）。 */
export interface SpellingSubmission {
  question: SpellingQuestion;
  spelledAnswer: string;
  responseTimeMs: number;
  answerChanges?: number;
  source: LearningItemSource;
}

/** 答案保存后的判定结果，供轻量反馈展示词形和释义。 */
export interface SubmissionResult {
  isCorrect: boolean;
  /** 选择题的正确选项索引；拼写题缺省。 */
  correctIndex?: number;
  /** 正确答案文本（选择题为选项文本，拼写题为英文词形）。 */
  correctAnswer: string;
  cardId: string;
  reviewLogId: string;
  /** 用户本次选择或输入的原始答案，用于答错时对照。 */
  submittedAnswer?: string;
  /** 提交后展示给用户的单词详情（词形、词性、释义、例句等）。 */
  explanation: QuestionExplanation;
  /** 自动评分结果（Issue #7 验收标准 5）。 */
  rating?: ReviewRating;
  /** 更新后的下次复习时间戳（ms）。 */
  nextReviewAt?: number;
}

/**
 * 用户纠正评分的结果（Issue #7 验收标准 5）。
 * 纠正不是一次新的提交，因此不返回 correctIndex/explanation 等提交期字段。
 */
export interface CorrectionResult {
  cardId: string;
  reviewLogId: string;
  /** 纠正后的最终评分。 */
  rating: ReviewRating;
  /** 纠正后重新调度得到的下次复习时间戳（ms）。 */
  nextReviewAt?: number;
}

/**
 * 覆盖层发出的用户动作（Issue #6 / #7 / #8）。
 * 控制器据此调用 LearningService 并决定冷却结果。
 *
 * 普通提交：保存答案后关闭题卡、恢复视频并显示 Modal 反馈。
 * - `submit-answer`：提交选择题答案；
 * - `submit-spelling`：提交拼写题答案；
 * - `correct-rating`：调用学习服务纠正评分；当前轻量反馈不显示此入口。
 *
 * 连续学习动作（Issue #8 验收标准 1）：
 * - `submit-and-continue`：提交选择题并加载下一题，保留暂停状态；
 * - `submit-spelling-and-continue`：提交拼写题并加载下一题；
 * - `submit-and-end` / `submit-spelling-and-end`：提交当前题并关闭连续学习；
 * - `accept-new-word-and-continue`：接受新词并加载下一题；
 * - `self-report-and-continue`：自报认识并加载下一题。
 *
 * 终态动作（关闭遮罩、恢复视频、记录冷却）：
 * - `accept-new-word`：单题模式接受新词并结束；`self-report` 自报后换下一个词；
 * - `skip`：不提交当前题目并返回视频；
 * - `exit-learning`：结束连续学习，不提交当前题，不算跳过，应用默认冷却（Issue #8 验收标准 4）。
 * - `recover`：发生界面或提交错误时，明确返回视频（Issue #13）。
 */
export type OverlayAction =
  | { type: 'accept-new-word'; wordId: string }
  | { type: 'self-report'; wordId: string }
  | {
      type: 'submit-answer';
      question: MultipleChoiceQuestion;
      selectedIndex: number;
      responseTimeMs: number;
      answerChanges?: number;
    }
  | {
      type: 'submit-spelling';
      question: SpellingQuestion;
      spelledAnswer: string;
      responseTimeMs: number;
      answerChanges?: number;
    }
  | { type: 'correct-rating'; reviewLogId: string; correction: UserCorrection }
  | { type: 'skip' }
  | {
      type: 'submit-and-continue';
      question: MultipleChoiceQuestion;
      selectedIndex: number;
      responseTimeMs: number;
      answerChanges?: number;
    }
  | {
      type: 'submit-spelling-and-continue';
      question: SpellingQuestion;
      spelledAnswer: string;
      responseTimeMs: number;
      answerChanges?: number;
    }
  | {
      type: 'submit-and-end';
      question: MultipleChoiceQuestion;
      selectedIndex: number;
      responseTimeMs: number;
      answerChanges?: number;
    }
  | {
      type: 'submit-spelling-and-end';
      question: SpellingQuestion;
      spelledAnswer: string;
      responseTimeMs: number;
      answerChanges?: number;
    }
  | { type: 'accept-new-word-and-continue'; wordId: string }
  | { type: 'self-report-and-continue'; wordId: string }
  | { type: 'exit-learning' }
  | { type: 'recover' };

// ─── 本地学习统计（Issue #12） ───────────────────────────────────

/**
 * 学习会话日志：记录一次学习交互（从打开遮罩到关闭）的元数据。
 *
 * 用于统计跳过次数、连续学习会话数和连续题数——这些指标无法从复习日志
 * 或学习卡状态派生（跳过不产生复习日志）。
 *
 * 统计完全派生自源数据（复习日志 + 学习卡 + 会话日志），不存储聚合结果，
 * 因此评分纠正、日期切换、清除数据和导入数据不会造成重复或过期统计（AC3）。
 */
export interface SessionLogRecord {
  id: string;
  /** 会话开始时间戳（ms）。 */
  startedAt: number;
  /** 会话结束时间戳（ms）。 */
  endedAt: number;
  /** 学习模式：单题 / 连续。 */
  mode: LearningMode;
  /**
   * 会话结果：
   * - `submitted`：正常完成题目或接受新词后返回视频；
   * - `skipped`：未提交直接跳过；
   * - `exit`：连续学习模式中结束学习（不算跳过，Issue #8 验收标准 4）。
   */
  outcome: 'submitted' | 'skipped' | 'exit';
  /** 会话中提交的题目数（含连续模式多题）。 */
  questionsAnswered: number;
  /** 首个学习项目的来源。 */
  source: Exclude<LearningItemSource, 'continuous'>;
  /** 首题未记录结果；连续学习中首题未答即退出时保持缺省。 */
  initialOutcome?: 'submitted' | 'accepted-new' | 'self-reported' | 'skipped';
  /** 真正在连续学习状态中提交的题目数。 */
  continuousQuestionsAnswered: number;
}

export type BehaviorEventRecord =
  | {
      id: string;
      kind: 'site-enabled';
      occurredAt: number;
      hostname: string;
      enabled: boolean;
      baseline?: boolean;
    }
  | {
      id: string;
      kind: 'global-pause';
      occurredAt: number;
      action: 'started' | 'extended' | 'resumed';
      pausedUntil: number;
    };

/** 今日学习统计（AC1）。 */
export interface TodayStats {
  /** 完成题目数（今日复习日志数）。 */
  completedQuestions: number;
  /** 正确题数（今日复习日志中 isCorrect=true）。 */
  correctAnswers: number;
  /** 跳过次数（今日会话日志中 outcome='skipped'）。 */
  skipped: number;
  /** 复习词数（今日有复习日志、且学习卡在今日之前创建的不同单词数）。 */
  reviewedWords: number;
  /** 新词数（今日通过"知道了"接受的学习卡数）。 */
  newWords: number;
  /** 连续学习会话数（今日会话日志中 mode='continuous'）。 */
  continuousSessions: number;
  /** 连续题数（今日连续学习会话中提交的题目总数）。 */
  continuousQuestions: number;
  naturalCompletedQuestions: number;
  /** 没有已结束的自然触发项目时为 null，避免把“无样本”误报为 0%。 */
  naturalSkipRate: number | null;
  activePauseCount: number;
}

export interface ReviewPerformance {
  completed: number;
  correct: number;
  accuracy: number;
}

/** 按题型拆分的全期复习表现。 */
export interface QuestionTypePerformance extends ReviewPerformance {
  questionType: QuestionType;
}

/** 按单词聚合的历史错题摘要。 */
export interface WordErrorSummary {
  wordId: string;
  wrongCount: number;
  lastWrongAt?: number;
  lastWrongAnswer?: string;
}

export interface DailyMetricPoint {
  dayStart: number;
  naturalCompletedQuestions: number;
  naturalSkipRate: number | null;
  activePauseCount: number;
  continuousSessions: number;
  continuousQuestions: number;
  longTermReview: ReviewPerformance;
}

export interface DefaultSiteMetric {
  hostname: string;
  currentEnabled: boolean;
  continuousEnabledDays: number;
}

/** 学习卡状态统计（AC2）。 */
export interface CardStatusStats {
  /** 短期学习词数。 */
  shortTerm: number;
  /** 长期复习词数。 */
  longTerm: number;
  /** 自报认识词数（待验证）。 */
  selfReported: number;
}

/** 周对比（AC2）。 */
export interface WeekComparison {
  /** 本周完成题数。 */
  thisWeekCompleted: number;
  /** 上周完成题数。 */
  lastWeekCompleted: number;
  /** 本周正确率（0-1）。 */
  thisWeekAccuracy: number;
  /** 上周正确率（0-1）。 */
  lastWeekAccuracy: number;
}

/** 本地学习统计汇总（AC1 / AC2）。 */
export interface LearningStats {
  /** 今日统计。 */
  today: TodayStats;
  /** 本周学习天数（本地自然日，本周内有复习日志或会话日志的不同日期数）。 */
  weekLearningDays: number;
  /** 学习卡状态分布。 */
  cardStatus: CardStatusStats;
  /** 待复习词数（nextReviewAt <= now 的学习卡数）。 */
  dueReviewCount: number;
  /** 未来到期分布：今天（含逾期）、明天、未来 7 天。 */
  dueForecast: {
    today: number;
    tomorrow: number;
    next7Days: number;
  };
  /** 延迟复习正确率（长期复习词的复习日志正确率，0-1）。 */
  delayedReviewAccuracy: number;
  longTermReview: {
    today: ReviewPerformance;
    last7Days: ReviewPerformance;
    allTime: ReviewPerformance;
  };
  last7Days: DailyMetricPoint[];
  defaultSites: DefaultSiteMetric[];
  /** 周对比。 */
  weekComparison: WeekComparison;
  /** 按题型拆分的全期表现。 */
  questionTypePerformance: QuestionTypePerformance[];
  /** 历史上答错次数最多的单词。 */
  weakWords: WordErrorSummary[];
}

/** 存档读取诊断中的记录数量。 */
export interface StorageCounts {
  cards: number;
  reviewLogs: number;
  sessionLogs: number;
  behaviorEvents: number;
  words: number;
  decks: number;
}

/** IndexedDB 内部的权威数据版本记录；不进入公开备份。 */
export interface StorageMetaRecord {
  id: 'current';
  revision: number;
  generation: string;
  pendingBackup: boolean;
  committedAt: number;
}

export type StorageHealthStatus = 'healthy' | 'attention' | 'isolated';

export type StorageHealthIssue =
  | {
      code: 'card-count-decreased';
      message: string;
      currentCards: number;
      healthyCards: number;
    }
  | {
      code: 'storage-count-decreased';
      message: string;
      collection: keyof StorageCounts;
      currentCount: number;
      healthyCount: number;
    }
  | {
      code: 'card-identities-changed';
      message: string;
      missingCardIds: string[];
      addedCardIds: string[];
    }
  | { code: 'orphan-review-logs'; message: string; count: number }
  | { code: 'restore-failed'; message: string; failedAt: number }
  | {
      code: 'pending-operation';
      message: string;
      operation: string;
      startedAt: number;
    }
  | { code: 'metadata-invalid'; message: string }
  | {
      code: 'revision-regressed';
      message: string;
      databaseRevision: number;
      snapshotRevision: number;
    }
  | { code: 'snapshot-invalid'; message: string }
  | { code: 'snapshot-validation-failed'; message: string; errors: string[] };

/** IndexedDB 与自动恢复快照的只读健康检查结果。 */
export interface StorageHealth {
  status: StorageHealthStatus;
  checkedAt: number;
  currentCounts: StorageCounts;
  snapshotCounts?: StorageCounts;
  snapshotGeneration?: string;
  previousSnapshot?: {
    generation: string;
    savedAt: number;
    counts: StorageCounts;
  };
  issues: StorageHealthIssue[];
}

export interface StorageCardStages {
  shortTerm: number;
  longTerm: number;
  selfReported: number;
  other: number;
}

/** 一次扩展后台启动的存档读取记录。 */
export interface StorageStartupRecord {
  startedAt: number;
  databaseOpenedAt?: number;
  databaseVersion?: number;
  databaseOpenError?: string;
  readAt?: number;
  counts?: StorageCounts;
  cardStages?: StorageCardStages;
  restoredFromSnapshot: boolean;
  restoreError?: string;
  /** 自动恢复尝试前的权威仓库计数；未执行恢复时缺省。 */
  restoreBeforeCounts?: StorageCounts;
  /** 自动恢复尝试后的权威仓库计数；未执行恢复时缺省。 */
  restoreAfterCounts?: StorageCounts;
  snapshotPresent: boolean;
  snapshotSavedAt?: number;
  snapshotMode?: 'full' | 'compact';
  snapshotCards?: number;
  snapshotSaveError?: string;
  snapshotSaveErrorAt?: number;
  lastSelfReportAt?: number;
  lastSelfReportWordId?: string;
}

/** 自动恢复快照的诊断摘要。 */
export interface StorageSnapshotDiagnostic {
  present: boolean;
  savedAt?: number;
  mode?: 'full' | 'compact';
  counts?: StorageCounts;
  /** 生成快照时对应的数据库 generation 与 revision。 */
  storage?: {
    generation: string;
    revision: number;
  };
}

/** 设置页读取到的当前 IndexedDB 状态。 */
export interface StorageDiagnosticsCurrent {
  readAt: number;
  counts: StorageCounts;
  cardStages?: StorageCardStages;
  storageMeta?: StorageMetaRecord;
  storageMetaError?: string;
}

/** 浏览器存储保护与空间估算；读取失败不阻断权威数据。 */
export interface StorageCapacityDiagnostic {
  unlimitedStorage: boolean | null;
  persisted: boolean | null;
  usage?: number;
  quota?: number;
  localBytes?: number;
  errors: string[];
}

/** 设置页数据管理读取的完整存档诊断。 */
export interface StorageDiagnostics {
  extensionId: string;
  extensionVersion: string;
  databaseName: string;
  databaseVersion: number;
  databaseOpen: boolean;
  databaseOpenError?: string;
  startup: StorageStartupRecord | null;
  current: StorageDiagnosticsCurrent | null;
  currentError?: string;
  snapshot: StorageSnapshotDiagnostic;
  health?: StorageHealth;
  healthError?: string;
  capacity?: StorageCapacityDiagnostic;
  history: StorageStartupRecord[];
}
