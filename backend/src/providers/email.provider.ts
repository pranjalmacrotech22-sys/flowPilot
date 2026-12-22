import { env } from '../config/env';

export interface PasswordResetEmailPayload {
  to: string;
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export interface EmailProvider {
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void>;
}

/**
 * Development-only console email provider.
 * Prints the reset link ONLY in local development (never in production or test logs).
 */
export class DevConsoleEmailProvider implements EmailProvider {
  async sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void> {
    if (env.isProduction) {
      console.info(
        `[email] Password reset delivery is mocked in production; no reset token or link logged.`,
      );
      return;
    }

    if (env.isTest) {
      return;
    }

    console.info('\n[email:dev] Password reset requested');
    console.info(`  To:      ${payload.to}`);
    console.info(`  Expires: ${payload.expiresInMinutes} minutes`);
    console.info(`  Link:    ${payload.resetUrl}\n`);
  }
}

export const emailProvider: EmailProvider = new DevConsoleEmailProvider();
