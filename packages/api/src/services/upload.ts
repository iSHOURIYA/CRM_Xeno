import fs from 'fs';
import Papa from 'papaparse';
import prisma from '../lib/prisma';
import { AppError } from '../lib/errors';
import { validateCustomerHeaders, validateCustomerRows, importCustomers } from './customerImport';
import { validateOrderHeaders, validateOrderRows, importOrders } from './orderImport';
import { validateEventHeaders, validateEventRows, importEvents } from './eventImport';
import { autoAttributeOrders } from './attribution';

export interface CsvRow {
  [key: string]: string;
}

export interface ValidationError {
  line: number;
  field: string;
  message: string;
}

export interface UploadResult {
  fileType: string;
  imported: number;
  errors: ValidationError[];
  productsCreated?: number;
  attributed?: number;
}

function parseCsv(filePath: string): Promise<{ headers: string[]; rows: CsvRow[] }> {
  return new Promise((resolve, reject) => {
    const content = fs.readFileSync(filePath, 'utf-8');
    Papa.parse(content, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase(),
      complete: (result) => {
        if (result.errors.length > 0) {
          reject(new AppError(`CSV parse error: ${result.errors[0].message}`, 400));
          return;
        }
        resolve({
          headers: result.meta.fields || [],
          rows: result.data as CsvRow[],
        });
      },
      error: (err: Error) => reject(new AppError(`CSV read error: ${err.message}`, 400)),
    });
  });
}

export async function processUpload(
  businessId: string,
  filePath: string,
  fileType: string,
): Promise<UploadResult> {
  const { headers, rows } = await parseCsv(filePath);

  let errors: ValidationError[] = [];
  let headerErrors: string[] = [];

  if (fileType === 'CUSTOMERS') {
    headerErrors = validateCustomerHeaders(headers);
    if (headerErrors.length === 0) {
      errors = validateCustomerRows(rows);
    }
  } else if (fileType === 'ORDERS') {
    headerErrors = validateOrderHeaders(headers);
    if (headerErrors.length === 0) {
      const existingCustomerIds = new Set(
        (await prisma.customer.findMany({
          where: { businessId },
          select: { customerId: true },
        })).map(c => c.customerId),
      );
      errors = validateOrderRows(rows, existingCustomerIds);
    }
  } else if (fileType === 'EVENTS') {
    headerErrors = validateEventHeaders(headers);
    if (headerErrors.length === 0) {
      errors = validateEventRows(rows);
    }
  } else {
    throw new AppError(`Unknown file type: ${fileType}`, 400);
  }

  const allErrors = [
    ...headerErrors.map(msg => ({ line: 0, field: '_header', message: msg })),
    ...errors,
  ];

  if (allErrors.length > 0) {
    return { fileType, imported: 0, errors: allErrors };
  }

  const job = await prisma.uploadJob.create({
    data: { businessId, fileType: fileType as any, status: 'PROCESSING' },
  });

  try {
    let result: UploadResult;

    if (fileType === 'CUSTOMERS') {
      const { imported } = await importCustomers(businessId, rows);
      result = { fileType, imported, errors: [] };
    } else if (fileType === 'ORDERS') {
      const { imported, productsCreated } = await importOrders(businessId, rows);
      const { attributed } = await autoAttributeOrders(businessId);
      result = { fileType, imported, errors: [], productsCreated, attributed };
    } else {
      const { imported } = await importEvents(businessId, rows);
      result = { fileType, imported, errors: [] };
    }

    await prisma.uploadJob.update({
      where: { id: job.id },
      data: { status: 'COMPLETED', summary: result as any },
    });

    return result;
  } catch (err) {
    await prisma.uploadJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', summary: { error: String(err) } as any },
    });
    throw err;
  }
}
