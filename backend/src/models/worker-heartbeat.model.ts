import { Schema, model, type HydratedDocument, type Model } from 'mongoose';

export interface IWorkerHeartbeat {
  workerId: string;
  processRole: 'api' | 'worker' | 'combined';
  concurrency: number;
  lastHeartbeatAt: Date;
  lastSchedulerRunAt: Date | null;
  lastJobCompletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type WorkerHeartbeatDocument = HydratedDocument<IWorkerHeartbeat>;

const workerHeartbeatSchema = new Schema<IWorkerHeartbeat>(
  {
    workerId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    processRole: {
      type: String,
      enum: ['api', 'worker', 'combined'],
      required: true,
    },
    concurrency: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
    },
    lastHeartbeatAt: {
      type: Date,
      required: true,
    },
    lastSchedulerRunAt: {
      type: Date,
      default: null,
    },
    lastJobCompletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

workerHeartbeatSchema.index({ workerId: 1 }, { unique: true });
// Automatically expire stale worker heartbeat records after 24 hours
workerHeartbeatSchema.index({ lastHeartbeatAt: 1 }, { expireAfterSeconds: 86_400 });

export const WorkerHeartbeat: Model<IWorkerHeartbeat> = model<IWorkerHeartbeat>(
  'WorkerHeartbeat',
  workerHeartbeatSchema,
);
