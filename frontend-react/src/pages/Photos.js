import React, { useEffect, useMemo, useState } from "react";
import Snackbar from "@mui/material/Snackbar";
import Alert from "@mui/material/Alert";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import Skeleton from "@mui/material/Skeleton";
import {
  CalendarMonth,
  Collections,
  DeleteOutline,
  FilterAlt,
  Favorite,
  Home,
  Logout,
  PhotoCamera,
  Spa,
  FavoriteBorder,
  Person,
  TrendingUp,
  Visibility,
  Close,
} from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { createPhoto, deletePhoto, getEvents, getPhotos, likePhoto, viewPhoto } from "../services/api";
import "./Dashboard.css";
import brandLogo from "../services/logo.jpeg";
import "./Photos.css";

function Photos() {
  const navigate = useNavigate();
  const userEmail = localStorage.getItem("userEmail") || "";
  const token = localStorage.getItem("authToken") || "";

  const [events, setEvents] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [tab, setTab] = useState("all");
  const [selectedEvent, setSelectedEvent] = useState("all");
  const [uploadEvent, setUploadEvent] = useState("");
  const [uploadImage, setUploadImage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState(null);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [snack, setSnack] = useState({ open: false, type: "success", message: "" });

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("loggedUser");
    navigate("/", { replace: true });
  };

  useEffect(() => {
    getEvents().then((res) => setEvents(Array.isArray(res.data) ? res.data : [])).catch(() => setEvents([]));
    loadPhotos();
  }, []);

  const loadPhotos = () => {
    setLoadingPhotos(true);
    getPhotos()
      .then((res) => setPhotos(Array.isArray(res.data) ? res.data : []))
      .catch(() => setPhotos([]))
      .finally(() => setLoadingPhotos(false));
  };

  const eventOptions = useMemo(() => {
    const fromEvents = events.map((event) => event.title).filter(Boolean);
    const fromPhotos = photos.map((photo) => photo.event).filter(Boolean);
    return Array.from(new Set([...fromEvents, ...fromPhotos]));
  }, [events, photos]);

  const filteredPhotos = useMemo(() => {
    return photos.filter((photo) => {
      const myPhotos = tab === "mine" ? photo.uploadedBy === userEmail : true;
      const recent = tab === "recent" ? Date.now() - new Date(photo.createdAt).getTime() <= 1000 * 60 * 60 * 24 * 10 : true;
      const byEvent = selectedEvent === "all" ? true : photo.event === selectedEvent;
      return myPhotos && recent && byEvent;
    });
  }, [photos, selectedEvent, tab, userEmail]);

  const handleChooseImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setSnack({ open: true, type: "error", message: "Image size must be up to 10MB" });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => setUploadImage(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!token) {
      setSnack({ open: true, type: "error", message: "Please login first" });
      return;
    }

    if (!uploadImage || !uploadEvent) {
      setSnack({ open: true, type: "error", message: "Select image and event" });
      return;
    }

    setUploading(true);
    try {
      await createPhoto({
        image: uploadImage,
        event: uploadEvent,
      });
      setUploadImage("");
      setUploadEvent("");
      setSnack({ open: true, type: "success", message: "Photo uploaded" });
      loadPhotos();
    } catch {
      setSnack({ open: true, type: "error", message: "Failed to upload photo" });
    } finally {
      setUploading(false);
    }
  };

  const handleLike = async (photo) => {
    if (!token) {
      setSnack({ open: true, type: "error", message: "Please login first" });
      return;
    }

    try {
      const res = await likePhoto(photo._id, { userEmail });
      const updatedPhoto = res.data?.photo;
      if (!updatedPhoto) return;
      setPhotos((prev) =>
        prev.map((item) =>
          item._id === photo._id
            ? {
                ...item,
                likes: updatedPhoto.likes || 0,
                likedBy: Array.isArray(updatedPhoto.likedBy) ? updatedPhoto.likedBy : [],
              }
            : item
        )
      );
    } catch {
      setSnack({ open: true, type: "error", message: "Failed to like photo" });
    }
  };

  const handleOpenPreview = async (photo) => {
    setPreviewPhoto(photo);
    try {
      const res = await viewPhoto(photo._id);
      const nextViews = Number(res?.data?.views) || 0;
      setPhotos((prev) => prev.map((item) => (
        item._id === photo._id ? { ...item, views: nextViews } : item
      )));
      setPreviewPhoto((prev) => (prev && prev._id === photo._id ? { ...prev, views: nextViews } : prev));
    } catch {
      // Non-blocking; preview should still open.
    }
  };

  const handleDelete = async (photo) => {
    if (photo.uploadedBy !== userEmail) {
      setSnack({ open: true, type: "error", message: "Only uploader can delete this photo" });
      return;
    }
    if (!window.confirm("Delete this photo?")) return;
    try {
      await deletePhoto(photo._id);
      setPhotos((prev) => prev.filter((item) => item._id !== photo._id));
      if (previewPhoto?._id === photo._id) setPreviewPhoto(null);
      setSnack({ open: true, type: "success", message: "Photo deleted" });
    } catch (error) {
      const message = error?.response?.data?.message || "Failed to delete photo";
      setSnack({ open: true, type: "error", message });
    }
  };

  return (
    <div className="photos-page">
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
          <button className="active" onClick={() => navigate("/photos")}>
            <Collections fontSize="small" /> Photos
          </button>
          <button onClick={() => navigate("/my-bookings")}>
            <TrendingUp fontSize="small" /> Impact
          </button>
        </nav>

        <div className="nav-actions">
          <button className="cta" onClick={() => navigate("/create-event")}>
            <Spa fontSize="small" /> Create Event
          </button>
          <button className="icon-btn" onClick={() => navigate("/profile")} title="Profile">
            <Person fontSize="small" />
          </button>
          <button className="icon-btn" onClick={handleLogout} title="Logout">
            <Logout fontSize="small" />
          </button>
        </div>
      </header>

      <main className="photos-shell">
        <section className="filter-card">
          <h2><FilterAlt fontSize="small" /> Filter Photos</h2>

          <div className="photo-tabs">
            <button className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All Photos</button>
            <button className={tab === "mine" ? "active" : ""} onClick={() => setTab("mine")}>My Photos</button>
            <button className={tab === "recent" ? "active" : ""} onClick={() => setTab("recent")}>Recent</button>
          </div>

          <p>Filter by Event</p>
          <div className="event-filter-row">
            <button className={selectedEvent === "all" ? "event-active" : ""} onClick={() => setSelectedEvent("all")}>All Events</button>
            {eventOptions.slice(0, 6).map((eventName) => (
              <button
                key={eventName}
                className={selectedEvent === eventName ? "event-active" : ""}
                onClick={() => setSelectedEvent(eventName)}
                title={eventName}
              >
                {eventName.length > 22 ? `${eventName.slice(0, 22)}...` : eventName}
              </button>
            ))}
          </div>

          <div className="upload-panel">
            <h3><PhotoCamera fontSize="small" /> Upload a Photo</h3>
            <div className="upload-grid">
              <select value={uploadEvent} onChange={(e) => setUploadEvent(e.target.value)}>
                <option value="">Select event</option>
                {eventOptions.map((eventName) => (
                  <option key={eventName} value={eventName}>{eventName}</option>
                ))}
              </select>
              <label className="upload-input">
                <input type="file" accept="image/png,image/jpeg" onChange={handleChooseImage} />
                Choose Image
              </label>
              <button onClick={handleUpload} disabled={uploading}>{uploading ? "Uploading..." : "Upload"}</button>
            </div>
            {uploadImage && <img className="upload-preview" src={uploadImage} alt="Upload preview" />}
          </div>
        </section>

        <section className="photo-grid">
          {loadingPhotos &&
            Array.from({ length: 8 }).map((_, index) => (
              <article key={`photo-skeleton-${index}`} className="photo-card">
                <Skeleton variant="rectangular" height={220} />
              </article>
            ))}
          {!loadingPhotos && !filteredPhotos.length && (
            <article className="photo-card">
              <div style={{ padding: "20px", color: "#4f7166" }}>
                No photos uploaded yet for the selected filter.
              </div>
            </article>
          )}
          {filteredPhotos.map((photo, index) => {
            const likedBy = Array.isArray(photo.likedBy) ? photo.likedBy : [];
            const isLiked = likedBy.includes(userEmail);
            return (
              <article key={photo._id || index} className="photo-card" onClick={() => handleOpenPreview(photo)}>
                <img src={photo.image} alt={photo.event || "Event photo"} />
                <button
                  className={`like-pill ${isLiked ? "liked" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleLike(photo);
                  }}
                >
                  {isLiked ? <Favorite fontSize="inherit" /> : <FavoriteBorder fontSize="inherit" />} {photo.likes || 0}
                </button>
                <span className="view-pill">
                  <Visibility fontSize="inherit" /> {Number(photo.views) || 0}
                </span>
                {photo.uploadedBy === userEmail && (
                  <button
                    className="delete-pill"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(photo);
                    }}
                  >
                    <DeleteOutline fontSize="inherit" /> Delete
                  </button>
                )}
              </article>
            );
          })}
        </section>

        <section className="photo-cta">
          <p>Share Your Tree Planting Journey</p>
          <h2>Upload photos from events you've attended to inspire others and showcase our collective impact.</h2>
          <button onClick={() => navigate("/events")}>Browse Events to Upload Photos</button>
        </section>
      </main>

      <Dialog
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        fullWidth
        maxWidth="md"
        PaperProps={{ className: "lightbox-paper" }}
      >
        {previewPhoto && (
          <DialogContent className="lightbox-content">
            <button className="lightbox-close" onClick={() => setPreviewPhoto(null)}>
              <Close fontSize="small" />
            </button>
            <img src={previewPhoto.image} alt={previewPhoto.event || "Photo preview"} />
            <div className="lightbox-meta">
              <h3>{previewPhoto.event || "Event Photo"}</h3>
              <p>Uploaded by {previewPhoto.uploadedBy || "Unknown"}</p>
              <small>
                <Favorite fontSize="inherit" /> {previewPhoto.likes || 0} likes
              </small>
              <small>
                <Visibility fontSize="inherit" /> {Number(previewPhoto.views) || 0} views
              </small>
            </div>
          </DialogContent>
        )}
      </Dialog>

      <Snackbar open={snack.open} autoHideDuration={2800} onClose={() => setSnack((prev) => ({ ...prev, open: false }))}>
        <Alert severity={snack.type} variant="filled" sx={{ width: "100%" }}>{snack.message}</Alert>
      </Snackbar>
    </div>
  );
}

export default Photos;



