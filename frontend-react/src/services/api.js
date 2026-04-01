import axios from "axios";

const API = axios.create({
  baseURL: "http://localhost:5000",
});

API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("authToken");
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      localStorage.removeItem("authToken");
      localStorage.removeItem("userEmail");
      localStorage.removeItem("loggedUser");
    }
    return Promise.reject(error);
  }
);

export const getEvents = (email, options = {}) => {
  const params = new URLSearchParams();
  if (email) params.set("email", email);
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.status) params.set("status", options.status);
  if (options.includeMine) params.set("includeMine", "true");
  const query = params.toString();
  return API.get(`/events${query ? `?${query}` : ""}`);
};

export const createEvent = (data) => API.post("/events", data);
export const approveEvent = (eventId, action) => API.patch(`/events/${eventId}/approve`, { action });
export const getAdminDashboard = () => API.get("/admin/dashboard");
export const sendAdminReminders = () => API.post("/admin/send-reminders");
export const getAdminUsers = (q = "") =>
  API.get(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`);
export const updateUserRole = (userId, role) =>
  API.patch(`/admin/users/${userId}/role`, { role });
export const updateEventByAdmin = (eventId, data) => API.patch(`/admin/events/${eventId}`, data);
export const deleteEventByAdmin = (eventId) => API.delete(`/admin/events/${eventId}`);
export const getNotifications = () => API.get("/notifications");
export const markNotificationRead = (id) => API.patch(`/notifications/${id}/read`);

export const registerUser = (data) => API.post("/register", data);
export const loginUser = (data) => API.post("/login", data);
export const verifyEmail = (token) => API.get(`/verify-email?token=${encodeURIComponent(token)}`);

export const bookEvent = (data) => API.post("/book-event", data);
export const getMyBookings = () => API.get("/bookings");
export const upsertRsvp = async (data) => {
  try {
    return await API.post("/api/rsvp", data);
  } catch (error) {
    if (error?.response?.status === 404) {
      if (data?.status === "going") {
        return API.post("/book-event", { eventId: data?.eventId });
      }
      throw new Error("RSVP API is not available yet. Please restart backend server.");
    }
    throw error;
  }
};
export const getRsvpByEvent = (eventId) => API.get(`/api/rsvp/${eventId}`);

export const getDashboardStats = () => API.get("/dashboard-stats");
export const getImpactOverview = () => API.get("/impact-overview");
const OPEN_METEO_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const WEATHER_LABELS = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Foggy",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Rain showers",
  81: "Rain showers",
  82: "Heavy rain showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Thunderstorm with hail",
};

function evaluatePlantingDay(day) {
  const maxTemp = Number(day.maxTemp) || 0;
  const precip = Number(day.precipProb) || 0;
  const code = Number(day.weatherCode);
  const mildWeatherCodes = new Set([0, 1, 2, 3, 45, 48]);
  const severeWeatherCodes = new Set([65, 67, 75, 82, 86, 95, 96, 99]);

  let score = 0;
  if (maxTemp >= 18 && maxTemp <= 32) score += 2;
  else if (maxTemp >= 14 && maxTemp <= 35) score += 1;

  if (precip <= 25) score += 2;
  else if (precip <= 40) score += 1;

  if (mildWeatherCodes.has(code)) score += 2;
  if (severeWeatherCodes.has(code)) score -= 3;

  return score;
}

export const getPlantingWeatherSuggestions = async (city) => {
  const targetCity = String(city || "").trim();
  if (!targetCity) {
    return {
      location: "",
      summary: "No location data yet. Join more events to unlock weather suggestions.",
      suggestions: [],
    };
  }

  const geoRes = await axios.get(OPEN_METEO_GEOCODING_URL, {
    params: { name: targetCity, count: 1, language: "en", format: "json" },
  });
  const location = geoRes?.data?.results?.[0];
  if (!location) {
    return {
      location: targetCity,
      summary: "Could not find forecast data for this city yet.",
      suggestions: [],
    };
  }

  const forecastRes = await axios.get(OPEN_METEO_FORECAST_URL, {
    params: {
      latitude: location.latitude,
      longitude: location.longitude,
      timezone: "auto",
      forecast_days: 7,
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    },
  });

  const daily = forecastRes?.data?.daily || {};
  const times = daily.time || [];
  const maxTemps = daily.temperature_2m_max || [];
  const minTemps = daily.temperature_2m_min || [];
  const precips = daily.precipitation_probability_max || [];
  const codes = daily.weather_code || [];

  const rankedDays = times
    .map((date, index) => ({
      date,
      maxTemp: Number(maxTemps[index]) || 0,
      minTemp: Number(minTemps[index]) || 0,
      precipProb: Number(precips[index]) || 0,
      weatherCode: Number(codes[index]),
    }))
    .map((day) => ({
      ...day,
      score: evaluatePlantingDay(day),
      weatherLabel: WEATHER_LABELS[day.weatherCode] || "Stable weather",
    }))
    .sort((a, b) => b.score - a.score);

  const idealDays = rankedDays.filter((day) => day.score >= 4).slice(0, 3);
  const fallbackDays = rankedDays.slice(0, 3);
  const suggestions = (idealDays.length ? idealDays : fallbackDays).map((day) => ({
    date: day.date,
    dayLabel: new Date(day.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }),
    weatherLabel: day.weatherLabel,
    maxTemp: day.maxTemp,
    minTemp: day.minTemp,
    precipProb: day.precipProb,
    suitability: day.score >= 4 ? "Ideal" : "Usable",
  }));

  return {
    location: [location.name, location.admin1, location.country].filter(Boolean).join(", "),
    summary: idealDays.length
      ? "Best upcoming windows for plantation based on temperature, rain chance, and sky conditions."
      : "No perfect weather window this week, but these are the best available days.",
    suggestions,
  };
};

export const getUserProfile = () => API.get("/profile");
export const updateUserProfile = (data) => API.patch("/profile", data);
export const getProfileBadges = () => API.get("/profile-badges");

export const getPhotos = () => API.get("/photos");
export const createPhoto = (data) => API.post("/photos", data);
export const likePhoto = (photoId) => API.patch(`/photos/${photoId}/like`);
export const viewPhoto = (photoId) => API.patch(`/photos/${photoId}/view`);
export const deletePhoto = (photoId) => API.delete(`/photos/${photoId}`);

export const sendEventMessage = (eventId, data) => API.post(`/events/${eventId}/chat`, data);
export const getEventMessages = (eventId) => API.get(`/events/${eventId}/chat`);
export const getEventFeedback = (eventId) => API.get(`/events/${eventId}/feedback`);
export const submitEventFeedback = (eventId, data) => API.post(`/events/${eventId}/feedback`, data);

export default API;
