import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Seed default settings
  const settings = [
    { key: 'max_coupons_per_day', value: '3', description: 'Maximum coupons a user can create per day' },
    { key: 'max_bonus_coupons', value: '2', description: 'Maximum additional coupon slots via bonus' },
    { key: 'max_matches_per_coupon', value: '10', description: 'Maximum matches per coupon' },
    { key: 'min_matches_per_coupon', value: '1', description: 'Minimum matches per coupon' },
    { key: 'max_total_odds', value: '1500', description: 'Maximum total odds for a coupon' },
    { key: 'bonus_multiplier_value', value: '1.5', description: 'Bonus multiplier value for winnings' },
    { key: 'referral_level_1_percent', value: '10', description: 'Referral level 1 revenue share (%)' },
    { key: 'referral_level_2_percent', value: '7', description: 'Referral level 2 revenue share (%)' },
    { key: 'referral_level_3_percent', value: '5', description: 'Referral level 3 revenue share (%)' },
    { key: 'xp_coupon_created', value: '10', description: 'XP earned for creating a coupon' },
    { key: 'xp_coupon_copied_win', value: '25', description: 'XP earned when someone copies your coupon and wins' },
    { key: 'xp_like_received', value: '2', description: 'XP earned for receiving a like' },
    { key: 'xp_comment', value: '3', description: 'XP earned for commenting' },
    { key: 'xp_follow', value: '5', description: 'XP earned for getting a new follower' },
    { key: 'xp_login', value: '5', description: 'XP earned for daily login' },
    { key: 'xp_per_level', value: '100', description: 'XP needed per level' },
    { key: 'daily_login_base_coins', value: '5', description: 'Base coins earned for daily login' },
    { key: 'streak_bonus_coins_per_day', value: '1', description: 'Additional coins per streak day' },
    { key: 'max_streak_bonus', value: '10', description: 'Maximum streak bonus coins' },
  ];

  for (const setting of settings) {
    await prisma.settings.upsert({
      where: { key: setting.key },
      update: { value: setting.value, description: setting.description },
      create: setting,
    });
  }

  console.log('Settings seeded successfully');

  // Seed default achievements
  const achievements = [
    {
      name: 'first_win',
      description: 'Win your first coupon',
      conditionType: 'wins',
      conditionValue: 1,
      xpReward: 50,
      coinReward: 10,
    },
    {
      name: 'win_streak_5',
      description: 'Win 5 coupons in a row',
      conditionType: 'win_streak',
      conditionValue: 5,
      xpReward: 200,
      coinReward: 50,
    },
    {
      name: 'win_streak_10',
      description: 'Win 10 coupons in a row',
      conditionType: 'win_streak',
      conditionValue: 10,
      xpReward: 500,
      coinReward: 150,
    },
    {
      name: 'social_butterfly',
      description: 'Get 100 followers',
      conditionType: 'followers',
      conditionValue: 100,
      xpReward: 300,
      coinReward: 0,
    },
    {
      name: 'high_roller',
      description: 'Win a coupon with odds over 50',
      conditionType: 'max_odds_win',
      conditionValue: 50,
      xpReward: 400,
      coinReward: 100,
    },
    {
      name: 'consistent_10',
      description: 'Create 10 coupons',
      conditionType: 'coupons_created',
      conditionValue: 10,
      xpReward: 100,
      coinReward: 20,
    },
    {
      name: 'consistent_100',
      description: 'Create 100 coupons',
      conditionType: 'coupons_created',
      conditionValue: 100,
      xpReward: 500,
      coinReward: 100,
    },
    {
      name: 'referral_master',
      description: 'Refer 10 users',
      conditionType: 'referrals',
      conditionValue: 10,
      xpReward: 300,
      coinReward: 50,
    },
    {
      name: 'login_streak_7',
      description: 'Login 7 days in a row',
      conditionType: 'login_streak',
      conditionValue: 7,
      xpReward: 100,
      coinReward: 20,
    },
    {
      name: 'login_streak_30',
      description: 'Login 30 days in a row',
      conditionType: 'login_streak',
      conditionValue: 30,
      xpReward: 500,
      coinReward: 100,
    },
  ];

  for (const achievement of achievements) {
    await prisma.achievement.upsert({
      where: { name: achievement.name },
      update: achievement,
      create: achievement,
    });
  }

  console.log('Achievements seeded successfully');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
