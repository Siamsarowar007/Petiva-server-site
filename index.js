const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const Stripe = require("stripe");
const { registerMembershipEndpoints } = require("./membership");


//  Config
dotenv.config();
const app = express();
const port = process.env.PORT || 5000;

//  Middleware
app.use(cors());
app.use(express.json());

const admin = require("firebase-admin");


const decodedKey = Buffer.from(process.env.FB_SERVICE_KEY, 'base64').toString('utf8');
const serviceAccount = JSON.parse(decodedKey);

const requireAdmin = (req, res, next) => {
  if (req.decoded?.role !== "admin") {
    return res.status(403).send({ message: "Admin access required" });
  }
  next();
};


admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});


// --- Stripe --
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

//  MongoDB Connection URI
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.soctnyt.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // await client.connect();
    const db = client.db("petiva_user");
    const usersCollection = db.collection("users");
    const postsCollection = db.collection("posts");
    const commentsCollection = db.collection("comments");
    const reportsCollection = db.collection("reports");
    const announcementsCollection = db.collection("announcements");
    const tagsCollection = db.collection("tags");
    const paymentsCollection = db.collection("payments");


    // customMiddlewere

    // verify firebase access token
const verifyFirebaseToken = async (req, res, next) => {
  const authHeader = req.headers?.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).send({ message: "unAuthorized access" });
  }
  const token = authHeader.split(" ")[1];
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    req.decoded = decoded;
    next();
  } catch (error) {
    return res.status(401).send({ message: "unAuthorized access"
});
  }
};

 // verify Admin access token
