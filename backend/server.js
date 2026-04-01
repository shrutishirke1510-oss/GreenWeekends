const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const dns = require("dns").promises;
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const http = require("http");
const { Server } = require("socket.io");
const { MongoClient, ObjectId } = require("mongodb");
const mongoose = require("mongoose");
const Message = require("./models/Message");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separatorIndex = line.indexOf("=");
    if (separatorIndex <= 0) continue;
    const key = line.slice(0, separatorIndex).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = line.slice(separatorIndex + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(path.join(__dirname, ".env"));

const app = express();
app.use(cors());
app.use(express.json({ limit: "12mb" }));
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: "*" },
});

const PORT = Number(process.env.PORT) || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "greenweekends-dev-secret-change-me";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";
const APP_URL = process.env.APP_URL || "http://localhost:3000";
const uri = process.env.MONGO_URI || "mongodb+srv://shrutishirke1510_db_user:shrutishirke1510@cluster0.8hzqgyd.mongodb.net/greenweekends";
const client = new MongoClient(uri);
let db;
let mailer = null;

const asText = (v) => (typeof v === "string" ? v.trim() : "");
const isValidEmail = (v) => /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(asText(v));
const isStrongPassword = (v) => { const p = String(v || ""); return p.length >= 8 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p); };
const RSVP_STATUSES = new Set(["going", "maybe", "not_going"]);
const GOING_FILTER = { $or: [{ status: "going" }, { status: { $exists: false } }] };
const TREES_PER_PARTICIPANT = 2;

function bookingEventKey(row, fallbackTitle = "") {
  const eventId = asText(row?.eventId);
  const title = asText(fallbackTitle || row?.event).toLowerCase();
  const date = asText(row?.date);
  if (title || date) return `title:${title}::${date}`;
  if (eventId) return `id:${eventId}`;
  return "";
}

function normalizeTreesForBooking(row) {
  const status = asText(row?.status);
  return !status || status === "going" ? TREES_PER_PARTICIPANT : 0;
}

function normalizeEventDateTime(event) {
  const date = asText(event?.date);
  const time = asText(event?.time);
  if (!date) return null;
  const combined = time ? `${date}T${time}` : date;
  const parsed = new Date(combined);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const fallback = new Date(date);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function isEventInPast(event) {
  const when = normalizeEventDateTime(event);
  if (!when) return false;
  return when.getTime() < Date.now();
}

function isEventCompleted(event) {
  const status = asText(event?.status).toLowerCase();
  return status !== "rejected" && isEventInPast(event);
}

async function getRsvpSummary(eventId, currentUserId = "") {
  const [goingRows, maybeRows, notGoingRows, goingUsers, mine] = await Promise.all([
    db.collection("bookings").countDocuments({ eventId, ...GOING_FILTER }),
    db.collection("bookings").countDocuments({ eventId, status: "maybe" }),
    db.collection("bookings").countDocuments({ eventId, status: "not_going" }),
    db.collection("bookings").find({ eventId, ...GOING_FILTER }, { projection: { _id: 1, name: 1, email: 1 } }).limit(30).toArray(),
    currentUserId ? db.collection("bookings").findOne({ eventId, userId: currentUserId }, { projection: { status: 1 } }) : null,
  ]);

  return {
    counts: {
      going: Number(goingRows) || 0,
      maybe: Number(maybeRows) || 0,
      not_going: Number(notGoingRows) || 0,
    },
    goingUsers: goingUsers.map((u) => ({
      id: String(u._id),
      name: asText(u.name) || asText(u.email).split("@")[0],
      email: asText(u.email).toLowerCase(),
    })),
    myStatus: asText(mine?.status) || "",
  };
}

function tokenUser(req) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) return null;
  try {
    const d = jwt.verify(token, JWT_SECRET);
    if (!d?.sub || !isValidEmail(d?.email)) return null;
    return { id: String(d.sub), email: asText(d.email).toLowerCase(), name: asText(d.name), role: asText(d.role) || "user" };
  } catch { return null; }
}

function parseSocketToken(raw) {
  const value = asText(raw);
  if (!value) return "";
  if (value.toLowerCase().startsWith("bearer ")) {
    return value.slice(7).trim();
  }
  return value;
}

function auth(req, res, next) { const u = tokenUser(req); if (!u) return res.status(401).json({ success: false, message: "Authentication required" }); req.user = u; next(); }
function admin(req, res, next) { if (req.user?.role !== "admin") return res.status(403).json({ success: false, message: "Admin access required" }); next(); }
function organizer(req, res, next) { if (!["organizer", "admin"].includes(asText(req.user?.role).toLowerCase())) return res.status(403).json({ success: false, message: "Organizer access required" }); next(); }
function ensureDb(req, res, next) { if (!db) return res.status(503).json({ success: false, message: "Database not connected" }); next(); }
function signAuthToken(user) { return jwt.sign({ sub: String(user._id), email: asText(user.email).toLowerCase(), name: asText(user.name), role: asText(user.role) || "user" }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }); }
function blockedDomain(domain) { return new Set(["example.com","example.org","example.net","test.com","invalid.com","mailinator.com","tempmail.com"]).has(domain); }
function isLikelyPersonalEmail(email) {
  const localPart = asText(email).toLowerCase().split("@")[0] || "";
  if (!localPart || localPart.length < 2) return false;
  const blockedLocalParts = new Set([
    "admin",
    "administrator",
    "contact",
    "demo",
    "fake",
    "help",
    "info",
    "mail",
    "noreply",
    "no-reply",
    "null",
    "owner",
    "root",
    "sales",
    "support",
    "team",
    "temp",
    "test",
    "user",
    "webmaster",
  ]);
  return !blockedLocalParts.has(localPart);
}
async function validEmailDomain(email) {
  const domain = asText(email).toLowerCase().split("@")[1] || "";
  if (!domain || blockedDomain(domain)) return false;
  try { const mx = await dns.resolveMx(domain); if (mx?.length) return true; } catch {}
  try { const a = await dns.resolve4(domain); if (a?.length) return true; } catch {}
  try { const aaaa = await dns.resolve6(domain); if (aaaa?.length) return true; } catch {}
  return false;
}

async function createNotification(email, type, title, body, meta = {}) {
  if (!db || !isValidEmail(email)) return;
  await db.collection("notifications").insertOne({
    email: email.toLowerCase(),
    type: asText(type) || "info",
    title: asText(title),
    body: asText(body),
    meta,
    read: false,
    createdAt: new Date(),
  });
}

async function createNotificationsForEmails(emails, type, title, body, meta = {}) {
  const uniqueEmails = [...new Set((emails || []).map((value) => asText(value).toLowerCase()).filter(isValidEmail))];
  await Promise.all(uniqueEmails.map((email) => createNotification(email, type, title, body, meta)));
}

async function sendEmailIfConfigured({ to, subject, text, html }) {
  if (!mailer || !isValidEmail(to)) return false;
  await mailer.sendMail({
    from: process.env.SMTP_FROM || "no-reply@greenweekends.local",
    to,
    subject,
    text,
    html,
  });
  return true;
}

