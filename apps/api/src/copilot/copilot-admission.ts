import { HttpException, HttpStatus } from '@nestjs/common';

const WINDOW_MS = 60_000;
const MAX_BUDGETS = 2048;

export class CopilotAdmission {
  private readonly users = new Map<string, { count: number; active: number }>();
  private readonly tenants = new Map<
    string,
    { count: number; active: number }
  >();
  private active = 0;
  private windowEndsAt = 0;

  reserve(userId: string, organizationId: string, now = Date.now()) {
    if (now >= this.windowEndsAt) {
      this.windowEndsAt = now + WINDOW_MS;
      for (const map of [this.users, this.tenants]) {
        for (const [id, budget] of map) {
          if (budget.active) budget.count = 0;
          else map.delete(id);
        }
      }
    }
    const user = this.users.get(userId) ?? { count: 0, active: 0 };
    const tenant = this.tenants.get(organizationId) ?? { count: 0, active: 0 };
    if (
      this.active >= 8 ||
      user.active >= 1 ||
      tenant.active >= 2 ||
      user.count >= 8 ||
      tenant.count >= 24 ||
      (!this.users.has(userId) && this.users.size >= MAX_BUDGETS) ||
      (!this.tenants.has(organizationId) && this.tenants.size >= MAX_BUDGETS)
    ) {
      throw new HttpException(
        'Copilot is busy or its processing limit was reached. Try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.users.set(userId, user);
    this.tenants.set(organizationId, tenant);
    this.active += 1;
    user.active += 1;
    user.count += 1;
    tenant.active += 1;
    tenant.count += 1;
    return () => {
      this.active -= 1;
      user.active -= 1;
      tenant.active -= 1;
    };
  }
}