const veriFyAdmin =async (req , res , next)=>{
  const email = req.decoded.email;
  const query ={email }
  const user = await usersCollection.findOne(query);
  if(!user || user.role !== 'admin'){
    return res.status(403).send({message: 'forbidden access'})
  }
}



 registerMembershipEndpoints(app, { usersCollection, paymentsCollection, stripe });
    // Save user to database on registration
    app.post("/users", async (req, res) => {
      try {
        const user = req.body;

        if (!user?.email || !user?.name) {
          return res
            .status(400)
            .json({ message: "Missing required user info" });
        }

        const query = { email: user.email };

        const update = {
          $setOnInsert: {
            name: user.name,
            photo: user.photo,
            role: "user",
            badge: "Bronze",
            joinedAt: user.created_at ? new Date(user.created_at) : new Date(),
          },
          $set: {
            last_log_in: user.last_log_in
              ? new Date(user.last_log_in)
              : new Date(),
          },
        };

        const options = { upsert: true };

        const result = await usersCollection.updateOne(query, update, options);

        res.status(200).json({
          upserted: result.upsertedCount > 0,
          message:
            result.upsertedCount > 0
              ? "New user created"
              : "User login updated",
        });
      } catch (error) {
        console.error("Save user error:", error);
        res.status(500).json({ message: "Failed to save user" });
      }
    });
      // Get payment history for a user
        app.get('/api/payments', async (req, res) => {
      const userEmail = req.query.email;
      if (!userEmail) {
        return res.status(400).send({ message: "Email parameter is required." });
      }
      try {
        
        const payments = await paymentsCollection.find({ email: userEmail }).sort({ createdAt: -1 }).toArray();
        res.send(payments);
      } catch (error) {
        console.error("Error fetching payment history:", error);
        res.status(500).send({ message: "Internal server error." });
      }
    });

    //  Add Post
    app.post("/posts", async (req, res) => {
      try {
        const post = req.body;
        post.postTime = post.postTime ? new Date(post.postTime) : new Date();
        post.upVote = [];
        post.downVote = [];
        const result = await postsCollection.insertOne(post);
        res.status(201).json({ insertedId: result.insertedId });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to add post" });
      }
    });



    // Get All Posts (Newest First)
    app.get("/all-posts", async (req, res) => {
      try {
        const posts = await postsCollection
          .find()
          .sort({ postTime: -1 })
          .toArray();
        res.json(posts);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to fetch all posts" });
      }
    });

    //  Search Posts by Tag
    app.get("/posts/search", async (req, res) => {
      const tag = req.query.tag;
      if (!tag)
        return res.status(400).json({ message: "Tag query is required" });

      try {
        const posts = await postsCollection
          .find({ tag: { $regex: new RegExp(tag, "i") } })
          .sort({ postTime: -1 })
          .toArray();
        res.json(posts);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Search failed" });
      }
    });

    // Count Posts by Author Email
    app.get("/posts/count", async (req, res) => {
      const email = req.query.email;
      if (!email) return res.status(400).json({ message: "Email is missing" });

      try {
        const count = await postsCollection.countDocuments({
          authorEmail: email,
        });
        res.json({ count });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Count error" });
      }
    });

    //  Get Recent Posts by Email with Limit

    app.get("/recent",verifyFirebaseToken, async (req, res) => {
      const email = req.query.email;
      const limit = parseInt(req.query.limit) || 3;
      if (!email) return res.status(400).json({ message: "Email is required" });

      try {
        const posts = await postsCollection
          .find({ authorEmail: email })
          .sort({ postTime: -1 })
          .limit(limit)
          .toArray();
        res.json(posts);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to fetch recent posts" });
      }
    });

    //  Get All Posts by Author Email
    app.get("/posts",verifyFirebaseToken, async (req, res) => {
      const authorEmail = req.query.authorEmail;
      if (!authorEmail)
        return res.status(400).json({ message: "authorEmail is required" });

      try {
        const posts = await postsCollection
          .find({ authorEmail })
          .sort({ postTime: -1 })
          .toArray();
        res.json(posts);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to fetch posts" });
      }
    });

    //  Get Post by ID
    app.get("/posts/:id",verifyFirebaseToken, async (req, res) => {
      try {
        const id = req.params.id;
        if (!ObjectId.isValid(id))
          return res.status(400).json({ message: "Invalid post ID" });

        const post = await postsCollection.findOne({ _id: new ObjectId(id) });
        if (!post) return res.status(404).json({ message: "Post not found" });

        res.json(post);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to load post" });
      }
    });

    //  Delete Post by ID
    app.delete("/posts/:id", async (req, res) => {
      try {
        const id = req.params.id;
        if (!ObjectId.isValid(id))
          return res.status(400).json({ message: "Invalid post ID" });

        const result = await postsCollection.deleteOne({
          _id: new ObjectId(id),
        });
        if (result.deletedCount === 0)
          return res.status(404).json({ message: "Post not found" });

        res.json({ message: "Post deleted successfully" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to delete post" });
      }
    });

    // Update/Edit a Post by ID
    app.patch("/posts/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const updatedPost = req.body;

        if (!ObjectId.isValid(id))
          return res.status(400).json({ message: "Invalid post ID" });

        const result = await postsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updatedPost }
        );
        if (result.matchedCount === 0)
          return res.status(404).json({ message: "Post not found" });

        res.json({ message: "Post updated successfully" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to update post" });
      }
    });

    //**** */  Announcements ***

    // GET /announcements - fetch all announcements sorted by createdAt desc
    app.get("/announcements", async (req, res) => {
      try {
        const announcements = await announcementsCollection
          .find({})
          .sort({ createdAt: -1 })
          .toArray();

        res.status(200).json(announcements);
      } catch (err) {
        console.error(err);
        res
          .status(500)
          .json({ message: "Server error fetching announcements" });
      }
    });

    // POST /announcements - create new announcement

    app.post("/announcements", async (req, res) => {
      try {
        const { authorName, authorImage, title, description, createdAt } =
          req.body;

        if (!authorName || !title || !description) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        const newAnnouncement = {
          authorName,
          authorImage: authorImage || "", 
          title,
          description,
          createdAt: createdAt ? new Date(createdAt) : new Date(),
        };

        const result = await announcementsCollection.insertOne(newAnnouncement);

        res
          .status(201)
          .json({ insertedId: result.insertedId, ...newAnnouncement });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error creating announcement" });
      }
    });

    // DELETE /announcements/:id 
    app.delete("/announcements/:id", async (req, res) => {
      try {
        const id = req.params.id;
        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ message: "Invalid ID" });
        }

        const result = await announcementsCollection.deleteOne({
          _id: new ObjectId(id),
        });

        if (result.deletedCount === 0) {
          return res.status(404).json({ message: "Announcement not found" });
        }

        res.status(200).json({ message: "Announcement deleted" });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error deleting announcement" });
      }
    });

    // PUT /announcements/:id 
    app.put("/announcements/:id", async (req, res) => {
      try {
        const id = req.params.id;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ message: "Invalid ID" });
        }

        const { title, description } = req.body;

        if (!title || !description) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        const result = await announcementsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { title, description } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "Announcement not found" });
        }

        res.status(200).json({ message: "Announcement updated successfully" });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error updating announcement" });
      }
    });
    // ** Announcements end**

    //  Add a comment
    app.post("/comments", async (req, res) => {
      try {
        const comment = req.body;

        if (!comment?.postId || !comment?.text || !comment?.authorEmail) {
          return res
            .status(400)
            .json({ message: "Missing required comment data" });
        }

        const newComment = {
          ...comment,
          createdAt: new Date(),
        };

        const result = await commentsCollection.insertOne(newComment);
        const inserted = await commentsCollection.findOne({
          _id: result.insertedId,
        });

        res.status(201).json(inserted);
      } catch (error) {
        console.error("Error adding comment:", error);
        res.status(500).json({ message: "Failed to add comment" });
      }
    });

    //  Get comments by postId
    app.get("/comments/:postId", async (req, res) => {
      try {
        const postId = req.params.postId;
        const comments = await commentsCollection
          .find({ postId: postId })
          .sort({ createdAt: -1 })
          .toArray();

        res.status(200).json(comments);
      } catch (error) {
        console.error("Error fetching comments:", error);
        res.status(500).json({ message: "Failed to fetch comments" });
      }
    });
    app.patch("/posts/vote/:id", async (req, res) => {
      const { id } = req.params;
      const { userId, voteType } = req.body;

      if (!userId || !["up", "down"].includes(voteType)) {
        return res.status(400).json({ error: "Invalid vote data" });
      }

      const post = await postsCollection.findOne({ _id: new ObjectId(id) });
      if (!post) return res.status(404).send({ error: "Post not found" });

      const votes = post.votes || {};
      const currentVote = votes[userId];

      if (currentVote === voteType) {
        delete votes[userId];
      } else {
        votes[userId] = voteType;
      }

      await postsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { votes } }
      );

      const upVoteCount = Object.values(votes).filter((v) => v === "up").length;
      const downVoteCount = Object.values(votes).filter(
        (v) => v === "down"
      ).length;

      res.send({
        upVote: upVoteCount,
        downVote: downVoteCount,
        userVote: votes[userId] || null,
      });
    });

    // ***like comment end **

    // Get user role by email

    app.get('/user/:email/role', async (req ,res)=>{
      try{
        const email = req.params.email;
        if (!email){
          return res.status(400).send({message: 'Email is required'});
        }
        const user = await usersCollection.findOne({email});
        if(!user){
          return res.status(404).send({ message: 'User not found'});
        }
        res.send({role: user.role || 'user'});
      } catch (error){
        console.error('Error getting user role:', error);
        res.status(500).send({ message: 'Failed to get role'})
      }
    });

    //  Get total posts and comments for a user
    app.get("/user-stats",verifyFirebaseToken, async (req, res) => {
      const email = req.query.email;
      if (!email) return res.status(400).json({ message: "Email is required" });

      try {
        const totalPosts = await postsCollection.countDocuments({
          authorEmail: email,
        });
        const totalComments = await commentsCollection.countDocuments({
          authorEmail: email,
        });

        res.json({ totalPosts, totalComments });
      } catch (error) {
        console.error("User stats error:", error);
        res.status(500).json({ message: "Failed to fetch user stats" });
      }
    });

    //  Get user by email (to get joinedAt date)
    app.get("/users/:email", async (req, res) => {
      const email = req.params.email;

      try {
        const user = await usersCollection.findOne({ email });
        if (!user) {
          return res.status(404).json({ message: "User not found" });
        }
        res.json(user);
      } catch (err) {
        console.error("Fetch user error:", err);
        res.status(500).json({ message: "Failed to fetch user" });
      }
    });
    //  Create user with joinedAt date
    app.post("/users", async (req, res) => {
      try {
        const user = req.body;
        if (!user?.email || !user?.name) {
          return res
            .status(400)
            .json({ message: "Missing required user info" });
        }

        const existingUser = await usersCollection.findOne({
          email: user.email,
        });
        if (existingUser) {
          return res.status(409).json({ message: "User already exists" });
        }

        const newUser = {
          ...user,
          joinedAt: new Date(), 
        };

        const result = await usersCollection.insertOne(newUser);
        res.status(201).json({ insertedId: result.insertedId });
      } catch (error) {
        console.error("Save user error:", error);
        res.status(500).json({ message: "Failed to save user" });
      }
    });
    app.patch("/users/:email", async (req, res) => {
      const email = req.params.email;
      const updatedData = req.body;

      try {
        const result = await usersCollection.updateOne(
          { email },
          { $set: updatedData },
          { upsert: false }
        );

        res.json({ message: "User updated", matched: result.matchedCount });
      } catch (error) {
        console.error("User update error:", error);
        res.status(500).json({ message: "Failed to update user" });
      }
    });



    // *******

    // Example backend PATCH route (in your Express app.js/index.js)
