// const { ObjectId } = require("mongodb");

// // ✅ Plan Prices in cents (Stripe জন্য)
// const PLAN_PRICES = {
//   Silver: 80000,     // $800 (USD, cents) বা BDT হলে পয়সা কনভার্ট করবে
//   Gold: 150000,      // $1500
//   Platinum: 200000,  // $2000
// };

// /**
//  * মেম্বারশিপ সম্পর্কিত সব API এন্ডপয়েন্ট রেজিস্টার
//  * @param {Express} app
//  * @param {Object} deps
//  * @param {Collection} deps.usersCollection
//  * @param {Collection} deps.paymentsCollection
//  * @param {Stripe} deps.stripe
//  */
// function registerMembershipEndpoints(app, { usersCollection, paymentsCollection, stripe }) {

//   // ✅ 1. সব প্ল্যান লিস্ট API
//   app.get("/api/membership/plans", async (req, res) => {
//     try {
//       const plans = [
//         { name: "Bronze", price: "Free", features: ["Basic Access", "Bronze Badge"] },
//         { name: "Silver", price: "৳800/month", features: ["20 posts", "Silver Badge"] },
//         { name: "Gold", price: "৳1500/month", features: ["Unlimited posts", "Gold Badge"] },
//         { name: "Platinum", price: "৳2000/month", features: ["All Gold Features", "Homepage Spotlight"] },
//       ];
//       res.send(plans);
//     } catch (err) {
//       console.error("Error loading plans:", err);
//       res.status(500).send({ message: "Failed to load plans" });
//     }
//   });

//   // ✅ 2. Bronze Activation (Free Plan)
//   app.post("/api/membership/activate-bronze", async (req, res) => {
//     try {
//       const { email } = req.body;
//       if (!email) return res.status(400).send({ message: "Email required" });

//       const result = await usersCollection.updateOne(
//         { email },
//         {
//           $set: {
//             membership: "Bronze",
//             badge: "Bronze",
//             updatedAt: new Date(),
//           },
//         }
//       );

//       if (result.matchedCount === 0) {
//         return res.status(404).send({ message: "User not found" });
//       }

//       res.send({ message: "Bronze plan activated" });
//     } catch (err) {
//       console.error("Bronze activation error:", err);
//       res.status(500).send({ message: "Failed to activate Bronze" });
//     }
//   });

//   // ✅ 3. Stripe PaymentIntent তৈরি
//   app.post("/api/membership/create-payment-intent", async (req, res) => {
//     try {
//       const { packageName } = req.body;
//       const planName = normalizePlan(packageName);
//       if (!planName || planName === "Bronze") {
//         return res.status(400).send({ message: "Invalid or free plan" });
//       }

//       const amount = PLAN_PRICES[planName];
//       if (!amount) return res.status(400).send({ message: "Price not found" });

//       const paymentIntent = await stripe.paymentIntents.create({
//         amount,
//         currency: "usd", // যদি BDT সাপোর্ট করো তবে 'bdt' করো
//         payment_method_types: ["card"],
//         metadata: { plan: planName },
//       });

//       res.send({ clientSecret: paymentIntent.client_secret });
//     } catch (err) {
//       console.error("PaymentIntent error:", err);
//       res.status(500).send({ message: "Failed to create payment intent" });
//     }
//   });

//   // ✅ 4. Payment Complete → Membership Upgrade
//   app.post("/api/membership/payments", async (req, res) => {
//     try {
//       const { email, packageName, transactionId } = req.body;
//       const planName = normalizePlan(packageName);
//       if (!planName) return res.status(400).send({ message: "Invalid plan" });

//       // Update user's membership
//       await usersCollection.updateOne(
//         { email },
//         {
//           $set: {
//             membership: planName,
//             badge: planName,
//             updatedAt: new Date(),
//           },
//         }
//       );

//       // Save payment record
//       const paymentDoc = {
//         email,
//         packageName: planName,
//         transactionId,
//         method: "Stripe",
//         status: "success",
//         createdAt: new Date(),
//       };

//       const result = await paymentsCollection.insertOne(paymentDoc);

//       res.send({ message: "Membership upgraded", insertedId: result.insertedId });
//     } catch (err) {
//       console.error("Payment save error:", err);
//       res.status(500).send({ message: "Failed to save payment" });
//     }
//   });
// }

// // ✅ Normalize Plan Name
// function normalizePlan(str = "") {
//   const n = String(str).trim().toLowerCase();
//   if (n === "bronze") return "Bronze";
//   if (n === "silver") return "Silver";
//   if (n === "gold") return "Gold";
//   if (n === "platinum") return "Platinum";
//   return null;
// }

// module.exports = { registerMembershipEndpoints };



// membership.js
const { ObjectId } = require("mongodb");
const { PLAN_PRICES, PLAN_DURATION_DAYS, PLAN_CAPS } = require("./membershipConfig");

// normalize helper
function normalizePlan(str = "") {
  const n = String(str).trim().toLowerCase();
  if (n === "bronze") return "Bronze";
  if (n === "silver") return "Silver";
  if (n === "gold") return "Gold";
  if (n === "platinum") return "Platinum";
  return null;
}

