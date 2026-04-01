import Snackbar from "@mui/material/Snackbar";
import Skeleton from "@mui/material/Skeleton";
import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpward,
  CalendarMonth,
  Collections,
  Forum,
  Home,
  LocationOn,
  Logout,
  PeopleAlt,
  Person,
  Search,
  Spa,
  Tune,
  TrendingUp,
} from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { getEvents, upsertRsvp } from "../services/api";
import "./Dashboard.css";
import brandLogo from "../services/logo.jpeg";
import "./Events.css";

function Events() {
  const navigate = useNavigate();
  const loggedUser = JSON.parse(localStorage.getItem("loggedUser") || "null");
  const userRole = String(loggedUser?.role || "user").toLowerCase();
  const [events, setEvents] = useState([]);
  const [open, setOpen] = useState(false);
  const [snackMessage, setSnackMessage] = useState("Event booked successfully");
  const [searchTerm, setSearchTerm] = useState("");
  const [cityFilter, setCityFilter] = useState("All Cities");
  const [typeFilter, setTypeFilter] = useState("All Events");
  const [sortBy, setSortBy] = useState("date-asc");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [rsvpUpdatingEventId, setRsvpUpdatingEventId] = useState("");

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("loggedUser");
    navigate("/", { replace: true });
  };

  const loadEvents = () => {
    setLoading(true);
    const email = localStorage.getItem("userEmail");
    return getEvents(email, { page, limit: 9, includeMine: true })
      .then((res) => {
        if (Array.isArray(res.data)) {
          setEvents(res.data);
          setTotalPages(1);
          return;
        }
        setEvents(Array.isArray(res.data?.items) ? res.data.items : []);
        setTotalPages(Number(res.data?.totalPages) || 1);
      })
      .catch(() => setEvents([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadEvents();
  }, [page]);

  const eventList = events;

  const cityOptions = useMemo(() => {
    const uniqueCities = new Set(
      eventList.map((item) => (item.location ? item.location.split(",")[0].trim() : "Unknown"))
    );
    return ["All Cities", ...Array.from(uniqueCities)];
  }, [eventList]);

  const typeOptions = useMemo(() => {
    const uniqueTypes = new Set(
      eventList.map((item) => item.category || inferTags(item)[1])
    );
    return ["All Events", ...Array.from(uniqueTypes)];
  }, [eventList]);

  const filteredEvents = useMemo(() => {
    const list = eventList.filter((event) => {
      const city = event.location ? event.location.split(",")[0].trim() : "Unknown";
      const type = event.category || inferTags(event)[1];
      const searchable = `${event.title || ""} ${event.description || ""} ${event.location || ""}`.toLowerCase();
      const matchesSearch = searchable.includes(searchTerm.toLowerCase());
      const matchesCity = cityFilter === "All Cities" || city === cityFilter;
      const matchesType = typeFilter === "All Events" || type === typeFilter;
      return matchesSearch && matchesCity && matchesType;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const dateA = new Date(a?.date || 0).getTime();
      const dateB = new Date(b?.date || 0).getTime();
      const attendeesA = Number(a?.participantCount) || 0;
      const attendeesB = Number(b?.participantCount) || 0;
      const maxA = Number(a?.maxParticipants) || 0;
      const maxB = Number(b?.maxParticipants) || 0;
      const leftA = maxA > 0 ? Math.max(0, maxA - attendeesA) : Number.MAX_SAFE_INTEGER;
      const leftB = maxB > 0 ? Math.max(0, maxB - attendeesB) : Number.MAX_SAFE_INTEGER;

      if (sortBy === "date-desc") return dateB - dateA;
      if (sortBy === "popular") return attendeesB - attendeesA;
      if (sortBy === "seats-left") return leftA - leftB;
      return dateA - dateB;
    });
    return sorted;
  }, [eventList, searchTerm, cityFilter, typeFilter, sortBy]);

  const handleRsvp = async (event, nextStatus) => {
    const token = localStorage.getItem("authToken");

    if (!token) {
      alert("Please login first");
      return;
    }

    const eventId = String(event?._id || "");
    if (!eventId) {
      alert("Invalid event selected.");
      return;
    }

    if (!["going", "maybe", "not_going"].includes(nextStatus)) return;

    const prev = event?.myRsvpStatus || "";
    if (prev === nextStatus) return;

    setRsvpUpdatingEventId(eventId);
    setEvents((list) =>
      list.map((item) => {
        if (String(item._id) !== eventId) return item;
        const counts = { going: 0, maybe: 0, not_going: 0, ...(item.rsvpCounts || {}) };
        if (prev && counts[prev] > 0) counts[prev] -= 1;
        counts[nextStatus] = (counts[nextStatus] || 0) + 1;
        return {
          ...item,
          myRsvpStatus: nextStatus,
          isBooked: nextStatus === "going",
          participantCount: counts.going || 0,
          rsvpCounts: counts,
        };
      })
    );

    try {
      const res = await upsertRsvp({ eventId, status: nextStatus });
      const serverCounts = res?.data?.counts || {};
      setEvents((list) =>
        list.map((item) =>
          String(item._id) === eventId
            ? {
                ...item,
                myRsvpStatus: res?.data?.myStatus || nextStatus,
                isBooked: (res?.data?.myStatus || nextStatus) === "going",
                participantCount: Number(serverCounts.going) || 0,
                rsvpCounts: {
                  going: Number(serverCounts.going) || 0,
                  maybe: Number(serverCounts.maybe) || 0,
                  not_going: Number(serverCounts.not_going) || 0,
                },
              }
            : item
        )
      );
      setOpen(true);
      setSnackMessage(res?.data?.message || "RSVP updated");
    } catch (error) {
      const message = error?.response?.data?.message || "Failed to update RSVP";
      setEvents((list) =>
        list.map((item) => (String(item._id) === eventId ? event : item))
      );
      alert(message);
    } finally {
      setRsvpUpdatingEventId("");
    }
  };

  const openEventChat = (event) => {
    if (!event?._id) {
      alert("Event chat is available for published events only.");
      return;
    }
    const isJoined = (event?.myRsvpStatus || "") === "going";
    if (!isJoined) {
      alert("Book this event first to use its chat.");
      return;
    }
    navigate(`/event-chat/${event._id}`);
  };

  const openEventDetails = (eventId) => {
    if (!eventId) return;
    navigate(`/events/${eventId}`);
  };

  const formatDate = (rawDate) => {
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return rawDate || "Date TBD";
    return parsed.toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const isEventEnded = (event) => {
    const date = String(event?.date || "").trim();
    const time = String(event?.time || "").trim();
    if (!date) return false;
    const combined = time ? `${date}T${time}` : date;
    const parsed = new Date(combined);
    if (!Number.isNaN(parsed.getTime())) return parsed.getTime() < Date.now();
    const fallback = new Date(date);
    if (!Number.isNaN(fallback.getTime())) return fallback.getTime() < Date.now();
    return false;
  };

  return (
    <div className="events-page">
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
          <button className="active" onClick={() => navigate("/events")}>
            <CalendarMonth fontSize="small" /> Events
          </button>
          <button onClick={() => navigate("/photos")}>
            <Collections fontSize="small" /> Photos
          </button>
          <button onClick={() => navigate("/my-bookings")}>
            <TrendingUp fontSize="small" /> My Impact
          </button>
          <button onClick={() => navigate("/profile")}>
            <Person fontSize="small" /> Profile
          </button>
        </nav>

        <div className="nav-actions">
          {userRole === "admin" && (
            <button className="outline" onClick={() => navigate("/admin")}>
              Admin
            </button>
          )}
          <button className="cta" onClick={() => navigate("/create-event")}>
            <Spa fontSize="small" /> Create Event
          </button>
          <button className="icon-btn" onClick={handleLogout} title="Logout">
            <Logout fontSize="small" />
          </button>
        </div>
      </header>

      <main className="events-shell">
        <section className="events-header">
          <h1>Discover Events</h1>
          <p>Find and join tree plantation events in your community</p>
        </section>

        <section className="filter-panel">
          <label>
            <Search fontSize="small" />
            <input
              type="text"
              placeholder="Search events..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </label>

          <label>
            <LocationOn fontSize="small" />
            <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)}>
              {cityOptions.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </label>

          <label>
            <Tune fontSize="small" />
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              {typeOptions.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          <label>
            <ArrowUpward fontSize="small" />
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="date-asc">Date: Nearest First</option>
              <option value="date-desc">Date: Latest First</option>
              <option value="popular">Most Popular</option>
              <option value="seats-left">Seats Left (Low to High)</option>
            </select>
          </label>
        </section>

        <p className="found-count">Found {filteredEvents.length} events</p>

        <section className="events-grid">
          {loading &&
            Array.from({ length: 6 }).map((_, index) => (
              <article className="event-tile" key={`skeleton-${index}`}>
                <Skeleton variant="rectangular" height={170} />
                <div className="tile-body">
                  <Skeleton variant="text" height={28} width="60%" />
                  <Skeleton variant="text" height={20} width="90%" />
                  <Skeleton variant="text" height={20} width="80%" />
                  <Skeleton variant="rounded" height={38} width="100%" sx={{ mt: 1 }} />
                </div>
              </article>
            ))}
          {!filteredEvents.length && (
            <article className="event-tile">
              <div className="tile-body">
                <h3>No events yet</h3>
                <p className="tile-description">
                  Start by creating an event. Once users add events, they will appear here for participation.
                </p>
                <div className="event-action-row">
                  <button className="book-btn" onClick={() => navigate("/create-event")}>
                    Create Event
                  </button>
                </div>
              </div>
            </article>
          )}
          {filteredEvents.map((event, index) => {
            const tags = inferTags(event);
            const progress = getProgressValue(event);
            const maxParticipants = Number(event.maxParticipants) || 0;
            const attendees = Number(event.participantCount) || 0;
            const isFull = maxParticipants > 0 && attendees >= maxParticipants;
            const rsvpCounts = {
              going: Number(event?.rsvpCounts?.going) || 0,
              maybe: Number(event?.rsvpCounts?.maybe) || 0,
              not_going: Number(event?.rsvpCounts?.not_going) || 0,
            };
            const myRsvpStatus = String(event?.myRsvpStatus || "");
            const isUpdating = rsvpUpdatingEventId === String(event?._id || "");
            const isJoined = myRsvpStatus === "going";
            const isEnded = isEventEnded(event);

            return (
              <article
                key={event._id || `${event.title}-${index}`}
                className="event-tile"
                onClick={() => openEventDetails(event._id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") openEventDetails(event._id);
                }}
              >
                {event.image ? (
                  <img src={event.image} alt={event.title || "Event"} />
                ) : (
                  <img
                    src="/auth-bg.jpg"
                    alt="Eco event placeholder"
                  />
                )}
                <div className="tile-body">
                  <div className="tile-tags">
                    <span>{tags[0]}</span>
                    <span>{tags[1]}</span>
                    {isEnded && <span className="ended-badge">Event Ended</span>}
                  </div>

                  <h3>{event.title}</h3>
                  <p className="tile-description">{event.description}</p>
                  <p>
                    <CalendarMonth fontSize="inherit" /> {formatDate(event.date)}
                  </p>
                  <p>
                    <LocationOn fontSize="inherit" /> {event.location || "Location TBD"}
                  </p>
                  <p>
                    <Spa fontSize="inherit" /> {normalizeImpact(event)}
                  </p>

                  <div className="organizer-row">
                    <span>
                      <Person fontSize="inherit" /> Organized by {event.createdBy || "GreenWeekends"}
                    </span>
                    <small>
                      <PeopleAlt fontSize="inherit" /> {attendees}
                    </small>
                  </div>
                  <div className="participant-avatars" aria-label="Participants preview">
                    {getParticipantPreview(attendees).map((label) => (
                      <span key={label}>{label}</span>
                    ))}
                    {attendees > 4 && <small>+{attendees - 4}</small>}
                  </div>
                  {maxParticipants > 0 && (
                    <small className="progress-text">
                      {attendees}/{maxParticipants} participants joined
                    </small>
                  )}

                  <div className="progress-wrap" aria-label="Event fill rate">
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <small className="progress-text">{progress}% full</small>
                  <small className="seats-left-text">
                    {maxParticipants > 0 ? `${Math.max(0, maxParticipants - attendees)} seats left` : "Open capacity"}
                  </small>

                  <div className="rsvp-summary">
                    <span>🌿 {rsvpCounts.going} Going</span>
                    <span>🤔 {rsvpCounts.maybe} Maybe</span>
                    <span>❌ {rsvpCounts.not_going} Not Going</span>
                  </div>
                  <div className="rsvp-row">
                    <button
                      className={`rsvp-btn ${myRsvpStatus === "going" ? "active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRsvp(event, "going");
                      }}
                      disabled={isUpdating || isEnded || (isFull && myRsvpStatus !== "going")}
                    >
                      {isUpdating ? "Updating..." : "Going"}
                    </button>
                    <button
                      className={`rsvp-btn ${myRsvpStatus === "maybe" ? "active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRsvp(event, "maybe");
                      }}
                      disabled={isUpdating || isEnded}
                    >
                      {isUpdating ? "Updating..." : "Maybe"}
                    </button>
                    <button
                      className={`rsvp-btn ${myRsvpStatus === "not_going" ? "active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRsvp(event, "not_going");
                      }}
                      disabled={isUpdating || isEnded}
                    >
                      {isUpdating ? "Updating..." : "Not Going"}
                    </button>
                  </div>
                  <div className="event-action-row single">
                    <button
                      className="chat-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEventChat(event);
                      }}
                      disabled={!isJoined || isEnded}
                    >
                      <Forum fontSize="inherit" /> {isEnded ? "Event Ended" : isJoined ? "Event Chat" : "Chat (Book First)"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
        <div className="pagination-row">
          <button onClick={() => setPage((prev) => Math.max(1, prev - 1))} disabled={page <= 1 || loading}>
            Previous
          </button>
          <span>Page {page} of {Math.max(1, totalPages)}</span>
          <button onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))} disabled={page >= totalPages || loading}>
            Next
          </button>
        </div>
      </main>

      <Snackbar
        open={open}
        autoHideDuration={3000}
        message={snackMessage}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

function normalizeImpact(event) {
  const goal = Number(event?.goal);
  if (Number.isFinite(goal) && goal > 0) {
    return `Target ${goal} trees`;
  }

  const impactValue = String(event?.impact || "").trim();
  const parsedImpact = parseImpactAsNumber(impactValue);
  if (parsedImpact > 0) {
    return `Target ${parsedImpact} trees`;
  }

  return "Target not specified";
}

function getProgressValue(event) {
  const max = Number(event?.maxParticipants) || 0;
  const joined = Number(event?.participantCount) || 0;

  if (max > 0) {
    return Math.max(0, Math.min(100, Math.round((joined / max) * 100)));
  }

  const target = Number(event?.goal) || parseImpactAsNumber(event?.impact);
  if (!target || Number.isNaN(target)) return 50;

  return Math.max(0, Math.min(100, Math.round((joined / target) * 100)));
}

function parseImpactAsNumber(impactText) {
  const numberMatch = String(impactText || "").match(/\d+/);
  return numberMatch ? Number(numberMatch[0]) : 0;
}

function inferTags(event) {
  const text = `${event.title || ""} ${event.description || ""}`.toLowerCase();
  if (text.includes("coast") || text.includes("mangrove")) return ["Coastal", "Conservation"];
  if (text.includes("garden") || text.includes("urban")) return ["Community", "Urban Forest"];
  if (text.includes("school") || text.includes("student")) return ["Educational", "Youth"];
  if (text.includes("mountain") || text.includes("wildlife")) return ["Adventure", "Wildlife Recovery"];
  return ["Family-Friendly", "Plantation"];
}

function getParticipantPreview(count) {
  const total = Math.max(0, Number(count) || 0);
  const shown = Math.min(4, total);
  return Array.from({ length: shown }, (_, index) => `P${index + 1}`);
}

export default Events;



