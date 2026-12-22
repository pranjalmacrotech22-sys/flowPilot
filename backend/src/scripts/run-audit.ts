import { connectDatabase, disconnectDatabase } from '../config/database';
import { AuditRun, Website } from '../models';
import { executeAudit } from '../services/audit/audit.service';
import { isValidObjectId } from '../utils/database';

async function main() {
  const websiteId = process.argv[2];
  if (!websiteId || !isValidObjectId(websiteId)) {
    console.error('Usage: npm run audit --workspace=backend -- <websiteObjectId>');
    process.exit(1);
  }

  await connectDatabase();
  try {
    const website = await Website.findOne({ _id: websiteId, deletedAt: null });
    if (!website) {
      console.error(`Website ${websiteId} not found.`);
      process.exitCode = 1;
      return;
    }

    const run = await AuditRun.create({
      websiteId: website._id,
      userId: website.userId,
      idempotencyKey: `cli:${website._id.toString()}:${Date.now()}`,
      trigger: 'manual',
      status: 'queued',
    });

    console.info(`[audit:cli] Executing audit ${run._id.toString()} for ${website.normalizedUrl}...`);
    const result = await executeAudit(run._id.toString(), {
      onProgress: (stage) => console.info(`[audit:cli] stage=${stage}`),
    });

    console.info('[audit:cli] Result:', JSON.stringify(result, null, 2));
    if (result.status !== 'completed') {
      process.exitCode = 1;
    }
  } finally {
    await disconnectDatabase();
  }
}

void main();
