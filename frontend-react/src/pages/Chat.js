import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarMonth,
  CameraAlt,
  Collections,
  Edit,
  Home,
  LocalFireDepartment,
  Logout,
  LocationOn,
  MilitaryTech,
  Park,
  Person,
  Recommend,
  Share,
  Spa,
  Timeline,
  TrendingUp,
  WorkspacePremium,
} from "@mui/icons-material";
import Skeleton from "@mui/material/Skeleton";
import { useNavigate } from "react-router-dom";
import { getEvents, getMyBookings, getProfileBadges, getUserProfile, updateUserProfile } from "../services/api";
import "./Dashboard.css";
import brandLogo from "../services/logo.jpeg";
import "./Chat.css";

function Chat() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [animateProgress, setAnimateProgress] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [badgeData, setBadgeData] = useState({
    badges: [
      { key: "tree-champion", title: "Tree Champion", rule: "Plant 10+ trees", earned: false },
      { key: "green-hero", title: "Green Hero", rule: "Plant 20+ trees", earned: false },
      { key: "weekend-warrior", title: "Weekend Warrior", rule: "Attend weekend plantation events and plant more trees", earned: false },
    ],
    earnedBadgeCount: 0,
    treesPlanted: 0,
  });

  const loggedUser = JSON.parse(localStorage.getItem("loggedUser") || "null");
  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("loggedUser");
    navigate("/", { replace: true });
  };

  const defaultName = loggedUser?.name || loggedUser?.email?.split("@")[0] || "User";
  const [profile, setProfile] = useState({
    name: defaultName,
    title: loggedUser?.title || "Environmental Champion",
    joined: formatDate(loggedUser?.createdAt) || "N/A",
    email: loggedUser?.email || "",
    profilePhoto: loggedUser?.profilePhoto || "",
  });

  useEffect(() => {
    const emailFromUser = localStorage.getItem("userEmail");
    const storedUser = JSON.parse(localStorage.getItem("loggedUser") || "null");
    const email = emailFromUser || storedUser?.email;

    if (!email) return;

    Promise.allSettled([
      getEvents(email),
      getMyBookings(),
      getUserProfile(email),
      getProfileBadges(email),
    ]).then(([eventsRes, bookingsRes, profileRes, badgesRes]) => {
      if (eventsRes.status === "fulfilled") {
        setEvents(Array.isArray(eventsRes.value?.data) ? eventsRes.value.data : []);
      } else {
        setEvents([]);
      }

      if (bookingsRes.status === "fulfilled") {
        setBookings(Array.isArray(bookingsRes.value?.data) ? bookingsRes.value.data : []);
      } else {
        setBookings([]);
      }

      if (profileRes.status === "fulfilled") {
        const user = profileRes.value?.data?.user || {};
        const nextProfile = {
          name: user.name || defaultName,
          title: user.title || "Environmental Champion",
          joined: formatDate(user.createdAt) || "N/A",
          email: user.email || email,
          profilePhoto: user.profilePhoto || "",
        };
        setProfile(nextProfile);
        localStorage.setItem(
          "loggedUser",
          JSON.stringify({
            email: nextProfile.email,
            name: nextProfile.name,
            profilePhoto: nextProfile.profilePhoto,
            title: nextProfile.title,
            role: user.role || storedUser?.role || "user",
            createdAt: user.createdAt || "",
          })
        );
      }

      if (badgesRes.status === "fulfilled") {
        setBadgeData({
          badges: Array.isArray(badgesRes.value?.data?.badges) ? badgesRes.value.data.badges : [],
          earnedBadgeCount: Number(badgesRes.value?.data?.earnedBadgeCount) || 0,
          treesPlanted: Number(badgesRes.value?.data?.treesPlanted) || 0,
        });
      } else {
        setBadgeData({ badges: [], earnedBadgeCount: 0, treesPlanted: 0 });
      }
    }).finally(() => setLoading(false));
  }, []);

  const eventById = useMemo(
    () => new Map(events.map((event) => [String(event?._id || ""), event])),
    [events]
  );

  const stats = useMemo(() => {
    const myEmail = (profile.email || "").toLowerCase();
    const myName = (profile.name || "").toLowerCase();

    const organizedEvents = events.filter((event) => {
      const createdBy = String(event?.createdBy || "").toLowerCase();
      if (!createdBy) return false;
      return createdBy === myEmail || createdBy === myName;
    });

    const attended = new Set(
      bookings
        .map((booking) => String(booking?.eventId || "").trim())
        .filter((eventId) => Boolean(eventId) && eventById.has(eventId))
        .filter((eventId) => {
          const event = eventById.get(eventId);
          const parsed = new Date(event?.date || "");
          return !Number.isNaN(parsed.getTime()) && parsed.getTime() < Date.now();
        })
    ).size;
    const organized = organizedEvents.length;
    const trees = Number(badgeData.treesPlanted) || 0;

    const milestoneStep = 50;
    const goal = Math.max(milestoneStep, Math.ceil(Math.max(1, trees) / milestoneStep) * milestoneStep);
    const progress = Math.round((Math.min(trees, goal) / goal) * 100);

    return { trees, attended, organized, goal, progress };
  }, [events, bookings, profile.email, profile.name, badgeData.treesPlanted, eventById]);

  const streakStats = useMemo(() => {
    const dateKeys = bookings
      .map((booking) => {
        const event = eventById.get(String(booking?.eventId || ""));
        const raw = event?.date || booking?.date || booking?.createdAt;
        const parsed = new Date(raw);
        if (Number.isNaN(parsed.getTime())) return null;
        return parsed.toISOString().slice(0, 10);
      })
      .filter(Boolean);

    const uniqueSortedDesc = Array.from(new Set(dateKeys)).sort((a, b) => new Date(b) - new Date(a));
    if (!uniqueSortedDesc.length) return { currentStreak: 0, longestStreak: 0 };

    let currentStreak = 1;
    for (let i = 1; i < uniqueSortedDesc.length; i += 1) {
      const prev = new Date(uniqueSortedDesc[i - 1]);
      const curr = new Date(uniqueSortedDesc[i]);
      const diffDays = Math.round((prev - curr) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) currentStreak += 1;
      else break;
    }

    const asc = [...uniqueSortedDesc].reverse();
    let longestStreak = 1;
    let running = 1;
    for (let i = 1; i < asc.length; i += 1) {
      const prev = new Date(asc[i - 1]);
      const curr = new Date(asc[i]);
      const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) {
        running += 1;
        longestStreak = Math.max(longestStreak, running);
      } else {
        running = 1;
      }
    }

    return { currentStreak, longestStreak };
  }, [bookings, eventById]);

  const levelStats = useMemo(() => {
    const points = stats.trees * 2 + stats.attended * 5 + stats.organized * 8;
    const levels = [
      { name: "Seedling", min: 0 },
      { name: "Sprout", min: 50 },
      { name: "Guardian", min: 150 },
      { name: "Champion", min: 300 },
      { name: "Legend", min: 600 },
    ];
    const currentLevel = [...levels].reverse().find((level) => points >= level.min) || levels[0];
    const nextLevel = levels.find((level) => level.min > points) || null;
    const base = currentLevel.min;
    const cap = nextLevel ? nextLevel.min : base + 1;
    const progressPercent = Math.max(0, Math.min(100, Math.round(((points - base) / (cap - base)) * 100)));
    return { points, currentLevel, nextLevel, progressPercent };
  }, [stats.trees, stats.attended, stats.organized]);

  useEffect(() => {
    if (loading) {
      setAnimateProgress(false);
      return;
    }
    const t = setTimeout(() => setAnimateProgress(true), 80);
    return () => clearTimeout(t);
  }, [loading, stats.progress, levelStats.progressPercent]);

  const badges = useMemo(
    () =>
      (badgeData.badges || []).map((badge) => ({
        ...badge,
        label:
          badge.key === "green-hero"
            ? "Green Hero"
            : badge.key === "weekend-warrior"
            ? "Weekend Warrior"
            : "Tree Champion",
        symbol:
          badge.key === "green-hero"
            ? "GH"
            : badge.key === "weekend-warrior"
            ? "WW"
            : "TC",
        tone:
          badge.key === "green-hero"
            ? "gold"
            : badge.key === "weekend-warrior"
            ? "blue"
            : "magenta",
      })),
    [badgeData.badges]
  );

  const earnedBadgeCount = badgeData.earnedBadgeCount || 0;

  const communityUpdates = useMemo(() => {
    return events
      .slice()
      .sort((a, b) => new Date(b?.createdAt || b?.date || 0) - new Date(a?.createdAt || a?.date || 0))
      .slice(0, 5)
      .map((event, index) => ({
        id: event?._id || `${event?.title || "event"}-${index}`,
        name: event?.createdBy || "Unknown",
        event: event?.title || "Untitled Event",
        message: event?.description || "No event description provided.",
        likes: Number(event?.participantCount) || 0,
        date: formatDate(event?.createdAt || event?.date),
      }));
  }, [events]);

  const myEvents = useMemo(() => {
    const myEmail = (profile.email || "").toLowerCase();
    const myName = (profile.name || "").toLowerCase();
    const merged = [];
    const seen = new Set();

    events.forEach((event) => {
      const createdBy = String(event?.createdBy || "").toLowerCase();
      if (createdBy && (createdBy === myEmail || createdBy === myName)) {
        const id = String(event?._id || "");
        if (!seen.has(id)) {
          merged.push({ ...event, participationStatus: "organized" });
          seen.add(id);
        }
      }
    });

    bookings.forEach((booking, i) => {
      const bookingEventId = String(booking?.eventId || "");
      const matched = bookingEventId ? eventById.get(bookingEventId) : null;
      const normalized = matched
        ? { ...matched, participationStatus: "booked" }
        : {
            _id: bookingEventId || `${booking?.event || "booking"}-${i}`,
            title: booking?.event || "Untitled Event",
            date: booking?.date,
            location: booking?.location || "Location TBD",
            participationStatus: "booked",
          };
      const id = String(normalized?._id || `${booking?.event || "booking"}-${i}`);
      if (!seen.has(id)) {
        merged.push(normalized);
        seen.add(id);
      }
    });

    return merged
      .sort((a, b) => new Date(b?.date || b?.createdAt || 0) - new Date(a?.date || a?.createdAt || 0))
      .slice(0, 5);
  }, [events, bookings, profile.email, profile.name, eventById]);

  const activityTimeline = useMemo(() => {
    const timelineByEvent = new Map();

    const upsertTimeline = (key, next) => {
      if (!timelineByEvent.has(key)) {
        timelineByEvent.set(key, next);
        return;
      }
      const current = timelineByEvent.get(key);
      const currentDate = new Date(current.date || 0).getTime();
      const nextDate = new Date(next.date || 0).getTime();
      timelineByEvent.set(key, {
        ...current,
        ...next,
        organized: current.organized || next.organized,
        participated: current.participated || next.participated,
        trees: (Number(current.trees) || 0) + (Number(next.trees) || 0),
        occurrences: (Number(current.occurrences) || 0) + (Number(next.occurrences) || 0),
        date: nextDate > currentDate ? next.date : current.date,
      });
    };

    events
      .filter((event) => String(event?.createdBy || "").toLowerCase() === String(profile.email || "").toLowerCase())
      .forEach((event) => {
        const eventId = String(event?._id || "");
        const title = String(event?.title || "Untitled Event").trim();
        const key = eventId || `title:${title.toLowerCase()}`;
        upsertTimeline(key, {
          id: `event-${key}`,
          title,
          date: event?.createdAt || event?.date,
          organized: true,
          participated: false,
          trees: 0,
          occurrences: 0,
        });
      });

    bookings.forEach((booking, index) => {
      const eventId = String(booking?.eventId || "");
      const event = eventById.get(eventId);
      const title = String(event?.title || booking?.event || "Event Participation").trim();
      const key = eventId || `title:${title.toLowerCase() || index}`;
      const trees = Number(booking?.treesPlanted) > 0 ? Number(booking?.treesPlanted) : 1;
      upsertTimeline(key, {
        id: `event-${key}`,
        title,
        date: booking?.createdAt || booking?.date || event?.date,
        organized: false,
        participated: true,
        trees,
        occurrences: 1,
      });
    });

    return Array.from(timelineByEvent.values())
      .map((item) => {
        const activityLabel = item.organized && item.participated
          ? "Organized and participated"
          : item.organized
          ? "Organized event"
          : "Participated in event";

        let detail = "Created an event";
        if (item.participated) {
          detail = item.occurrences > 1
            ? `Participated ${item.occurrences} times and contributed ${item.trees} trees`
            : `Participated and contributed ${item.trees} tree${item.trees > 1 ? "s" : ""}`;
          if (item.organized) {
            detail = `${detail}. You also organized this event.`;
          }
        }

        return {
          id: item.id,
          type: item.organized ? "organized" : "booked",
          title: item.title,
          date: item.date,
          trees: Number(item.trees) || 0,
          isOrganizer: Boolean(item.organized),
          activityLabel,
          detail,
        };
      })
      .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
      .slice(0, 12);
  }, [events, bookings, eventById, profile.email]);

  const handleChooseProfilePhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert("Profile photo should be up to 5MB");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setProfile((prev) => ({ ...prev, profilePhoto: String(reader.result || "") }));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!profile.email) return;
    try {
      const res = await updateUserProfile({
        email: profile.email,
        name: profile.name,
        title: profile.title,
        profilePhoto: profile.profilePhoto || "",
      });
      const user = res.data?.user || {};
      localStorage.setItem(
        "loggedUser",
        JSON.stringify({
          email: user.email || profile.email,
          name: user.name || profile.name,
          profilePhoto: user.profilePhoto || profile.profilePhoto || "",
          title: user.title || profile.title,
          createdAt: user.createdAt || "",
        })
      );
      setEditMode(false);
    } catch {
      alert("Failed to update profile");
    }
  };

  const handleShareProfile = async () => {
    const shareUrl = `${window.location.origin}/profile`;
    const shareText = `${profile.name} on GreenWeekends - ${stats.trees} trees planted, ${stats.attended} events attended.`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: "GreenWeekends Profile",
          text: shareText,
          url: shareUrl,
        });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
        alert("Profile link copied to clipboard.");
        return;
      }
    } catch (_) {}
    window.prompt("Copy and share your profile:", `${shareText} ${shareUrl}`);
  };

  return (
    <div className="profile-page">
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
          <button className="active" onClick={() => navigate("/profile")}>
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

      <main className="profile-shell">
        {loading ? (
          <section className="profile-hero">
            <div className="profile-user" style={{ width: "100%" }}>
              <Skeleton variant="circular" width={92} height={92} />
              <div style={{ width: "100%" }}>
                <Skeleton variant="text" width="40%" height={40} />
                <Skeleton variant="text" width="50%" />
                <Skeleton variant="text" width="35%" />
              </div>
            </div>
          </section>
        ) : (
          <>
        <section className="profile-hero">
          <div className="profile-user">
            <div className="avatar">
              {profile.profilePhoto ? (
                <img src={profile.profilePhoto} alt={profile.name || "Profile"} />
              ) : (
                getInitials(profile.name)
              )}
            </div>
            <div>
              {editMode ? (
                <>
                  <input
                    value={profile.name}
                    onChange={(e) => setProfile((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Name"
                  />
                  <input
                    value={profile.title}
                    onChange={(e) => setProfile((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="Title"
                  />
                  <input
                    value={profile.joined}
                    onChange={(e) => setProfile((prev) => ({ ...prev, joined: e.target.value }))}
                    placeholder="Joined date"
                  />
                  <label className="profile-photo-input">
                    <input type="file" accept="image/png,image/jpeg" onChange={handleChooseProfilePhoto} />
                    <CameraAlt fontSize="inherit" /> Change Profile Picture
                  </label>
                </>
              ) : (
                <>
                  <h1>{profile.name}</h1>
                  <p>{profile.title}</p>
                  <p className="hero-bio">Making weekends greener, one event at a time.</p>
                  <div className="hero-impact-row">
                    <span className="hero-impact-badge">🌱 {stats.trees} Trees Impacted</span>
                    <span className="hero-impact-mini">
                      <LocalFireDepartment fontSize="inherit" /> {streakStats.currentStreak} day streak
                    </span>
                    <span className="hero-impact-mini">
                      <WorkspacePremium fontSize="inherit" /> {levelStats.currentLevel.name}
                    </span>
                  </div>
                  <small>Member since {profile.joined}</small>
                  {profile.email ? <small>{profile.email}</small> : null}
                </>
              )}
            </div>
          </div>

          <div className="profile-hero-actions">
            {editMode ? (
              <button className="edit-btn" onClick={handleSave}>Save Profile</button>
            ) : (
              <button className="edit-btn" onClick={() => setEditMode(true)}>
                <Edit fontSize="small" /> Edit Profile
              </button>
            )}
            <button className="share-btn" onClick={handleShareProfile}>
              <Share fontSize="small" /> Share Profile
            </button>
          </div>
        </section>

        <section className="profile-stats">
          <article>
            <span className="icon green"><Park fontSize="small" /></span>
            <div>
              <h3>{stats.trees}</h3>
              <p>Trees Planted</p>
              <small>{Math.round(stats.trees * 0.03)} tons CO2/year offset</small>
            </div>
          </article>
          <article>
            <span className="icon blue"><CalendarMonth fontSize="small" /></span>
            <div>
              <h3>{stats.attended}</h3>
              <p>Events Attended</p>
            </div>
          </article>
          <article>
            <span className="icon purple"><Person fontSize="small" /></span>
            <div>
              <h3>{stats.organized}</h3>
              <p>Events Organized</p>
            </div>
          </article>
          <article>
            <span className="icon orange"><WorkspacePremium fontSize="small" /></span>
            <div>
              <h3>{earnedBadgeCount}</h3>
              <p>Badges Earned</p>
            </div>
          </article>
        </section>

        <section className="profile-top-grid profile-priority-high">
          <article className="milestone-card">
            <h2><TrendingUp fontSize="small" /> Progress to Next Milestone</h2>
            <div className="milestone-row">
              <span>{stats.trees} trees planted</span>
              <span>{stats.goal} trees goal</span>
            </div>
            <div className="milestone-bar">
              <span style={{ width: animateProgress ? `${stats.progress}%` : "0%" }} />
            </div>
            <p>{Math.max(0, stats.goal - stats.trees)} more trees to unlock the next achievement!</p>
          </article>

          <article className="badge-card">
            <div className="card-head">
              <h2>My Badges</h2>
              <small>{earnedBadgeCount} earned</small>
            </div>
            <div className="badge-row">
              {badges.map((badge) => (
                <div key={badge.key} className={`badge-item ${badge.earned ? "earned" : "locked"}`}>
                  <span className={`badge-token ${badge.tone}`}>{badge.symbol}</span>
                  <p>{badge.label}</p>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="profile-top-grid profile-priority-high">
          <article className="milestone-card">
            <h2><LocalFireDepartment fontSize="small" /> Contribution Streak</h2>
            <div className="milestone-row">
              <span>Current streak</span>
              <span>{streakStats.currentStreak} days</span>
            </div>
            <div className="milestone-row">
              <span>Longest streak</span>
              <span>{streakStats.longestStreak} days</span>
            </div>
            <p>Keep contributing regularly to build your streak and impact consistency.</p>
          </article>

          <article className="badge-card">
            <div className="card-head">
              <h2><MilitaryTech fontSize="small" /> Volunteer Level</h2>
              <small>{levelStats.points} points</small>
            </div>
            <div className="milestone-row">
              <span>Current level</span>
              <span>{levelStats.currentLevel.name}</span>
            </div>
            <div className="milestone-bar">
              <span style={{ width: animateProgress ? `${levelStats.progressPercent}%` : "0%" }} />
            </div>
            <p>
              {levelStats.nextLevel
                ? `${Math.max(0, levelStats.nextLevel.min - levelStats.points)} points to reach ${levelStats.nextLevel.name}.`
                : "Top level achieved. Outstanding work!"}
            </p>
          </article>
        </section>

        <section className="profile-bottom-grid profile-priority-medium">
          <article className="my-events-card full-span">
            <div className="card-head">
              <h2><Timeline fontSize="small" /> Activity Timeline</h2>
            </div>
            <div className="activity-timeline">
              {!activityTimeline.length && (
                <div className="timeline-empty">
                  <h3>No activity yet</h3>
                  <p>Join or organize events to start your activity timeline.</p>
                </div>
              )}
              {activityTimeline.map((item) => (
                <div key={item.id} className="timeline-item">
                  <div className="timeline-date">
                    <small>{formatMonthDay(item.date).month}</small>
                    <strong>{formatMonthDay(item.date).day}</strong>
                  </div>
                  <div className="timeline-content">
                    <div className="timeline-head">
                      <h3>{item.title}</h3>
                      {item.isOrganizer ? <span className="timeline-badge">Organizer</span> : null}
                    </div>
                    <p>{item.activityLabel || (item.type === "organized" ? "Organized event" : "Participated in event")}</p>
                    <p>{item.detail}</p>
                    <div className="timeline-meta">
                      <span><Park fontSize="inherit" /> {item.trees} trees contributed</span>
                      <span><CalendarMonth fontSize="inherit" /> {formatDate(item.date)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="profile-bottom-grid profile-priority-low">
          <article className="updates-card">
            <h2>Recent Community Updates</h2>
            <div className="updates-list">
              {!communityUpdates.length && (
                <div className="update-item">
                  <div className="update-body">
                    <p>No community updates yet. Create an event to start activity.</p>
                  </div>
                </div>
              )}
              {communityUpdates.map((item) => (
                <div key={item.id} className="update-item">
                  <div className="update-avatar">{getInitials(item.name)}</div>
                  <div className="update-body">
                    <div className="update-head">
                      <h3>{item.name}</h3>
                      <small>{item.date}</small>
                    </div>
                    <p className="event-name">{item.event}</p>
                    <p>{item.message}</p>
                    <div className="update-meta">
                      <span><Recommend fontSize="inherit" /> {item.likes} participants</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="my-events-card">
            <div className="card-head">
              <h2>My Events</h2>
              <button onClick={() => navigate("/events")}>View All</button>
            </div>
            <div className="my-events-list">
              {!myEvents.length && (
                <div>
                  <h3>No participation yet</h3>
                  <p>Join or create events to see your activity here.</p>
                </div>
              )}
              {myEvents.map((event, i) => (
                <div key={event._id || i}>
                  <h3>{event.title}</h3>
                  <p><CalendarMonth fontSize="inherit" /> {formatDate(event.date)}</p>
                  <p><LocationOn fontSize="inherit" /> {event.location || "Location TBD"}</p>
                  {event.participationStatus === "booked" ? (
                    <p className="booking-status">Booked</p>
                  ) : null}
                </div>
              ))}
            </div>
          </article>
        </section>
          </>
        )}
      </main>
    </div>
  );
}

function formatDate(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value || "Date TBD";
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatMonthDay(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return { month: "---", day: "--" };
  return {
    month: parsed.toLocaleDateString("en-US", { month: "short" }),
    day: String(parsed.getDate()),
  };
}

function getInitials(name) {
  const text = String(name || "").trim();
  if (!text) return "GW";
  const parts = text.split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() || "").join("") || "GW";
}

export default Chat;



