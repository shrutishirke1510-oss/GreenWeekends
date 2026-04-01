import React from "react";
import { useNavigate } from "react-router-dom";


function EventCard({ event }) {
  const navigate = useNavigate();

  return (
    <div style={{
      border: "1px solid #ccc",
      padding: "15px",
      margin: "10px 0",
      borderRadius: "8px"
    }}>
      <h2>{event.title}</h2>
      <p>{event.description}</p>
      <p><b>Date:</b> {event.date}</p>
      <p><b>Location:</b> {event.location}</p>
      <p><b>Impact:</b> {event.impact}</p>

      <b>Equipment:</b>
      <ul>
        {event.equipment.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
     <button onClick={() => navigate(`/events/${event._id}`)}>
  View Details
</button>


</div>
  );
}

export default EventCard;
