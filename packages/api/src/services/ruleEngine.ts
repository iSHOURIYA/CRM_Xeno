import { Prisma } from '@prisma/client';

export interface Rule {
  field: string;
  operator: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'ne';
  value: number | string;
}

const fieldMapping: Record<string, string> = {
  days_since_last_purchase: 'daysSinceLastPurchase',
  days_since_first_purchase: 'daysSinceLastPurchase',
  days_since_purchase: 'daysSinceLastPurchase',
  last_purchase_days: 'daysSinceLastPurchase',
  total_orders: 'totalOrders',
  orders_count: 'totalOrders',
  order_count: 'totalOrders',
  num_orders: 'totalOrders',
  total_spend: 'totalSpend',
  total_spent: 'totalSpend',
  spend: 'totalSpend',
  signup_date: 'signupDate',
  last_purchase_date: 'lastPurchaseDate',
};

const knownCustomerFields = new Set([
  'id', 'businessId', 'customerId', 'name', 'email', 'phone', 'city',
  'signupDate', 'preferredChannel', 'totalOrders', 'totalSpend',
  'favoriteProductId', 'lastPurchaseDate', 'daysSinceLastPurchase',
]);

function mapField(field: string): string | null {
  return fieldMapping[field] || (knownCustomerFields.has(field) ? field : null);
}

export function buildCustomerWhere(businessId: string, rules: Rule[]): Prisma.CustomerWhereInput | null {
  const where: any = { businessId };
  let validRules = 0;

  for (const rule of rules) {
    const field = mapField(rule.field);
    if (!field) continue;

    let prismaValue: any;
    if (rule.operator === 'gt') prismaValue = { gt: rule.value };
    else if (rule.operator === 'gte') prismaValue = { gte: rule.value };
    else if (rule.operator === 'lt') prismaValue = { lt: rule.value };
    else if (rule.operator === 'lte') prismaValue = { lte: rule.value };
    else if (rule.operator === 'eq') prismaValue = rule.value;
    else if (rule.operator === 'ne') prismaValue = { not: rule.value };

    (where as any)[field] = prismaValue;
    validRules++;
  }

  if (validRules === 0 && rules.length > 0) return null;

  return where;
}
