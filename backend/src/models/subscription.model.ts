import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  PAYMENT_PROVIDERS,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_STATUSES,
  type PaymentProvider,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '../constants/domain';
import { DEFAULT_PLAN } from '../constants/plans';

export interface ISubscription {
  userId: Types.ObjectId;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  provider: PaymentProvider;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  pendingPlan: SubscriptionPlan | null;
  pendingProviderSubscriptionId: string | null;
  pendingCheckoutCreatedAt: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: Date | null;
  lastProviderEventAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SubscriptionDocument = HydratedDocument<ISubscription>;

const subscriptionSchema = new Schema<ISubscription>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    plan: {
      type: String,
      enum: SUBSCRIPTION_PLANS,
      default: DEFAULT_PLAN,
      required: true,
    },
    status: {
      type: String,
      enum: SUBSCRIPTION_STATUSES,
      default: 'active',
      required: true,
    },
    provider: {
      type: String,
      enum: PAYMENT_PROVIDERS,
      default: 'none',
      required: true,
    },
    providerCustomerId: {
      type: String,
      trim: true,
      default: null,
    },
    providerSubscriptionId: {
      type: String,
      trim: true,
      default: null,
    },
    pendingPlan: {
      type: String,
      enum: [...SUBSCRIPTION_PLANS, null],
      default: null,
    },
    pendingProviderSubscriptionId: {
      type: String,
      trim: true,
      default: null,
    },
    pendingCheckoutCreatedAt: {
      type: Date,
      default: null,
    },
    currentPeriodStart: {
      type: Date,
      default: null,
    },
    currentPeriodEnd: {
      type: Date,
      default: null,
    },
    cancelAtPeriodEnd: {
      type: Boolean,
      default: false,
      required: true,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    lastProviderEventAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// One current subscription record per user
subscriptionSchema.index({ userId: 1 }, { unique: true });

// Partial unique index on providerSubscriptionId when present
subscriptionSchema.index(
  { provider: 1, providerSubscriptionId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerSubscriptionId: { $type: 'string' } },
  },
);

// Partial unique index on providerCustomerId when present
subscriptionSchema.index(
  { provider: 1, providerCustomerId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerCustomerId: { $type: 'string' } },
  },
);

// Lifecycle & expiry scans
subscriptionSchema.index({ plan: 1, status: 1, currentPeriodEnd: 1 });

export const Subscription: Model<ISubscription> = model<ISubscription>(
  'Subscription',
  subscriptionSchema,
);
