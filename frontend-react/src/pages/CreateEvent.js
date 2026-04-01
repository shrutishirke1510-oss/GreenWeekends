import React, { useMemo, useState } from "react";
import Snackbar from "@mui/material/Snackbar";
import Alert from "@mui/material/Alert";
import {
  ArrowBack,
  CalendarMonth,
  Collections,
  Home,
  ImageOutlined,
  LocationOn,
  Logout,
  Park,
  PeopleAlt,
  Person,
  QueryBuilder,
  Spa,
  TrendingUp,
} from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { createEvent } from "../services/api";
import "./Dashboard.css";
import brandLogo from "../services/logo.jpeg";
import "./CreateEvent.css";

const tagOptions = [
  "Family-Friendly",
  "Urban Forest",
  "Weekend",
  "Coastal",
  "Conservation",
  "Community",
  "Food Forest",
  "Adventure",
  "Wildlife Recovery",
  "Educational",
  "Youth",
  "Sustainable",
  "Beginner-Friendly",
];

const initialForm = {
  title: "",
  description: "",
  date: "",
  time: "",
  location: "",
  city: "",
  maxParticipants: "",
  goal: "",
};

const DAY_MONTH_SHORT_YEAR_REGEX = /^(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])-\d{2}$/;

function toIsoDateTime(dayMonthYear, timeValue) {
  if (!DAY_MONTH_SHORT_YEAR_REGEX.test(dayMonthYear)) return "";

  const [day, month, shortYear] = dayMonthYear.split("-");
  const year = `20${shortYear}`;
  const [hours = "00", minutes = "00"] = String(timeValue || "").split(":");
  const isoLike = `${year}-${month}-${day}T${hours.padStart(2, "0")}:${minutes.padStart(2, "0")}:00`;
  const parsed = new Date(isoLike);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString();
}

function toCalendarValue(dayMonthYear) {
  if (!DAY_MONTH_SHORT_YEAR_REGEX.test(dayMonthYear)) return "";
  const [day, month, shortYear] = dayMonthYear.split("-");
  return `20${shortYear}-${month}-${day}`;
}

function fromCalendarValue(value) {
  const parts = String(value || "").split("-");
  if (parts.length !== 3) return "";
  const [year, month, day] = parts;
  return `${day}-${month}-${year.slice(-2)}`;
}

