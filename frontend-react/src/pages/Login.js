import { useNavigate } from "react-router-dom";
import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { EmailOutlined, LockOutlined } from "@mui/icons-material";
import { loginUser } from "../services/api";
import brandLogo from "../services/logo.jpeg";

function Login() {
  const navigate = useNavigate();
  const authBgUrl = `${process.env.PUBLIC_URL || ""}/auth-bg.jpg?v=1`;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    document.body.classList.add("auth-background-off");
    return () => document.body.classList.remove("auth-background-off");
  }, []);

  const handleLogin = async () => {
    try {
      const res = await loginUser({
        email,
        password,
      });

      if (res.data.success) {
        const token = res.data?.token || "";
        const loggedInEmail = res.data?.user?.email || email;
        const loggedInName = res.data?.user?.name || "User";
        const profilePhoto = res.data?.user?.profilePhoto || "";
        const title = res.data?.user?.title || "";
        const role = res.data?.user?.role || "user";
        const createdAt = res.data?.user?.createdAt || "";
        if (token) {
          localStorage.setItem("authToken", token);
        }
        localStorage.setItem("userEmail", loggedInEmail);
        localStorage.setItem(
          "loggedUser",
          JSON.stringify({ email: loggedInEmail, name: loggedInName, profilePhoto, title, role, createdAt })
        );

        navigate(role === "admin" ? "/admin" : "/dashboard");
        alert("Login successful");
      } else {
        alert(res.data.message);
      }
    } catch (err) {
      const message =
        err?.response?.data?.message ||
        "Server error. Please try again.";
      alert(message);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        py: 4,
        backgroundImage:
          `linear-gradient(rgba(240, 255, 246, 0.65), rgba(236, 249, 243, 0.72)), url("${authBgUrl}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      <Container maxWidth="sm">
        <Card
          sx={{
            position: "relative",
            overflow: "hidden",
            borderRadius: 5,
            boxShadow: "0 24px 70px rgba(13, 78, 55, 0.22)",
            backdropFilter: "blur(8px)",
            background: "linear-gradient(160deg, rgba(255,255,255,0.93), rgba(245,255,250,0.86))",
            border: "1px solid rgba(17, 153, 142, 0.22)",
            "&::before": {
              content: '\"\"',
              position: "absolute",
              width: 200,
              height: 200,
              top: -80,
              right: -80,
              borderRadius: "50%",
              background: "radial-gradient(circle, rgba(17,153,142,0.22) 0%, rgba(17,153,142,0) 70%)",
            },
            "&::after": {
              content: '\"\"',
              position: "absolute",
              width: 170,
              height: 170,
              bottom: -70,
              left: -70,
              borderRadius: "50%",
              background: "radial-gradient(circle, rgba(109,191,133,0.2) 0%, rgba(109,191,133,0) 70%)",
            },
          }}
        >
          <CardContent sx={{ p: { xs: 3, sm: 5 }, position: "relative", zIndex: 2 }}>
            <Stack spacing={2.1}>
              <Stack direction="row" justifyContent="center">
                <Chip
                  label="Welcome Back"
                  size="small"
                  sx={{
                    bgcolor: "rgba(15,118,110,0.12)",
                    color: "#0f6f63",
                    fontWeight: 700,
                    letterSpacing: 0.3,
                  }}
                />
              </Stack>

              <Stack direction="row" spacing={1.2} alignItems="center" justifyContent="center" sx={{ mt: 0.6 }}>
                <Box
                  component="img"
                  src={brandLogo}
                  alt="GreenWeekends logo"
                  sx={{ width: 42, height: 42, borderRadius: 1.5, objectFit: "cover", border: "1px solid rgba(17,153,142,0.24)", bgcolor: "#fff", p: 0.25 }}
                />
                <Typography
                  variant="h4"
                  sx={{ fontWeight: 800, color: "#0c4a3f", letterSpacing: 0.2, fontFamily: "Poppins, Segoe UI, sans-serif" }}
                >
                  GreenWeekends
                </Typography>
              </Stack>

              <Typography align="center" sx={{ color: "#365e56" }}>
                Login to your account
              </Typography>

              <Divider sx={{ borderColor: "rgba(15,118,110,0.18)" }} />

              <TextField
                label="Email Address"
                type="email"
                fullWidth
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                sx={{ "& .MuiOutlinedInput-root": { bgcolor: "rgba(255,255,255,0.65)" } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <EmailOutlined fontSize="small" sx={{ color: "#0f766e" }} />
                    </InputAdornment>
                  ),
                }}
              />

              <TextField
                label="Password"
                type="password"
                fullWidth
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                sx={{ "& .MuiOutlinedInput-root": { bgcolor: "rgba(255,255,255,0.65)" } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <LockOutlined fontSize="small" sx={{ color: "#0f766e" }} />
                    </InputAdornment>
                  ),
                }}
              />

              <Button
                variant="contained"
                fullWidth
                sx={{
                  mt: 1,
                  py: 1.3,
                  fontWeight: 700,
                  borderRadius: 2.5,
                  background: "linear-gradient(90deg, #0f766e 0%, #11998e 100%)",
                  boxShadow: "0 10px 20px rgba(15,118,110,0.26)",
                  "&:hover": {
                    background: "linear-gradient(90deg, #0d6c64 0%, #108579 100%)",
                  },
                }}
                onClick={handleLogin}
              >
                Login
              </Button>

              <Button
                variant="text"
                fullWidth
                sx={{
                  mt: 0.2,
                  color: "#0f766e",
                  fontWeight: 700,
                  textTransform: "none",
                }}
                onClick={() => navigate("/register")}
              >
                Create new account
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Container>
    </Box>
  );
}

export default Login;
