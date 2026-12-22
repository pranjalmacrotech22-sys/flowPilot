import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  PAYMENT_PROVIDERS,
  PAYMENT_TRANSACTION_STATUSES,
  type PaymentProvider,
  type PaymentTransactionStatus,
} from '../constants/domain';

export interface IPaymentTransaction {
  userId: Types.ObjectId;
  subscriptionId: Types.ObjectId;
  provider: PaymentProvider;
  providerPaymentId: string | null;
  providerOrderId: string | null;
  /** Monetary amount in integer minor units (e.g. paise for INR). */
  amount: number;
  currency: string;
  status: PaymentTransactionStatus;
  failureReason: string | null;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentTransactionDocument = HydratedDocument<IPaymentTransaction>;

const paymentTransactionSchema = new Schema<IPaymentTransaction>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    subscriptionId: {
      type: Schema.Types.ObjectId,
      ref: 'Subscription',
      required: true,
    },
    provider: {
      type: String,
      enum: PAYMENT_PROVIDERS,
      required: true,
    },
    providerPaymentId: {
      type: String,
      trim: true,
      default: null,
    },
    providerOrderId: {
      type: String,
      trim: true,
      default: null,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Payment amount must be stored as an integer minor unit (e.g. paise)',
      },
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      default: 'INR',
    },
    status: {
      type: String,
      enum: PAYMENT_TRANSACTION_STATUSES,
      default: 'pending',
      required: true,
    },
    failureReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Prevent duplicate provider payment records when providerPaymentId is present
paymentTransactionSchema.index(
  { provider: 1, providerPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerPaymentId: { $type: 'string' } },
  },
);

// User payment history ordered newest first
paymentTransactionSchema.index({ userId: 1, createdAt: -1 });

// Subscription payment history lookup
paymentTransactionSchema.index({ subscriptionId: 1, createdAt: -1 });

export const PaymentTransaction: Model<IPaymentTransaction> = model<IPaymentTransaction>(
  'PaymentTransaction',
  paymentTransactionSchema,
);