async function boot() {
  await client.connect();
  db = client.db("greenweekends");
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  await db.collection("bookings").createIndex(
    { eventId: 1, email: 1 },
    {
      unique: true,
      partialFilterExpression: {
        eventId: { $type: "string" },
        email: { $type: "string" },
      },
    }
  );
  await db.collection("bookings").createIndex(
    { eventId: 1, userId: 1 },
    { unique: true, partialFilterExpression: { userId: { $type: "string" } } }
  );
  await db.collection("bookings").createIndex({ eventId: 1, status: 1 });
  await db.collection("notifications").createIndex({ email: 1, createdAt: -1 });
  await db.collection("event_feedback").createIndex({ eventId: 1, email: 1 }, { unique: true });
  await db.collection("event_feedback").createIndex({ eventId: 1, createdAt: -1 });
  console.log("MongoClient Connected");
}
boot().catch((e) => console.error("MongoClient Error:", e));
mongoose.connect(uri).then(() => console.log("Mongoose Connected")).catch((e) => console.log("Mongoose Error:", e));

if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
  mailer = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: String(process.env.SMTP_SECURE || "").toLowerCase() === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

io.use((socket, next) => {
  try {
    const token = parseSocketToken(socket.handshake?.auth?.token || socket.handshake?.headers?.authorization);
    if (!token) return next(new Error("Authentication required"));
    const decoded = jwt.verify(token, JWT_SECRET);
    const email = asText(decoded?.email).toLowerCase();
    if (!decoded?.sub || !isValidEmail(email)) return next(new Error("Invalid token"));
    socket.user = {
      id: String(decoded.sub),
      email,
      name: asText(decoded.name),
      role: asText(decoded.role) || "user",
    };
    return next();
  } catch (err) {
    return next(new Error("Invalid token"));
  }
});

function emitPresence(eventId) {
  const roomName = `event:${eventId}`;
  const socketIds = io.sockets.adapter.rooms.get(roomName) || new Set();
  const participantMap = new Map();
  socketIds.forEach((id) => {
    const sock = io.sockets.sockets.get(id);
    const email = asText(sock?.user?.email).toLowerCase();
    if (!isValidEmail(email)) return;
    participantMap.set(email, {
      email,
      name: asText(sock?.user?.name) || email.split("@")[0],
    });
  });
  io.to(roomName).emit("chat:presence", {
    eventId: String(eventId),
    count: participantMap.size,
    participants: Array.from(participantMap.values()).slice(0, 20),
  });
}

io.on("connection", (socket) => {
  socket.on("chat:join", async ({ eventId }) => {
    const safeEventId = asText(eventId);
    if (!ObjectId.isValid(safeEventId) || !socket.user?.email || !db) return;
    try {
      const isBooked = await db.collection("bookings").findOne({ eventId: safeEventId, email: socket.user.email, ...GOING_FILTER });
      if (!isBooked) return;
      socket.join(`event:${safeEventId}`);
      socket.data.activeEventId = safeEventId;
      emitPresence(safeEventId);
    } catch (err) {}
  });

  socket.on("chat:typing", ({ eventId, isTyping }) => {
    const safeEventId = asText(eventId);
    if (!ObjectId.isValid(safeEventId)) return;
    if (!socket.rooms.has(`event:${safeEventId}`)) return;
    socket.to(`event:${safeEventId}`).emit("chat:typing", {
      eventId: safeEventId,
      email: socket.user?.email,
      name: socket.user?.name || "",
      isTyping: Boolean(isTyping),
    });
  });

  socket.on("disconnect", () => {
    const activeEventId = asText(socket?.data?.activeEventId);
    if (activeEventId) {
      emitPresence(activeEventId);
    }
  });
});

