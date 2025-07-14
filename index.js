// 📦 Dependencies
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

// 🔐 Config
dotenv.config();
const app = express();
const port = process.env.PORT || 5000;

// 🛡️ Middleware
app.use(cors());
app.use(express.json());

// 🌐 MongoDB Connection URI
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
    await client.connect();
    const db = client.db("petiva_user");
    const usersCollection = db.collection("users");
    const postsCollection = db.collection("posts");
    const commentsCollection = db.collection("comments");
    const announcementsCollection = db.collection("announcements");

    // ✅ ✅ ✅ New: Save user to database on registration
    app.post("/users", async (req, res) => {
      try {
        const user = req.body;
        if (!user?.email || !user?.name) {
          return res
            .status(400)
            .json({ message: "Missing required user info" });
        }

        // Optional: check if user already exists
        const existingUser = await usersCollection.findOne({
          email: user.email,
        });
        if (existingUser) {
          return res.status(409).json({ message: "User already exists" });
        }

        const result = await usersCollection.insertOne(user);
        res.status(201).json({ insertedId: result.insertedId });
      } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to save user" });
      }
    });

    // ✅ Add Post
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

    // ✅ Get All Posts (Newest First)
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

    // ✅ Search Posts by Tag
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

    // ✅ Count Posts by Author Email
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

    // ✅ Get Recent Posts by Email with Limit

    app.get("/recent", async (req, res) => {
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

    // ✅ Get All Posts by Author Email
    app.get("/posts", async (req, res) => {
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

    // ✅ Get Post by ID
    app.get("/posts/:id", async (req, res) => {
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

    // ✅ Delete Post by ID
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

    // ✅ Update/Edit a Post by ID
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

    // ✅ Announcements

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
          authorImage: authorImage || "", // optional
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

    // DELETE /announcements/:id - delete announcement by id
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

    // PUT /announcements/:id - update announcement by id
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
    // ✅ Announcements end

    // ✅ Add a comment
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

        res.status(200).json(comments); // Empty array [] if none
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

    // like comment end **

    // ✅ Get total posts and comments for a user
    app.get("/user-stats", async (req, res) => {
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

    // ✅ Get user by email (to get joinedAt date)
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
    // ✅ Create user with joinedAt date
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
          joinedAt: new Date(), // ✅ add joined date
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


    // ✅ MongoDB Connected
    await client.db("admin").command({ ping: 1 });
    console.log("Connected to MongoDB");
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
