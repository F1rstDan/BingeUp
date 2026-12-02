import type {
  AnswerSubmission,
  AppSettings,
  CooldownState,
  SessionLogRecord,
  SelfRatedLevel,
  SiteSettings,
  SpellingSubmission,
  StorageDiagnostics,
  StorageHealth,
  UserCorrection,
} from '@/types';
import type { ExportPayload, ImportResult } from '@/storage/data-transfer';

/**
 * Background ↔ Content Script / Popup 消息协议（M1-02 / Issue #9 / #10 / #21）。
 * Background 负责共享全局冷却、站点权限/状态、引导状态、全局暂停、
 * 应用设置与本地数据管理，以及消息分发。
 */

export type ExtensionMessage =
  | { type: 'COOLDOWN_GET_STATUS' }
  | { type: 'COOLDOWN_COMPLETE_QUESTION' }
  | { type: 'COOLDOWN_SKIP_QUESTION' }
  | {
      type: 'LEARNING_GET_NEXT';
      options?: {
        includedWordIds?: string[];
        excludedWordIds?: string[];
        allowSpelling?: boolean;
        allowEarlyShortTermReview?: boolean;
      };
    }
  | { type: 'LEARNING_ACCEPT_NEW_WORD'; wordId: string }
  | { type: 'LEARNING_SELF_REPORT_KNOWN'; wordId: string }
  | { type: 'LEARNING_SUBMIT_ANSWER'; submission: AnswerSubmission }
  | { type: 'LEARNING_SUBMIT_SPELLING'; submission: SpellingSubmission }
  | { type: 'LEARNING_CORRECT_RATING'; reviewLogId: string; correction: UserCorrection }
  | { type: 'LEARNING_SAVE_SESSION'; log: SessionLogRecord }
  /** 只重试自动恢复快照；不得重提已经成功的答题业务。 */
  | { type: 'RETRY_RECOVERY_SNAPSHOT' }
  | { type: 'SITE_GET_STATE'; hostname: string }
  | { type: 'SITE_MARK_FIRST_QUESTION_HANDLED'; hostname: string }
  // ─── Issue #9：安装引导、可选权限与 Popup 控制 ──────────────
  /**
   * 完成引导：标记 onboardingCompleted，并同步受支持站点的启用选择。
   * Issue #21：引导同时让用户选择当前词库与自评水平，覆盖默认应用设置。
   */
  | {
      type: 'ONBOARDING_COMPLETE';
      hostnames: string[];
      deckId: string;
      selfRatedLevel: SelfRatedLevel;
    }
  /** 启用当前网站（Popup / 启用提示）。 */
  | { type: 'SITE_ENABLE'; hostname: string }
  /** 查询安装引导是否完成，供内容侧决定是否显示启用提示。 */
  | { type: 'GET_ONBOARDING_STATUS' }
  /** 暂停当前网站（AC4）。 */
  | { type: 'SITE_DISABLE'; hostname: string }
  /** 暂停 10 分钟，Popup 用倒计时显示剩余时间。 */
  | { type: 'PAUSE_TEN_MINUTES' }
  /** 暂停今天（AC4）。 */
  | { type: 'PAUSE_TODAY'; now: number }
  /** 恢复当前全局临时暂停。 */
  | { type: 'RESUME_GLOBAL_PAUSE' }
  /** 查询全局暂停状态，供内容侧主动学习入口做最终状态检查。 */
  | { type: 'GET_GLOBAL_PAUSE_STATUS' }
  /** 原子领取当日本地全局播放恢复失败提示额度。 */
  | { type: 'PLAYBACK_RECOVERY_NOTICE_CLAIM'; now: number }
  /** 记录一次启用提示拒绝（AC2）。 */
  | { type: 'PROMPT_DECLINE'; hostname: string }
  /** 查询 Popup 需要的站点/引导/暂停数据（AC3）。 */
  | { type: 'GET_POPUP_DATA'; hostname: string }
  // ─── Issue #10：设置页与本地数据管理 ──────────────────────
  /** 读取应用设置（AC1）。 */
  | { type: 'GET_APP_SETTINGS' }
  /** 保存应用设置（先校验自动修正再持久化，AC3）。 */
  | { type: 'SET_APP_SETTINGS'; settings: AppSettings }
  /** 恢复默认应用设置。 */
  | { type: 'RESET_APP_SETTINGS' }
  /** 列出所有已持久化的站点设置（AC2 站点管理）。 */
  | { type: 'LIST_SITES' }
  /** 原子更新基础网页的两个触发字段，不触碰站点启用状态。 */
  | {
      type: 'UPDATE_SITE_TRIGGERS';
      hostname: string;
      triggers: Pick<SiteSettings, 'pageLoadTrigger' | 'scrollTrigger'>;
    }
  /** 删除自定义网站并释放可选权限（AC5）。 */
  | { type: 'REMOVE_SITE'; hostname: string }
  /** 导出本地全部数据（AC4）。 */
  | { type: 'EXPORT_DATA' }
  | { type: 'EXPORT_RECOVERY_SNAPSHOT'; which: 'current' | 'previous' }
  /** 导入本地数据：先校验再写入（AC4）。 */
  | { type: 'IMPORT_DATA'; payload: unknown }
  /** 清除学习进度：只清空 cards/reviewLogs（AC4）。 */
  | { type: 'CLEAR_LEARNING_PROGRESS' }
  /** 清除全部本地数据（AC4）。 */
  | { type: 'CLEAR_ALL_DATA' }
  /** 数据库无法打开时，由用户二次确认后删除并重建。 */
  | { type: 'REBUILD_DATABASE' }
  /** 读取存档诊断：启动读取、当前记录数、快照与最近保存时间。 */
  | { type: 'GET_STORAGE_DIAGNOSTICS' }
  /** 读取存档健康状态：异常减少、孤立日志与恢复失败。 */
  | { type: 'GET_STORAGE_HEALTH' }
  // ─── Issue #11：自定义网站兼容模式 ─────────────────────
  /** 加入当前网站：启用站点并写入默认模式，用户需刷新页面激活。 */
  | { type: 'ADD_CUSTOM_SITE'; hostname: string }
  /** 更新站点兼容模式（内容脚本能力检测后回写，AC4）。 */
  | { type: 'UPDATE_SITE_MODE'; hostname: string; mode: SiteSettings['mode'] };

