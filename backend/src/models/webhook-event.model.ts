import { Schema, model, type HydratedDocument, type Model } from 'mongoose';
import {
  PAYMENT_PROVIDERS,
  WEBHOOK_EVENT_STATUSES,
  type PaymentProvider,
  type WebhookEventStatus,
} from '../constants/domain';

export interface IWebhookEvent {
  provider: PaymentProvider;
  providerEventId: string;
  eventType: string;
  status: WebhookEventStatus;
  payloadHash: string;
  attemptCount: number;
  receivedAt: Date;
  processedAt: Date | null;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type WebhookEventDocument = HydratedDocument<IWebhookEvent>;

const webhookEventSchema = new Schema<IWebhookEvent>(
  {
    provider: {
      type: String,
      enum: PAYMENT_PROVIDERS,
      required: true,
    },
    providerEventId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    status: {
      type: String,
      enum: WEBHOOK_EVENT_STATUSES,
      default: 'received',
      required: true,
    },
    payloadHash: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    attemptCount: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    receivedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    processedAt: {
      type: Date,
      default: null,
    },
    errorMessage: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Deduplicate webhook deliveries per provider
webhookEventSchema.index({ provider: 1, providerEventId: 1 }, { unique: true });

// Retry failed or stalled webhook deliveries
webhookEventSchema.index({ status: 1, receivedAt: 1 });

export const WebhookEvent: Model<IWebhookEvent> = model<IWebhookEvent>(
  'WebhookEvent',
  webhookEventSchema,
);
