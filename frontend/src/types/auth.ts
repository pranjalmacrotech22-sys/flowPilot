export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'disabled';
export type SubscriptionPlan = 'free' | 'pro' | 'business';
export type SubscriptionStatus =
  | 'active'
  | 'pending'
  | 'past_due'
  | 'cancelled'
  | 'expired';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthSubscription {
  plan: SubscriptionPlan;
  effectivePlan: SubscriptionPlan;
  status: SubscriptionStatus;
  provider: string;
  limits: {
    maxWebsites: number | null;
    minAuditIntervalMinutes: number;
    aiRecommendationsEnabled: boolean;
    priorityQueue: boolean;
  };
}

export interface AuthSessionPayload {
  user: AuthUser;
  subscription: AuthSubscription;
  accessToken: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ResetPasswordPayload {
  token: string;
  password: string;
}
