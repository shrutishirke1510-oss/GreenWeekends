import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Snackbar from "@mui/material/Snackbar";
import Alert from "@mui/material/Alert";
import { io } from "socket.io-client";
import {
  ArrowBack,
  CalendarMonth,
  Home,
  Logout,
  Send,
  Spa,
  TrendingUp,
  Person,
  Collections,
} from "@mui/icons-material";
import { getEventMessages, sendEventMessage } from "../services/api";
import "./Dashboard.css";
import brandLogo from "../services/logo.jpeg";
import "./EventChat.css";

const POLL_INTERVAL_MS = 20000;

function EventChat() {
  const navigate = useNavigate();
  const { eventId } = useParams();
  const email = localStorage.getItem("userEmail") || "";
  const token = localStorage.getItem("authToken") || "";
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [typingUsers, setTypingUsers] = useState([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const [onlinePreview, setOnlinePreview] = useState([]);
  const [snack, setSnack] = useState({ open: false, type: "error", message: "" });
  const bottomRef = useRef(null);
  const socketRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("loggedUser");
    navigate("/", { replace: true });
  };

  const shortEventId = useMemo(() => (eventId ? eventId.slice(-6) : ""), [eventId]);

  const loadMessages = async () => {
    if (!eventId) return;
    if (!token) {
      setSnack({ open: true, type: "error", message: "Please login first" });
      setLoading(false);
      return;
    }
    try {
      const res = await getEventMessages(eventId);
      setMessages(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      const message = error?.response?.data?.message || "Failed to load chat messages";
      setSnack({ open: true, type: "error", message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMessages();
    const poller = setInterval(loadMessages, POLL_INTERVAL_MS);
    return () => clearInterval(poller);
  }, [eventId]);

  useEffect(() => {
    if (!eventId || !token) return;
    const socket = io("http://localhost:5000", {
      autoConnect: true,
      auth: { token: `Bearer ${token}` },
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit("chat:join", { eventId });
    });

    socket.on("connect_error", () => {
      setSnack({ open: true, type: "error", message: "Realtime chat unavailable. Using fallback refresh." });
    });

    const onMessage = (msg) => {
      if (!msg || String(msg.eventId) !== String(eventId)) return;
      setMessages((prev) => {
        const exists = prev.some((item) => String(item?._id) === String(msg?._id));
        if (exists) return prev;
        return [...prev, msg];
      });
    };
    const onTyping = (payload) => {
      if (!payload || String(payload.eventId) !== String(eventId)) return;
      const userKey = String(payload.email || payload.name || "");
      if (!userKey || userKey === email) return;
      setTypingUsers((prev) => {
        if (payload.isTyping) {
          if (prev.some((item) => item.key === userKey)) return prev;
          return [...prev, { key: userKey, name: payload.name || userKey }];
        }
        return prev.filter((item) => item.key !== userKey);
      });
    };
    const onPresence = (payload) => {
      if (!payload || String(payload.eventId) !== String(eventId)) return;
      setOnlineCount(Number(payload.count) || 0);
      const participants = Array.isArray(payload.participants) ? payload.participants : [];
      setOnlinePreview(
        participants
          .map((item) => item?.name || item?.email || "")
          .filter(Boolean)
          .slice(0, 4)
      );
    };
    socket.on("chat:new", onMessage);
    socket.on("chat:typing", onTyping);
    socket.on("chat:presence", onPresence);
    return () => {
      socket.off("chat:new", onMessage);
      socket.off("chat:typing", onTyping);
      socket.off("chat:presence", onPresence);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [eventId, token]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    const content = text.trim();
    if (!content || !eventId) return;
    if (!token) {
      setSnack({ open: true, type: "error", message: "Please login first" });
      return;
    }

    setSending(true);
    try {
      await sendEventMessage(eventId, { message: content });
      setText("");
      await loadMessages();
    } catch (error) {
      const message = error?.response?.data?.message || "Failed to send message";
      setSnack({ open: true, type: "error", message });
    } finally {
      setSending(false);
    }
  };

  const formatTime = (value) => {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="event-chat-page">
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

      <main className="event-chat-shell">
        <button className="back-link" onClick={() => navigate("/events")}>
          <ArrowBack fontSize="small" /> Back to Events
        </button>

        <section className="chat-head">
          <h1>Event Discussion Room</h1>
          <p>Chat room for event #{shortEventId || "Unknown"}. Coordinate details and communicate with participants.</p>
          <small>
            Online: {onlineCount} {onlinePreview.length ? `(${onlinePreview.join(", ")})` : ""}
          </small>
        </section>

        <section className="chat-box">
          {loading ? (
            <p className="chat-status">Loading messages...</p>
          ) : messages.length === 0 ? (
            <p className="chat-status">No messages yet. Start the discussion.</p>
          ) : (
            messages.map((msg, index) => {
              const mine = msg.sender === email;
              return (
                <article key={msg._id || index} className={`message-row ${mine ? "mine" : ""}`}>
                  <div className="bubble">
                    <h3>{mine ? "You" : msg.sender}</h3>
                    <p>{msg.message}</p>
                    <small>{formatTime(msg.createdAt)}</small>
                  </div>
                </article>
              );
            })
          )}
          <div ref={bottomRef} />
        </section>

        <form
          className="chat-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <input
            value={text}
            onChange={(e) => {
              const value = e.target.value;
              setText(value);
              if (socketRef.current && eventId) {
                socketRef.current.emit("chat:typing", { eventId, isTyping: true });
                if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                typingTimeoutRef.current = setTimeout(() => {
                  socketRef.current?.emit("chat:typing", { eventId, isTyping: false });
                }, 1200);
              }
            }}
            placeholder="Type your message for this event..."
            autoComplete="off"
            spellCheck
          />
          <button type="submit" disabled={sending || !text.trim()}>
            <Send fontSize="small" /> {sending ? "Sending..." : "Send"}
          </button>
        </form>
        {typingUsers.length > 0 && (
          <p className="chat-typing">{typingUsers.map((item) => item.name).join(", ")} typing...</p>
        )}
      </main>

      <Snackbar open={snack.open} autoHideDuration={3000} onClose={() => setSnack((prev) => ({ ...prev, open: false }))}>
        <Alert severity={snack.type} variant="filled" sx={{ width: "100%" }}>{snack.message}</Alert>
      </Snackbar>
    </div>
  );
}

export default EventChat;



