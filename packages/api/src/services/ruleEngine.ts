import { Prisma } from '@prisma/client';

export interface Rule {
  field: string;
  operator: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'ne';
  value: number | string;
}

const fieldMapping: Record<string, string> = {
  days_since_last_purchase: 'daysSinceLastPurchase',
  total_orders: 'totalOrders',
  orders_count: 'totalOrders',
  total_spend: 'totalSpend',
  total_spent: 'totalSpend',
  signup_date: 'signupDate',
  last_purchase_date: 'lastPurchaseDate',
};

function mapField(field: string): string {
  return fieldMapping[field] || field;
}

export function buildCustomerWhere(businessId: string, rules: Rule[]): Prisma.CustomerWhereInput {
  const where: Prisma.CustomerWhereInput = { businessId };

  for (const rule of rules) {
    const field = mapField(rule.field) as keyof Prisma.CustomerWhereInput;

    let prismaValue: any;
    if (rule.operator === 'gt') prismaValue = { gt: rule.value };
    else if (rule.operator === 'gte') prismaValue = { gte: rule.value };
    else if (rule.operator === 'lt') prismaValue = { lt: rule.value };
    else if (rule.operator === 'lte') prismaValue = { lte: rule.value };
    else if (rule.operator === 'eq') prismaValue = rule.value;
    else if (rule.operator === 'ne') prismaValue = { not: rule.value };

    (where as any)[field] = prismaValue;
  }

  return where;
}
