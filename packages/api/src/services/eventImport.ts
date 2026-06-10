import prisma from '../lib/prisma';
import { CsvRow, ValidationError } from './upload';

const expectedHeaders = ['type', 'description', 'event_date', 'metadata'];

const validTypes = ['PRICE_HIKE', 'PRICE_DROP', 'NEW_PRODUCT', 'SEASONAL_SALE', 'OUT_OF_STOCK'];

export function validateEventHeaders(headers: string[]): string[] {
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

export function validateEventRows(rows: CsvRow[]): ValidationError[] {
  const errors: ValidationError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const line = i + 2;

    const type = (row.type || '').trim().toUpperCase();
    if (!type) {
      errors.push({ line, field: 'type', message: 'type is required' });
    } else if (!validTypes.includes(type)) {
      errors.push({ line, field: 'type', message: `Invalid type: ${row.type}. Must be one of: ${validTypes.join(', ')}` });
    }

    if (!row.event_date) {
      errors.push({ line, field: 'event_date', message: 'event_date is required' });
    } else {
      const d = normalizeDate(row.event_date);
      if (!d) {
        errors.push({ line, field: 'event_date', message: `Invalid date: ${row.event_date}` });
      }
    }

    if (row.metadata) {
      try {
        JSON.parse(row.metadata);
      } catch {
        errors.push({ line, field: 'metadata', message: 'metadata must be valid JSON' });
      }
    }
  }

  return errors;
}

export async function importEvents(businessId: string, rows: CsvRow[]): Promise<{ imported: number }> {
  const events = rows.map(row => ({
    businessId,
    type: (row.type || '').trim().toUpperCase() as any,
    description: (row.description || '').trim() || undefined,
    eventDate: normalizeDate(row.event_date)!,
    metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
  }));

  const result = await prisma.businessEvent.createMany({ data: events });
  return { imported: result.count };
}
