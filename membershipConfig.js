
module.exports = {
  PLAN_PRICES: {
    Silver: 80000,     
    Platinum: 200000,
  },
  PLAN_DURATION_DAYS: 30,
  PLAN_CAPS: {
    Bronze: { postLimit: 5,   canBoost: false, dedicatedSupport: false, spotlight: false },
    Silver: { postLimit: 20,  canBoost: false, dedicatedSupport: false, spotlight: false },
    Gold:   { postLimit: -1,  canBoost: true,  dedicatedSupport: true,  spotlight: false },
    Platinum:{postLimit: -1,  canBoost: true,  dedicatedSupport: true,  spotlight: true },
  },
};

