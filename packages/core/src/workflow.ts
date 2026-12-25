import type { TransitionInput, TransitionResult } from './types.js';

/**
 * Pure compliance maker-checker state machine.
 * Enforces anti-self-review (reviewer != preparer) in team compliance mode,
 * while supporting solo trial mode & 1-click completion for personal notes.
 */
export function validateTransition(input: TransitionInput): TransitionResult {
  const {
    currentStatus,
    action,
    actorId,
    actorRole,
    preparerCheckedById,
    requireDualReview,
    allowSoloMode,
    comment,
  } = input;

  if (actorRole === 'viewer') {
    return {
      ok: false,
      errorCode: 'FORBIDDEN_ROLE',
      errorMessage: '只读访客权限不可变更申报状态',
    };
  }

  const strictDual = requireDualReview && !allowSoloMode;

  switch (action) {
    case 'preparer_check': {
      if (currentStatus !== 'pending') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '只有“待经办核对”状态的事项才能提交经办核对',
        };
      }
      return { ok: true, nextStatus: 'preparer_checked' };
    }

    case 'reviewer_approve': {
      if (currentStatus !== 'preparer_checked') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '需先由经办人提交核对后，方可进行复核确认',
        };
      }
      if (strictDual) {
        if (actorRole !== 'reviewer' && actorRole !== 'admin') {
          return {
            ok: false,
            errorCode: 'FORBIDDEN_ROLE',
            errorMessage: '团队合规模式下需具备“复核人”或“管理员”角色方可复核放行',
          };
        }
        if (preparerCheckedById && preparerCheckedById === actorId) {
          return {
            ok: false,
            errorCode: 'SELF_REVIEW_FORBIDDEN',
            errorMessage: '防自审互斥已触发：团队合规模式下，经办人与复核人不能为同一账号',
          };
        }
      }
      return { ok: true, nextStatus: 'reviewer_approved' };
    }

    case 'reviewer_reject': {
      if (currentStatus !== 'preparer_checked') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '只有“待复核确认”状态的事项才能退回修改',
        };
      }
      if (strictDual && actorRole !== 'reviewer' && actorRole !== 'admin') {
        return {
          ok: false,
          errorCode: 'FORBIDDEN_ROLE',
          errorMessage: '仅复核人或管理员可执行退回修改',
        };
      }
      if (!comment || !comment.trim()) {
        return {
          ok: false,
          errorCode: 'REJECT_REASON_REQUIRED',
          errorMessage: '退回修改时必须填写原因以便写入审计留痕',
        };
      }
      return { ok: true, nextStatus: 'pending' };
    }

    case 'mark_filed': {
      if (currentStatus === 'voided') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '已作废事项不可直接归档，请先重新打开',
        };
      }
      if (strictDual && currentStatus !== 'reviewer_approved') {
        return {
          ok: false,
          errorCode: 'DUAL_REVIEW_REQUIRED',
          errorMessage: '团队双人复核模式下，必须先完成“经办核对 → 复核确认”后才能归档已申报',
        };
      }
      if (currentStatus === 'filed') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '该事项已归档',
        };
      }
      return { ok: true, nextStatus: 'filed' };
    }

    case 'quick_complete': {
      if (currentStatus === 'voided') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '已作废事项不可一键办结，请先重新打开',
        };
      }
      if (strictDual) {
        return {
          ok: false,
          errorCode: 'DUAL_REVIEW_REQUIRED',
          errorMessage: '当前空间处于严格双人复核模式，该合规事项不可跳过复核一键办结',
        };
      }
      if (currentStatus === 'filed') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '该事项已完成归档',
        };
      }
      return { ok: true, nextStatus: 'filed' };
    }

    case 'void': {
      if (actorRole !== 'admin' && !allowSoloMode) {
        return {
          ok: false,
          errorCode: 'FORBIDDEN_ROLE',
          errorMessage: '团队合规模式下仅管理员可执行事项作废',
        };
      }
      if (currentStatus === 'voided') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '该事项已处于作废状态',
        };
      }
      if (!comment || !comment.trim()) {
        return {
          ok: false,
          errorCode: 'REASON_REQUIRED',
          errorMessage: '作废事项时必须填写作废原因，以便写入不可篡改审计留痕',
        };
      }
      return { ok: true, nextStatus: 'voided' };
    }

    case 'reopen': {
      if (actorRole !== 'admin' && actorRole !== 'reviewer' && !allowSoloMode) {
        return {
          ok: false,
          errorCode: 'FORBIDDEN_ROLE',
          errorMessage: '仅管理员或复核人可重新打开已归档或已作废事项',
        };
      }
      if (currentStatus === 'pending') {
        return {
          ok: false,
          errorCode: 'INVALID_TRANSITION',
          errorMessage: '事项已处于待办状态',
        };
      }
      return { ok: true, nextStatus: 'pending' };
    }
  }
}