app.patch("/users/:email", async (req, res) => {
    const email = req.params.email;
    const updateData = req.body; 

    try {
        const result = await usersCollection.updateOne(
            { email: email },
            { $set: updateData },
            { upsert: true } 
        );
        if (result.matchedCount === 0 && result.upsertedCount === 0) {
            return res.status(404).json({ message: "User not found or no changes made." });
        }
        res.json({ message: "Profile updated successfully!" });
    } catch (err) {
        console.error("Update user profile error:", err);
        res.status(500).json({ message: "Failed to update profile." });
        
    }
});



app.patch("/users/:email", async (req, res) => {
  const email = req.params.email;
  const updateData = req.body; 

  if (updateData._id) {
    delete updateData._id;
  }
  
  if (updateData.displayName) { 
      delete updateData.displayName;
  }
  if (updateData.photoURL) { 
      delete updateData.photoURL;
  }
  if (updateData.email) { 
      delete updateData.email;
  }

  try {
    const result = await usersCollection.updateOne(
      { email: email },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
    
      return res.status(404).json({ message: "User not found in database." });
    }

    res.json({ message: "Profile updated successfully!", modifiedCount: result.modifiedCount });
  } catch (err) {
    console.error("Error updating user profile in DB:", err);
    res.status(500).json({ message: "Failed to update profile in database." });
  }
});



