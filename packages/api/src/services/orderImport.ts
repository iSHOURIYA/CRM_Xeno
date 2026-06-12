import prisma from '../lib/prisma';
import { CsvRow, ValidationError } from './upload';

const expectedHeaders = ['order_id', 'customer_id', 'product_name', 'product_category', 'amount', 'quantity', 'order_date'];

export function validateOrderHeaders(headers: string[]): string[] {
  const missing = expectedHeaders.filter(h => !headers.includes(h));
  if (missing.length > 0) {
    return [`Missing required columns: ${missing.join(', ')}`];
  }
  return [];
}

function normalizeDate(val: string | undefined): Date | undefined {
  if (!val || val.trim() === '') return undefined;
  const d = new Date(val);
  if (isNaN(d.getTime())) return undefined;
  return d;
}

export function validateOrderRows(rows: CsvRow[], existingCustomerIds: Set<string>): ValidationError[] {
  const errors: ValidationError[] = [];
  const seenIds = new Map<string, number>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const line = i + 2;

    const id = (row.order_id || '').trim();
    if (!id) {
      errors.push({ line, field: 'order_id', message: 'order_id is required' });
    } else if (seenIds.has(id)) {
      errors.push({ line, field: 'order_id', message: `Duplicate order_id: ${id} (first at line ${seenIds.get(id)})` });
    } else {
      seenIds.set(id, line);
    }

    const custId = (row.customer_id || '').trim();
    if (!custId) {
      errors.push({ line, field: 'customer_id', message: 'customer_id is required' });
    } else if (!existingCustomerIds.has(custId)) {
      errors.push({ line, field: 'customer_id', message: `Customer not found: ${custId}` });
    }

    if (!(row.product_name || '').trim()) {
      errors.push({ line, field: 'product_name', message: 'product_name is required' });
    }

    const amount = parseFloat(row.amount);
    if (!row.amount || isNaN(amount) || amount < 0) {
      errors.push({ line, field: 'amount', message: `Invalid amount: ${row.amount}` });
    }

    if (row.quantity) {
      const qty = parseInt(row.quantity, 10);
      if (isNaN(qty) || qty < 1) {
        errors.push({ line, field: 'quantity', message: `Invalid quantity: ${row.quantity}` });
      }
    }

    if (!row.order_date) {
      errors.push({ line, field: 'order_date', message: 'order_date is required' });
    } else {
      const d = normalizeDate(row.order_date);
      if (!d) {
        errors.push({ line, field: 'order_date', message: `Invalid date: ${row.order_date}` });
      }
    }
  }

  return errors;
}

export async function importOrders(businessId: string, rows: CsvRow[]): Promise<{ imported: number; productsCreated: number }> {
  const productCache = new Map<string, string>();
  let productsCreated = 0;

  async function getProductId(name: string, category: string | undefined, unitPrice: number): Promise<string> {
    const key = name.toLowerCase();
    if (productCache.has(key)) return productCache.get(key)!;

    let product = await prisma.product.findFirst({
      where: { businessId, name: { equals: name } },
    });

    if (!product) {
      product = await prisma.product.create({
        data: { businessId, name, category: category || null, currentPrice: unitPrice },
      });
      productsCreated++;
    } else if (product.currentPrice === 0 && unitPrice > 0) {
      await prisma.product.update({
        where: { id: product.id },
        data: { currentPrice: unitPrice },
      });
    }

    productCache.set(key, product.id);
    return product.id;
  }

  const customerIdMap = new Map<string, string>();

  const allCustomers = await prisma.customer.findMany({
    where: { businessId },
    select: { id: true, customerId: true },
  });
  for (const c of allCustomers) {
    customerIdMap.set(c.customerId, c.id);
  }

  let imported = 0;
  for (const row of rows) {
    const orderId = (row.order_id || '').trim();
    const amount = parseFloat(row.amount);
    const quantity = row.quantity ? parseInt(row.quantity, 10) : 1;
    const unitPrice = quantity > 0 ? amount / quantity : amount;
    const productId = await getProductId(
      (row.product_name || '').trim(),
      (row.product_category || '').trim() || undefined,
      unitPrice,
    );

    await prisma.order.upsert({
      where: { businessId_orderId: { businessId, orderId } },
      update: {},
      create: {
        businessId,
        orderId,
        customerId: customerIdMap.get((row.customer_id || '').trim())!,
        productId,
        amount: parseFloat(row.amount),
        quantity: row.quantity ? parseInt(row.quantity, 10) : 1,
        orderDate: normalizeDate(row.order_date)!,
      },
    });
    imported++;
  }

  return { imported, productsCreated };
}
