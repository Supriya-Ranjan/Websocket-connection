import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isValidEmail } from "../utils/email";

const Homepage = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  // Filled in when someone opens a room link directly
  const [roomId, setRoomId] = useState(location.state?.roomId || "");
  const [emailTouched, setEmailTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const emailId = email.trim();
  const roomCode = roomId.trim();

  let emailError = "";
  if (!emailId) emailError = submitted ? "Enter your email address." : "";
  else if ((emailTouched || submitted) && !isValidEmail(emailId))
    emailError = "Enter a valid email address, like name@example.com.";
  const roomError = submitted && !roomCode ? "Enter a room code." : "";

  // The room page joins the room once the camera and microphone are ready
  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (!isValidEmail(emailId) || !roomCode) return;
    navigate(`/room/${encodeURIComponent(roomCode)}`, { state: { emailId } });
  };

  return (
    <main className="homepage-container">
      <form className="join-card" onSubmit={handleSubmit} noValidate>
        <h1>Join a video call</h1>
        <p className="join-intro">
          Enter the same room code as the person you want to talk to.
        </p>

        <label htmlFor="email">Email</label>
        <input
          id="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setEmailTouched(true)}
          type="email"
          autoComplete="email"
          placeholder="Enter your email"
          aria-invalid={Boolean(emailError)}
          aria-describedby="email-error"
        />
        <p id="email-error" className="field-error" aria-live="polite">
          {emailError}
        </p>

        <label htmlFor="room">Room code</label>
        <input
          id="room"
          value={roomId}
          onChange={(e) => setRoomId(e.target.value)}
          type="text"
          autoComplete="off"
          placeholder="Enter Room code"
          aria-invalid={Boolean(roomError)}
          aria-describedby="room-error"
        />
        <p id="room-error" className="field-error" aria-live="polite">
          {roomError}
        </p>

        <button type="submit">Enter Room</button>
      </form>
    </main>
  );
};

export default Homepage;