app.get("/users/:email", async (req, res) => {
    const email = req.params.email;

    try {
        const user = await usersCollection.findOne({ email }); 
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }
        res.json(user); 
    } catch (err) {
        console.error("Fetch user error:", err);
        res.status(500).json({ message: "Failed to fetch user" });
    }
});


    // *******



    // 1. Get users with optional server-side username search
    app.get("/users",verifyFirebaseToken, async (req, res) => {
      try {
        const search = req.query.search || "";
        const query = search ? { name: { $regex: search, $options: "i" } } : {};
        const users = await usersCollection.find(query).toArray();
        res.json(users);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to fetch users" });
      }
    });

    // 2. Make a user admin by email (PATCH)
    app.patch("/users/make-admin/:email", async (req, res) => {
      try {
        const email = req.params.email;
        const result = await usersCollection.updateOne(
          { email },
          { $set: { isAdmin: true } }
        );
        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "User not found" });
        }
        res.json({ message: "User promoted to admin" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to update user role" });
      }
    });

    // 3. Get all comments for CommentManage
    app.get("/comments/all", async (req, res) => {
      try {
        const comments = await commentsCollection
          .find()
          .sort({ createdAt: -1 })
          .toArray();
        res.json(comments);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to fetch comments" });
      }
    });

    // 4. Delete a comment by id
    app.delete("/comments/:id", async (req, res) => {
      try {
        const id = req.params.id;
        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ message: "Invalid comment ID" });
        }
        const result = await commentsCollection.deleteOne({
          _id: new ObjectId(id),
        });
        if (result.deletedCount === 0) {
          return res.status(404).json({ message: "Comment not found" });
        }
        res.json({ message: "Comment deleted successfully" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to delete comment" });
      }
    });

    // 5. Reported Comments / Activities
    
    app.get("/reports",verifyFirebaseToken, async (req, res) => {
      try {
        const reports = await reportsCollection
          .find()
          .sort({ reportedAt: -1 })
          .toArray();
        res.json(reports);
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to fetch reports" });
      }
    });

    // 6. Delete a report by id
    app.delete("/reports/:id", async (req, res) => {
      try {
        const id = req.params.id;
        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ message: "Invalid report ID" });
        }
        const result = await reportsCollection.deleteOne({
          _id: new ObjectId(id),
        });
        if (result.deletedCount === 0) {
          return res.status(404).json({ message: "Report not found" });
        }
        res.json({ message: "Report deleted successfully" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to delete report" });
      }
    });

    // 7. Update a report 
    app.patch("/reports/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const { status, actionTaken } = req.body; 

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ message: "Invalid report ID" });
        }

        const updateDoc = {};
        if (status) updateDoc.status = status; 
        if (actionTaken) updateDoc.actionTaken = actionTaken;

        const result = await reportsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateDoc }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "Report not found" });
        }

        res.json({ message: "Report updated successfully" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to update report" });
      }
    });

    // 8.  Warn / Block user by email 
    app.patch("/users/warn/:email", async (req, res) => {
      try {
        const email = req.params.email;
        const result = await usersCollection.updateOne(
          { email },
          { $set: { warned: true } }
        );
        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "User not found" });
        }
        res.json({ message: "User warned successfully" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to warn user" });
      }
    });

    app.patch("/users/block/:email", async (req, res) => {
      try {
        const email = req.params.email;
        const result = await usersCollection.updateOne(
          { email },
          { $set: { blocked: true } }
        );
        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "User not found" });
        }
        res.json({ message: "User blocked successfully" });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to block user" });
      }
    });

  


    app.get("/users", async (req, res) => {
      try {
        const search = req.query.search || "";
        const showBanned = req.query.banned === "true";
        const role = req.query.role || "All";
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        const query = {
          ...(search && {
            $or: [
              { name: { $regex: search, $options: "i" } },
              { email: { $regex: search, $options: "i" } },
            ],
          }),
          ...(showBanned ? {} : { status: { $ne: "Banned" } }),
          ...(role !== "All" ? { role: role.toLowerCase() } : {}),
        };

        const usersList = await users
          .find(query)
          .sort({ created_at: -1 })
          .skip(skip)
          .limit(limit)
          .toArray();

        const total = await users.countDocuments(query);

        res.send({ users: usersList, total });
      } catch (error) {
        console.error("GET /users error:", error);
        res.status(500).json({ message: "Server error fetching users" });
      }
    });

    // Make Admin
