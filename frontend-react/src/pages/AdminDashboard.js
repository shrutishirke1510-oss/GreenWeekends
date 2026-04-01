import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  approveEvent,
  deleteEventByAdmin,
  getAdminDashboard,
  getAdminUsers,
  getEvents,
  sendAdminReminders,
  updateEventByAdmin,
  updateUserRole,
} from "../services/api";
import "./Dashboard.css";

function AdminDashboard() {
  const navigate = useNavigate();
  const loggedUser = JSON.parse(localStorage.getItem("loggedUser") || "null");
  const [stats, setStats] = useState(null);
  const [pendingEvents, setPendingEvents] = useState([]);
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState("");
  const [roleUpdatingId, setRoleUpdatingId] = useState("");
  const [events, setEvents] = useState([]);
  const [eventSearch, setEventSearch] = useState("");
  const [editingEventId, setEditingEventId] = useState("");
  const [eventDraft, setEventDraft] = useState({});
  const [loading, setLoading] = useState(true);

  const loadUsers = async (q = "") => {
    const res = await getAdminUsers(q);
    setUsers(Array.isArray(res.data?.items) ? res.data.items : []);
  };

  const loadEvents = async () => {
    const res = await getEvents("", { page: 1, limit: 30 });
    setEvents(Array.isArray(res.data?.items) ? res.data.items : Array.isArray(res.data) ? res.data : []);
  };

  useEffect(() => {
    if (loggedUser?.role !== "admin") {
      navigate("/dashboard", { replace: true });
      return;
    }
    Promise.all([getAdminDashboard(), getAdminUsers(), getEvents("", { page: 1, limit: 30 })])
      .then(([dashboardRes, usersRes, eventsRes]) => {
        const res = dashboardRes;
        setStats(res.data?.stats || null);
        setPendingEvents(Array.isArray(res.data?.pendingEventsList) ? res.data.pendingEventsList : []);
        setUsers(Array.isArray(usersRes.data?.items) ? usersRes.data.items : []);
        setEvents(Array.isArray(eventsRes.data?.items) ? eventsRes.data.items : []);
      })
      .finally(() => setLoading(false));
  }, [navigate, loggedUser?.role]);

  const reviewEvent = async (eventId, action) => {
    await approveEvent(eventId, action);
    setPendingEvents((prev) => prev.filter((item) => String(item._id) !== String(eventId)));
    setStats((prev) =>
      prev
        ? {
            ...prev,
            pendingEvents: Math.max(0, Number(prev.pendingEvents || 0) - 1),
            approvedEvents: action === "approve" ? Number(prev.approvedEvents || 0) + 1 : Number(prev.approvedEvents || 0),
            rejectedEvents: action === "reject" ? Number(prev.rejectedEvents || 0) + 1 : Number(prev.rejectedEvents || 0),
          }
        : prev
    );
  };

  const runReminders = async () => {
    const res = await sendAdminReminders();
    alert(`Reminders sent: ${res.data?.remindersSent || 0}`);
  };

  const changeRole = async (userId, role) => {
    try {
      setRoleUpdatingId(userId);
      await updateUserRole(userId, role);
      await loadUsers(query);
      alert("Role updated");
    } catch (err) {
      alert(err?.response?.data?.message || "Failed to update role");
    } finally {
      setRoleUpdatingId("");
    }
  };

  const filteredEvents = events.filter((item) => {
    const text = `${item?.title || ""} ${item?.createdBy || ""}`.toLowerCase();
    return text.includes(eventSearch.toLowerCase());
  });

  const startEditEvent = (event) => {
    setEditingEventId(String(event?._id || ""));
    setEventDraft({
      title: event?.title || "",
      date: event?.date || "",
      location: event?.location || "",
      maxParticipants: event?.maxParticipants || 1,
      status: event?.status || "pending",
    });
  };

  const saveEvent = async (eventId) => {
    try {
      await updateEventByAdmin(eventId, eventDraft);
      setEditingEventId("");
      await loadEvents();
      alert("Event updated");
    } catch (err) {
      alert(err?.response?.data?.message || "Failed to update event");
    }
  };

  const removeEvent = async (eventId) => {
    if (!window.confirm("Delete this event?")) return;
    try {
      await deleteEventByAdmin(eventId);
      await loadEvents();
      setPendingEvents((prev) => prev.filter((item) => String(item._id) !== String(eventId)));
      alert("Event deleted");
    } catch (err) {
      alert(err?.response?.data?.message || "Failed to delete event");
    }
  };

  if (loading) return <div style={{ padding: 20 }}>Loading admin dashboard...</div>;

  return (
    <main style={{ padding: "20px 28px", fontFamily: "Poppins, sans-serif" }}>
      <h1>Admin Dashboard</h1>
      <p>Approve events, monitor platform activity, and trigger reminders.</p>
      <button className="cta" onClick={runReminders}>Send 24h Event Reminders</button>

      {stats && (
        <section className="stats-grid" style={{ marginTop: 16 }}>
          <article className="stat-card"><div><h3>Total Users</h3><p>{stats.totalUsers}</p></div></article>
          <article className="stat-card"><div><h3>Pending Events</h3><p>{stats.pendingEvents}</p></div></article>
          <article className="stat-card"><div><h3>Approved Events</h3><p>{stats.approvedEvents}</p></div></article>
          <article className="stat-card"><div><h3>Rejected Events</h3><p>{stats.rejectedEvents}</p></div></article>
          <article className="stat-card"><div><h3>Organizers</h3><p>{Number(stats?.roleDistribution?.organizer || 0)}</p></div></article>
          <article className="stat-card"><div><h3>Admins</h3><p>{Number(stats?.roleDistribution?.admin || 0)}</p></div></article>
        </section>
      )}

      <section style={{ marginTop: 18 }}>
        <h2>Pending Event Approvals</h2>
        {!pendingEvents.length && <p>No pending events.</p>}
        {pendingEvents.map((event) => (
          <article key={event._id} className="event-card" style={{ marginBottom: 12 }}>
            <div className="event-content">
              <h3>{event.title}</h3>
              <p className="event-desc">{event.description}</p>
              <p>By: {event.createdBy}</p>
              <div className="hero-actions">
                <button onClick={() => reviewEvent(event._id, "approve")}>Approve</button>
                <button className="outline" onClick={() => reviewEvent(event._id, "reject")}>Reject</button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section style={{ marginTop: 24 }}>
        <h2>User Role Management</h2>
        <p>Quickly promote members to organizer/admin or reset to user.</p>
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email"
            style={{ padding: 10, borderRadius: 8, border: "1px solid #cde3d6", minWidth: 280 }}
          />
          <button onClick={() => loadUsers(query)}>Search</button>
          <button className="outline" onClick={() => { setQuery(""); loadUsers(""); }}>Clear</button>
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          {!users.length && <p>No users found.</p>}
          {users.map((user) => (
            <article key={user._id} className="event-card">
              <div className="event-content">
                <h3>{user.name || "Unknown"}</h3>
                <p>{user.email}</p>
                <p>Current role: <strong>{user.role || "user"}</strong></p>
                <div className="hero-actions">
                  <button disabled={roleUpdatingId === user._id} onClick={() => changeRole(user._id, "user")}>Set User</button>
                  <button disabled={roleUpdatingId === user._id} onClick={() => changeRole(user._id, "organizer")}>Set Organizer</button>
                  <button className="outline" disabled={roleUpdatingId === user._id} onClick={() => changeRole(user._id, "admin")}>Set Admin</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section style={{ marginTop: 24 }}>
        <h2>Event Moderation</h2>
        <p>Edit or remove events directly.</p>
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <input
            value={eventSearch}
            onChange={(e) => setEventSearch(e.target.value)}
            placeholder="Search events by title or creator"
            style={{ padding: 10, borderRadius: 8, border: "1px solid #cde3d6", minWidth: 280 }}
          />
          <button onClick={loadEvents}>Refresh</button>
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          {!filteredEvents.length && <p>No events found.</p>}
          {filteredEvents.map((event) => {
            const isEditing = editingEventId === String(event._id);
            return (
              <article key={event._id} className="event-card">
                <div className="event-content">
                  {isEditing ? (
                    <>
                      <input value={eventDraft.title || ""} onChange={(e) => setEventDraft((prev) => ({ ...prev, title: e.target.value }))} />
                      <input value={eventDraft.date || ""} onChange={(e) => setEventDraft((prev) => ({ ...prev, date: e.target.value }))} />
                      <input value={eventDraft.location || ""} onChange={(e) => setEventDraft((prev) => ({ ...prev, location: e.target.value }))} />
                      <input type="number" min="1" value={eventDraft.maxParticipants || 1} onChange={(e) => setEventDraft((prev) => ({ ...prev, maxParticipants: Number(e.target.value) || 1 }))} />
                      <select value={eventDraft.status || "pending"} onChange={(e) => setEventDraft((prev) => ({ ...prev, status: e.target.value }))}>
                        <option value="pending">pending</option>
                        <option value="approved">approved</option>
                        <option value="rejected">rejected</option>
                      </select>
                    </>
                  ) : (
                    <>
                      <h3>{event.title}</h3>
                      <p>{event.date}</p>
                      <p>{event.location}</p>
                      <p>By: {event.createdBy}</p>
                      <p>Status: {event.status || "pending"}</p>
                    </>
                  )}
                  <div className="hero-actions">
                    {isEditing ? (
                      <>
                        <button onClick={() => saveEvent(event._id)}>Save</button>
                        <button className="outline" onClick={() => setEditingEventId("")}>Cancel</button>
                      </>
                    ) : (
                      <button onClick={() => startEditEvent(event)}>Edit</button>
                    )}
                    <button className="outline" onClick={() => removeEvent(event._id)}>Delete</button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}

export default AdminDashboard;