// add days
function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * মেম্বারশিপ এপিআই এন্ডপয়েন্ট রেজিস্টার
 */
function registerMembershipEndpoints(app, { usersCollection, paymentsCollection, stripe }) {

  // ---- Plans list (UI use) ----
  app.get("/api/membership/plans", async (_req, res) => {
    res.send([
      { name: "Bronze",    price: 0,     display: "Free",        caps: PLAN_CAPS.Bronze },
      { name: "Silver",    price: 800,   display: "৳800/month",  caps: PLAN_CAPS.Silver },
      { name: "Gold",      price: 1500,  display: "৳1500/month", caps: PLAN_CAPS.Gold },
      { name: "Platinum",  price: 2000,  display: "৳2000/month", caps: PLAN_CAPS.Platinum },
    ]);
  });

  // ---- Current membership status (by email) ----
  app.get("/api/membership/status", async (req, res) => {
    const email = req.query.email;
    if (!email) return res.status(400).json({ message: "email required" });
    const user = await usersCollection.findOne({ email });
    const membership = user?.membership || {
      plan: "Bronze",
      status: "active",
      startDate: null,
      endDate: null,
      autoRenew: false,
    };
    const caps = PLAN_CAPS[membership.plan] || PLAN_CAPS.Bronze;
    res.json({ membership, caps });
  });

  // ---- Bronze activate (free) ----
  app.post("/api/membership/activate-bronze", async (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: "email required" });

    const result = await usersCollection.updateOne(
      { email },
      {
        $set: {
          membership: {
            plan: "Bronze",
            status: "active",
            startDate: new Date(),
            endDate: null,
            autoRenew: false,
          },
          updatedAt: new Date(),
        },
      }
    );
    if (!result.matchedCount) {
      return res.status(404).json({ message: "user not found" });
    }
    res.json({ message: "Bronze activated" });
  });

  // ---- Stripe PaymentIntent ----
  app.post("/api/membership/create-payment-intent", async (req, res) => {
    const { packageName } = req.body;
    const planName = normalizePlan(packageName);
    if (!planName || planName === "Bronze") {
      return res.status(400).json({ message: "Invalid or free plan" });
    }

    const amount = PLAN_PRICES[planName];
    if (!amount) return res.status(400).json({ message: "No price mapped" });

    try {
      const pi = await stripe.paymentIntents.create({
        amount,
        currency: "bdt", // বা usd
        payment_method_types: ["card"],
        metadata: { plan: planName },
      });
      res.json({ clientSecret: pi.client_secret });
    } catch (err) {
      console.error("PI error:", err);
      res.status(500).json({ message: "stripe error", error: err.message });
    }
  });

  // ---- Payment record + membership upgrade ----
  app.post("/api/membership/payments", async (req, res) => {
    try {
      const { email, packageName, transactionId } = req.body;
      const planName = normalizePlan(packageName);
      if (!planName) return res.status(400).json({ message: "Invalid plan" });
      if (!email || !transactionId) {
        return res.status(400).json({ message: "Missing email or transactionId" });
      }

      const startDate = new Date();
      const endDate = addDays(startDate, PLAN_DURATION_DAYS);

      // update user membership
      await usersCollection.updateOne(
        { email },
        {
          $set: {
            membership: {
              plan: planName,
              status: "active",
              startDate,
              endDate,
              autoRenew: false,
            },
            updatedAt: new Date(),
          },
        },
        { upsert: false }
      );

      // record payment
      await paymentsCollection.insertOne({
        email,
        plan: planName,
        transactionId,
        amount: PLAN_PRICES[planName],
        currency: "bdt",
        method: "Stripe",
        status: "success",
        createdAt: new Date(),
      });

      res.json({ message: "Membership upgraded", success: true });
    } catch (err) {
      console.error("membership/payments error:", err);
      res.status(500).json({ message: "Failed to save payment" });
    }
  });

  // ---- Cancel membership ----
  // mode: 'immediate' → Bronze এখনই
  // mode: 'period_end' → বর্তমান endDate পর্যন্ত active; status=cancelled
  app.patch("/api/membership/cancel", async (req, res) => {
    const { email, mode = "immediate" } = req.body;
    if (!email) return res.status(400).json({ message: "email required" });

    const user = await usersCollection.findOne({ email });
    if (!user) return res.status(404).json({ message: "user not found" });

    if (mode === "period_end" && user.membership?.plan !== "Bronze") {
      await usersCollection.updateOne(
        { email },
        {
          $set: {
            "membership.status": "cancelled",
            "membership.autoRenew": false,
            updatedAt: new Date(),
          },
        }
      );
      return res.json({ message: "Will cancel at period end" });
    }

    // immediate downgrade
    await usersCollection.updateOne(
      { email },
      {
        $set: {
          membership: {
            plan: "Bronze",
            status: "active",
            startDate: new Date(),
            endDate: null,
            autoRenew: false,
          },
          updatedAt: new Date(),
        },
      }
    );
    res.json({ message: "Downgraded to Bronze" });
  });
}

module.exports = { registerMembershipEndpoints };
