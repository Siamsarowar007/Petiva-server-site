const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

dotenv.config();
const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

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
    const postsCollection = db.collection("posts");
    const commentsCollection = db.collection("comments");

    // ✅ Add Post API (with postTime)
    app.post("/posts", async (req, res) => {
      const post = req.body;
      try {
        post.postTime = post.postTime ? new Date(post.postTime) : new Date();
        const result = await postsCollection.insertOne(post);
        res.status(201).json({ insertedId: result.insertedId });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to add post" });
      }
    });
    // search api
    app.get("/posts/search", async (req, res) => {
  const tag = req.query.tag;
  if (!tag) {
    return res.status(400).json({ message: "Tag query is required" });
  }

  try {
    const posts = await postsCollection
      .find({ tag: { $regex: new RegExp(tag, "i") } })
      .sort({ postTime: -1 })
      .toArray();

    res.json(posts);
  } catch (err) {
    res.status(500).json({ message: "Search failed" });
  }
});


    // ✅ Count Post by Email
    app.get("/posts/count", async (req, res) => {
      const email = req.query.email;
      if (!email) return res.status(400).json({ message: "Email is missing" });

      try {
        const count = await postsCollection.countDocuments({
          authorEmail: email,
        });
        res.json({ count });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Count error" });
      }
    });

    // ✅ Get recent posts (limit)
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
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to fetch recent posts" });
      }
    });

    // ✅ Get all posts by email
    app.get("/posts", async (req, res) => {
      const authorEmail = req.query.authorEmail;
      if (!authorEmail) return res.status(400).json({ message: "authorEmail query param is required" });

      try {
        const posts = await postsCollection
          .find({ authorEmail })
          .sort({ postTime: -1 })
          .toArray();
        res.json(posts);
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to fetch posts" });
      }
    });

    // ✅ Delete post
    app.delete("/posts/:id", async (req, res) => {
      const id = req.params.id;
      try {
        const result = await postsCollection.deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount === 0) {
          return res.status(404).json({ message: "Post not found" });
        }
        res.json({ message: "Post deleted successfully" });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to delete post" });
      }
    });

    // --------- Comments API Section ---------

    // ✅ Get comments for a post
    app.get("/comments/:postId", async (req, res) => {
      const { postId } = req.params;
      try {
        const comments = await commentsCollection
          .find({ postId })
          .toArray();
        res.json(comments);
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to fetch comments" });
      }
    });

    // ✅ Report a comment with feedback
    app.post("/comments/report", async (req, res) => {
      const { commentId, feedback } = req.body;
      if (!commentId || !feedback) {
        return res.status(400).json({ message: "Comment ID and feedback required" });
      }
      try {
        const result = await commentsCollection.updateOne(
          { _id: new ObjectId(commentId) },
          {
            $set: {
              isReported: true,
              reportFeedback: feedback,
            },
          }
        );
        if (result.modifiedCount === 0) {
          return res.status(404).json({ message: "Comment not found" });
        }
        res.json({ message: "Comment reported successfully" });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to report comment" });
      }
    });

    // Ping MongoDB
    await client.db("admin").command({ ping: 1 });
    console.log(" Connected to MongoDB");
  } catch (err) {
    console.error(" MongoDB connection error:", err);
  }
}

run().catch(console.dir);

// Root route
app.get("/", (req, res) => {
  res.send("Pet Management Platform Server is running");
});

// Start server
app.listen(port, () => {
  console.log(`🚀 Server is running on port ${port}`);
});