app.post("/register", ensureDb, async (req, res) => {
  try {
    const name = asText(req.body.name); const email = asText(req.body.email).toLowerCase(); const password = String(req.body.password || "");
    if (!name || !isValidEmail(email) || !isStrongPassword(password)) return res.status(400).json({ success: false, message: "Provide valid name, email, and strong password" });
    if (!isLikelyPersonalEmail(email)) return res.status(400).json({ success: false, message: "Use a personal email address." });
    if (!(await validEmailDomain(email))) return res.status(400).json({ success: false, message: "Use a valid real email domain" });
    const existingUser = await db.collection("users").findOne({ email });
    if (existingUser) {
      return res.status(409).json({ success: false, message: "Email already registered" });
    }
    const admins = new Set(String(process.env.ADMIN_EMAILS || "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean));
    const hashedPassword = await bcrypt.hash(password, 12);
    await db.collection("users").insertOne({
      name,
      email,
      password: hashedPassword,
      role: admins.has(email) ? "admin" : "user",
      isVerified: true,
      updatedAt: new Date(),
      createdAt: new Date(),
    });

    return res.status(201).json({
      success: true,
      message: "Registration successful. You can now login.",
    });
  } catch (e) { console.error("Register Error:", e); return res.status(500).json({ success: false, message: "Registration failed" }); }
});

app.get("/verify-email", ensureDb, async (req, res) => {
  try {
    const token = asText(req.query.token); if (!token) return res.status(400).json({ success: false, message: "Verification token is required" });
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const user = await db.collection("users").findOne({ verificationTokenHash: hash, verificationTokenExpiresAt: { $gt: new Date() } });
    if (!user) return res.status(400).json({ success: false, message: "Invalid or expired verification link" });
    await db.collection("users").updateOne({ _id: user._id }, { $set: { isVerified: true, updatedAt: new Date() }, $unset: { verificationTokenHash: "", verificationTokenExpiresAt: "" } });
    return res.json({ success: true, message: "Email verified successfully" });
  } catch (e) { console.error("Verify Error:", e); return res.status(500).json({ success: false, message: "Verification failed" }); }
});

app.post("/login", ensureDb, async (req, res) => {
  try {
    const email = asText(req.body.email).toLowerCase(); const password = String(req.body.password || "");
    if (!isValidEmail(email) || !password) return res.status(400).json({ success: false, message: "Email and password are required" });
    const user = await db.collection("users").findOne({ email });
    if (!user || !(await bcrypt.compare(password, String(user.password || "")))) return res.status(401).json({ success: false, message: "Invalid credentials" });
    if (user.isVerified === false) return res.status(403).json({ success: false, message: "Please verify your email before login" });
    const token = signAuthToken(user);
    return res.json({ success: true, token, user: { name: asText(user.name), email: asText(user.email).toLowerCase(), role: asText(user.role) || "user", profilePhoto: asText(user.profilePhoto), title: asText(user.title), createdAt: user.createdAt || null } });
  } catch (e) { console.error("Login Error:", e); return res.status(500).json({ success: false, message: "Login failed" }); }
});

app.get("/events", ensureDb, async (req, res) => {
  try {
    const u = tokenUser(req); const status = asText(req.query.status).toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1); const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 1000)); const paginate = Number(req.query.page) > 0 || Number(req.query.limit) > 0;
    const query = {};
    if (u?.role === "admin") {
      if (status) query.status = status;
    } else if (status) {
      query.status = status;
    } else {
      // Public feed for normal users: show all visible events except rejected.
      query.status = { $ne: "rejected" };
    }
    const [events, total, rsvpRows] = await Promise.all([
      db.collection("events").find(query).sort({ createdAt: -1 }).skip(paginate ? (page - 1) * limit : 0).limit(paginate ? limit : 0).toArray(),
      db.collection("events").countDocuments(query),
      db.collection("bookings").aggregate([
        {
          $addFields: {
            normalizedStatus: {
              $cond: [{ $ifNull: ["$status", false] }, "$status", "going"],
            },
          },
        },
        {
          $group: {
            _id: { eventId: "$eventId", status: "$normalizedStatus" },
            count: { $sum: 1 },
          },
        },
      ]).toArray(),
    ]);
    const summaryByEvent = new Map();
    rsvpRows.forEach((row) => {
      const eventId = asText(row?._id?.eventId);
      const status = asText(row?._id?.status);
      if (!eventId || !RSVP_STATUSES.has(status)) return;
      const current = summaryByEvent.get(eventId) || { going: 0, maybe: 0, not_going: 0 };
      current[status] = Number(row.count) || 0;
      summaryByEvent.set(eventId, current);
    });

    let myRsvpByEvent = new Map();
    if (u?.id) {
      const rows = await db.collection("bookings").find(
        { $or: [{ userId: u.id }, { email: u.email }] },
        { projection: { eventId: 1, status: 1 } }
      ).toArray();
      myRsvpByEvent = new Map(rows.map((x) => [asText(x.eventId), asText(x.status) || "going"]));
    } else if (u?.email) {
      const rows = await db.collection("bookings").find(
        { email: u.email },
        { projection: { eventId: 1, status: 1 } }
      ).toArray();
      myRsvpByEvent = new Map(rows.map((x) => [asText(x.eventId), asText(x.status) || "going"]));
    }

    const data = events.map((e) => {
      const id = String(e._id);
      const rsvpCounts = summaryByEvent.get(id) || { going: 0, maybe: 0, not_going: 0 };
      const myRsvpStatus = myRsvpByEvent.get(id) || "";
      return {
        ...e,
        participantCount: Number(rsvpCounts.going) || 0,
        rsvpCounts,
        myRsvpStatus,
        isBooked: myRsvpStatus === "going",
      };
    });
    if (paginate) return res.json({ success: true, items: data, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
    return res.json(data);
  } catch (e) { console.error("Events Fetch Error:", e); return res.status(500).json({ success: false, message: "Failed to fetch events" }); }
});

app.post("/events", ensureDb, auth, async (req, res) => {
  try {
    const title = asText(req.body.title), description = asText(req.body.description), date = asText(req.body.date), time = asText(req.body.time), location = asText(req.body.location), city = asText(req.body.city);
    const maxParticipants = Number(req.body.maxParticipants), goal = Number(req.body.goal), tags = Array.isArray(req.body.tags) ? req.body.tags.filter(Boolean).slice(0, 3) : [];
    if (!title || !description || !date || !time || !location || !city || !maxParticipants || !goal) return res.status(400).json({ success: false, message: "Missing required fields" });
    if (!Number.isInteger(maxParticipants) || maxParticipants < 1) return res.status(400).json({ success: false, message: "Invalid max participants" });
    if (req.user.role === "user") {
      await db.collection("users").updateOne(
        { email: req.user.email },
        { $set: { role: "organizer", updatedAt: new Date() } }
      );
    }
    const event = { title, description, date, time, location: `${location}, ${city}`, impact: `Target ${goal} trees`, category: tags[0] || "Plantation", tags, maxParticipants, goal, image: asText(req.body.image), createdBy: req.user.email, status: "pending", createdAt: new Date(), updatedAt: new Date() };
    const r = await db.collection("events").insertOne(event);
    const admins = await db.collection("users").find({ role: "admin" }, { projection: { email: 1 } }).toArray();
    await Promise.all(
      admins.map((entry) =>
        createNotification(
          asText(entry.email).toLowerCase(),
          "event_pending",
          "New event awaiting approval",
          `${title} requires review`,
          { eventId: String(r.insertedId) }
        )
      )
    );
    return res.status(201).json({ success: true, eventId: r.insertedId, message: "Event submitted for approval" });
  } catch (e) { console.error("Create Event Error:", e); return res.status(500).json({ success: false, message: "Failed to create event" }); }
});

app.patch("/events/:eventId/approve", ensureDb, auth, admin, async (req, res) => {
  try {
    const { eventId } = req.params; const action = asText(req.body.action).toLowerCase();
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event ID" });
    if (!["approve", "reject"].includes(action)) return res.status(400).json({ success: false, message: "Action must be approve or reject" });
    const status = action === "approve" ? "approved" : "rejected";
    const r = await db.collection("events").findOneAndUpdate({ _id: new ObjectId(eventId) }, { $set: { status, reviewedAt: new Date(), reviewedBy: req.user.email } }, { returnDocument: "after" });
    const event = r?.value || r; if (!event?._id) return res.status(404).json({ success: false, message: "Event not found" });
    await createNotification(
      asText(event.createdBy).toLowerCase(),
      "event_review",
      `Event ${status}`,
      `${asText(event.title)} has been ${status}.`,
      { eventId: String(event._id), status }
    );
    return res.json({ success: true, message: `Event ${status}`, event });
  } catch (e) { console.error("Approval Error:", e); return res.status(500).json({ success: false, message: "Failed to update event status" }); }
});

app.post("/book-event", ensureDb, auth, async (req, res) => {
  try {
    const eventId = asText(req.body.eventId);
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event ID" });
    const event = await db.collection("events").findOne({ _id: new ObjectId(eventId) });
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    if (isEventInPast(event)) return res.status(400).json({ success: false, message: "Cannot RSVP to a past event" });

    const cap = Number(event.maxParticipants) || 0;
    const alreadyGoing = await db.collection("bookings").findOne({
      $and: [
        { eventId },
        { $or: [{ userId: req.user.id }, { email: req.user.email }] },
        GOING_FILTER,
      ],
    });
    if (cap > 0 && !alreadyGoing) {
      const goingCount = await db.collection("bookings").countDocuments({ eventId, ...GOING_FILTER });
      if (goingCount >= cap) return res.status(409).json({ success: false, message: "Event capacity reached" });
    }

    await db.collection("bookings").updateOne(
      { eventId, $or: [{ userId: req.user.id }, { email: req.user.email }] },
      {
        $set: {
          eventId,
          userId: req.user.id,
          email: req.user.email,
          name: req.user.name || req.user.email.split("@")[0],
          event: asText(event.title),
          date: asText(event.date),
          status: "going",
          treesPlanted: TREES_PER_PARTICIPANT,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );
    const summary = await getRsvpSummary(eventId, req.user.id);
    await createNotification(req.user.email, "booking_confirmed", "RSVP updated", `You are going to ${asText(event.title)}.`, { eventId, status: "going" });
    if (asText(event.createdBy).toLowerCase() !== req.user.email) {
      await createNotification(
        asText(event.createdBy).toLowerCase(),
        "event_joined",
        "New participant joined",
        `${req.user.name || req.user.email.split("@")[0]} joined your event ${asText(event.title)}.`,
        { eventId, joinedBy: req.user.email, status: "going" }
      );
    }
    return res.json({ success: true, message: "RSVP set to going", eventId, myStatus: "going", ...summary });
  } catch (e) {
    console.error("Book Event Error:", e);
    return res.status(500).json({ success: false, message: "Failed to set RSVP" });
  }
});

app.post("/api/rsvp", ensureDb, auth, async (req, res) => {
  try {
    const eventId = asText(req.body.eventId);
    const status = asText(req.body.status);
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event id" });
    if (!RSVP_STATUSES.has(status)) return res.status(400).json({ success: false, message: "Invalid RSVP status" });

    const event = await db.collection("events").findOne({ _id: new ObjectId(eventId) });
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    if (isEventInPast(event)) return res.status(400).json({ success: false, message: "Cannot RSVP to a past event" });

    const existing = await db.collection("bookings").findOne({ eventId, $or: [{ userId: req.user.id }, { email: req.user.email }] });
    const prevStatus = asText(existing?.status) || "going";

    const cap = Number(event.maxParticipants) || 0;
    if (status === "going" && cap > 0 && prevStatus !== "going") {
      const goingCount = await db.collection("bookings").countDocuments({ eventId, ...GOING_FILTER });
      if (goingCount >= cap) return res.status(409).json({ success: false, message: "Event capacity reached" });
    }

    await db.collection("bookings").updateOne(
      { eventId, $or: [{ userId: req.user.id }, { email: req.user.email }] },
      {
        $set: {
          eventId,
          userId: req.user.id,
          email: req.user.email,
          name: req.user.name || req.user.email.split("@")[0],
          event: asText(event.title),
          date: asText(event.date),
          status,
          treesPlanted: status === "going" ? TREES_PER_PARTICIPANT : 0,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );

    const summary = await getRsvpSummary(eventId, req.user.id);
    if (status === "going" && prevStatus !== "going" && asText(event.createdBy).toLowerCase() !== req.user.email) {
      await createNotification(
        asText(event.createdBy).toLowerCase(),
        "event_joined",
        "New participant joined",
        `${req.user.name || req.user.email.split("@")[0]} joined your event ${asText(event.title)}.`,
        { eventId, joinedBy: req.user.email, status: "going" }
      );
    }
    return res.json({
      success: true,
      message: "RSVP updated",
      eventId,
      myStatus: status,
      ...summary,
    });
  } catch (e) {
    console.error("RSVP Upsert Error:", e);
    return res.status(500).json({ success: false, message: "Failed to update RSVP" });
  }
});

app.get("/api/rsvp/:eventId", ensureDb, async (req, res) => {
  try {
    const eventId = asText(req.params.eventId);
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event id" });
    const current = tokenUser(req);
    const summary = await getRsvpSummary(eventId, current?.id || "");
    return res.json({
      success: true,
      eventId,
      totalGoing: summary.counts.going,
      totalMaybe: summary.counts.maybe,
      totalNotGoing: summary.counts.not_going,
      goingUsers: summary.goingUsers,
      myStatus: summary.myStatus,
    });
  } catch (e) {
    console.error("RSVP Fetch Error:", e);
    return res.status(500).json({ success: false, message: "Failed to fetch RSVP" });
  }
});

app.get("/bookings", ensureDb, auth, async (req, res) => {
  const rows = await db.collection("bookings")
    .find({ email: req.user.email, ...GOING_FILTER })
    .sort({ createdAt: -1 })
    .toArray();
  const latestByEvent = new Map();
  rows.forEach((row, index) => {
    const key = bookingEventKey(row) || `row:${index}`;
    const timestamp = new Date(row?.updatedAt || row?.createdAt || row?.date || 0).getTime();
    const normalizedTimestamp = Number.isFinite(timestamp) ? timestamp : 0;
    if (!latestByEvent.has(key) || normalizedTimestamp >= latestByEvent.get(key).timestamp) {
      latestByEvent.set(key, { row: { ...row, treesPlanted: TREES_PER_PARTICIPANT }, timestamp: normalizedTimestamp });
    }
  });
  res.json(Array.from(latestByEvent.values()).map((item) => item.row));
});
app.get("/dashboard-stats", ensureDb, auth, async (req, res) => {
  const [totalUsers, totalEvents, all, myParticipationAgg] = await Promise.all([
    db.collection("users").countDocuments({}),
    db.collection("events").countDocuments({}),
    db.collection("events").find({}).toArray(),
    db.collection("bookings").aggregate([
      { $match: { email: req.user.email, ...GOING_FILTER } },
      {
        $addFields: {
          eventObjId: {
            $convert: { input: "$eventId", to: "objectId", onError: null, onNull: null },
          },
        },
      },
      { $match: { eventObjId: { $ne: null } } },
      {
        $lookup: {
          from: "events",
          localField: "eventObjId",
          foreignField: "_id",
          as: "eventDoc",
        },
      },
      { $match: { "eventDoc.0": { $exists: true } } },
      { $group: { _id: "$eventObjId" } },
      { $count: "count" },
    ]).toArray(),
  ]);
  const myParticipations = Number(myParticipationAgg?.[0]?.count) || 0;
  const totalGoalTrees = all.reduce((s, e) => s + (Number(e.goal) || 0), 0); const citiesReached = new Set(all.map((e) => asText(e.location).split(",")[0].trim()).filter(Boolean)).size;
  res.json({ success: true, totalUsers, totalEvents, totalGoalTrees, citiesReached, myParticipations });
});
app.get("/admin/dashboard", ensureDb, auth, admin, async (req, res) => {
  const [totalUsers, pendingEvents, approvedEvents, rejectedEvents, totalBookings] = await Promise.all([db.collection("users").countDocuments({}), db.collection("events").countDocuments({ status: "pending" }), db.collection("events").countDocuments({ status: "approved" }), db.collection("events").countDocuments({ status: "rejected" }), db.collection("bookings").countDocuments({})]);
  const pendingEventsList = await db.collection("events").find({ status: "pending" }).sort({ createdAt: -1 }).limit(10).toArray();
  const roleDistributionRows = await db.collection("users").aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]).toArray();
  const roleDistribution = roleDistributionRows.reduce((acc, row) => {
    acc[String(row._id || "user")] = Number(row.count) || 0;
    return acc;
  }, {});
  res.json({ success: true, stats: { totalUsers, pendingEvents, approvedEvents, rejectedEvents, totalBookings, roleDistribution }, pendingEventsList });
});

app.get("/admin/users", ensureDb, auth, admin, async (req, res) => {
  try {
    const q = asText(req.query.q).toLowerCase();
    const filter = q
      ? { $or: [{ email: { $regex: q, $options: "i" } }, { name: { $regex: q, $options: "i" } }] }
      : {};
    const users = await db
      .collection("users")
      .find(filter, { projection: { password: 0, verificationTokenHash: 0, verificationTokenExpiresAt: 0 } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    return res.json({ success: true, items: users });
  } catch (e) {
    console.error("Admin Users Error:", e);
    return res.status(500).json({ success: false, message: "Failed to fetch users" });
  }
});

app.patch("/admin/users/:userId/role", ensureDb, auth, admin, async (req, res) => {
  try {
    const { userId } = req.params;
    const nextRole = asText(req.body.role).toLowerCase();
    if (!ObjectId.isValid(userId)) return res.status(400).json({ success: false, message: "Invalid user id" });
    if (!["admin", "organizer", "user"].includes(nextRole)) {
      return res.status(400).json({ success: false, message: "Role must be admin, organizer, or user" });
    }

    const target = await db.collection("users").findOne({ _id: new ObjectId(userId) });
    if (!target) return res.status(404).json({ success: false, message: "User not found" });
    if (asText(target.email).toLowerCase() === req.user.email && nextRole !== "admin") {
      return res.status(400).json({ success: false, message: "You cannot remove your own admin role" });
    }

    await db.collection("users").updateOne(
      { _id: new ObjectId(userId) },
      { $set: { role: nextRole, updatedAt: new Date() } }
    );
    await createNotification(
      asText(target.email).toLowerCase(),
      "role_updated",
      "Account role updated",
      `Your role is now ${nextRole}.`,
      { role: nextRole }
    );
    return res.json({ success: true });
  } catch (e) {
    console.error("Admin Role Update Error:", e);
    return res.status(500).json({ success: false, message: "Failed to update role" });
  }
});

app.patch("/admin/events/:eventId", ensureDb, auth, admin, async (req, res) => {
  try {
    const { eventId } = req.params;
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event id" });

    const update = { updatedAt: new Date() };
    const title = asText(req.body.title);
    const description = asText(req.body.description);
    const date = asText(req.body.date);
    const time = asText(req.body.time);
    const location = asText(req.body.location);
    const image = asText(req.body.image);
    const status = asText(req.body.status).toLowerCase();
    const maxParticipants = Number(req.body.maxParticipants);
    const goal = Number(req.body.goal);

    if (title) update.title = title;
    if (description) update.description = description;
    if (date) update.date = date;
    if (time) update.time = time;
    if (location) update.location = location;
    if (image || image === "") update.image = image;
    if (["pending", "approved", "rejected"].includes(status)) update.status = status;
    if (Number.isInteger(maxParticipants) && maxParticipants > 0) update.maxParticipants = maxParticipants;
    if (Number.isFinite(goal) && goal > 0) {
      update.goal = goal;
      update.impact = `Target ${goal} trees`;
    }

    const result = await db.collection("events").findOneAndUpdate(
      { _id: new ObjectId(eventId) },
      { $set: update },
      { returnDocument: "after" }
    );
    const event = result?.value || result;
    if (!event?._id) return res.status(404).json({ success: false, message: "Event not found" });
    return res.json({ success: true, event });
  } catch (e) {
    console.error("Admin Event Update Error:", e);
    return res.status(500).json({ success: false, message: "Failed to update event" });
  }
});

app.delete("/admin/events/:eventId", ensureDb, auth, admin, async (req, res) => {
  try {
    const { eventId } = req.params;
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event id" });
    const event = await db.collection("events").findOne({ _id: new ObjectId(eventId) });
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });

    await Promise.all([
      db.collection("events").deleteOne({ _id: new ObjectId(eventId) }),
      db.collection("bookings").deleteMany({ eventId: String(eventId) }),
      db.collection("notifications").deleteMany({ "meta.eventId": String(eventId) }),
      Message.deleteMany({ eventId: new mongoose.Types.ObjectId(eventId) }),
    ]);

    await createNotification(
      asText(event.createdBy).toLowerCase(),
      "event_deleted",
      "Event removed",
      `${asText(event.title)} was removed by admin.`,
      { eventId: String(eventId) }
    );

    return res.json({ success: true });
  } catch (e) {
    console.error("Admin Event Delete Error:", e);
    return res.status(500).json({ success: false, message: "Failed to delete event" });
  }
});
app.post("/admin/send-reminders", ensureDb, auth, admin, async (req, res) => {
  try {
    const now = new Date();
    const next24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const events = await db.collection("events").find({ status: "approved" }).toArray();
    let remindersSent = 0;

    for (const event of events) {
      const eventDate = new Date(event.date);
      if (Number.isNaN(eventDate.getTime())) continue;
      if (eventDate < now || eventDate > next24h) continue;

      const eventId = String(event._id);
      const bookings = await db.collection("bookings").find({ eventId, ...GOING_FILTER }).toArray();

      for (const booking of bookings) {
        const to = asText(booking.email).toLowerCase();
        if (!isValidEmail(to)) continue;

        await createNotification(
          to,
          "event_reminder",
          "Upcoming event reminder",
          `${asText(event.title)} starts within 24 hours.`,
          { eventId }
        );
        await sendEmailIfConfigured({
          to,
          subject: "Event reminder - GreenWeekends",
          text: `${asText(event.title)} starts soon at ${asText(event.location)}.`,
          html: `<p><strong>${asText(event.title)}</strong> starts soon at ${asText(event.location)}.</p>`,
        });
        remindersSent += 1;
      }
    }
    return res.json({ success: true, remindersSent });
  } catch (e) {
    console.error("Send Reminders Error:", e);
    return res.status(500).json({ success: false, message: "Failed to send reminders" });
  }
});

app.get("/organizer/analytics", ensureDb, auth, organizer, async (req, res) => {
  try {
    const myEmail = req.user.email;
    const myEvents = await db.collection("events").find({ createdBy: myEmail }).toArray();
    const eventIds = myEvents.map((event) => String(event._id));
    const bookings = eventIds.length
      ? await db.collection("bookings").find({ eventId: { $in: eventIds }, ...GOING_FILTER }).toArray()
      : [];

    const totalParticipants = bookings.length;
    const totalGoalTrees = myEvents.reduce((sum, event) => sum + (Number(event.goal) || 0), 0);
    const approvedCount = myEvents.filter((event) => asText(event.status).toLowerCase() === "approved").length;
    const pendingCount = myEvents.filter((event) => asText(event.status).toLowerCase() === "pending").length;
    const rejectedCount = myEvents.filter((event) => asText(event.status).toLowerCase() === "rejected").length;

    const last6Months = Array.from({ length: 6 }).map((_, idx) => {
      const date = new Date();
      date.setMonth(date.getMonth() - (5 - idx));
      const month = date.getMonth();
      const year = date.getFullYear();
      const count = myEvents.filter((event) => {
        const d = new Date(event.createdAt || event.date || "");
        return !Number.isNaN(d.getTime()) && d.getMonth() === month && d.getFullYear() === year;
      }).length;
      return { label: date.toLocaleString("en-US", { month: "short" }), value: count };
    });

    return res.json({
      success: true,
      totalCreated: myEvents.length,
      totalParticipants,
      totalGoalTrees,
      approvedCount,
      pendingCount,
      rejectedCount,
      monthlyCreated: last6Months,
      recentEvents: myEvents
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, 8),
    });
  } catch (e) {
    console.error("Organizer Analytics Error:", e);
    return res.status(500).json({ success: false, message: "Failed to fetch organizer analytics" });
  }
});

app.get("/notifications", ensureDb, auth, async (req, res) => {
  try {
    const rows = await db
      .collection("notifications")
      .find({ email: req.user.email })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    return res.json({ success: true, items: rows });
  } catch (e) {
    console.error("Notifications Fetch Error:", e);
    return res.status(500).json({ success: false, message: "Failed to fetch notifications" });
  }
});

app.patch("/notifications/:id/read", ensureDb, auth, async (req, res) => {
  try {
    const id = asText(req.params.id);
    if (!ObjectId.isValid(id)) return res.status(400).json({ success: false, message: "Invalid notification id" });
    const result = await db.collection("notifications").updateOne(
      { _id: new ObjectId(id), email: req.user.email },
      { $set: { read: true, readAt: new Date() } }
    );
    if (!result.matchedCount) return res.status(404).json({ success: false, message: "Notification not found" });
    return res.json({ success: true });
  } catch (e) {
    console.error("Notification Read Error:", e);
    return res.status(500).json({ success: false, message: "Failed to mark notification" });
  }
});

app.get("/profile", ensureDb, auth, async (req, res) => {
  const user = await db.collection("users").findOne({ email: req.user.email });
  if (!user) return res.status(404).json({ success: false, message: "User not found" });
  return res.json({
    success: true,
    user: {
      name: asText(user.name),
      email: asText(user.email).toLowerCase(),
      title: asText(user.title),
      profilePhoto: asText(user.profilePhoto),
      role: asText(user.role) || "user",
      createdAt: user.createdAt || null,
    },
  });
});

app.patch("/profile", ensureDb, auth, async (req, res) => {
  const update = { updatedAt: new Date() };
  if (asText(req.body.name)) update.name = asText(req.body.name);
  if (req.body.title !== undefined) update.title = asText(req.body.title);
  if (req.body.profilePhoto !== undefined) update.profilePhoto = asText(req.body.profilePhoto);
  const r = await db.collection("users").findOneAndUpdate({ email: req.user.email }, { $set: update }, { returnDocument: "after" });
  const user = r?.value || r;
  return res.json({ success: true, user: { name: asText(user.name), email: asText(user.email), title: asText(user.title), profilePhoto: asText(user.profilePhoto), role: asText(user.role) || "user", createdAt: user.createdAt || null } });
});

app.get("/profile-badges", ensureDb, auth, async (req, res) => {
  const rows = await db.collection("bookings").find({ email: req.user.email, ...GOING_FILTER }).toArray();
  const latestByEvent = new Map();
  rows.forEach((row, index) => {
    const key = bookingEventKey(row) || `row:${index}`;
    const timestamp = new Date(row?.updatedAt || row?.createdAt || row?.date || 0).getTime();
    const normalizedTimestamp = Number.isFinite(timestamp) ? timestamp : 0;
    if (!latestByEvent.has(key) || normalizedTimestamp >= latestByEvent.get(key).timestamp) {
      latestByEvent.set(key, { row, timestamp: normalizedTimestamp });
    }
  });
  const uniqueRows = Array.from(latestByEvent.values()).map((item) => item.row);
  const treesPlanted = uniqueRows.reduce((s, r) => s + normalizeTreesForBooking(r), 0);
  const weekendParticipation = uniqueRows.some((r) => {
    const d = new Date(r?.date || r?.createdAt || "");
    if (Number.isNaN(d.getTime())) return false;
    const day = d.getDay();
    return day === 0 || day === 6;
  });
  const badges = [
    { key: "tree-champion", title: "Tree Champion", rule: "Plant 10+ trees", earned: treesPlanted >= 10 },
    { key: "green-hero", title: "Green Hero", rule: "Plant 20+ trees", earned: treesPlanted >= 20 },
    { key: "weekend-warrior", title: "Weekend Warrior", rule: "Attend weekend plantation events and plant more trees", earned: weekendParticipation },
  ];
  res.json({ success: true, badges, earnedBadgeCount: badges.filter((b) => b.earned).length, treesPlanted });
});

app.get("/impact-overview", ensureDb, auth, async (req, res) => {
  try {
    const monthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const allRsvps = await db.collection("bookings").find({ email: req.user.email }).toArray();
    const latestByEvent = new Map();
    allRsvps.forEach((row, index) => {
      const dedupeKey = bookingEventKey(row) || `row-${index}`;
      const timestamp = new Date(row?.updatedAt || row?.createdAt || row?.date || 0).getTime();
      if (!latestByEvent.has(dedupeKey)) {
        latestByEvent.set(dedupeKey, { row, timestamp: Number.isFinite(timestamp) ? timestamp : 0 });
        return;
      }
      const current = latestByEvent.get(dedupeKey);
      if ((Number.isFinite(timestamp) ? timestamp : 0) >= current.timestamp) {
        latestByEvent.set(dedupeKey, { row, timestamp: Number.isFinite(timestamp) ? timestamp : 0 });
      }
    });

    const uniqueRsvps = Array.from(latestByEvent.values()).map((item) => item.row);
    const bookings = uniqueRsvps.filter((row) => {
      const status = asText(row?.status);
      return !status || status === "going";
    });
    const eventIds = [...new Set(bookings.map((b) => asText(b.eventId)).filter((id) => ObjectId.isValid(id)))].map((id) => new ObjectId(id));
    const events = eventIds.length
      ? await db.collection("events").find({ _id: { $in: eventIds } }).toArray()
      : [];

    const eventById = new Map(events.map((e) => [String(e._id), e]));
    const monthlyGrowth = new Array(12).fill(0);
    const eventTreeMap = new Map();
    const cityTreeMap = new Map();
    const bookingsUpcomingKeys = new Set();
    const attendedEventKeys = new Set();
    let totalTreesPlanted = 0;

    bookings.forEach((booking) => {
      const eventId = asText(booking.eventId);
      const event = eventById.get(eventId);
      const eventTitle = asText(event?.title) || asText(booking.event) || "Untitled event";
      const trees = normalizeTreesForBooking(booking);
      totalTreesPlanted += trees;

      const dateValue = booking?.date || booking?.createdAt || "";
      const date = new Date(dateValue);
      if (!Number.isNaN(date.getTime())) monthlyGrowth[date.getMonth()] += trees;

      const eventKey = bookingEventKey(booking, eventTitle);
      eventTreeMap.set(eventKey, {
        eventId: eventId || eventKey,
        title: eventTitle,
        trees: (eventTreeMap.get(eventKey)?.trees || 0) + trees,
      });

      const fallbackDate = new Date(booking?.date || booking?.createdAt || "");
      const normalizedDate = normalizeEventDateTime(event) || (!Number.isNaN(fallbackDate.getTime()) ? fallbackDate : null);
      const isPastCompleted = event
        ? isEventCompleted(event)
        : Boolean(normalizedDate && normalizedDate.getTime() < Date.now());

      const stableEventKey = eventId || eventKey || `booking:${asText(booking?._id)}`;
      if (isPastCompleted) {
        attendedEventKeys.add(stableEventKey);
      } else {
        bookingsUpcomingKeys.add(stableEventKey);
      }

      const location = asText(event?.location);
      const city = location ? location.split(",").map((v) => v.trim()).filter(Boolean).slice(-1)[0] : "";
      if (city) cityTreeMap.set(city, (cityTreeMap.get(city) || 0) + trees);
    });

    const eventWiseTreeCount = Array.from(eventTreeMap.values()).sort((a, b) => b.trees - a.trees);
    const topCities = Array.from(cityTreeMap.entries())
      .map(([city, trees]) => ({ city, trees }))
      .sort((a, b) => b.trees - a.trees)
      .slice(0, 5);

    const recentMonthIndexes = [0, 1, 2].map((offset) => {
      const d = new Date();
      d.setMonth(d.getMonth() - offset);
      return d.getMonth();
    });
    const rollingAvg = Math.round(
      recentMonthIndexes.reduce((sum, idx) => sum + (Number(monthlyGrowth[idx]) || 0), 0) / 3
    );
    const recentMonths = recentMonthIndexes.map((idx) => ({
      monthIndex: idx,
      monthLabel: monthLabels[idx],
      trees: Number(monthlyGrowth[idx]) || 0,
    }));
    const projection = Array.from({ length: 6 }, (_, i) => ({
      monthOffset: i + 1,
      projectedTrees: Math.max(0, rollingAvg * (i + 1)),
    }));

    const communityRows = await db.collection("bookings").find({}).toArray();
    const latestByUserEvent = new Map();
    communityRows.forEach((row, index) => {
      const email = asText(row?.email).toLowerCase();
      if (!isValidEmail(email)) return;
      const dedupeEventKey = bookingEventKey(row) || `row-${index}`;
      const dedupeKey = `${email}::${dedupeEventKey}`;
      const timestamp = new Date(row?.updatedAt || row?.createdAt || row?.date || 0).getTime();
      const normalizedTimestamp = Number.isFinite(timestamp) ? timestamp : 0;

      if (!latestByUserEvent.has(dedupeKey)) {
        latestByUserEvent.set(dedupeKey, { row, timestamp: normalizedTimestamp });
        return;
      }
      const current = latestByUserEvent.get(dedupeKey);
      if (normalizedTimestamp >= current.timestamp) {
        latestByUserEvent.set(dedupeKey, { row, timestamp: normalizedTimestamp });
      }
    });

    const uniqueCommunityRows = Array.from(latestByUserEvent.values()).map((item) => item.row);
    const communityEventIds = [
      ...new Set(
        uniqueCommunityRows
          .map((row) => asText(row?.eventId))
          .filter((id) => ObjectId.isValid(id))
      ),
    ].map((id) => new ObjectId(id));
    const communityEvents = communityEventIds.length
      ? await db.collection("events").find({ _id: { $in: communityEventIds } }).toArray()
      : [];
    const communityEventById = new Map(communityEvents.map((event) => [String(event._id), event]));

    const communityGoing = uniqueCommunityRows.filter((row) => {
      const status = asText(row?.status);
      if (status && status !== "going") return false;
      const event = communityEventById.get(asText(row?.eventId));
      const fallbackDate = new Date(row?.date || row?.createdAt || "");
      const normalizedDate = normalizeEventDateTime(event) || (!Number.isNaN(fallbackDate.getTime()) ? fallbackDate : null);
      const isPastCompleted = event
        ? isEventCompleted(event)
        : Boolean(normalizedDate && normalizedDate.getTime() < Date.now());
      return isPastCompleted;
    });
    const treesByEmail = new Map();
    communityGoing.forEach((row) => {
      const email = asText(row?.email).toLowerCase();
      if (!isValidEmail(email)) return;
      const trees = normalizeTreesForBooking(row);
      treesByEmail.set(email, (treesByEmail.get(email) || 0) + trees);
    });
    const rankedCommunity = Array.from(treesByEmail.entries())
      .map(([email, trees]) => ({ email, trees }))
      .sort((a, b) => {
        if (b.trees !== a.trees) return b.trees - a.trees;
        return a.email.localeCompare(b.email);
      });
    const leaderboard = rankedCommunity.slice(0, 10).map((entry, index) => ({
      rank: index + 1,
      email: entry.email,
      trees: entry.trees,
    }));
    const yourRankIndex = rankedCommunity.findIndex((entry) => entry.email === req.user.email);
    const yourRank = yourRankIndex >= 0
      ? {
          rank: yourRankIndex + 1,
          trees: Number(rankedCommunity[yourRankIndex]?.trees) || 0,
          totalParticipants: rankedCommunity.length,
        }
      : null;

    return res.json({
      success: true,
      totalTreesPlanted,
      totalVolunteers: bookingsUpcomingKeys.size,
      totalEvents: attendedEventKeys.size,
      bookingsUpcoming: bookingsUpcomingKeys.size,
      eventsAttended: attendedEventKeys.size,
      co2OffsetKg: Math.round(totalTreesPlanted * 21),
      monthlyGrowth,
      leaderboard,
      yourRank,
      topCities,
      eventWiseTreeCount,
      projection,
      projectionMeta: {
        method: "3-month rolling average",
        baseMonthlyAverage: rollingAvg,
        recentMonths,
        formula: "Projected trees for M+n = base monthly average x n",
      },
    });
  } catch (e) {
    console.error("Impact Overview Error:", e);
    return res.status(500).json({ success: false, message: "Failed to fetch impact overview" });
  }
});

app.get("/photos", ensureDb, async (req, res) => {
  const rows = await db.collection("photos").find({}).sort({ createdAt: -1 }).toArray();
  res.json(rows);
});

app.post("/photos", ensureDb, auth, async (req, res) => {
  const image = asText(req.body.image), event = asText(req.body.event);
  if (!image || !event) return res.status(400).json({ success: false, message: "Image and event are required" });
  const photo = { image, event, uploadedBy: req.user.email, likes: 0, likedBy: [], views: 0, createdAt: new Date() };
  const r = await db.collection("photos").insertOne(photo);
  const organizers = await db.collection("events").find({ title: event }, { projection: { createdBy: 1 } }).toArray();
  const organizerEmails = organizers
    .map((row) => asText(row.createdBy).toLowerCase())
    .filter((email) => email && email !== req.user.email);
  await createNotificationsForEmails(
    organizerEmails,
    "photo_uploaded",
    "New event photo uploaded",
    `${req.user.name || req.user.email.split("@")[0]} uploaded a photo for ${event}.`,
    { photoId: String(r.insertedId), event }
  );
  res.status(201).json({ success: true, photo: { ...photo, _id: r.insertedId } });
});

app.patch("/photos/:photoId/like", ensureDb, auth, async (req, res) => {
  const { photoId } = req.params;
  if (!ObjectId.isValid(photoId)) return res.status(400).json({ success: false, message: "Invalid photo ID" });
  const col = db.collection("photos");
  const photo = await col.findOne({ _id: new ObjectId(photoId) });
  if (!photo) return res.status(404).json({ success: false, message: "Photo not found" });
  if ((photo.likedBy || []).includes(req.user.email)) return res.json({ success: true, photo });
  await col.updateOne({ _id: new ObjectId(photoId) }, { $inc: { likes: 1 }, $addToSet: { likedBy: req.user.email } });
  const updated = await col.findOne({ _id: new ObjectId(photoId) });
  if (asText(photo.uploadedBy).toLowerCase() !== req.user.email) {
    await createNotification(
      asText(photo.uploadedBy).toLowerCase(),
      "photo_liked",
      "Your photo got a like",
      `${req.user.name || req.user.email.split("@")[0]} liked your photo from ${asText(photo.event) || "an event"}.`,
      { photoId, event: asText(photo.event), likedBy: req.user.email }
    );
  }
  res.json({ success: true, photo: updated });
});

app.patch("/photos/:photoId/view", ensureDb, async (req, res) => {
  const { photoId } = req.params;
  if (!ObjectId.isValid(photoId)) return res.status(400).json({ success: false, message: "Invalid photo ID" });
  await db.collection("photos").updateOne({ _id: new ObjectId(photoId) }, { $inc: { views: 1 } });
  const photo = await db.collection("photos").findOne({ _id: new ObjectId(photoId) });
  res.json({ success: true, views: Number(photo?.views) || 0 });
});

app.delete("/photos/:photoId", ensureDb, auth, async (req, res) => {
  const { photoId } = req.params;
  if (!ObjectId.isValid(photoId)) return res.status(400).json({ success: false, message: "Invalid photo ID" });
  const photo = await db.collection("photos").findOne({ _id: new ObjectId(photoId) });
  if (!photo) return res.status(404).json({ success: false, message: "Photo not found" });
  if (asText(photo.uploadedBy).toLowerCase() !== req.user.email) return res.status(403).json({ success: false, message: "Only uploader can delete this photo" });
  await db.collection("photos").deleteOne({ _id: new ObjectId(photoId) });
  res.json({ success: true });
});

app.post("/events/:eventId/chat", ensureDb, auth, async (req, res) => {
  try {
    const { eventId } = req.params;
    const message = asText(req.body.message);
    if (!ObjectId.isValid(eventId) || !message) {
      return res.status(400).json({ success: false, message: "Invalid payload" });
    }
    const allowed = await db.collection("bookings").findOne({ eventId, email: req.user.email, ...GOING_FILTER });
    if (!allowed) return res.status(403).json({ success: false, message: "Book this event first to use chat" });
    const msg = new Message({ eventId: new mongoose.Types.ObjectId(eventId), sender: req.user.email, message });
    await msg.save();
    const event = await db.collection("events").findOne({ _id: new ObjectId(eventId) }, { projection: { title: 1, createdBy: 1 } });
    const participantRows = await db.collection("bookings").find({ eventId, ...GOING_FILTER }, { projection: { email: 1 } }).toArray();
    const recipientEmails = participantRows
      .map((row) => asText(row.email).toLowerCase())
      .filter((email) => email && email !== req.user.email);
    const organizerEmail = asText(event?.createdBy).toLowerCase();
    if (organizerEmail && organizerEmail !== req.user.email) recipientEmails.push(organizerEmail);
    await createNotificationsForEmails(
      recipientEmails,
      "event_message",
      "New event message",
      `${req.user.name || req.user.email.split("@")[0]} sent a message in ${asText(event?.title) || "your event chat"}.`,
      { eventId, messageId: String(msg._id), sender: req.user.email }
    );
    io.to(`event:${eventId}`).emit("chat:new", {
      _id: String(msg._id),
      eventId,
      sender: msg.sender,
      message: msg.message,
      createdAt: msg.createdAt,
    });
    return res.json({ success: true, msg });
  } catch (e) {
    console.error("Send Event Chat Error:", e);
    return res.status(500).json({ success: false, message: "Failed to send message" });
  }
});
app.get("/events/:eventId/chat", ensureDb, auth, async (req, res) => {
  try {
    const { eventId } = req.params;
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event ID" });
    const allowed = await db.collection("bookings").findOne({ eventId, email: req.user.email, ...GOING_FILTER });
    if (!allowed) return res.status(403).json({ success: false, message: "Book this event first to view chat" });
    const messages = await Message.find({ eventId: new mongoose.Types.ObjectId(eventId) }).sort({ createdAt: 1 });
    return res.json(messages);
  } catch (e) {
    console.error("Fetch Event Chat Error:", e);
    return res.status(500).json({ success: false, message: "Failed to fetch chat" });
  }
});

app.get("/events/:eventId/feedback", ensureDb, auth, async (req, res) => {
  try {
    const { eventId } = req.params;
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event ID" });
    const event = await db.collection("events").findOne({ _id: new ObjectId(eventId) });
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });

    const isParticipant = await db.collection("bookings").findOne({
      eventId,
      $or: [{ userId: req.user.id }, { email: req.user.email }],
      ...GOING_FILTER,
    });
    if (!isParticipant) return res.status(403).json({ success: false, message: "Only participants can view feedback." });

    const [myFeedback, summaryRows] = await Promise.all([
      db.collection("event_feedback").findOne({ eventId, email: req.user.email }),
      db.collection("event_feedback").aggregate([
        { $match: { eventId } },
        {
          $group: {
            _id: "$eventId",
            averageRating: { $avg: "$rating" },
            totalFeedback: { $sum: 1 },
          },
        },
      ]).toArray(),
    ]);

    const summary = summaryRows[0] || { averageRating: 0, totalFeedback: 0 };
    return res.json({
      success: true,
      canSubmit: isEventCompleted(event),
      myFeedback: myFeedback
        ? {
            rating: Number(myFeedback.rating) || 0,
            comment: asText(myFeedback.comment),
            updatedAt: myFeedback.updatedAt || myFeedback.createdAt || null,
          }
        : null,
      summary: {
        averageRating: Number(summary.averageRating || 0),
        totalFeedback: Number(summary.totalFeedback || 0),
      },
    });
  } catch (e) {
    console.error("Get Event Feedback Error:", e);
    return res.status(500).json({ success: false, message: "Failed to fetch feedback" });
  }
});

