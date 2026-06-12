import dotenv from 'dotenv';
dotenv.config();

import prisma from './lib/prisma';
import bcrypt from 'bcryptjs';

const INDIAN_NAMES = [
  { name: 'Aarav Sharma', city: 'Delhi', channel: 'WHATSAPP' },
  { name: 'Diya Verma', city: 'Mumbai', channel: 'EMAIL' },
  { name: 'Rohan Singh', city: 'Bangalore', channel: 'WHATSAPP' },
  { name: 'Ananya Gupta', city: 'Pune', channel: 'SMS' },
  { name: 'Vivaan Patel', city: 'Ahmedabad', channel: 'WHATSAPP' },
  { name: 'Isha Kapoor', city: 'Chandigarh', channel: 'EMAIL' },
  { name: 'Arjun Mehta', city: 'Jaipur', channel: 'WHATSAPP' },
  { name: 'Kavya Nair', city: 'Kochi', channel: 'SMS' },
  { name: 'Reyansh Jain', city: 'Indore', channel: 'WHATSAPP' },
  { name: 'Meera Joshi', city: 'Hyderabad', channel: 'EMAIL' },
];

const PRODUCTS = [
  { name: 'Cold Coffee', category: 'Beverages', price: 150 },
  { name: 'Latte', category: 'Beverages', price: 200 },
  { name: 'Cappuccino', category: 'Beverages', price: 180 },
  { name: 'Mocha', category: 'Beverages', price: 220 },
  { name: 'Croissant', category: 'Food', price: 120 },
  { name: 'Sandwich', category: 'Food', price: 250 },
  { name: 'Muffin', category: 'Food', price: 100 },
  { name: 'Smoothie', category: 'Beverages', price: 280 },
];

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomDate(start: Date, end: Date) {
  return new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));
}

async function main() {
  console.log('Seeding database...');

  const passwordHash = await bcrypt.hash('demo123456', 12);

  const user = await prisma.user.upsert({
    where: { email: 'demo@brewchain.com' },
    update: {},
    create: {
      email: 'demo@brewchain.com',
      passwordHash,
      name: 'Demo User',
    },
  });
  console.log(`User: ${user.email}`);

  const existing = await prisma.business.findFirst({
    where: { userId: user.id, name: 'Brew Coffee House' },
  });
  if (existing) {
    console.log('Seed data already exists — skipping');
    await prisma.$disconnect();
    return;
  }

  const business = await prisma.business.create({
    data: {
      userId: user.id,
      name: 'Brew Coffee House',
      industry: 'Coffee Chain',
      location: 'Mumbai',
      description: 'Premium coffee chain serving artisanal coffee across 10 outlets in Mumbai, Pune, and Bangalore.',
      problem: 'Repeat purchase rate is declining — customers visit once but do not return.',
      goal: 'Increase repeat purchases by 25% within 3 months through targeted campaigns.',
      mode: 'AI',
    },
  });
  console.log(`Business: ${business.name}`);

  const productIds: string[] = [];
  for (const p of PRODUCTS) {
    const product = await prisma.product.create({
      data: { businessId: business.id, name: p.name, category: p.category, currentPrice: p.price },
    });
    productIds.push(product.id);
  }
  console.log(`Products: ${productIds.length}`);

  const customerIds: string[] = [];
  for (const p of INDIAN_NAMES) {
    const customer = await prisma.customer.create({
      data: {
        businessId: business.id,
        customerId: `CUST${String(customerIds.length + 1).padStart(3, '0')}`,
        name: p.name,
        email: `${p.name.toLowerCase().replace(' ', '.')}@example.com`,
        phone: `+9199${String(randomInt(10000000, 99999999))}`,
        city: p.city,
        signupDate: randomDate(new Date('2024-01-01'), new Date('2024-06-01')),
        preferredChannel: p.channel as any,
      },
    });
    customerIds.push(customer.id);
  }
  console.log(`Customers: ${customerIds.length}`);

  let orderCount = 0;
  for (let i = 0; i < customerIds.length; i++) {
    const numOrders = i < 3 ? randomInt(3, 6) : randomInt(1, 4);
    for (let o = 0; o < numOrders; o++) {
      const productIdx = randomInt(0, productIds.length - 1);
      const qty = randomInt(1, 3);
      const amount = PRODUCTS[productIdx].price * qty;
      await prisma.order.create({
        data: {
          businessId: business.id,
          orderId: `ORD${String(orderCount + 1).padStart(4, '0')}`,
          customerId: customerIds[i],
          productId: productIds[productIdx],
          amount,
          quantity: qty,
          orderDate: randomDate(new Date('2024-06-01'), new Date('2024-07-15')),
        },
      });
      orderCount++;
    }
  }
  console.log(`Orders: ${orderCount}`);

  for (const cId of customerIds) {
    const agg = await prisma.order.aggregate({
      where: { customerId: cId },
      _count: { id: true },
      _sum: { amount: true },
      _max: { orderDate: true },
    });
    const daysSince = agg._max.orderDate
      ? Math.floor((Date.now() - agg._max.orderDate.getTime()) / (1000 * 60 * 60 * 24))
      : 0;
    await prisma.customer.update({
      where: { id: cId },
      data: {
        totalOrders: agg._count.id,
        totalSpend: agg._sum.amount || 0,
        lastPurchaseDate: agg._max.orderDate,
        daysSinceLastPurchase: daysSince,
      },
    });
  }
  console.log('Customer metrics computed');

  const seg = await prisma.segment.create({
    data: {
      businessId: business.id,
      name: 'Repeat Customers',
      description: 'Customers who have ordered more than once',
      rulesJson: [{ field: 'totalOrders', operator: 'gt', value: 1 }] as any,
      audienceSize: await prisma.customer.count({ where: { businessId: business.id, totalOrders: { gt: 1 } } }),
    },
  });

  const campaign = await prisma.campaign.create({
    data: {
      businessId: business.id,
      segmentId: seg.id,
      channel: 'WHATSAPP',
      message: `☕ Your next coffee is on us! Enjoy 20% off at Brew Coffee House this weekend. Show this message at any outlet.`,
      status: 'DRAFT',
    },
  });
  console.log(`Campaign created: ${campaign.id}`);

  await prisma.businessEvent.createMany({
    data: [
      { businessId: business.id, type: 'NEW_PRODUCT', description: 'Launched seasonal Monsoon Mocha', eventDate: new Date('2024-06-01') },
      { businessId: business.id, type: 'PRICE_HIKE', description: 'Coffee bean prices increased by 8%', eventDate: new Date('2024-06-15'), metadata: { oldPrice: 150, newPrice: 162 } },
      { businessId: business.id, type: 'SEASONAL_SALE', description: 'Monsoon special: 15% off on all beverages', eventDate: new Date('2024-07-01'), metadata: { discount: 15 } },
    ],
  });

  console.log('\n✅ Seed complete!');
  console.log(`   Login: demo@brewchain.com / demo123456`);
  console.log(`   Business: Brew Coffee House (AI mode)`);
  console.log(`   ${customerIds.length} customers, ${orderCount} orders, ${productIds.length} products`);
  console.log(`   Campaign ready with 1 draft campaign`);
  console.log('\nRun: npm run dev -w packages/channel-svc & npm run dev -w packages/api');

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
