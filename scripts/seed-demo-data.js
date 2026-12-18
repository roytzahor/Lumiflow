const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const DEFAULT_CATEGORIES = [
  { name: 'כללי', icon: '✨', type: 'expense' },
  { name: 'מזון', icon: '🍽️', type: 'expense' },
  { name: 'דיור', icon: '🏠', type: 'expense' },
  { name: 'תחבורה', icon: '🚗', type: 'expense' },
  { name: 'בילויים', icon: '🎉', type: 'expense' },
  { name: 'בריאות', icon: '💊', type: 'expense' },
  { name: 'קניות', icon: '🛒', type: 'expense' },
];

function utcDate(daysAgo, hour = 9) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo, hour, 0, 0, 0));
}

async function ensureAccountForUser(userId, name, type) {
  const account = await prisma.account.create({
    data: {
      name,
      type,
      balance: 0,
    },
  });

  await prisma.accountMember.create({
    data: {
      userId,
      accountId: account.id,
      role: 'OWNER',
    },
  });

  return account;
}

async function ensureBaseData(user) {
  await prisma.budgetSettings.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      monthlyIncome: 23000,
      needsPercent: 50,
      wantsPercent: 30,
      savingsPercent: 20,
      savingsGoal: 'חופשה משפחתית',
      savingsGoalAmount: 18000,
    },
    update: {
      monthlyIncome: 23000,
      needsPercent: 50,
      wantsPercent: 30,
      savingsPercent: 20,
      savingsGoal: 'חופשה משפחתית',
      savingsGoalAmount: 18000,
    },
  });

  for (const category of DEFAULT_CATEGORIES) {
    await prisma.category.upsert({
      where: { userId_name: { userId: user.id, name: category.name } },
      create: { ...category, isCustom: false, userId: user.id },
      update: {},
    });
  }

  const memberships = await prisma.accountMember.findMany({
    where: { userId: user.id, account: { isArchived: false } },
    include: { account: true },
  });

  const privateAccount = memberships.find((m) => m.account.type === 'PRIVATE')?.account
    ?? await ensureAccountForUser(user.id, 'החשבון האישי שלי', 'PRIVATE');
  const sharedAccount = memberships.find((m) => m.account.type === 'SHARED')?.account
    ?? await ensureAccountForUser(user.id, 'ניהול בית משותף', 'SHARED');

  await prisma.accountContributionPlan.upsert({
    where: { userId_accountId: { userId: user.id, accountId: sharedAccount.id } },
    create: { userId: user.id, accountId: sharedAccount.id, monthlyAmount: 8500 },
    update: { monthlyAmount: 8500 },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { onboardingCompletedAt: new Date() },
  });

  return { privateAccount, sharedAccount };
}

async function clearPreviousDemo(accountIds) {
  await prisma.transaction.deleteMany({
    where: {
      accountId: { in: accountIds },
      description: { startsWith: '[DEMO]' },
    },
  });

  await prisma.recurringTransaction.deleteMany({
    where: {
      accountId: { in: accountIds },
      description: { startsWith: '[DEMO]' },
    },
  });
}

async function seedTransactions(user, privateAccount, sharedAccount) {
  const templates = [
    { amount: 68, category: 'מזון', description: '[DEMO] קפה ומאפה', account: privateAccount },
    { amount: 420, category: 'קניות', description: '[DEMO] קניות סופר שבועיות', account: sharedAccount },
    { amount: 250, category: 'תחבורה', description: '[DEMO] דלק לרכב', account: sharedAccount },
    { amount: 92, category: 'בילויים', description: '[DEMO] סרט זוגי', account: sharedAccount },
    { amount: 130, category: 'בריאות', description: '[DEMO] בית מרקחת', account: privateAccount },
    { amount: 180, category: 'מזון', description: '[DEMO] משלוח ערב', account: privateAccount },
    { amount: 315, category: 'דיור', description: '[DEMO] קניית ציוד לבית', account: sharedAccount },
  ];

  const rows = [];
  for (let i = 0; i < 54; i += 1) {
    const base = templates[i % templates.length];
    const variance = ((i % 5) - 2) * 9;
    rows.push({
      amount: Math.max(25, base.amount + variance),
      category: base.category,
      description: base.description,
      date: utcDate(i, (i % 10) + 8),
      accountId: base.account.id,
      paidByUserId: user.id,
      attributedToUserId: user.id,
    });
  }

  for (const row of rows) {
    await prisma.transaction.create({ data: row });
  }
}

function occurrenceOn(year, month, dayOfMonth) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(dayOfMonth, lastDay), 0, 0, 0, 0));
}

/**
 * Creates the recurring bills plus the occurrences the cron would already have posted since
 * `start`, so "between us" and History include them. `partner` (demo couple only) pays the rent.
 */
