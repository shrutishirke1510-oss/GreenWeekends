import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowBack, CalendarMonth, Forum, LocationOn, Park, PeopleAlt, Star } from "@mui/icons-material";
import { bookEvent, getEventFeedback, getEvents, submitEventFeedback } from "../services/api";
import "./EventDetails.css";

function EventDetails() {
  const navigate = useNavigate();
  const { eventId } = useParams();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackSummary, setFeedbackSummary] = useState({ averageRating: 0, totalFeedback: 0 });
  const [feedbackData, setFeedbackData] = useState({ rating: 5, comment: "" });
  const [canSubmitFeedback, setCanSubmitFeedback] = useState(false);

  useEffect(() => {
    const email = localStorage.getItem("userEmail");
    getEvents(email, { includeMine: true })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        const selected = list.find((item) => String(item?._id) === String(eventId));
        setEvent(selected || null);
      })
      .finally(() => setLoading(false));
  }, [eventId]);

  const isCompletedEvent = useMemo(() => {
    const status = String(event?.status || "").toLowerCase();
    if (status === "rejected") return false;
    const datePart = String(event?.date || "").trim();
    const timePart = String(event?.time || "").trim();
    if (!datePart) return false;
    const parsed = new Date(timePart ? `${datePart}T${timePart}` : datePart);
    if (Number.isNaN(parsed.getTime())) return false;
    return parsed.getTime() < Date.now();
  }, [event?.date, event?.time, event?.status]);

  useEffect(() => {
    if (!event?._id || !event?.isBooked) return;
    getEventFeedback(String(event._id))
      .then((res) => {
        const data = res?.data || {};
        const summary = data?.summary || {};
        const mine = data?.myFeedback || null;
        setCanSubmitFeedback(Boolean(data?.canSubmit));
        setFeedbackSummary({
          averageRating: Number(summary.averageRating) || 0,
          totalFeedback: Number(summary.totalFeedback) || 0,
        });
        if (mine) {
          setFeedbackData({
            rating: Math.max(1, Math.min(5, Number(mine.rating) || 5)),
            comment: String(mine.comment || ""),
          });
        }
      })
      .catch(() => {});
  }, [event?._id, event?.isBooked]);

  const formatDate = (rawDate) => {
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return rawDate || "Date TBD";
    return parsed.toLocaleString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const stats = useMemo(() => {
    const joined = Number(event?.participantCount) || 0;
    const max = Number(event?.maxParticipants) || 0;
    const seatsLeft = max > 0 ? Math.max(0, max - joined) : null;
    const progress = max > 0 ? Math.max(0, Math.min(100, Math.round((joined / max) * 100))) : 0;
    return { joined, max, seatsLeft, progress };
  }, [event]);

  const mapUrl = useMemo(() => {
    const location = String(event?.location || "").trim();
    if (!location) return "";
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  }, [event?.location]);

  const handleBook = async () => {
    if (!event?._id) return;
    setBookingBusy(true);
    try {
      await bookEvent({ eventId: String(event._id), event: event.title, date: event.date });
      setEvent((prev) => (prev ? { ...prev, isBooked: true, participantCount: (Number(prev.participantCount) || 0) + 1 } : prev));
      alert("Event booked successfully");
    } catch (error) {
      alert(error?.response?.data?.message || "Booking failed");
    } finally {
      setBookingBusy(false);
    }
  };

  const handleFeedbackSubmit = async () => {
    if (!event?._id || !event?.isBooked || !isCompletedEvent || !canSubmitFeedback) return;
    setFeedbackBusy(true);
    try {
      await submitEventFeedback(String(event._id), {
        rating: Number(feedbackData.rating) || 0,
        comment: String(feedbackData.comment || ""),
      });
      const feedbackRes = await getEventFeedback(String(event._id));
      const summary = feedbackRes?.data?.summary || {};
      setFeedbackSummary({
        averageRating: Number(summary.averageRating) || 0,
        totalFeedback: Number(summary.totalFeedback) || 0,
      });
      alert("Feedback submitted successfully.");
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to submit feedback");
    } finally {
      setFeedbackBusy(false);
    }
  };

  if (loading) {
    return <div className="event-detail-wrap"><p>Loading event details...</p></div>;
  }

  if (!event) {
    return (
      <div className="event-detail-wrap">
        <p>Event not found.</p>
        <button className="detail-back" onClick={() => navigate("/events")}>Back to events</button>
      </div>
    );
  }

  return (
    <main className="event-detail-wrap">
      <button className="detail-back" onClick={() => navigate("/events")}>
        <ArrowBack fontSize="small" /> Back to Events
      </button>

      <article className="event-detail-card">
        <img src={event.image || "/auth-bg.jpg"} alt={event.title || "Event"} />

        <section className="event-detail-body">
          <h1>{event.title || "Untitled Event"}</h1>
          <p>{event.description || "No description available."}</p>

          <div className="detail-meta">
            <span><CalendarMonth fontSize="inherit" /> {formatDate(event.date)}</span>
            <span>
              <LocationOn fontSize="inherit" />
              {mapUrl ? (
                <a
                  href={mapUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="detail-location-link"
                  title="Open location in Google Maps"
                >
                  {event.location || "Location TBD"}
                </a>
              ) : (
                event.location || "Location TBD"
              )}
            </span>
            <span><Park fontSize="inherit" /> {event.impact || "Target not specified"}</span>
            <span><PeopleAlt fontSize="inherit" /> {stats.joined} joined</span>
          </div>

          {stats.max > 0 && (
            <>
              <div className="detail-progress"><span style={{ width: `${stats.progress}%` }} /></div>
              <small>{stats.progress}% full • {stats.seatsLeft} seats left</small>
            </>
          )}

          <div className="detail-actions">
            <button
              className="detail-primary"
              onClick={handleBook}
              disabled={Boolean(event.isBooked) || bookingBusy || (stats.seatsLeft !== null && stats.seatsLeft <= 0)}
            >
              {event.isBooked ? "Already Booked" : bookingBusy ? "Booking..." : "Book Event"}
            </button>
            <button
              className="detail-secondary"
              onClick={() => navigate(`/event-chat/${event._id}`)}
              disabled={!event.isBooked}
            >
              <Forum fontSize="inherit" /> {event.isBooked ? "Open Event Chat" : "Book to Join Chat"}
            </button>
          </div>

          {event.isBooked && (
            <section className="event-feedback-card">
              <h2><Star fontSize="inherit" /> Event Feedback</h2>
              <p>
                Avg rating: {feedbackSummary.averageRating ? feedbackSummary.averageRating.toFixed(1) : "0.0"} / 5
                {" "}
                ({feedbackSummary.totalFeedback} reviews)
              </p>
              {!isCompletedEvent && (
                <small>Feedback will open after this event is completed.</small>
              )}
              {isCompletedEvent && !canSubmitFeedback && (
                <small>Only confirmed participants can submit feedback for this event.</small>
              )}
              {isCompletedEvent && canSubmitFeedback && (
                <div className="feedback-form">
                  <label>
                    Rating
                    <select
                      value={feedbackData.rating}
                      onChange={(e) => setFeedbackData((prev) => ({ ...prev, rating: Number(e.target.value) || 5 }))}
                    >
                      <option value={5}>5 - Excellent</option>
                      <option value={4}>4 - Good</option>
                      <option value={3}>3 - Average</option>
                      <option value={2}>2 - Poor</option>
                      <option value={1}>1 - Bad</option>
                    </select>
                  </label>
                  <label>
                    Comment
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={feedbackData.comment}
                      onChange={(e) => setFeedbackData((prev) => ({ ...prev, comment: e.target.value.slice(0, 500) }))}
                      placeholder="Share your experience with this event"
                    />
                  </label>
                  <button className="detail-primary" onClick={handleFeedbackSubmit} disabled={feedbackBusy}>
                    {feedbackBusy ? "Submitting..." : "Submit Feedback"}
                  </button>
                </div>
              )}
            </section>
          )}
        </section>
      </article>
    </main>
  );
}

export default EventDetails;