app.patch("/users/admin/:id",verifyFirebaseToken, async (req, res) => {
  const id = req.params.id;
  const result = await usersCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { role: "admin" } }
  );
  res.send(result);
});

// Remove Admin
app.patch("/users/remove-admin/:id", async (req, res) => {
  const id = req.params.id;
  const result = await usersCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { role: "user" } }
  );
  res.send(result);
});

// Ban user
app.patch("/users/ban/:id", async (req, res) => {
  const id = req.params.id;
  const result = await usersCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: "Banned" } }
  );
  res.send(result);
});

// Unban user
app.patch("/users/restore/:id", async (req, res) => {
  const id = req.params.id;
  const result = await usersCollection.updateOne(
    { _id: new ObjectId(id) },
    { $unset: { status: "" } }
  );
  res.send(result);
});

// Lock user
app.patch("/users/lock/:id", async (req, res) => {
  const id = req.params.id;
  const result = await usersCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { locked: true } }
  );
  res.send(result);
});

// Unlock user
app.patch("/users/unlock/:id", async (req, res) => {
  const id = req.params.id;
  const result = await usersCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { locked: false } }
  );
  res.send(result);
});


app.get("/users/activity/:id", async (req, res) => {
  const id = req.params.id;
  const user = await usersCollection.findOne(
    { _id: new ObjectId(id) },
    { projection: { name: 1, last_log_in: 1, last_profile_update: 1, total_posts: 1, last_logout: 1 } }
  );
  res.send(user);
});

      //  ****end

// report delete
app.delete("/reports/:id", async (req, res) => {
  const { id } = req.params;

  if (!ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid report ID." });
  }

  try {
    const result = await reportsCollection.deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "Report not found." });
    }

    res.json({ message: "Report deleted." });
  } catch (err) {
    console.error("Failed to delete report:", err);
    res.status(500).json({ message: "Failed to delete the report." });
  }
});

