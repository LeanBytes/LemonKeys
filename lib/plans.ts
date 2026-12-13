// What hosted LemonKeys costs and when license checks stop. No imports, so test/plans.test.mjs can load it.

// Priced by valid keys: keys that can still be activated or validated. Expired and disabled keys are stored free.
export const PLANS = {
  starter: { name: "Starter", keys: 1_000, eur: 9 },
  growth: { name: "Growth", keys: 10_000, eur: 29 },
  scale: { name: "Scale", keys: 50_000, eur: 99 },
} as const;
export type Plan = keyof typeof PLANS;
export const isPlan = (p: string): p is Plan => p in PLANS;
export const keysLabel = (n: number) => (n === Infinity ? "unlimited keys" : `${n.toLocaleString("en")} valid keys`);
// "€9 for 1,000 valid keys, €29 for 10,000, €99 for 50,000"
export const PLAN_LINE = Object.values(PLANS)
  .map((p, i) => `€${p.eur} for ${i ? p.keys.toLocaleString("en") : keysLabel(p.keys)}`)
  .join(", ");

export const TRIAL_DAYS = 14; // new accounts import, create and test keys without a plan
export const GRACE_DAYS = 30; // without a paid plan, keys keep validating this long after the trial or the plan ends

// The same rule as effectiveStatus in lib/license-api.ts, as SQL on license_keys.
// Test-mode keys are free, as they are at Lemon Squeezy.
export const VALID_KEY = "not test_mode and not disabled and status <> 'expired' and (expires_at is null or expires_at > now())";
// When license checks stop for an account without a paid plan, as SQL on tenants.
export const GRACE_END = `greatest(created_at + interval '${TRIAL_DAYS} days', now()) + interval '${GRACE_DAYS} days'`;

export const trialEnds = (t: { created_at: Date }) => new Date(t.created_at.getTime() + TRIAL_DAYS * 86_400_000);

// Smallest plan that holds n valid keys; null above the largest, which is priced individually.
export const fittingPlan = (n: number) => (Object.keys(PLANS) as Plan[]).find((p) => PLANS[p].keys >= n) ?? null;