function CreateEvent() {
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [selectedTags, setSelectedTags] = useState([]);
  const [imagePreview, setImagePreview] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [snack, setSnack] = useState({ open: false, type: "success", message: "" });

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("loggedUser");
    navigate("/", { replace: true });
  };

  const missingFields = useMemo(() => {
    const required = ["title", "description", "date", "time", "location", "city", "maxParticipants", "goal"];
    return required.filter((field) => !String(form[field]).trim());
  }, [form]);

  const mapQuery = useMemo(() => {
    return [form.location, form.city].filter(Boolean).join(", ").trim();
  }, [form.location, form.city]);

  const mapEmbedUrl = useMemo(() => {
    if (!mapQuery) return "";
    return `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`;
  }, [mapQuery]);

  const mapOpenUrl = useMemo(() => {
    if (!mapQuery) return "";
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
  }, [mapQuery]);

  const onChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setSnack({ open: true, type: "error", message: "Image size must be up to 10MB" });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setImagePreview(typeof reader.result === "string" ? reader.result : "");
    };
    reader.readAsDataURL(file);
  };

  const toggleTag = (tag) => {
    setSelectedTags((prev) => {
      if (prev.includes(tag)) return prev.filter((item) => item !== tag);
      if (prev.length >= 3) {
        setSnack({ open: true, type: "error", message: "You can select up to 3 tags" });
        return prev;
      }
      return [...prev, tag];
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (missingFields.length) {
      setSnack({ open: true, type: "error", message: "Please fill all required fields" });
      return;
    }

    if (!DAY_MONTH_SHORT_YEAR_REGEX.test(form.date)) {
      setSnack({ open: true, type: "error", message: "Use date format DD-MM-YY" });
      return;
    }

    const normalizedDate = toIsoDateTime(form.date, form.time);
    if (!normalizedDate) {
      setSnack({ open: true, type: "error", message: "Please enter a valid date and time" });
      return;
    }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem("authToken");
      if (!token) {
        setSnack({ open: true, type: "error", message: "Please login first" });
        setIsSubmitting(false);
        return;
      }
      await createEvent({
        ...form,
        date: normalizedDate,
        maxParticipants: Number(form.maxParticipants),
        goal: Number(form.goal),
        tags: selectedTags,
        image: imagePreview,
      });
      const storedUser = JSON.parse(localStorage.getItem("loggedUser") || "null");
      if (storedUser && String(storedUser.role || "user").toLowerCase() === "user") {
        localStorage.setItem(
          "loggedUser",
          JSON.stringify({ ...storedUser, role: "organizer" })
        );
      }

      setSnack({ open: true, type: "success", message: "Event created successfully" });
      setTimeout(() => navigate("/events"), 700);
    } catch (error) {
      setSnack({ open: true, type: "error", message: "Failed to create event" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="create-page">
      <header className="home-nav">
        <div className="brand" onClick={() => navigate("/dashboard")}> 
          <img className="brand-logo" src={brandLogo} alt="GreenWeekends logo" />
          <div>
            <p>GreenWeekends</p>
            <small>Plant. Connect. Thrive.</small>
          </div>
        </div>

        <nav className="nav-links">
          <button onClick={() => navigate("/dashboard")}>
            <Home fontSize="small" /> Home
          </button>
          <button onClick={() => navigate("/events")}>
            <CalendarMonth fontSize="small" /> Events
          </button>
          <button onClick={() => navigate("/photos")}>
            <Collections fontSize="small" /> Photos
          </button>
          <button onClick={() => navigate("/my-bookings")}>
            <TrendingUp fontSize="small" /> Impact
          </button>
          <button onClick={() => navigate("/profile")}>
            <Person fontSize="small" /> Profile
          </button>
        </nav>

        <div className="nav-actions">
          <button className="cta" onClick={() => navigate("/create-event")}>
            <Spa fontSize="small" /> Create Event
          </button>
          <button className="icon-btn" onClick={handleLogout} title="Logout">
            <Logout fontSize="small" />
          </button>
        </div>
      </header>

      <main className="create-shell">
        <button className="back-link" onClick={() => navigate(-1)}>
          <ArrowBack fontSize="small" /> Back
        </button>

        <section className="create-head">
          <h1>Create New Event</h1>
          <p>Organize a tree plantation event and bring your community together</p>
        </section>

        <form className="create-form" onSubmit={handleSubmit}>
          <h2>Basic Information</h2>

          <label>
            Event Title *
            <input
              value={form.title}
              onChange={(e) => onChange("title", e.target.value)}
              placeholder="e.g., Central Park Forest Restoration"
            />
          </label>

          <label>
            Description *
            <textarea
              rows={4}
              value={form.description}
              onChange={(e) => onChange("description", e.target.value)}
              placeholder="Describe your event, what to expect, and what participants should bring..."
            />
          </label>

          <label>
            Event Image
            <div className="image-drop">
              <input type="file" accept="image/png,image/jpeg" onChange={handleImage} />
              {imagePreview ? (
                <img src={imagePreview} alt="Event preview" />
              ) : (
                <div>
                  <ImageOutlined />
                  <p>Click to upload event image</p>
                  <small>PNG, JPG up to 10MB</small>
                </div>
              )}
            </div>
          </label>

          <h3>Date & Location</h3>
          <div className="grid two">
            <label>
              <span><CalendarMonth fontSize="inherit" /> Date *</span>
              <input
                type="date"
                value={toCalendarValue(form.date)}
                onChange={(e) => onChange("date", fromCalendarValue(e.target.value))}
              />
              <small>Format: DD-MM-YY</small>
            </label>
            <label>
              <span><QueryBuilder fontSize="inherit" /> Time *</span>
              <input type="time" value={form.time} onChange={(e) => onChange("time", e.target.value)} />
            </label>
            <label>
              <span><LocationOn fontSize="inherit" /> Location *</span>
              <input
                value={form.location}
                onChange={(e) => onChange("location", e.target.value)}
                placeholder="e.g., Central Park North Meadow"
              />
            </label>
            <label>
              <span><LocationOn fontSize="inherit" /> City *</span>
              <input
                value={form.city}
                onChange={(e) => onChange("city", e.target.value)}
                placeholder="e.g., New York, NY"
              />
            </label>
          </div>

          <div className="map-preview">
            <div className="map-preview-head">
              <h4>Google Maps Location Preview</h4>
              <button
                type="button"
                onClick={() => mapOpenUrl && window.open(mapOpenUrl, "_blank", "noopener,noreferrer")}
                disabled={!mapOpenUrl}
              >
                Open in Google Maps
              </button>
            </div>
            {mapEmbedUrl ? (
              <iframe
                title="Event location map"
                src={mapEmbedUrl}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            ) : (
              <p>Enter location and city to preview on map.</p>
            )}
          </div>

          <h3>Event Details</h3>
          <div className="grid two">
            <label>
              <span><PeopleAlt fontSize="inherit" /> Max Participants *</span>
              <input
                type="number"
                min="1"
                value={form.maxParticipants}
                onChange={(e) => onChange("maxParticipants", e.target.value)}
                placeholder="e.g., 50"
              />
            </label>
            <label>
              <span><Park fontSize="inherit" /> Tree Planting Goal *</span>
              <input
                type="number"
                min="1"
                value={form.goal}
                onChange={(e) => onChange("goal", e.target.value)}
                placeholder="e.g., 200"
              />
            </label>
          </div>

          <h3>Event Tags</h3>
          <p className="hint">Select tags that describe your event (select up to 3)</p>
          <div className="tags-wrap">
            {tagOptions.map((tag) => (
              <button
                key={tag}
                type="button"
                className={selectedTags.includes(tag) ? "active" : ""}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>

          <div className="form-actions">
            <button type="button" className="cancel" onClick={() => navigate(-1)}>
              Cancel
            </button>
            <button type="submit" className="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating..." : "Create Event"}
            </button>
          </div>
        </form>
      </main>

      <Snackbar open={snack.open} autoHideDuration={3000} onClose={() => setSnack((p) => ({ ...p, open: false }))}>
        <Alert severity={snack.type} variant="filled" sx={{ width: "100%" }}>
          {snack.message}
        </Alert>
      </Snackbar>
    </div>
  );
}

export default CreateEvent;