// GET /report
app.post("/comments/report", async (req, res) => {
  const { commentId, commentText, commenterEmail, reporterEmail, reason } = req.body;

  if (!commentId || !reason || !reporterEmail || !commentText || !commenterEmail) {
    return res.status(400).json({ message: "Missing required fields" });
  }

  const report = {
    commentId,
    commentText,
    commenterEmail,
    reporterEmail,
    reason,
    reportedAt: new Date(),
    status: "Pending",
  };

  const result = await reportsCollection.insertOne(report);
  res.status(201).json({ message: "Report submitted", id: result.insertedId });
});

    //  GET /reports - 
app.get("/reports", async (req, res) => {
  try {
    const reports = await reportsCollection.find({}).toArray();
    res.json(reports);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "There was a problem fetching the report." });

  }
});


const { ObjectId } = require("mongodb");

// DELETE /comments/:commentId
app.delete("/comments/:commentId", async (req, res) => {
  const { commentId } = req.params;

 
  if (!ObjectId.isValid(commentId)) {
    return res.status(400).json({ message: "Invalid comment ID." });
  }

  try {
  
    const result = await commentsCollection.deleteOne({ _id: new ObjectId(commentId) });

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "Comment not found." });
    }
    await reportsCollection.deleteMany({ commentId });

    res.json({ message: "Comment deleted successfully." });
  } catch (err) {
    console.error("Failed to delete comment:", err);
    res.status(500).json({ message: "Failed to delete the comment." });
  }
});

//  PATCH /users/ban-by-email/:email - 

