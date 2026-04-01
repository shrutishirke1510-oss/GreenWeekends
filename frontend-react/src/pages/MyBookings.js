import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarMonth,
  Collections,
  Co2,
  Groups,
  Home,
  Logout,
  Park,
  Person,
  Spa,
  TrendingUp,
} from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { getImpactOverview, getPlantingWeatherSuggestions } from "../services/api";
import "./Dashboard.css";
import brandLogo from "../services/logo.jpeg";
import "./MyBookings.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function MyBookings() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [displayStats, setDisplayStats] = useState({
    totalTreesPlanted: 0,
    totalVolunteers: 0,
    totalEvents: 0,
    co2OffsetKg: 0,
  });
  const [impact, setImpact] = useState({
    totalTreesPlanted: 0,
    totalVolunteers: 0,
    totalEvents: 0,
    co2OffsetKg: 0,
    monthlyGrowth: new Array(12).fill(0),
    leaderboard: [],
    yourRank: null,
    topCities: [],
    eventWiseTreeCount: [],
    projection: [],
    projectionMeta: {
      method: "3-month rolling average",
      baseMonthlyAverage: 0,
      recentMonths: [],
      formula: "Projected trees for M+n = base monthly average x n",
    },
  });
  const [weatherSuggestion, setWeatherSuggestion] = useState({
    location: "",
    summary: "Loading weather suggestions...",
    suggestions: [],
  });

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("loggedUser");
    navigate("/", { replace: true });
  };

  useEffect(() => {
    let isMounted = true;

    getImpactOverview()
      .then((res) => {
        const data = res.data || {};
        const topCities = Array.isArray(data.topCities) ? data.topCities : [];
        const primaryCity = topCities[0]?.city || "";

        if (isMounted) {
          setImpact({
            totalTreesPlanted: Number(data.totalTreesPlanted) || 0,
            totalVolunteers: Number(data.totalVolunteers) || 0,
            totalEvents: Number(data.totalEvents) || 0,
            co2OffsetKg: Number(data.co2OffsetKg) || 0,
            monthlyGrowth: Array.isArray(data.monthlyGrowth) ? data.monthlyGrowth : new Array(12).fill(0),
            leaderboard: Array.isArray(data.leaderboard) ? data.leaderboard : [],
            yourRank: data?.yourRank || null,
            topCities,
            eventWiseTreeCount: Array.isArray(data.eventWiseTreeCount) ? data.eventWiseTreeCount : [],
            projection: Array.isArray(data.projection) ? data.projection : [],
            projectionMeta: {
              method: data?.projectionMeta?.method || "3-month rolling average",
              baseMonthlyAverage: Number(data?.projectionMeta?.baseMonthlyAverage) || 0,
              recentMonths: Array.isArray(data?.projectionMeta?.recentMonths) ? data.projectionMeta.recentMonths : [],
              formula: data?.projectionMeta?.formula || "Projected trees for M+n = base monthly average x n",
            },
          });
          setLoading(false);
        }

        // Load weather suggestions in background so dashboard renders immediately.
        if (primaryCity) {
          getPlantingWeatherSuggestions(primaryCity)
            .then((weatherData) => {
              if (isMounted) setWeatherSuggestion(weatherData);
            })
            .catch(() => {
              if (isMounted) {
                setWeatherSuggestion({
                  location: primaryCity,
                  summary: "Weather suggestions are temporarily unavailable.",
                  suggestions: [],
                });
              }
            });
        } else if (isMounted) {
          setWeatherSuggestion({
            location: "",
            summary: "No location data yet. Join more events to unlock weather suggestions.",
            suggestions: [],
          });
        }
      })
      .catch(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const peakMonthly = useMemo(() => Math.max(1, ...(impact.monthlyGrowth || [0])), [impact.monthlyGrowth]);
  const impactBreakdown = useMemo(() => {
    const palette = ["#16a34a", "#0ea5e9", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6"];
    const top = (impact.eventWiseTreeCount || [])
      .slice(0, 5)
      .map((item) => ({
        label: item.title || "Untitled event",
        value: Number(item.trees) || 0,
      }))
      .filter((item) => item.value > 0);

    const total = top.reduce((sum, item) => sum + item.value, 0);
    if (!total) return { total: 0, segments: [], conic: "#d9e8df 0 100%" };

    let currentPercent = 0;
    const segments = top.map((item, index) => {
      const rawShare = (item.value / total) * 100;
      const start = currentPercent;
      const end = Math.min(100, currentPercent + rawShare);
      currentPercent = end;
      return {
        ...item,
        share: rawShare,
        color: palette[index % palette.length],
        start,
        end,
      };
    });

    const conic = segments
      .map((segment) => `${segment.color} ${segment.start.toFixed(2)}% ${segment.end.toFixed(2)}%`)
      .join(", ");

    return { total, segments, conic };
  }, [impact.eventWiseTreeCount]);
  const avgTreesPerEvent = useMemo(() => {
    const eventsCount = Number(impact.totalEvents) || 0;
    if (!eventsCount) return 0;
    return (Number(impact.totalTreesPlanted) || 0) / eventsCount;
  }, [impact.totalTreesPlanted, impact.totalEvents]);
  const monthlyComparisonText = useMemo(() => {
    const growth = Array.isArray(impact.monthlyGrowth) ? impact.monthlyGrowth : [];
    const now = new Date();
    const currentMonth = now.getMonth();
    const previousMonth = (currentMonth + 11) % 12;
    const currentTrees = Number(growth[currentMonth]) || 0;
    const previousTrees = Number(growth[previousMonth]) || 0;
    const delta = currentTrees - previousTrees;
    if (delta > 0) return `You planted ${delta} more tree${delta > 1 ? "s" : ""} than last month.`;
    if (delta < 0) {
      const less = Math.abs(delta);
      return `You planted ${less} fewer tree${less > 1 ? "s" : ""} than last month.`;
    }
    return "You planted the same number of trees as last month.";
  }, [impact.monthlyGrowth]);
  useEffect(() => {
    if (loading) return;
    let rafId = 0;
    const start = performance.now();
    const duration = 900;
    const targets = {
      totalTreesPlanted: Number(impact.totalTreesPlanted) || 0,
      totalVolunteers: Number(impact.totalVolunteers) || 0,
      totalEvents: Number(impact.totalEvents) || 0,
      co2OffsetKg: Number(impact.co2OffsetKg) || 0,
    };

    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayStats({
        totalTreesPlanted: Math.round(targets.totalTreesPlanted * eased),
        totalVolunteers: Math.round(targets.totalVolunteers * eased),
        totalEvents: Math.round(targets.totalEvents * eased),
        co2OffsetKg: Math.round(targets.co2OffsetKg * eased),
      });
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [loading, impact.totalTreesPlanted, impact.totalVolunteers, impact.totalEvents, impact.co2OffsetKg]);

  return (
    <div className="impact-page">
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
          <button className="active" onClick={() => navigate("/my-bookings")}>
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

      <main className="impact-shell">
        <section className="impact-head">
          <h1>My Impact Dashboard</h1>
          <p>Your personal impact based on your real bookings and participation.</p>
        </section>

        {loading && <p className="impact-loading">Loading impact data...</p>}

        {!loading && (
          <>
            <section className="impact-stats">
              <article className="impact-stat green">
                <span><Park fontSize="small" /></span>
                <div>
                  <h3>{displayStats.totalTreesPlanted.toLocaleString()}</h3>
                  <p>Your Trees Planted</p>
                </div>
              </article>

              <article className="impact-stat blue">
                <span><Groups fontSize="small" /></span>
                <div>
                  <h3>{displayStats.totalVolunteers.toLocaleString()}</h3>
                  <p>Bookings</p>
                </div>
              </article>

              <article className="impact-stat purple">
                <span><CalendarMonth fontSize="small" /></span>
                <div>
                  <h3>{avgTreesPerEvent.toFixed(1)} trees</h3>
                  <p>Avg Trees/Event</p>
                </div>
              </article>

              <article className="impact-stat orange">
                <span><Co2 fontSize="small" /></span>
                <div>
                  <h3>{displayStats.co2OffsetKg.toLocaleString()} kg</h3>
                  <p>Your Estimated CO2 Offset</p>
                </div>
              </article>
            </section>
            <p className="impact-compare-line">{monthlyComparisonText}</p>

            <section className="impact-charts">
              <article className="chart-card">
                <h2>Monthly Growth</h2>
                <div className="bar-chart">
                  {impact.monthlyGrowth.map((value, index) => (
                    <div key={`${MONTHS[index]}-growth`} className="bar-wrap">
                      <span className="bar" style={{ height: `${Math.round((Number(value) / peakMonthly) * 100)}%` }} />
                      <small>{MONTHS[index]}</small>
                    </div>
                  ))}
                </div>
              </article>

              <article className="chart-card">
                <h2>Impact Breakdown (Pie)</h2>
                <p className="planner-subtitle">
                  Distribution of your planted trees across top events.
                </p>
                <div className="impact-pie-wrap">
                  <div
                    className="impact-pie"
                    style={{ background: `conic-gradient(${impactBreakdown.conic})` }}
                    role="img"
                    aria-label="Pie chart of impact by event"
                  >
                    <div className="impact-pie-center">
                      <strong>{impactBreakdown.total.toLocaleString()}</strong>
                      <span>Total trees</span>
                    </div>
                  </div>
                  <div className="impact-pie-legend">
                    {(impactBreakdown.segments || []).map((segment) => (
                      <div key={segment.label} className="legend-row">
                        <span className="legend-dot" style={{ background: segment.color }} />
                        <p>
                          {segment.label}
                          <small>
                            {segment.value.toLocaleString()} trees ({Math.round(segment.share)}%)
                          </small>
                        </p>
                      </div>
                    ))}
                    {!(impactBreakdown.segments || []).length && (
                      <p className="legend-empty">No event-wise tree data yet.</p>
                    )}
                  </div>
                </div>
              </article>
            </section>

            <section className="impact-insights">
              <article className="species-card">
                <h2>Top 10 Volunteers</h2>
                <p className="rank-note">
                  Your Rank: {impact?.yourRank?.rank ? `#${impact.yourRank.rank}` : "Not ranked yet"}
                </p>
                <div className="species-labels">
                  {(impact.leaderboard || []).slice(0, 10).map((entry, index) => (
                    <span key={`${entry.email}-${index}`}>
                      #{Number(entry.rank) || index + 1} {entry.email} - {Number(entry.trees || 0).toLocaleString()} trees
                    </span>
                  ))}
                  {!(impact.leaderboard || []).length && <span>No community activity data yet.</span>}
                </div>
              </article>

              <article className="benefits-card weather-card">
                <h2>Weather-based Suggestions</h2>
                <p className="weather-subtitle">
                  Ideal days for planting
                  {weatherSuggestion.location ? ` in ${weatherSuggestion.location}` : ""}.
                </p>
                <p className="weather-summary">{weatherSuggestion.summary}</p>
                <div className="weather-grid">
                  {(weatherSuggestion.suggestions || []).map((day) => (
                    <div key={day.date} className="weather-day">
                      <strong>{day.dayLabel}</strong>
                      <span>{day.weatherLabel}</span>
                      <span>{day.minTemp} C - {day.maxTemp} C</span>
                      <span>Rain chance: {day.precipProb}%</span>
                      <small>{day.suitability} for planting</small>
                    </div>
                  ))}
                  {!(weatherSuggestion.suggestions || []).length && (
                    <div className="weather-day">
                      <span>No forecast suggestions available right now.</span>
                    </div>
                  )}
                </div>
              </article>
            </section>

            <section className="impact-insights">
              <article className="species-card">
                <h2>Your Event-wise Tree Count</h2>
                <div className="species-labels">
                  {(impact.eventWiseTreeCount || []).slice(0, 10).map((event) => (
                    <span key={event.eventId}>
                      {event.title} - {Number(event.trees || 0).toLocaleString()} trees
                    </span>
                  ))}
                  {!(impact.eventWiseTreeCount || []).length && <span>No personal event tree data yet.</span>}
                </div>
              </article>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default MyBookings;



