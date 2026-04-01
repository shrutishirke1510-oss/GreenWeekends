import React from "react";
import { Navigate } from "react-router-dom";

function ProtectedRoute({ children, roles }) {
  const token = localStorage.getItem("authToken");
  const loggedUser = JSON.parse(localStorage.getItem("loggedUser") || "null");
  const userRole = String(loggedUser?.role || "user").toLowerCase();

  if (!token) {
    return <Navigate to="/" replace />;
  }
  if (Array.isArray(roles) && roles.length > 0 && !roles.map((r) => String(r).toLowerCase()).includes(userRole)) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

export default ProtectedRoute;
