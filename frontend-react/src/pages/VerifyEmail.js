import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { verifyEmail } from "../services/api";

function VerifyEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState("Verifying...");

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = params.get("token") || "";
    if (!token) {
      setStatus("Invalid verification link.");
      return;
    }
    verifyEmail(token)
      .then(() => setStatus("Email verified successfully. You can now login."))
      .catch((err) => setStatus(err?.response?.data?.message || "Verification failed"));
  }, [location.search]);

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "Poppins, sans-serif" }}>
      <div style={{ background: "#fff", padding: 24, borderRadius: 12, border: "1px solid #d6e6db", maxWidth: 420 }}>
        <h2>Email Verification</h2>
        <p>{status}</p>
        <button onClick={() => navigate("/")}>Go to Login</button>
      </div>
    </div>
  );
}

export default VerifyEmail;
