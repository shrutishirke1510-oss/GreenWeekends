const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  name: { type: String, trim: true, default: "" },
  eventId: { type: String, required: true, index: true },
  event: { type: String, trim: true, default: "" },
  date: { type: String, trim: true, default: "" },
  treesPlanted: { type: Number, default: 1 },
  status: {
    type: String,
    enum: ["going", "maybe", "not_going"],
    default: "going",
    index: true,
  },
}, { timestamps: true });

bookingSchema.index({ eventId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model("Booking", bookingSchema);




