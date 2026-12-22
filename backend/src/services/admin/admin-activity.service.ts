import type { FilterQuery, Types } from 'mongoose';
import {
  AdminActivity,
  type AdminAction,
  type AdminActionOutcome,
  type AdminTargetType,
  type IAdminActivity,
} from '../../models';

export interface RecordAdminActivityInput {
  actorUserId: Types.ObjectId | string | null;
  action: AdminAction;
  targetType: AdminTargetType;
  targetId: string;
  safeMetadata?: Record<string, string | number | boolean | null>;
  reason?: string | null;
  requestId?: string | null;
  outcome?: AdminActionOutcome;
}

export async function recordAdminActivity(input: RecordAdminActivityInput) {
  return AdminActivity.create({
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    safeMetadata: input.safeMetadata ?? {},
    reason: input.reason?.trim() || null,
    requestId: input.requestId ?? null,
    outcome: input.outcome ?? 'success',
  });
}

export interface ListAdminActivitiesParams {
  page: number;
  limit: number;
  action?: AdminAction;
  targetId?: string;
}

export async function listAdminActivities(params: ListAdminActivitiesParams) {
  const filter: FilterQuery<IAdminActivity> = {};
  if (params.action) {
    filter.action = params.action;
  }
  if (params.targetId) {
    filter.targetId = params.targetId;
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    AdminActivity.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('actorUserId', 'name email role')
      .lean(),
    AdminActivity.countDocuments(filter),
  ]);

  return {
    items: items.map((item) => {
      const actor = item.actorUserId as unknown as {
        _id: Types.ObjectId;
        name: string;
        email: string;
        role: string;
      } | null;

      return {
        id: item._id.toString(),
        actor: actor
          ? {
              id: actor._id.toString(),
              name: actor.name,
              email: actor.email,
              role: actor.role,
            }
          : null,
        action: item.action,
        targetType: item.targetType,
        targetId: item.targetId,
        safeMetadata: item.safeMetadata ?? {},
        reason: item.reason,
        requestId: item.requestId,
        outcome: item.outcome,
        createdAt: item.createdAt,
      };
    }),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}