app.patch("/users/ban-by-email/:email", async (req, res) => {
  const { email } = req.params;
  try {
    const result = await usersCollection.updateOne(
      { email },
      { $set: { status: "Banned" } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ message: "User not found." });
    }

    res.json({ message: `${email} has been banned.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to ban the user." });
  }
});


// Admin Profile Info

app.get("/auth/me", async (req, res) => {
  const email = req.query.email;
  if (!email) {
    return res.status(400).json({ message: "Email is required" });
  }

  const user = await usersCollection.findOne({ email });
  if (!user) return res.status(404).json({ message: "User not found" });

  res.json({
    name: user.name || "Admin",
    email: user.email,
    image: user.image || "",
  });


});

// Count all posts
app.get("/posts/count", async (req, res) => {
  const count = await postsCollection.estimatedDocumentCount();
  res.json({ count });
});

// Count all comments
app.get("/comments/count", async (req, res) => {
  const count = await commentsCollection.estimatedDocumentCount();
  res.json({ count });
});

// Count all users
app.get("/users/count", async (req, res) => {
  const count = await usersCollection.estimatedDocumentCount();
  res.json({ count });
});




// Payment and Membership

app.get("/api/membership/me", async (req, res) => {
  const userEmail = req.query.email || req.user?.email;
  if (!userEmail) {
    return res.status(401).json({ message: "Unauthorized. Please login." });
  }

  try {
    const user = await usersCollection.findOne({ email: userEmail });
    if (!user) {
      
      return res.json({
        membership: {
          plan: "Bronze",
          status: "active",
          startDate: null,
          endDate: null,
          autoRenew: false,
        },
      });
    }

    //  membership  string 
    let membership = user.membership;
    if (!membership || typeof membership !== "object") {
      membership = {
        plan: typeof user.membership === "string" ? user.membership : "Bronze",
        status: "active",
        startDate: null,
        endDate: null,
        autoRenew: false,
      };
    }

    res.json({ membership });
  } catch (err) {
    console.error("membership/me error:", err);
    res.status(500).json({ message: "Server error" });
  }
});



app.post("/api/membership/create-payment-intent", async (req, res) => {
  try {
    const { packageName } = req.body;
    const plan = normalizePlan(packageName);
    if (!plan) {
      return res.status(400).json({ error: "Invalid package name" });
    }

    const amount = PLAN_MAP[plan].stripeAmount; 

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: "bdt",
      payment_method_types: ["card"],
      metadata: { plan },
    });

    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (error) {
    console.error("create-payment-intent error:", error);
    res.status(500).json({ error: error.message });
  }
});


app.post("/api/membership/payments", async (req, res) => {
  try {
    let { email, packageName, transactionId, price } = req.body;
    if (!email || !packageName || !transactionId) {
      return res.status(400).json({ message: "Missing fields." });
    }

    const plan = normalizePlan(packageName);
    if (!plan) {
      return res.status(400).json({ message: "Invalid plan." });
    }

  
    if (typeof price === "string") {
      const m = price.match(/\d+/);
      price = m ? Number(m[0]) : undefined;
    }
    
    if (price == null) {
      price = PLAN_MAP[plan].displayPrice; 
    }

    // membership expired 30 days
    const startDate = new Date();
    const endDate = addDays(startDate, 30);

 
    await usersCollection.updateOne(
      { email },
      {
        $set: {
          membership: {
            plan,
            status: "active",
            startDate,
            endDate,
            autoRenew: false,
          },
          badge: plan,       
          updatedAt: new Date(),
        },
      }
    );

    // payment history paid)
    const doc = {
      email,
      plan,
      price,            
      transactionId,
      method: "Stripe",
      status: "success",
      createdAt: new Date(),
      periodStart: startDate,
      periodEnd: endDate,
    };
    const result = await paymentsCollection.insertOne(doc);

    res.json({
      message: "Membership upgraded",
      insertedId: result.insertedId,
      membership: doc, 
    });
  } catch (err) {
    console.error("membership/payments error:", err);
    res.status(500).json({ message: "Failed to save payment" });
  }
});
// Payment and Membership end

//  GET all tag (public)
app.get("/tags", async (_req, res) => {
  try {
    const tags = await tagsCollection.find({}).sort({ name: 1 }).toArray();
    res.json(tags);
  } catch (err) {
    console.error("GET /tags error:", err);
    res.status(500).json({ message: "Failed to load tags" });
  }
});

//  POST new tag (admin only)
app.post("/tags", requireAdmin, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ message: "Tag name required" });
    }

    const clean = name.trim();
    const slug = slugify(clean);

    // Duplicate check
    const exists = await tagsCollection.findOne({ slug });
    if (exists) {
      return res.status(409).json({ message: "Tag already exists" });
    }

    const doc = {
      name: clean,
      slug,
      createdAt: new Date(),
      createdBy: req.user?.email || "system",
    };

    const result = await tagsCollection.insertOne(doc);
    res.status(201).json({ ...doc, _id: result.insertedId });
  } catch (err) {
    console.error("POST /tags error:", err);
    res.status(500).json({ message: "Failed to add tag" });
  }
});

//  DELETE tag(admin only)
app.delete("/tags/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid tag ID" });
    }

    const result = await tagsCollection.deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "Tag not found" });
    }

    res.json({ message: "Tag deleted", deletedId: id });
  } catch (err) {
    console.error("DELETE /tags/:id error:", err);
    res.status(500).json({ message: "Failed to delete tag" });
  }
});

// *****Tag end

app.get("/users", async (req, res) => { 
    try {
        const search = req.query.search || "";
        const showBanned = req.query.banned === "true";
        const role = req.query.role || "All";
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        const query = {
            ...(search && {
                $or: [
                    { name: { $regex: search, $options: "i" } },
                    { email: { $regex: search, $options: "i" } },
                ],
            }),
            ...(showBanned ? {} : { status: { $ne: "Banned" } }),
            ...(role !== "All" ? { role: role.toLowerCase() } : {}),
        };

        const usersList = await usersCollection 
            .find(query)
            .sort({ created_at: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();

        const total = await usersCollection.countDocuments(query); 
        res.send({ users: usersList, total });
    } catch (error) {
        console.error("GET /users error:", error); 
        res.status(500).json({ message: "Server error fetching users" });
    }
});

    //  MongoDB Connected
    // await client.db("admin").command({ ping: 1 });
    // console.log("Connected to MongoDB");
  } catch (error) {
    console.error("MongoDB connection error:", error);
  }
}


run().catch(console.dir);

//  Root Route
app.get("/", (req, res) => {
  res.send("Pet Management Platform Server is running");
});

//  Start Server
app.listen(port, () => {
  console.log(`🚀 Server is running on port ${port}`);
});