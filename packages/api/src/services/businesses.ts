import prisma from '../lib/prisma';
import { AppError } from '../lib/errors';
import { z } from 'zod';

export const createBusinessSchema = z.object({
  name: z.string().min(1).max(200),
  industry: z.string().min(1).max(100),
  location: z.string().max(200).optional(),
  description: z.string().max(2000).optional(),
  problem: z.string().max(2000).optional(),
  goal: z.string().max(2000).optional(),
  mode: z.enum(['SELF', 'AI']).optional(),
});

export const updateBusinessSchema = createBusinessSchema.partial();

export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;

export async function create(userId: string, input: CreateBusinessInput) {
  return prisma.business.create({
    data: { ...input, userId },
  });
}

export async function getById(userId: string, businessId: string) {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw new AppError('Business not found', 404);
  if (business.userId !== userId) throw new AppError('Forbidden', 403);
  return business;
}

export async function update(userId: string, businessId: string, input: UpdateBusinessInput) {
  await getById(userId, businessId);
  return prisma.business.update({
    where: { id: businessId },
    data: input,
  });
}

export async function list(userId: string) {
  return prisma.business.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
}

export async function remove(userId: string, businessId: string) {
  await getById(userId, businessId);

  await prisma.$transaction([
    prisma.campaignRecipient.deleteMany({ where: { campaign: { businessId } } }),
    prisma.campaign.deleteMany({ where: { businessId } }),
    prisma.segment.deleteMany({ where: { businessId } }),
    prisma.order.deleteMany({ where: { businessId } }),
    prisma.businessEvent.deleteMany({ where: { businessId } }),
    prisma.product.deleteMany({ where: { businessId } }),
    prisma.customer.deleteMany({ where: { businessId } }),
    prisma.uploadJob.deleteMany({ where: { businessId } }),
    prisma.business.delete({ where: { id: businessId } }),
  ]);

  return { deleted: true };
}
