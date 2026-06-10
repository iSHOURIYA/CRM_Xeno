import prisma from '../lib/prisma';
import { AppError } from '../lib/errors';
import { CsvRow, ValidationError } from './upload';

const expectedHeaders = ['customer_id', 'name', 'email', 'phone', 'city', 'signup_date', 'preferred_channel'];

const validChannels = ['WHATSAPP', 'EMAIL', 'SMS'];

export function validateCustomerHeaders(headers: string[]): string[] {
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

export function validateCustomerRows(rows: CsvRow[]): ValidationError[] {
  const errors: ValidationError[] = [];
  const seenIds = new Map<string, number>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const line = i + 2;

    const id = (row.customer_id || '').trim();
    if (!id) {
      errors.push({ line, field: 'customer_id', message: 'customer_id is required' });
    } else if (seenIds.has(id)) {
      errors.push({ line, field: 'customer_id', message: `Duplicate customer_id: ${id} (first at line ${seenIds.get(id)})` });
    } else {
      seenIds.set(id, line);
    }

    const channel = (row.preferred_channel || '').trim().toUpperCase();
    if (row.preferred_channel && !validChannels.includes(channel)) {
      errors.push({ line, field: 'preferred_channel', message: `Invalid channel: ${row.preferred_channel}. Must be WHATSAPP, EMAIL, or SMS` });
    }

    if (row.signup_date) {
      const d = normalizeDate(row.signup_date);
      if (!d) {
        errors.push({ line, field: 'signup_date', message: `Invalid date: ${row.signup_date}` });
      }
    }
  }

  return errors;
}

export async function importCustomers(businessId: string, rows: CsvRow[]): Promise<{ imported: number }> {
  const customers = rows.map(row => ({
    businessId,
    customerId: (row.customer_id || '').trim(),
    name: (row.name || '').trim() || undefined,
    email: (row.email || '').trim() || undefined,
    phone: (row.phone || '').trim() || undefined,
    city: (row.city || '').trim() || undefined,
    signupDate: normalizeDate(row.signup_date),
    preferredChannel: (row.preferred_channel || '').trim().toUpperCase() as any || undefined,
  }));

  let imported = 0;
  for (const customer of customers) {
    await prisma.customer.upsert({
      where: { businessId_customerId: { businessId, customerId: customer.customerId } },
      update: customer,
      create: customer,
    });
    imported++;
  }

  return { imported };
}