app.post("/events/:eventId/feedback", ensureDb, auth, async (req, res) => {
  try {
    const { eventId } = req.params;
    const rating = Number(req.body.rating);
    const comment = asText(req.body.comment).slice(0, 500);
    if (!ObjectId.isValid(eventId)) return res.status(400).json({ success: false, message: "Invalid event ID" });
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: "Rating must be between 1 and 5." });
    }

    const event = await db.collection("events").findOne({ _id: new ObjectId(eventId) });
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    if (!isEventCompleted(event)) {
      return res.status(400).json({ success: false, message: "Feedback is allowed only after event completion." });
    }

    const isParticipant = await db.collection("bookings").findOne({
      eventId,
      $or: [{ userId: req.user.id }, { email: req.user.email }],
      ...GOING_FILTER,
    });
    if (!isParticipant) return res.status(403).json({ success: false, message: "Only participants can submit feedback." });

    await db.collection("event_feedback").updateOne(
      { eventId, email: req.user.email },
      {
        $set: {
          eventId,
          email: req.user.email,
          userId: req.user.id,
          name: req.user.name || req.user.email.split("@")[0],
          rating: Math.round(rating),
          comment,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );

    return res.json({ success: true, message: "Feedback submitted successfully." });
  } catch (e) {
    console.error("Submit Event Feedback Error:", e);
    return res.status(500).json({ success: false, message: "Failed to submit feedback" });
  }
});

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));
httpServer.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