/** Background 返回给 Content 的冷却状态。 */
export type CooldownStatusResponse = CooldownState;

/** 答题已提交，但自动恢复快照尚未完成的附加提示。 */
export interface BackupWarning {
  message: string;
}

/** Background 的兼容 envelope：保留原业务结果，并附加备份告警。 */
export interface ResultWithBackupWarning<T> {
  __bingeupEnvelope: 'result-with-backup-warning';
  /** void 业务以 null 承载；普通可空结果保持原值。 */
  result: T | null;
  backupWarning: BackupWarning;
}

export type RetryRecoverySnapshotResponse = { ok: true } | { ok: false; error: string };

/** Background 返回给 Content 的站点状态。 */
export interface SiteStateResponse extends SiteSettings {
  hostname: string;
}

export interface OnboardingStatusResponse {
  onboardingCompleted: boolean;
}

/** Background 返回给 Popup 的综合数据（AC3）。 */
export interface PopupDataResponse {
  site: SiteStateResponse;
  onboardingCompleted: boolean;
  globalPausedUntil: number;
  /** 存档隔离时，学习写入会被 background 拒绝。 */
  storageStatus: 'ok' | 'isolated';
  /** 当前每日新词上限，用于显示今日进度。 */
  dailyNewWordLimit: number;
  /** 本地学习统计；数据库不可用时缺省，不能阻塞面板状态显示。 */
  stats?: PopupLearningStats;
}

export interface PopupLearningStats {
  today: {
    completedQuestions: number;
    reviewedWords: number;
    newWords: number;
    continuousSessions: number;
    continuousQuestions: number;
    longTermCompleted: number;
    longTermAccuracy: number;
  };
  dueReviewCount: number;
}

/** 暂停操作返回新的全局暂停到期时间戳。 */
export interface PauseResponse {
  globalPausedUntil: number;
}

// ─── Issue #10 响应类型 ───────────────────────────────────────

/** 站点列表响应（AC2）。 */
export interface SiteListResponse {
  sites: { hostname: string; settings: SiteSettings }[];
}

/** 删除站点响应：released 表示是否成功释放了可选权限（AC5）。 */
export interface RemoveSiteResponse {
  released: boolean;
}

/** 导出数据响应：直接返回 ExportPayload（AC4）。 */
export type ExportDataResponse = ExportPayload;

/** 导入数据响应（AC4）。 */
export type ImportDataResponse = ImportResult;

/** 存档诊断响应。 */
export type StorageDiagnosticsResponse = StorageDiagnostics;

/** 存档健康状态响应。 */
export type StorageHealthResponse = StorageHealth;

/**
 * Popup → Content Script 消息（通过 chrome.tabs.sendMessage 发送）。
 * 与 ExtensionMessage 分开，因为走不同的消息通道。
 */
export type ContentMessage = { type: 'START_CONTINUOUS_LEARNING' };

export type StartLearningFailureReason =
  | 'globally-paused'
  | 'interaction-active'
  | 'context-unavailable'
  | 'no-learning-content'
  | 'failed';

export type StartLearningResponse =
  { ok: true } | { ok: false; reason: StartLearningFailureReason };