async function seedRecurring(user, privateAccount, sharedAccount, partner = null) {
  const start = utcDate(45);
  const now = new Date();
  const recurring = [
    { accountId: sharedAccount.id, amount: 5200, category: 'דיור', description: '[DEMO] שכירות', dayOfMonth: 1, paidBy: partner ?? user },
    { accountId: sharedAccount.id, amount: 430, category: 'חשבונות', description: '[DEMO] חשמל ומים', dayOfMonth: 12, paidBy: user },
    { accountId: privateAccount.id, amount: 59, category: 'בילויים', description: '[DEMO] סטרימינג', dayOfMonth: 18, paidBy: user },
  ];

  for (const item of recurring) {
    const pastRuns = [];
    let year = start.getUTCFullYear();
    let month = start.getUTCMonth();
    let run = occurrenceOn(year, month, item.dayOfMonth);
    while (run <= now) {
      if (run >= start) pastRuns.push(run);
      month += 1;
      if (month > 11) { month = 0; year += 1; }
      run = occurrenceOn(year, month, item.dayOfMonth);
    }

    const created = await prisma.recurringTransaction.create({
      data: {
        amount: item.amount,
        category: item.category,
        description: item.description,
        accountId: item.accountId,
        paidByUserId: item.paidBy.id,
        startDate: start,
        nextRun: run,
        lastRun: pastRuns.at(-1) ?? null,
        dayOfMonth: item.dayOfMonth,
        monthPolicy: 'ROLL_TO_LAST_DAY',
        active: true,
      },
    });

    for (const date of pastRuns) {
      await prisma.transaction.create({
        data: {
          amount: item.amount,
          category: item.category,
          description: item.description,
          date,
          accountId: item.accountId,
          recurringTransactionId: created.id,
          paidByUserId: item.paidBy.id,
          attributedToUserId: item.paidBy.id,
        },
      });
    }
  }
}

// Local-only demo logins for `yarn preview:local` (see docs/LOCAL_PREVIEW.md).
// These are test values for a local Docker database, never real credentials.
const DEMO_PASSWORD = 'lumiflow-demo';
const DEMO_USERS = [
  { email: 'demo@lumiflow.test', name: 'דניאל (דמו)' },
  { email: 'partner@lumiflow.test', name: 'נועה (דמו)' },
];

async function upsertDemoUser({ email, name }) {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  return prisma.user.upsert({
    where: { email },
    update: { name, passwordHash },
    create: {
      email,
      name,
      passwordHash,
      onboardingCompletedAt: new Date(),
      // Skip the first-visit spotlight tour so the dashboard is usable right away.
      welcomeTourCompletedAt: new Date(),
    },
  });
}

/** Adds the partner as a MEMBER of the demo user's shared account (idempotent). */
async function linkPartner(partner, sharedAccount) {
  await prisma.accountMember.upsert({
    where: { userId_accountId: { userId: partner.id, accountId: sharedAccount.id } },
    create: { userId: partner.id, accountId: sharedAccount.id, role: 'MEMBER' },
    update: {},
  });
}

async function seedDemoCouple() {
  const [demo, partner] = await Promise.all(DEMO_USERS.map(upsertDemoUser));
  const { privateAccount, sharedAccount } = await ensureBaseData(demo);
  await clearPreviousDemo([privateAccount.id, sharedAccount.id]);
  // Start "between us" from a clean slate: drop settle-ups made while clicking around.
  await prisma.settlement.deleteMany({ where: { accountId: sharedAccount.id } });
  await linkPartner(partner, sharedAccount);
  await seedTransactions(demo, privateAccount, sharedAccount);
  await seedRecurring(demo, privateAccount, sharedAccount, partner);
  // The partner also gets a private account of their own (no demo spending in it).
  // ensureBaseData reuses the shared account linked above and sets a default plan,
  // so the partner's own monthly contribution is written after it.
  await ensureBaseData(partner);
  await prisma.accountContributionPlan.update({
    where: { userId_accountId: { userId: partner.id, accountId: sharedAccount.id } },
    data: { monthlyAmount: 6500 },
  });
  console.log(`Seeded demo couple. Sign in with ${DEMO_USERS[0].email} / ${DEMO_PASSWORD}`);
  console.log(`Partner login: ${DEMO_USERS[1].email} / ${DEMO_PASSWORD}`);
}

async function resolveUsersToSeed() {
  const emailArg = process.argv.find((arg) => arg.startsWith('--email='))?.split('=')[1];
  if (emailArg) {
    const user = await prisma.user.findUnique({ where: { email: emailArg } });
    if (!user) throw new Error(`User not found for email: ${emailArg}`);
    return [user];
  }

  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    take: 3,
  });
  if (users.length === 0) throw new Error('No users found. Create/sign-in a user first.');
  return users;
}

async function main() {
  if (process.argv.includes('--demo-user')) {
    await seedDemoCouple();
    return;
  }
  const users = await resolveUsersToSeed();
  for (const user of users) {
    const { privateAccount, sharedAccount } = await ensureBaseData(user);
    await clearPreviousDemo([privateAccount.id, sharedAccount.id]);
    await seedTransactions(user, privateAccount, sharedAccount);
    await seedRecurring(user, privateAccount, sharedAccount);
    console.log(`Seeded demo data for ${user.email}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
