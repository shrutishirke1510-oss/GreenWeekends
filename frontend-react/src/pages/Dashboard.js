import React, { useEffect, useMemo, useState } from "react";
import Badge from "@mui/material/Badge";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import {
  CalendarMonth,
  Collections,
  Facebook,
  Groups,
  Home,
  Instagram,
  LinkedIn,
  Logout,
  LocationOn,
  Park,
  Person,
  Public,
  Spa,
  TrendingUp,
  Notifications,
} from "@mui/icons-material";
import "./Dashboard.css";
import brandLogo from "../services/logo.jpeg";
import { useNavigate } from "react-router-dom";
import { getDashboardStats, getEvents, getNotifications, markNotificationRead } from "../services/api";

function Dashboard() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [dashboardStats, setDashboardStats] = useState({
    totalUsers: 0,
    totalEvents: 0,
    totalGoalTrees: 0,
    citiesReached: 0,
    myParticipations: 0,
  });
  const [userName, setUserName] = useState("User");
  const [userEmail, setUserEmail] = useState("");
  const [userRole, setUserRole] = useState("user");
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [notifAnchor, setNotifAnchor] = useState(null);

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("loggedUser");
    navigate("/", { replace: true });
  };

  useEffect(() => {
    const storedUser = JSON.parse(localStorage.getItem("loggedUser") || "null");
    const email = localStorage.getItem("userEmail") || storedUser?.email || "";
    const name = storedUser?.name || (email ? email.split("@")[0] : "User");
    const role = String(storedUser?.role || "user").toLowerCase();
    setUserName(name);
    setUserEmail(email);
    setUserRole(role);

    Promise.all([
      getEvents(email, { includeMine: true }).catch(() => ({ data: [] })),
      getDashboardStats(email).catch(() => ({ data: {} })),
      getNotifications().catch(() => ({ data: { items: [] } })),
    ]).then(([eventsRes, statsRes, notifRes]) => {
      const apiEvents = Array.isArray(eventsRes.data) ? eventsRes.data : [];
      setEvents(apiEvents);
      setDashboardStats({
        totalUsers: Number(statsRes.data?.totalUsers) || 0,
        totalEvents: Number(statsRes.data?.totalEvents) || 0,
        totalGoalTrees: Number(statsRes.data?.totalGoalTrees) || 0,
        citiesReached: Number(statsRes.data?.citiesReached) || 0,
        myParticipations: Number(statsRes.data?.myParticipations) || 0,
      });
      setNotifications(Array.isArray(notifRes.data?.items) ? notifRes.data.items : []);
    }).finally(() => setLoading(false));
  }, []);

  const unreadCount = useMemo(() => notifications.filter((item) => !item?.read).length, [notifications]);

  const topEvents = useMemo(() => events.slice(0, 3), [events]);
  const achievementText = useMemo(() => {
    const participations = Number(dashboardStats.myParticipations) || 0;
    if (participations >= 15) return "Impact Leader: You are one of our most consistent contributors this season.";
    if (participations >= 8) return "Green Achiever: You are building strong, repeat impact through participation.";
    if (participations >= 3) return "Momentum Building: Keep joining events to unlock your next impact milestone.";
    return "Getting Started: Join your next event and begin your impact journey.";
  }, [dashboardStats.myParticipations]);
  const insightItems = useMemo(() => {
    const totalEvents = Number(dashboardStats.totalEvents) || 0;
    const totalTrees = Number(dashboardStats.totalGoalTrees) || 0;
    const totalUsers = Number(dashboardStats.totalUsers) || 0;
    const myParticipations = Number(dashboardStats.myParticipations) || 0;
    const avgGoalPerEvent = totalEvents ? (totalTrees / totalEvents).toFixed(1) : "0.0";
    const participationRate = totalEvents ? Math.min(100, Math.round((myParticipations / totalEvents) * 100)) : 0;
    const membersPerEvent = totalEvents ? (totalUsers / totalEvents).toFixed(1) : "0.0";
    return [
      { label: "Your Participation Coverage", value: `${participationRate}% of hosted events` },
      { label: "Avg Goal Per Event", value: `${avgGoalPerEvent} trees` },
      { label: "Community Density", value: `${membersPerEvent} members/event` },
    ];
  }, [dashboardStats]);

  const safeDate = (value) => {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value || "Date TBD";
    return parsed.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const statItems = [
    {
      icon: <Park />,
      title: "Global Tree Goal",
      value: dashboardStats.totalGoalTrees.toLocaleString(),
    },
    {
      icon: <Groups />,
      title: "Active Members",
      value: dashboardStats.totalUsers.toLocaleString(),
    },
    {
      icon: <LocationOn />,
      title: "Events Hosted",
      value: dashboardStats.totalEvents.toLocaleString(),
    },
    {
      icon: <Public />,
      title: "My Participations",
      value: dashboardStats.myParticipations.toLocaleString(),
    },
  ];

  const formatNotificationTime = (value) => {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const steps = [
    {
      number: "1",
      title: "Discover Events",
      description: "Find weekend plantation drives in your city and nearby areas.",
    },
    {
      number: "2",
      title: "Join & Participate",
      description: "RSVP in one click and show up ready to plant and restore green cover.",
    },
    {
      number: "3",
      title: "Track Impact",
      description: "Measure trees planted, miles restored, and your local impact growth.",
    },
  ];

  return (
    <div className="home-page">
      <header className="home-nav">
        <div className="brand" onClick={() => navigate("/dashboard")}>
          <img className="brand-logo" src={brandLogo} alt="GreenWeekends logo" />
          <div>
            <p>GreenWeekends</p>
            <small>Plant. Connect. Thrive.</small>
          </div>
        </div>

        <nav className="nav-links">
          <button className="active" onClick={() => navigate("/dashboard")}>
            <Home fontSize="small" /> Home
          </button>
          <button onClick={() => navigate("/events")}>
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
          <IconButton
            aria-label="Notifications"
            onClick={(e) => setNotifAnchor(e.currentTarget)}
            sx={{ color: "#0f5d4f", bgcolor: "rgba(13,122,95,0.08)" }}
          >
            <Badge badgeContent={unreadCount} color="error">
              <Notifications fontSize="small" />
            </Badge>
          </IconButton>
          <button className="cta" onClick={() => navigate("/events")}>
            <Spa fontSize="small" /> Create Event
          </button>
          <button
            className="icon-btn"
            aria-label="Logout"
            onClick={handleLogout}
            title="Logout"
          >
            <Logout fontSize="small" />
          </button>
        </div>
      </header>
      <Menu
        anchorEl={notifAnchor}
        open={Boolean(notifAnchor)}
        onClose={() => setNotifAnchor(null)}
      >
        {!notifications.length && <MenuItem disabled>No notifications</MenuItem>}
        {notifications.slice(0, 20).map((item) => (
          <MenuItem
            key={item._id}
            onClick={async () => {
              if (!item.read) {
                await markNotificationRead(item._id).catch(() => {});
                setNotifications((prev) => prev.map((row) => (row._id === item._id ? { ...row, read: true } : row)));
              }
              setNotifAnchor(null);
            }}
            sx={{ whiteSpace: "normal", maxWidth: 360, opacity: item.read ? 0.6 : 1 }}
          >
            <div>
              <strong>{item.title || "Notification"}</strong>
              <div>{item.body || ""}</div>
              <small style={{ display: "block", marginTop: 4, color: "#6b7d76" }}>
                {formatNotificationTime(item.createdAt)}
              </small>
            </div>
          </MenuItem>
        ))}
      </Menu>

      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <h1>Welcome back, {userName || "Friend"}</h1>
            <p className="hero-subheading">
              Together, we're turning weekends into a movement for a greener future.
            </p>
            <div className="hero-actions">
              <button onClick={() => navigate("/events")}>Find events near you</button>
              <button className="outline" onClick={() => navigate("/create-event")}>
                Organize an event
              </button>
              {userRole === "admin" && (
                <button className="outline" onClick={() => navigate("/admin")}>
                  Admin Panel
                </button>
              )}
            </div>
          </div>
          <div className="hero-image" aria-hidden="true" />
        </div>
      </section>

      <section className="stats-grid">
        {loading &&
          Array.from({ length: 4 }).map((_, index) => (
            <article key={`stat-sk-${index}`} className="stat-card">
              <Skeleton variant="circular" width={40} height={40} />
              <div style={{ width: "100%" }}>
                <Skeleton variant="text" width="70%" />
                <Skeleton variant="text" width="40%" />
              </div>
            </article>
          ))}
        {!loading &&
          statItems.map((item) => (
            <article key={item.title} className="stat-card">
              <span className="stat-icon">{item.icon}</span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.value}</p>
              </div>
            </article>
          ))}
      </section>
      <section className="achievement-strip">
        <h3>Achievement Highlight</h3>
        <p>{achievementText}</p>
      </section>
      <section className="insights-strip">
        {insightItems.map((item) => (
          <article key={item.label} className="insight-chip">
            <small>{item.label}</small>
            <strong>{item.value}</strong>
          </article>
        ))}
      </section>

      <section className="events-section">
        <div className="section-head">
          <div>
            <h2>Upcoming Events</h2>

            <p>Join a tree plantation event near you this weekend</p>
          </div>
          <button className="view-all" onClick={() => navigate("/events")}>
            View All
          </button>
        </div>

        <div className="event-grid">
          {loading &&
            Array.from({ length: 3 }).map((_, index) => (
              <article className="event-card" key={`dash-event-sk-${index}`}>
                <Skeleton variant="rectangular" height={180} />
                <div className="event-content">
                  <Skeleton variant="text" width="40%" />
                  <Skeleton variant="text" width="75%" />
                  <Skeleton variant="text" width="55%" />
                  <Skeleton variant="text" width="80%" />
                </div>
              </article>
            ))}
          {!loading && !topEvents.length && (
            <article className="event-card">
              <div className="event-content">
                <h3>No events yet</h3>
                <p className="event-desc">Create an event to see it here.</p>
              </div>
            </article>
          )}
          {!loading && topEvents.map((event, idx) => (
            <article key={event?._id || idx} className="event-card">
              {event?.image ? (
                <img src={event.image} alt={event.title || "Event"} />
              ) : (
                <img
                  src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='700'%3E%3Crect width='100%25' height='100%25' fill='%23e7efe9'/%3E%3Ctext x='50%25' y='50%25' fill='%235b7b6c' font-size='36' text-anchor='middle' dominant-baseline='middle'%3ENo event photo uploaded%3C/text%3E%3C/svg%3E"
                  alt="No event photo uploaded"
                />
              )}
              <div className="event-content">
                <div className="tag-row">
                  <span>Community</span>
                  <span>Plantation</span>
                </div>
                <h3>{event?.title || "Untitled Event"}</h3>
                <p className="event-desc">{event?.description || "No description provided."}</p>
                <p>
                  <CalendarMonth fontSize="inherit" /> {safeDate(event?.date)}
                </p>
                <p>
                  <LocationOn fontSize="inherit" /> {event?.location || "Location TBD"}
                </p>
                <p>
                  <Park fontSize="inherit" /> {event?.impact || "No impact goal provided"}
                </p>
                <div className="event-footer">
                  <span>
                    <Person fontSize="inherit" /> Organized by {event?.createdBy || "Unknown"}
                  </span>
                  <button
                    onClick={() => navigate("/events")}
                    disabled={Boolean(event?.isBooked) || !userEmail}
                    title={event?.isBooked ? "Already booked" : !userEmail ? "Please login first" : "Book this event"}
                  >
                    {event?.isBooked ? "Booked" : "Book Now"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="steps-section">
        <h2>How It Works</h2>
        <div className="steps-grid">
          {steps.map((step) => (
            <article key={step.number} className="step-card">
              <span>{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="home-footer">
        <p>Follow GreenWeekends on social media</p>
        <div className="social-links">
          <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" aria-label="Facebook">
            <Facebook fontSize="small" />
          </a>
          <a href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label="Instagram">
            <Instagram fontSize="small" />
          </a>
          <a href="https://www.linkedin.com/" target="_blank" rel="noreferrer" aria-label="LinkedIn">
            <LinkedIn fontSize="small" />
          </a>
        </div>
      </footer>
    </div>
  );
}

export default Dashboard;












